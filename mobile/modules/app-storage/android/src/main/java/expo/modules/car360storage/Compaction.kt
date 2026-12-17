package expo.modules.car360storage

import android.content.Context
import android.database.DatabaseUtils
import android.database.sqlite.SQLiteDatabase
import java.io.File
import java.io.RandomAccessFile
import java.util.concurrent.atomic.AtomicBoolean

/** worth compacting: at least this big… */
private const val COMPACT_MIN_BYTES = 64L * 1024 * 1024
/** …with at least this share of it empty pages */
private const val COMPACT_MIN_FREE_SHARE = 0.25
/** VACUUM copies the live data through memory (Android's SQLite keeps temp tables in RAM) */
private const val COMPACT_MAX_LIVE_BYTES = 256L * 1024 * 1024

internal const val KEY_COMPACT_ON_START = "compact_on_start"
private const val KEY_LAST_AT = "last_compaction_at"
private const val KEY_LAST_BEFORE = "last_compaction_before"
private const val KEY_LAST_AFTER = "last_compaction_after"

/** Firestore opens its copy on first use and keeps it open until the process
 *  dies, so only the first call in a process can come before that. */
private val attempted = AtomicBoolean(false)

/** Firestore keeps its whole offline cache in one SQLite file (plus its WAL) here. */
internal fun offlineCopyFiles(context: Context): List<File> {
  val dir = context.getDatabasePath("probe").parentFile ?: return emptyList()
  return dir.listFiles()?.filter { it.isFile && it.name.startsWith("firestore.") } ?: emptyList()
}

/** The database itself, not its -wal / -shm / -journal companions. */
private fun offlineCopyDb(context: Context): File? =
  offlineCopyFiles(context).firstOrNull { f -> listOf("-wal", "-shm", "-journal").none { f.name.endsWith(it) } }

internal class PageStats(private val pageSize: Long, private val pages: Long, private val free: Long) {
  val bytes get() = pages * pageSize
  val freeBytes get() = free * pageSize
  val liveBytes get() = bytes - freeBytes
}

/**
 * Size and empty pages from the file's 100-byte header — readable while
 * Firestore has it open. May lag a little behind changes still in the WAL.
 */
internal fun offlineCopyHeader(context: Context): PageStats? = offlineCopyDb(context)?.let(::readHeader)

internal fun readHeader(file: File): PageStats? =
  runCatching {
    RandomAccessFile(file, "r").use { f ->
      val h = ByteArray(100)
      f.readFully(h)
      if (String(h, 0, 15, Charsets.US_ASCII) != "SQLite format 3") return null
      fun u32(o: Int) =
        ((h[o].toLong() and 0xff) shl 24) or ((h[o + 1].toLong() and 0xff) shl 16) or
          ((h[o + 2].toLong() and 0xff) shl 8) or (h[o + 3].toLong() and 0xff)
      val raw = ((h[16].toInt() and 0xff) shl 8) or (h[17].toInt() and 0xff)
      val pageSize = if (raw == 1) 65536L else raw.toLong()
      // the page count in the header is only trusted when it was written by
      // the same change as the counter beside it
      val pages = if (u32(92) == u32(24)) u32(28) else file.length() / pageSize
      PageStats(pageSize, pages, u32(36))
    }
  }.getOrNull()

internal fun lastCompaction(context: Context): Map<String, Double>? {
  val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
  if (!prefs.contains(KEY_LAST_AT)) return null
  return mapOf(
    "at" to prefs.getLong(KEY_LAST_AT, 0).toDouble(),
    "before" to prefs.getLong(KEY_LAST_BEFORE, 0).toDouble(),
    "after" to prefs.getLong(KEY_LAST_AFTER, 0).toDouble(),
  )
}

/**
 * Gives the offline copy's empty pages back to the phone (SQLite VACUUM).
 *
 * Firestore deletes what it no longer needs but never shrinks the file, so
 * it only ever grows. VACUUM rewrites the same data into a smaller file —
 * nothing is removed, pending changes included — so it needs no network and
 * no check of what has been sent. It must run before Firestore opens the file:
 * the app calls it first thing at launch, and every later call is a no-op.
 *
 * Returns the sizes before and after, or null when nothing was done.
 */
internal fun compactOfflineCopy(context: Context): Map<String, Any?>? {
  if (!attempted.compareAndSet(false, true)) return null
  val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
  // asked for from Settings ("compact now" restarts the app into this)
  val forced = prefs.getBoolean(KEY_COMPACT_ON_START, false)
  if (forced) prefs.edit().remove(KEY_COMPACT_ON_START).apply()

  val file = offlineCopyDb(context) ?: return null
  val before = offlineCopyFiles(context).sumOf { it.length() }
  if (!forced && before < COMPACT_MIN_BYTES) return null

  // one plain connection, so every statement below runs on it. Android puts the
  // file in its default journal mode for this (folding in Firestore's WAL);
  // Firestore switches it back when it opens the file.
  val db = SQLiteDatabase.openDatabase(file.path, null, SQLiteDatabase.OPEN_READWRITE)
  var repaired: Repaired? = null
  try {
    if (before >= ANATOMY_MIN_BYTES) {
      // a big copy gets looked into first: what fills it, and whether its queue moves
      if (anatomyDue(context)) runCatching { takeAnatomy(context, db) }
      // a queue flooded by the old token loop is rebuilt without the repeats (QueueRepair.kt)
      repaired = repairWriteQueue(context, db, file)
    }
    if (repaired == null) {
      val pageSize = DatabaseUtils.longForQuery(db, "PRAGMA page_size", null)
      val stats = PageStats(
        pageSize,
        DatabaseUtils.longForQuery(db, "PRAGMA page_count", null),
        DatabaseUtils.longForQuery(db, "PRAGMA freelist_count", null),
      )
      val worth = stats.bytes >= COMPACT_MIN_BYTES && stats.freeBytes >= stats.bytes * COMPACT_MIN_FREE_SHARE
      if (!worth && !(forced && stats.freeBytes > 0)) return null
      if (stats.liveBytes > COMPACT_MAX_LIVE_BYTES) return mapOf("skipped" to "large", "live" to stats.liveBytes.toDouble())
      // the rewritten data passes through a journal before the file is cut down
      if (file.parentFile!!.usableSpace < stats.liveBytes * 2 + 32L * 1024 * 1024) {
        return mapOf("skipped" to "space", "live" to stats.liveBytes.toDouble())
      }
      db.execSQL("VACUUM")
      // only matters if the file stayed in WAL mode: hand the rewrite to the file
      runCatching { db.rawQuery("PRAGMA wal_checkpoint(TRUNCATE)", null).use { it.moveToFirst() } }
    }
  } finally {
    db.close()
  }

  val size = { offlineCopyFiles(context).sumOf { it.length() } }
  repaired?.let {
    if (!swapIn(context, file, it, before, size)) return null
    // what the look found is history now
    forgetAnatomy(context)
  }
  val after = size()
  prefs.edit()
    .putLong(KEY_LAST_AT, System.currentTimeMillis())
    .putLong(KEY_LAST_BEFORE, before)
    .putLong(KEY_LAST_AFTER, after)
    .apply()
  return mapOf("before" to before.toDouble(), "after" to after.toDouble(), "repaired" to (repaired != null))
}
