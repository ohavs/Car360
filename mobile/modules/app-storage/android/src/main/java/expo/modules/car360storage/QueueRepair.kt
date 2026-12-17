package expo.modules.car360storage

import android.content.Context
import android.database.Cursor
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteStatement
import java.io.File
import java.util.TreeSet

/*
 * Until 0.29.0 the app wrote this phone's push token to Firestore in a loop
 * (fetching the token announced it to the token listener, which fetched it
 * again): about a thousand writes a second while the app was open. Firestore
 * keeps every write in a queue in its offline copy until the server confirms
 * it, and the flood kept the server from confirming any — 5 million of them,
 * 4.8GB, with the owner's real changes since then stuck in between.
 *
 * Every one of those writes sets the same three fields of the same document,
 * so only the newest one means anything. The repair copies the offline copy
 * into a new file without the others — every other change waiting in the
 * queue is kept, in its order — and puts the new file in place of the old
 * one. It runs at launch, before Firestore opens the file. Before leaving
 * anything out it checks that it is a token write, and any doubt leaves the
 * file as it was.
 */

/** a queue this long is a write loop, not someone's edits */
internal const val FLOOD_MIN_BATCHES = 100_000L
/** changes kept from a flooded queue: far more than anyone makes by hand */
private const val MAX_KEEP = 200_000
/** batches checked, evenly along the queue, before any is left out */
private const val SAMPLES = 4000
/** the fields registerPushToken writes */
private val TOKEN_FIELDS = setOf("platform", "device", "updatedAt")

private const val KEY_REPAIR_TEXT = "repair_text"
private const val KEY_REPAIR_AT = "repair_at"

/** the new file is built beside the old one, under a name Firestore never uses */
internal const val REPAIR_FILE = "car360-repair.db"

internal fun lastRepair(context: Context): Map<String, Any>? {
  val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
  val text = prefs.getString(KEY_REPAIR_TEXT, null) ?: return null
  return mapOf("at" to prefs.getLong(KEY_REPAIR_AT, 0).toDouble(), "text" to text)
}

private fun noteRepair(context: Context, text: String) {
  context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
    .putString(KEY_REPAIR_TEXT, text)
    .putLong(KEY_REPAIR_AT, System.currentTimeMillis())
    .apply()
}

// ---------------------------------------------------------------------------
// The repair itself works on this, so that it can be tried on a computer too.

/** Plain access to a SQLite file. Values are Long, Double, String, ByteArray or null. */
internal interface Sql {
  fun each(sql: String, vararg args: Any, row: (Array<Any?>) -> Unit)
  fun exec(sql: String)
  fun insert(table: String, columns: List<String>, values: Array<Any?>)
  fun <T> transaction(block: () -> T): T
}

internal fun Sql.rows(sql: String, vararg args: Any): List<Array<Any?>> {
  val out = ArrayList<Array<Any?>>()
  each(sql, *args) { out.add(it) }
  return out
}

internal fun Sql.one(sql: String, vararg args: Any): Array<Any?>? = rows(sql, *args).firstOrNull()

internal class RepairAbort(message: String) : Exception(message)

/** What stays of one account's flooded queue. */
internal class QueuePlan(
  val uid: String,
  val first: Long,
  val last: Long,
  /** document_mutations paths (Firestore's encoding) of the token documents… */
  val tokenPaths: List<String>,
  /** …and of every other document with a change waiting */
  val otherPaths: List<String>,
  /** every batch that changes another document, and each token document's newest */
  val keep: TreeSet<Long>,
)

private const val SEP = "\u0001\u0001"

/** Firestore's encoded path ("cars\u0001\u0001abc\u0001\u0001") as "cars/abc" */
internal fun readablePath(encoded: String) = encoded.split(SEP).filter { it.isNotEmpty() }.joinToString("/")

private fun isTokenDoc(path: String): Boolean {
  val s = path.split('/')
  return s.size == 4 && s[0] == "users" && s[2] == "fcmTokens"
}

/** document_overlays names a document by its collection's encoded path and its plain id */
private fun overlayKey(encoded: String): Pair<String, String> {
  val trimmed = encoded.removeSuffix(SEP)
  val cut = trimmed.lastIndexOf(SEP)
  if (cut < 0) throw RepairAbort("unexpected document path ${readablePath(encoded)}")
  val id = trimmed.substring(cut + SEP.length).replace("\u0001\u0010", "\u0000").replace("\u0001\u0011", "\u0001")
  return trimmed.substring(0, cut + SEP.length) to id
}

/** The accounts with rows in a table: one index seek each, however many rows. */
private fun uidsIn(sql: Sql, table: String): List<String> {
  val out = ArrayList<String>()
  var next = sql.one("SELECT uid FROM $table ORDER BY uid LIMIT 1")
  while (next != null) {
    val uid = next[0] as? String ?: throw RepairAbort("$table has a row without an account")
    out.add(uid)
    if (out.size > 50) throw RepairAbort("$table has more than 50 accounts")
    next = sql.one("SELECT uid FROM $table WHERE uid > ? ORDER BY uid LIMIT 1", uid)
  }
  return out
}

/** The documents with changes waiting for one account, the same way. */
private fun pathsOf(sql: Sql, uid: String): List<String> {
  val out = ArrayList<String>()
  var next = sql.one("SELECT path FROM document_mutations WHERE uid = ? ORDER BY path LIMIT 1", uid)
  while (next != null) {
    val path = next[0] as? String ?: throw RepairAbort("a change waiting for no document")
    out.add(path)
    if (out.size > 10_000) throw RepairAbort("changes waiting for more than 10000 documents")
    next = sql.one("SELECT path FROM document_mutations WHERE uid = ? AND path > ? ORDER BY path LIMIT 1", uid, path)
  }
  return out
}

private fun idOf(row: Array<Any?>?): Long? = (row?.get(0) as? Number)?.toLong()

/** The queues that are worth repairing, and what stays of each. Throws RepairAbort on any doubt. */
internal fun planQueueRepair(sql: Sql): List<QueuePlan> {
  val plans = ArrayList<QueuePlan>()
  for (uid in uidsIn(sql, "mutations")) {
    val first = idOf(sql.one("SELECT batch_id FROM mutations WHERE uid = ? ORDER BY batch_id LIMIT 1", uid)) ?: continue
    val last = idOf(sql.one("SELECT batch_id FROM mutations WHERE uid = ? ORDER BY batch_id DESC LIMIT 1", uid)) ?: continue
    if (last - first + 1 < FLOOD_MIN_BATCHES) continue
    plans.add(planFor(sql, uid, first, last))
  }
  return plans
}

private fun planFor(sql: Sql, uid: String, first: Long, last: Long): QueuePlan {
  val paths = pathsOf(sql, uid)
  val tokenPaths = paths.filter { isTokenDoc(readablePath(it)) }
  val otherPaths = paths.filter { !isTokenDoc(readablePath(it)) }
  if (tokenPaths.isEmpty()) throw RepairAbort("a long queue, but not of token writes")
  val listed = paths.map(::readablePath).toSet()
  val tokens = tokenPaths.map(::readablePath).toSet()

  // every batch that changes any other document stays, whatever else it holds
  val keep = TreeSet<Long>()
  for (path in otherPaths) {
    sql.each("SELECT batch_id FROM document_mutations WHERE uid = ? AND path = ?", uid, path) { row ->
      keep.add(idOf(row) ?: throw RepairAbort("a change without a batch"))
      if (keep.size > MAX_KEEP) throw RepairAbort("more than $MAX_KEEP batches change other documents")
    }
  }
  // of each token document, the newest write: the same fields, the latest values
  for (path in tokenPaths) {
    val newest = idOf(sql.one("SELECT batch_id FROM document_mutations WHERE uid = ? AND path = ? ORDER BY batch_id DESC LIMIT 1", uid, path))
      ?: throw RepairAbort("no write for ${readablePath(path)}")
    // Firestore's summary of the document's waiting changes ends at that write
    val (collection, id) = overlayKey(path)
    val summary = idOf(sql.one("SELECT largest_batch_id FROM document_overlays WHERE uid = ? AND collection_path = ? AND document_id = ?", uid, collection, id))
    if (summary != newest) throw RepairAbort("the token document's summary ends at #$summary, its newest write is #$newest")
    keep.add(newest)
  }

  // the batches kept are all there, readable, and change only the documents listed
  for (id in keep) {
    val row = sql.one("SELECT length(mutations), mutations FROM mutations WHERE uid = ? AND batch_id = ?", uid, id)
      ?: throw RepairAbort("batch #$id is listed but missing")
    val b = batch(id, idOf(row) ?: 0, row[1] as? ByteArray ?: throw RepairAbort("batch #$id is empty"))
    if (b.writes.isEmpty() || b.writes.any { it.path.isEmpty() }) throw RepairAbort("batch #$id can't be read")
    for (w in b.writes) if (w.path !in listed) throw RepairAbort("batch #$id changes ${w.path}, which is not listed")
  }

  // and every batch left out is a token write: checked evenly along the queue, both ends included
  var checked = 0
  for (k in 0..SAMPLES) {
    val at = first + (last - first) * k / SAMPLES
    val row = sql.one("SELECT batch_id, length(mutations), substr(mutations, 1, 4096) FROM mutations WHERE uid = ? AND batch_id >= ? ORDER BY batch_id LIMIT 1", uid, at)
      ?: continue
    val id = idOf(row)!!
    if (id in keep) continue
    val b = batch(id, (row[1] as Number).toLong(), row[2] as? ByteArray ?: ByteArray(0))
    val w = b.writes.singleOrNull()
    val isToken = w != null && w.kind == "patch" && w.path in tokens && w.transforms.isEmpty() &&
      w.mask != null && w.mask.isNotEmpty() && TOKEN_FIELDS.containsAll(w.mask)
    if (!isToken) throw RepairAbort("batch #$id is not a token write: ${b.text}")
    checked++
  }
  if (checked == 0) throw RepairAbort("found no token write to leave out")
  return QueuePlan(uid, first, last, tokenPaths, otherPaths, keep)
}

/**
 * Writes the whole offline copy into the empty database `out`, without the
 * batches the plans leave out: same tables, indexes and schema version, every
 * other row as it is. Returns the number of batches written for the planned
 * accounts.
 */
internal fun copyRepaired(src: Sql, out: Sql, plans: List<QueuePlan>): Long {
  val planned = plans.associateBy { it.uid }
  val version = idOf(src.one("PRAGMA user_version")) ?: throw RepairAbort("no schema version")
  val schema = src.rows("SELECT type, name, sql FROM sqlite_master WHERE sql IS NOT NULL ORDER BY rowid")
  var written = 0L
  out.transaction {
    val tables = ArrayList<String>()
    // tables first, then their indexes (and anything else), each in the order made
    for (row in schema.sortedBy { if (it[0] == "table") 0 else 1 }) {
      val type = row[0] as String
      val name = row[1] as String
      // Android's own table is made by Android; SQLite's own by SQLite
      if (name == "android_metadata" || name.startsWith("sqlite_")) continue
      out.exec(row[2] as String)
      if (type == "table") tables.add(name)
    }
    if (schema.any { it[1] == "sqlite_sequence" }) tables.add("sqlite_sequence")

    for (table in tables) {
      val columns = src.rows("PRAGMA table_info(\"$table\")").map { it[1] as String }
      val select = "SELECT ${columns.joinToString(", ") { "\"$it\"" }} FROM \"$table\""
      val copy = { where: String, args: Array<Any> ->
        src.each(select + where, *args) { out.insert(table, columns, it) }
      }
      when (table) {
        "mutations" -> for (uid in uidsIn(src, table)) {
          val plan = planned[uid]
          if (plan == null) {
            copy(" WHERE uid = ?", arrayOf(uid))
          } else {
            for (id in plan.keep) {
              val before = written
              src.each("$select WHERE uid = ? AND batch_id = ?", uid, id) {
                out.insert(table, columns, it)
                written++
              }
              if (written != before + 1) throw RepairAbort("batch #$id did not copy")
            }
          }
        }
        "document_mutations" -> for (uid in uidsIn(src, table)) {
          val plan = planned[uid]
          if (plan == null) {
            copy(" WHERE uid = ?", arrayOf(uid))
          } else {
            for (path in plan.otherPaths) copy(" WHERE uid = ? AND path = ?", arrayOf(uid, path))
            for (path in plan.tokenPaths) for (id in plan.keep) copy(" WHERE uid = ? AND path = ? AND batch_id = ?", arrayOf(uid, path, id))
          }
        }
        else -> copy("", arrayOf())
      }
    }
    out.exec("PRAGMA user_version = $version")
  }
  return written
}

/** The new file holds what it should: sound, the same schema version, every kept batch and every summary. */
internal fun checkRepaired(src: Sql, out: Sql, plans: List<QueuePlan>) {
  val integrity = out.one("PRAGMA integrity_check")?.get(0)
  if (integrity != "ok") throw RepairAbort("the new file is not sound: $integrity")
  if (idOf(out.one("PRAGMA user_version")) != idOf(src.one("PRAGMA user_version"))) throw RepairAbort("schema version differs")
  for (plan in plans) {
    val batches = idOf(out.one("SELECT count(*) FROM mutations WHERE uid = ?", plan.uid))
    if (batches != plan.keep.size.toLong()) throw RepairAbort("${plan.keep.size} batches kept but $batches written")
    val links = idOf(out.one("SELECT count(*) FROM document_mutations WHERE uid = ? AND batch_id NOT IN (SELECT batch_id FROM mutations WHERE uid = ?)", plan.uid, plan.uid))
    if (links != 0L) throw RepairAbort("$links changes point at batches that were left out")
  }
  for (table in listOf("document_overlays", "remote_documents", "targets", "target_documents", "mutation_queues")) {
    val a = idOf(src.one("SELECT count(*) FROM $table"))
    val b = idOf(out.one("SELECT count(*) FROM $table"))
    if (a != b) throw RepairAbort("$table has $a rows, the new file $b")
  }
}

// ---------------------------------------------------------------------------
// On the phone

internal class AndroidSql(private val db: SQLiteDatabase) : Sql {
  private val inserts = HashMap<String, SQLiteStatement>()

  override fun each(sql: String, vararg args: Any, row: (Array<Any?>) -> Unit) {
    // Android binds query arguments as text; SQLite compares them with the
    // columns' own types (batch_id = '5' finds batch 5, through the index)
    db.rawQuery(sql, args.map { it.toString() }.toTypedArray()).use { c ->
      while (c.moveToNext()) row(Array(c.columnCount) { i -> value(c, i) })
    }
  }

  private fun value(c: Cursor, i: Int): Any? = when (c.getType(i)) {
    Cursor.FIELD_TYPE_NULL -> null
    Cursor.FIELD_TYPE_INTEGER -> c.getLong(i)
    Cursor.FIELD_TYPE_FLOAT -> c.getDouble(i)
    Cursor.FIELD_TYPE_BLOB -> c.getBlob(i)
    else -> c.getString(i)
  }

  override fun exec(sql: String) = db.execSQL(sql)

  override fun insert(table: String, columns: List<String>, values: Array<Any?>) {
    val statement = inserts.getOrPut(table) {
      db.compileStatement("INSERT INTO \"$table\" (${columns.joinToString(", ") { "\"$it\"" }}) VALUES (${columns.joinToString(", ") { "?" }})")
    }
    statement.clearBindings()
    values.forEachIndexed { i, v ->
      when (v) {
        null -> statement.bindNull(i + 1)
        is Long -> statement.bindLong(i + 1, v)
        is Double -> statement.bindDouble(i + 1, v)
        is ByteArray -> statement.bindBlob(i + 1, v)
        else -> statement.bindString(i + 1, v.toString())
      }
    }
    statement.executeInsert()
  }

  override fun <T> transaction(block: () -> T): T {
    db.beginTransaction()
    try {
      val result = block()
      db.setTransactionSuccessful()
      return result
    } finally {
      db.endTransaction()
    }
  }

  fun close() {
    inserts.values.forEach { it.close() }
    inserts.clear()
  }
}

/** The repaired copy, ready to take the old file's place, and what was done. */
internal class Repaired(val file: File, val summary: String)

private fun companions(file: File) = listOf("-journal", "-wal", "-shm").map { File(file.path + it) }

internal fun dropRepairFile(dir: File) {
  val file = File(dir, REPAIR_FILE)
  (companions(file) + file).forEach { it.delete() }
}

/**
 * Builds the repaired copy beside `file` while `db` (the old one) is open and
 * nothing else is. null when the queue needs no repair or any check failed;
 * a failed check is noted for the storage screen and changes nothing.
 */
internal fun repairWriteQueue(context: Context, db: SQLiteDatabase, file: File): Repaired? {
  val dir = file.parentFile ?: return null
  dropRepairFile(dir)
  return try {
    val src = AndroidSql(db)
    val plans = planQueueRepair(src)
    if (plans.isEmpty()) return null
    val target = File(dir, REPAIR_FILE)
    val outDb = SQLiteDatabase.openDatabase(target.path, null, SQLiteDatabase.OPEN_READWRITE or SQLiteDatabase.CREATE_IF_NECESSARY)
    try {
      val out = AndroidSql(outDb)
      copyRepaired(src, out, plans)
      checkRepaired(src, out, plans)
      out.close()
    } finally {
      outDb.close()
    }
    val summary = plans.joinToString("\n") { p ->
      val dropped = p.last - p.first + 1 - p.keep.size
      "  ${short(p.uid)}: ≈${p.last - p.first + 1} batches → ${p.keep.size} kept " +
        "(changes to ${p.otherPaths.size} documents + the newest token write); " +
        "≈$dropped repeats of the token write left out"
    }
    Repaired(target, summary)
  } catch (e: Throwable) {
    dropRepairFile(dir)
    noteRepair(context, "write queue not repaired: ${e.message ?: e.javaClass.simpleName}")
    null
  }
}

/**
 * Puts the repaired copy in the old one's place, once the old one is closed.
 * One rename: whatever happens, the file is either all old or all new.
 */
internal fun swapIn(context: Context, file: File, repaired: Repaired, before: Long, after: () -> Long): Boolean {
  val dir = file.parentFile ?: return false
  // after a clean close the old file's journal holds nothing; a WAL with
  // something in it would mean a change not yet in the file — leave it all
  val wal = File(file.path + "-wal")
  val newWal = File(repaired.file.path + "-wal")
  if ((wal.exists() && wal.length() > 0) || (newWal.exists() && newWal.length() > 0)) {
    dropRepairFile(dir)
    noteRepair(context, "write queue not repaired: a journal was not empty")
    return false
  }
  companions(repaired.file).forEach { it.delete() }
  companions(file).forEach { it.delete() }
  if (!repaired.file.renameTo(file)) {
    dropRepairFile(dir)
    noteRepair(context, "write queue not repaired: the new file could not take the old one's place")
    return false
  }
  noteRepair(context, "write queue repaired: ${mb(before)} → ${mb(after())}\n${repaired.summary}")
  return true
}
