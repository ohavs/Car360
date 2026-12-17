package expo.modules.car360storage

import android.content.Context
import android.database.Cursor
import android.database.sqlite.SQLiteDatabase
import android.os.CancellationSignal
import android.os.SystemClock
import java.util.Timer
import kotlin.concurrent.schedule

/** below this the copy is healthy and not worth a look */
internal const val ANATOMY_MIN_BYTES = 256L * 1024 * 1024
/** at most this long behind the splash, all queries together… */
private const val BUDGET_MS = 10_000L
/** …and each one */
private const val QUERY_MS = 3_000L
/** once a day is enough to see it grow */
private const val EVERY_MS = 20L * 60 * 60 * 1000

private const val KEY_TEXT = "anatomy_text"
private const val KEY_AT = "anatomy_at"

internal fun anatomyDue(context: Context): Boolean {
  val at = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getLong(KEY_AT, 0)
  return System.currentTimeMillis() - at > EVERY_MS
}

internal fun lastAnatomy(context: Context): Map<String, Any>? {
  val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
  val text = prefs.getString(KEY_TEXT, null) ?: return null
  return mapOf("at" to prefs.getLong(KEY_AT, 0).toDouble(), "text" to text)
}

/** Firestore's encoded path: every segment ends with \u0001\u0001. */
private fun decode(path: String) = path.split("\u0001\u0001").filter { it.isNotEmpty() }.joinToString("/")

/**
 * Runs a query that SQLite abandons when its time is up (a table of millions
 * of rows could otherwise keep the splash up for a minute). null = too slow.
 */
private fun <T> timed(db: SQLiteDatabase, sql: String, ms: Long, read: (Cursor) -> T): T? {
  if (ms <= 0) return null
  val signal = CancellationSignal()
  val timer = Timer(true)
  timer.schedule(ms) { signal.cancel() }
  return try {
    db.rawQuery(sql, null, signal).use(read)
  } catch (e: android.os.OperationCanceledException) {
    null
  } finally {
    timer.cancel()
  }
}

private fun mb(bytes: Long) = if (bytes >= 1024 * 1024) "%.1fMB".format(bytes / 1048576.0) else "${bytes / 1024}KB"

/**
 * What fills Firestore's offline copy, table by table and collection by
 * collection — taken at launch, while nothing else has the file open, and
 * kept for the storage screen to show. Reads only; changes nothing.
 */
internal fun takeAnatomy(context: Context, db: SQLiteDatabase) {
  val deadline = SystemClock.uptimeMillis() + BUDGET_MS
  val out = StringBuilder()

  out.append("tables:\n")
  // the columns that can hold real weight; the rest are a few bytes a row
  val tables = listOf(
    "remote_documents" to "contents",
    "mutations" to "mutations",
    "document_mutations" to null,
    "document_overlays" to "overlay_mutation",
    "targets" to "target_proto",
    "target_documents" to null,
    "index_entries" to "directional_value",
    "collection_parents" to null,
    "bundles" to null,
    "named_queries" to "bundled_query_proto",
  )
  val left = { minOf(QUERY_MS, deadline - SystemClock.uptimeMillis()) }
  for ((table, blob) in tables) {
    runCatching {
      val sql = "SELECT count(*), ${if (blob != null) "total(length($blob))" else "0"} FROM $table"
      val line = timed(db, sql, left()) { c ->
        c.moveToFirst()
        "${c.getLong(0)} rows · ${mb(c.getLong(1))}"
      }
      out.append("  $table  ${line ?: "too big to count in time"}\n")
    }
  }
  runCatching {
    timed(db, "SELECT last_acknowledged_batch_id FROM mutation_queues", left()) { c ->
      while (c.moveToNext()) out.append("  acknowledged up to batch ${c.getLong(0)}\n")
    }
    timed(db, "SELECT min(batch_id), max(batch_id) FROM mutations", left()) { c ->
      if (c.moveToFirst() && !c.isNull(0)) out.append("  waiting batches ${c.getLong(0)}…${c.getLong(1)}\n")
    }
  }

  // which documents have writes waiting, and how many
  runCatching {
    timed(db, "SELECT path, count(*) c FROM document_mutations GROUP BY path ORDER BY c DESC LIMIT 10", left()) { c ->
      if (c.count > 0) out.append("writes waiting, by document:\n")
      while (c.moveToNext()) out.append("  ${decode(c.getString(0))}  ${c.getLong(1)} batches\n")
    }
  }

  // stored documents, by collection, and the biggest ones
  val groups = HashMap<String, LongArray>() // count, bytes, largest
  val largest = ArrayList<Pair<String, Long>>()
  var rows = 0L
  var complete = true
  runCatching {
    // the walk itself stops at the deadline; the timer only catches a stall
    val done = timed(db, "SELECT path, length(contents) FROM remote_documents", deadline - SystemClock.uptimeMillis()) { c ->
      while (c.moveToNext()) {
        if (++rows % 2000 == 0L && SystemClock.uptimeMillis() > deadline) {
          complete = false
          break
        }
        val path = decode(c.getString(0))
        val bytes = c.getLong(1)
        val collection = path.substringBeforeLast('/', "")
        val g = groups.getOrPut(collection) { LongArray(3) }
        g[0]++
        g[1] += bytes
        if (bytes > g[2]) g[2] = bytes
        largest.add(path to bytes)
        if (largest.size > 40) {
          largest.sortByDescending { it.second }
          largest.subList(10, largest.size).clear()
        }
      }
    }
    if (done == null) complete = false
  }
  out.append("documents by collection${if (complete) "" else " (first $rows rows only)"}:\n")
  for ((collection, g) in groups.entries.sortedByDescending { it.value[1] }.take(15)) {
    out.append("  $collection  ${g[0]} docs · ${mb(g[1])} · largest ${mb(g[2])}\n")
  }
  out.append("largest documents:\n")
  for ((path, bytes) in largest.sortedByDescending { it.second }.take(10)) out.append("  $path  ${mb(bytes)}\n")

  context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
    .putString(KEY_TEXT, out.toString().trimEnd())
    .putLong(KEY_AT, System.currentTimeMillis())
    .apply()
}
