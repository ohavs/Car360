package expo.modules.car360storage

import android.content.Context
import android.database.Cursor
import android.database.sqlite.SQLiteDatabase
import android.os.CancellationSignal
import android.os.SystemClock
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.Timer
import kotlin.concurrent.schedule

/** below this the copy is healthy and not worth a look */
internal const val ANATOMY_MIN_BYTES = 256L * 1024 * 1024
/** at most this long behind the splash, all queries together… */
private const val BUDGET_MS = 8_000L
/** …and each one */
private const val QUERY_MS = 2_000L
/** how many of the newest waiting writes are grouped by what they change */
private const val RECENT = 2000
/** points along the queue, oldest to newest, to see what it grew from and when */
private const val TIMELINE = 16
/** launches remembered, to see whether the head of the queue ever moves */
private const val HISTORY = 12

private const val KEY_TEXT = "anatomy2_text"
private const val KEY_AT = "anatomy2_at"
private const val KEY_HISTORY = "anatomy2_history"

/** Every launch with a big copy: it reads through indexes and takes well under a second. */
@Suppress("UNUSED_PARAMETER")
internal fun anatomyDue(context: Context) = true

internal fun forgetAnatomy(context: Context) {
  context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().remove(KEY_TEXT).remove(KEY_AT).apply()
}

internal fun lastAnatomy(context: Context): Map<String, Any>? {
  val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
  val text = prefs.getString(KEY_TEXT, null) ?: return null
  val history = prefs.getString(KEY_HISTORY, null).orEmpty()
  return mapOf("at" to prefs.getLong(KEY_AT, 0).toDouble(), "text" to "$text\n$history".trimEnd())
}

/**
 * Runs a query that SQLite abandons when its time is up (a table of millions
 * of rows could otherwise keep the splash up for a minute). null = too slow.
 */
private fun <T> timed(db: SQLiteDatabase, sql: String, args: Array<String>?, ms: Long, read: (Cursor) -> T): T? {
  if (ms <= 0) return null
  val signal = CancellationSignal()
  val timer = Timer(true)
  timer.schedule(ms) { signal.cancel() }
  return try {
    db.rawQuery(sql, args, signal).use(read)
  } catch (e: android.os.OperationCanceledException) {
    null
  } finally {
    timer.cancel()
  }
}

internal fun mb(bytes: Long) = when {
  bytes >= 1024 * 1024 -> String.format(Locale.US, "%.1fMB", bytes / 1048576.0)
  bytes >= 1024 -> "${bytes / 1024}KB"
  else -> "${bytes}B"
}

private fun time(ms: Long) = if (ms > 0) SimpleDateFormat("yyyy-MM-dd HH:mm:ss", Locale.US).format(Date(ms)) else "?"

private fun span(ms: Long): String = when {
  ms < 0 -> "?"
  ms < 120_000 -> "${ms / 1000}s"
  ms < 2 * 3_600_000 -> "${ms / 60_000}min"
  ms < 2 * 86_400_000 -> "${ms / 3_600_000}h"
  else -> "${ms / 86_400_000}d"
}

internal fun short(uid: String) = if (uid.length > 6) uid.take(6) + "…" else uid

// ---------------------------------------------------------------------------
// A minimal protobuf reader, just enough to say what a queued write changes.
// The formats are Firestore's own: firestore.client.WriteBatch holding
// google.firestore.v1.Write. A blob read only in part is read up to the cut.

internal class Pb(private val b: ByteArray, private var pos: Int, private val end: Int) {
  constructor(b: ByteArray) : this(b, 0, b.size)

  fun more() = pos < end

  fun varint(): Long {
    var result = 0L
    var shift = 0
    while (pos < end && shift < 64) {
      val x = b[pos++].toInt()
      result = result or ((x and 0x7f).toLong() shl shift)
      if (x and 0x80 == 0) return result
      shift += 7
    }
    throw IllegalStateException("cut")
  }

  /** field number to wire type */
  fun tag(): Pair<Int, Int> {
    val t = varint()
    return (t ushr 3).toInt() to (t and 7).toInt()
  }

  /** the next length-delimited field's length, clamped to what is there */
  private fun length(): Int {
    val n = varint()
    if (n < 0) throw IllegalStateException("bad length")
    return minOf(n, (end - pos).toLong()).toInt()
  }

  fun sub(): Pb {
    val n = length()
    return Pb(b, pos, pos + n).also { pos += n }
  }

  fun size(): Int {
    val n = length()
    pos += n
    return n
  }

  fun string(): String {
    val n = length()
    return String(b, pos, n, Charsets.UTF_8).also { pos += n }
  }

  fun fixed64(): Long {
    if (pos + 8 > end) throw IllegalStateException("cut")
    var r = 0L
    for (i in 7 downTo 0) r = (r shl 8) or (b[pos + i].toLong() and 0xff)
    pos += 8
    return r
  }

  fun skip(wire: Int) {
    when (wire) {
      0 -> varint()
      1 -> pos = minOf(pos + 8, end)
      2 -> size()
      5 -> pos = minOf(pos + 4, end)
      else -> throw IllegalStateException("wire $wire")
    }
  }

  /** how many fields a message holds (an array's values, a map's entries) */
  fun count(): Int {
    var n = 0
    while (more()) {
      skip(tag().second)
      n++
    }
    return n
  }
}

/** google.firestore.v1.Value, in a few characters */
private fun value(p: Pb): String {
  var out = "?"
  runCatching {
    while (p.more()) {
      val (f, w) = p.tag()
      out = when {
        f == 1 && w == 0 -> (p.varint() != 0L).toString()
        f == 2 && w == 0 -> p.varint().toString()
        f == 3 && w == 1 -> String.format(Locale.US, "%.6g", Double.fromBits(p.fixed64()))
        f == 11 -> "null".also { p.skip(w) }
        f == 10 && w == 2 -> "time".also { p.skip(w) }
        f == 17 && w == 2 -> {
          val s = p.string()
          when {
            s.startsWith("data:") -> "data:…(${mb(s.length.toLong())})"
            s.length > 28 -> "\"${s.take(24)}…\"(${s.length})"
            else -> "\"$s\""
          }
        }
        f == 9 && w == 2 -> "[${p.sub().count()}]"
        f == 6 && w == 2 -> "{${p.sub().count()}}"
        f == 18 && w == 2 -> "bytes(${p.size()})"
        f == 5 && w == 2 -> "ref".also { p.skip(w) }
        f == 8 && w == 2 -> "geo".also { p.skip(w) }
        else -> "?".also { p.skip(w) }
      }
    }
  }
  return out
}

internal class Write(
  val kind: String,
  val path: String,
  /** the fields it carries, with their values */
  val fields: List<Pair<String, String>>,
  val mask: List<String>?,
  val transforms: List<String>,
  val precondition: String,
) {
  /** what it changes, without the values: the same for every repeat of one write */
  val shape: String
    get() = buildString {
      append(kind).append(' ').append(path)
      val names = mask ?: fields.map { it.first }
      if (names.isNotEmpty()) append(" {").append(names.sorted().joinToString(",")).append('}')
      if (transforms.isNotEmpty()) append(" +").append(transforms.joinToString(","))
    }

  /** the same with the values, kept short */
  val text: String
    get() = buildString {
      append(kind).append(' ').append(path)
      val shown = mask?.map { m -> m to (fields.firstOrNull { it.first == m.substringBefore('.') }?.second ?: "—") } ?: fields
      if (shown.isNotEmpty()) {
        append(' ')
        append(shown.take(10).joinToString(" ") { "${it.first}=${it.second}" })
        if (shown.size > 10) append(" …+${shown.size - 10}")
      }
      if (transforms.isNotEmpty()) append(" +").append(transforms.joinToString(","))
      if (precondition.isNotEmpty()) append(" [").append(precondition).append(']')
    }.let { if (it.length > 400) it.take(400) + "…" else it }
}

private fun docPath(name: String) = name.substringAfter("/documents/", name)

/** google.firestore.v1.Write */
internal fun write(p: Pb): Write {
  var kind = "?"
  var path = ""
  val fields = ArrayList<Pair<String, String>>()
  var mask: MutableList<String>? = null
  val transforms = ArrayList<String>()
  var precondition = ""
  runCatching {
    while (p.more()) {
      val (f, w) = p.tag()
      when {
        f == 1 && w == 2 -> { // update: a Document
          kind = "set"
          val d = p.sub()
          while (d.more()) {
            val (df, dw) = d.tag()
            when {
              df == 1 && dw == 2 -> path = docPath(d.string())
              df == 2 && dw == 2 -> { // one entry of the fields map
                val e = d.sub()
                var key = ""
                var v = "?"
                while (e.more()) {
                  val (ef, ew) = e.tag()
                  when {
                    ef == 1 && ew == 2 -> key = e.string()
                    ef == 2 && ew == 2 -> v = value(e.sub())
                    else -> e.skip(ew)
                  }
                }
                fields.add(key to v)
              }
              else -> d.skip(dw)
            }
          }
        }
        f == 2 && w == 2 -> {
          kind = "delete"
          path = docPath(p.string())
        }
        f == 5 && w == 2 -> {
          kind = "verify"
          path = docPath(p.string())
        }
        f == 6 && w == 2 -> { // a DocumentTransform
          kind = "transform"
          val t = p.sub()
          while (t.more()) {
            val (tf, tw) = t.tag()
            if (tf == 1 && tw == 2) path = docPath(t.string()) else t.skip(tw)
          }
        }
        f == 3 && w == 2 -> { // update_mask
          val m = p.sub()
          val list = mask ?: ArrayList<String>().also { mask = it }
          while (m.more()) {
            val (mf, mw) = m.tag()
            if (mf == 1 && mw == 2) list.add(m.string()) else m.skip(mw)
          }
        }
        f == 4 && w == 2 -> { // current_document
          val c = p.sub()
          while (c.more()) {
            val (cf, cw) = c.tag()
            precondition = when {
              cf == 1 && cw == 0 -> if (c.varint() != 0L) "exists" else "missing"
              cf == 2 -> "updated-at".also { c.skip(cw) }
              else -> precondition.also { c.skip(cw) }
            }
          }
        }
        f == 7 && w == 2 -> { // update_transforms
          val t = p.sub()
          while (t.more()) {
            val (tf, tw) = t.tag()
            if (tf == 1 && tw == 2) transforms.add(t.string()) else t.skip(tw)
          }
        }
        else -> p.skip(w)
      }
    }
  }
  if (kind == "set" && mask != null) kind = "patch"
  return Write(kind, path, fields, mask, transforms, precondition)
}

internal class Batch(val id: Long, val bytes: Long, val time: Long, val writes: List<Write>, val baseWrites: Int) {
  val shape: String
    get() = writes.joinToString(" + ") { it.shape }.ifEmpty { "?" }

  val text: String
    get() = buildString {
      append("#$id ${time(time)} ${mb(bytes)}")
      if (baseWrites > 0) append(" (base $baseWrites)")
      append(": ")
      append(writes.take(3).joinToString(" + ") { it.text }.ifEmpty { "?" })
      if (writes.size > 3) append(" … (${writes.size} writes)")
    }
}

/** firestore.client.WriteBatch */
internal fun batch(id: Long, bytes: Long, blob: ByteArray): Batch {
  val p = Pb(blob)
  var seconds = 0L
  var nanos = 0L
  val writes = ArrayList<Write>()
  var base = 0
  runCatching {
    while (p.more()) {
      val (f, w) = p.tag()
      when {
        f == 2 && w == 2 -> writes.add(write(p.sub()))
        f == 3 && w == 2 -> { // local_write_time
          val t = p.sub()
          while (t.more()) {
            val (tf, tw) = t.tag()
            when {
              tf == 1 && tw == 0 -> seconds = t.varint()
              tf == 2 && tw == 0 -> nanos = t.varint()
              else -> t.skip(tw)
            }
          }
        }
        f == 4 && w == 2 -> {
          p.skip(w)
          base++
        }
        else -> p.skip(w)
      }
    }
  }
  return Batch(id, bytes, seconds * 1000 + nanos / 1_000_000, writes, base)
}

private const val BATCH_COLUMNS = "batch_id, length(mutations), substr(mutations, 1, 16384)"
private fun readBatch(c: Cursor) = batch(c.getLong(0), c.getLong(1), c.getBlob(2) ?: ByteArray(0))

private fun batches(db: SQLiteDatabase, sql: String, args: Array<String>, ms: Long): List<Batch>? =
  runCatching {
    timed(db, sql, args, ms) { c ->
      val list = ArrayList<Batch>()
      while (c.moveToNext()) list.add(readBatch(c))
      list
    }
  }.getOrNull()

// ---------------------------------------------------------------------------

/**
 * What fills Firestore's offline copy — above all its queue of changes made on
 * this phone that the server has not confirmed: how long it is, since when,
 * how fast it grows, and what the writes in it change. Taken at launch, while
 * nothing else has the file open, through the tables' own indexes (counting a
 * queue of millions takes minutes), and kept for the storage screen. Each
 * launch also notes where the queue starts and ends, so the next reports show
 * whether the server confirms anything at all. Reads only; changes nothing.
 */
internal fun takeAnatomy(context: Context, db: SQLiteDatabase) {
  val deadline = SystemClock.uptimeMillis() + BUDGET_MS
  val left = { minOf(QUERY_MS, deadline - SystemClock.uptimeMillis()) }
  val out = StringBuilder()
  val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
  val history = prefs.getString(KEY_HISTORY, null).orEmpty().lines().filter { it.startsWith("  ") }.toMutableList()

  // the small tables, whole
  out.append("tables:\n")
  for ((table, blob) in listOf(
    "remote_documents" to "contents",
    "document_overlays" to "overlay_mutation",
    "targets" to "target_proto",
    "target_documents" to null,
    "collection_parents" to null,
  )) {
    runCatching {
      val sql = "SELECT count(*), ${if (blob != null) "total(length($blob))" else "0"} FROM $table"
      val line = timed(db, sql, null, left()) { c ->
        c.moveToFirst()
        "${c.getLong(0)} rows · ${mb(c.getLong(1))}"
      }
      out.append("  $table  ${line ?: "too big to count in time"}\n")
    }
  }

  // one queue per account that ever wrote on this phone
  val queues = ArrayList<Pair<String, Long>>()
  runCatching {
    timed(db, "SELECT uid, length(last_stream_token) FROM mutation_queues", null, left()) { c ->
      while (c.moveToNext()) queues.add(c.getString(0) to (if (c.isNull(1)) 0L else c.getLong(1)))
    }
  }
  if (queues.isEmpty()) out.append("no write queue\n")

  for ((uid, token) in queues) {
    val args = arrayOf(uid)
    out.append("write queue of ${short(uid)} (stream token ${token}B):\n")
    val oldest = batches(db, "SELECT $BATCH_COLUMNS FROM mutations WHERE uid = ? ORDER BY batch_id ASC LIMIT 3", args, left())
    val newest = batches(db, "SELECT $BATCH_COLUMNS FROM mutations WHERE uid = ? ORDER BY batch_id DESC LIMIT 12", args, left())
    if (oldest.isNullOrEmpty() || newest.isNullOrEmpty()) {
      out.append(if (oldest == null || newest == null) "  too slow to read\n" else "  empty\n")
      continue
    }
    val first = oldest.first()
    val last = newest.first()
    // batches leave the queue only from its head, so the ids in between are all there
    val ids = last.id - first.id + 1
    val days = (last.time - first.time) / 86_400_000.0
    out.append("  ≈$ids batches, #${first.id}…#${last.id}\n")
    out.append("  written ${time(first.time)} … ${time(last.time)} (${span(last.time - first.time)})")
    if (days > 0.01) out.append(", ≈${(ids / days).toLong()} a day")
    out.append('\n')
    history.add("  ${time(System.currentTimeMillis())}  ${short(uid)}  head #${first.id}  tail #${last.id}")

    out.append("  oldest:\n")
    for (b in oldest) out.append("    ${b.text}\n")
    out.append("  newest:\n")
    for (b in newest) out.append("    ${b.text}\n")

    // along the queue: what was being written, and when
    out.append("  along the queue:\n")
    for (k in 1 until TIMELINE) {
      val at = first.id + (last.id - first.id) * k / TIMELINE
      val b = batches(db, "SELECT $BATCH_COLUMNS FROM mutations WHERE uid = ? AND batch_id >= ? ORDER BY batch_id LIMIT 1", arrayOf(uid, at.toString()), left())
        ?.firstOrNull() ?: continue
      out.append("    ${b.text}\n")
    }

    // the newest writes, grouped by what they change
    val groups = HashMap<String, LongArray>() // count, bytes, newest time
    var seen = 0
    var since = Long.MAX_VALUE
    var until = 0L
    runCatching {
      timed(db, "SELECT $BATCH_COLUMNS FROM mutations WHERE uid = ? ORDER BY batch_id DESC LIMIT $RECENT", args, left()) { c ->
        while (c.moveToNext()) {
          val b = readBatch(c)
          seen++
          if (b.time > 0) {
            since = minOf(since, b.time)
            until = maxOf(until, b.time)
          }
          val g = groups.getOrPut(b.shape) { LongArray(3) }
          g[0]++
          g[1] += b.bytes
          g[2] = maxOf(g[2], b.time)
        }
      }
    }
    if (seen > 0) {
      out.append("  newest $seen by what they change (${time(since)} … ${time(until)}):\n")
      for ((shape, g) in groups.entries.sortedByDescending { it.value[0] }.take(12)) {
        out.append("    ${g[0]}× $shape · ${mb(g[1])} · last ${time(g[2])}\n")
      }
    }

    // all the waiting changes summed up, document by document
    runCatching {
      timed(db, "SELECT largest_batch_id, length(overlay_mutation), substr(overlay_mutation, 1, 16384) FROM document_overlays WHERE uid = ? LIMIT 40", args, left()) { c ->
        if (c.count > 0) out.append("  documents with waiting changes:\n")
        while (c.moveToNext()) {
          val w = write(Pb(c.getBlob(2) ?: ByteArray(0)))
          out.append("    up to #${c.getLong(0)} ${mb(c.getLong(1))}: ${w.text}\n")
        }
      }
    }
  }

  if (SystemClock.uptimeMillis() > deadline) out.append("(stopped at the time limit)\n")
  prefs.edit()
    .putString(KEY_TEXT, out.toString().trimEnd())
    .putLong(KEY_AT, System.currentTimeMillis())
    .putString(KEY_HISTORY, (listOf("launches:") + history.takeLast(HISTORY)).joinToString("\n"))
    .apply()
}

/**
 * Firestore's own warnings in this run of the app — chiefly why its write
 * stream keeps closing ("Stream closed with status: …"). An app may read its
 * own lines of the system log without any permission. Repeats are folded.
 */
internal fun firestoreLog(): List<String> = runCatching {
  val process = ProcessBuilder("logcat", "-d", "-v", "time", "--pid=${android.os.Process.myPid()}", "Firestore:V", "*:S")
    .redirectErrorStream(true)
    .start()
  val lines = ArrayList<String>()
  val reader = Thread {
    runCatching {
      process.inputStream.bufferedReader().forEachLine { line ->
        synchronized(lines) {
          lines.add(line)
          if (lines.size > 2000) lines.subList(0, 1000).clear()
        }
      }
    }
  }
  reader.isDaemon = true
  reader.start()
  reader.join(4000)
  process.destroy()
  // "12-17 06:31:10.744 W/Firestore( 1234): (25.1.1) [WriteStream]: (8f3a) Stream closed …"
  val folded = LinkedHashMap<String, Pair<String, Int>>()
  synchronized(lines) {
    for (line in lines) {
      if (!line.contains("Firestore")) continue
      val stamp = line.take(18)
      val body = line.substringAfter("): ", line).replace(Regex("\\([0-9a-f]{1,8}\\) "), "")
      val key = body.take(300)
      val prev = folded.remove(key)
      folded[key] = stamp to ((prev?.second ?: 0) + 1)
    }
  }
  folded.entries.toList().takeLast(25).map { (body, v) ->
    val (stamp, count) = v
    "$stamp ${if (count > 1) "${count}× " else ""}$body"
  }
}.getOrDefault(emptyList())
