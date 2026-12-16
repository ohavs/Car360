package expo.modules.car360storage

import android.app.Activity
import android.app.ActivityManager
import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.os.Process
import android.os.SystemClock
import java.io.File
import kotlin.concurrent.thread

/**
 * Restarts the app, optionally rebuilding Firestore's offline copy on the way.
 *
 * It runs in its own process (":restart"), so it can stop the app's main
 * process, and only once that is really gone (nothing holds the database
 * open) delete the copy, then start the app again. Firestore creates an empty
 * copy on the next launch and fills it from the cloud.
 */
class RestartActivity : Activity() {
  companion object {
    const val EXTRA_PID = "pid"
    const val EXTRA_CLEAR_OFFLINE_COPY = "clearOfflineCopy"
  }

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    val pid = intent.getIntExtra(EXTRA_PID, -1)
    val clear = intent.getBooleanExtra(EXTRA_CLEAR_OFFLINE_COPY, false)

    thread(name = "car360-restart") {
      // never touch the copy while the app might still be writing to it
      if (stop(pid) && clear) {
        var freed = 0L
        for (file in offlineCopyFiles(this)) {
          val size = file.length()
          if (file.delete()) freed += size
        }
        getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putLong(KEY_FREED, freed).commit()
      }
      runOnUiThread {
        packageManager.getLaunchIntentForPackage(packageName)?.component?.let {
          startActivity(Intent.makeRestartActivityTask(it))
        }
        finish()
        Runtime.getRuntime().exit(0)
      }
    }
  }

  /** Stops the main process and waits until it is gone; false if it would not go. */
  private fun stop(pid: Int): Boolean {
    if (pid <= 0 || pid == Process.myPid()) return false
    Process.killProcess(pid)
    val manager = getSystemService(ActivityManager::class.java)
    val deadline = SystemClock.uptimeMillis() + 5_000
    while (File("/proc/$pid").exists() || manager.runningAppProcesses.orEmpty().any { it.pid == pid }) {
      if (SystemClock.uptimeMillis() > deadline) return false
      SystemClock.sleep(50)
    }
    return true
  }
}
