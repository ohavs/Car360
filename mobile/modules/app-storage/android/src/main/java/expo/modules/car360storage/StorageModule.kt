package expo.modules.car360storage

import android.app.usage.StorageStatsManager
import android.content.Context
import android.content.Intent
import android.os.Process
import android.os.storage.StorageManager
import android.system.Os
import android.system.OsConstants
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.util.PriorityQueue

/** folders below this are summed into their parent but not listed */
private const val MIN_LISTED_BYTES = 256L * 1024
/** how deep the report names folders ("files/pending-uploads" is depth 2) */
private const val MAX_LISTED_DEPTH = 3
private const val LARGEST_FILES = 12

internal const val PREFS = "car360_storage"

/**
 * Where the app's space on the phone goes. Android's own screen only says
 * "Data: 5GB"; this walks every folder the app owns and says which one.
 *
 * Sizes are what the files take on disk (allocated blocks), the same measure
 * the Settings screen uses, so the two can be compared.
 */
class StorageModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("CarStorage")

    AsyncFunction("report") {
      buildReport(context)
    }

    /** First thing at launch, before Firestore opens its copy: see compactOfflineCopy. */
    AsyncFunction("compactOfflineCopy") {
      compactOfflineCopy(context)
    }

    /**
     * "Compact now": Firestore holds the copy open as long as the app runs, so
     * the app restarts (a separate process stops it and starts it again) and
     * the launch compacts it before anything opens it.
     */
    Function("restartAndCompact") {
      val activity = appContext.currentActivity
        ?: throw CodedException("ERR_NO_ACTIVITY", "The app is not in the foreground", null)
      context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putBoolean(KEY_COMPACT_ON_START, true).commit()
      activity.startActivity(
        Intent(activity, RestartActivity::class.java).putExtra(RestartActivity.EXTRA_PID, Process.myPid()),
      )
    }
  }
}

private class Stat(val bytes: Long, val dir: Boolean)

/** null for links: `lib` points into the installed APK, which is "App", not data */
private fun stat(f: File): Stat? {
  val st = try {
    Os.lstat(f.path)
  } catch (e: Exception) {
    return null
  }
  if (OsConstants.S_ISLNK(st.st_mode)) return null
  return Stat(st.st_blocks * 512, OsConstants.S_ISDIR(st.st_mode))
}

private class Walk {
  val folders = mutableListOf<Map<String, Any>>()
  val largest = PriorityQueue(compareBy<Pair<String, Long>> { it.second })

  fun file(path: String, bytes: Long) {
    largest.add(path to bytes)
    if (largest.size > LARGEST_FILES) largest.poll()
  }

  fun list(path: String, bytes: Long, files: Long, dir: Boolean, depth: Int) {
    if (depth == 1 || (depth <= MAX_LISTED_DEPTH && bytes >= MIN_LISTED_BYTES)) {
      folders.add(mapOf("path" to path, "bytes" to bytes.toDouble(), "files" to files.toDouble(), "dir" to dir, "depth" to depth))
    }
  }
}

/** Sums a folder; returns [bytes, files]. */
private fun walk(dir: File, path: String, depth: Int, w: Walk): LongArray {
  var bytes = 0L
  var files = 0L
  for (child in dir.listFiles() ?: return longArrayOf(0, 0)) {
    val st = stat(child) ?: continue
    val childPath = "$path/${child.name}".trimStart('/')
    if (st.dir) {
      val sub = walk(child, childPath, depth + 1, w)
      val total = sub[0] + st.bytes
      w.list(childPath, total, sub[1], true, depth + 1)
      bytes += total
      files += sub[1]
    } else {
      w.file(childPath, st.bytes)
      w.list(childPath, st.bytes, 1, false, depth + 1)
      bytes += st.bytes
      files++
    }
  }
  return longArrayOf(bytes, files)
}

private fun buildReport(context: Context): Map<String, Any?> {
  val w = Walk()
  var scanned = 0L

  // the app's own folder, then the places Android also counts as its data
  scanned += walk(context.dataDir, "", 0, w)[0]
  val extra = listOfNotNull(
    "de" to context.createDeviceProtectedStorageContext().dataDir,
    context.getExternalFilesDir(null)?.parentFile?.let { "sd" to it },
    context.externalMediaDirs.firstOrNull()?.let { "media" to it },
    context.obbDir?.let { "obb" to it },
  )
  for ((name, root) in extra) {
    if (!root.exists()) continue
    val r = walk(root, name, 1, w)
    w.list(name, r[0], r[1], true, 1)
    scanned += r[0]
  }

  // what Android's Settings screen shows, to compare with the walk
  val system = runCatching {
    val manager = context.getSystemService(StorageStatsManager::class.java)
    val stats = manager.queryStatsForPackage(StorageManager.UUID_DEFAULT, context.packageName, Process.myUserHandle())
    mapOf(
      "app" to stats.appBytes.toDouble(),
      "data" to (stats.dataBytes - stats.cacheBytes).toDouble(),
      "cache" to stats.cacheBytes.toDouble(),
    )
  }.getOrNull()

  return mapOf(
    "system" to system,
    "scanned" to scanned.toDouble(),
    "offlineCopy" to offlineCopyFiles(context).sumOf { stat(it)?.bytes ?: 0L }.toDouble(),
    "offlineCopyLive" to offlineCopyHeader(context)?.liveBytes?.toDouble(),
    "lastCompaction" to lastCompaction(context),
    "anatomy" to lastAnatomy(context),
    "repair" to lastRepair(context),
    "firestoreLog" to firestoreLog(),
    "folders" to w.folders.sortedByDescending { it["bytes"] as Double },
    "largest" to w.largest.sortedByDescending { it.second }.map { mapOf("path" to it.first, "bytes" to it.second.toDouble()) },
  )
}
