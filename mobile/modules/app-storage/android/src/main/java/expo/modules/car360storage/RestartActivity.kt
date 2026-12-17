package expo.modules.car360storage

import android.app.Activity
import android.app.ActivityManager
import android.content.Intent
import android.os.Bundle
import android.os.Process
import android.os.SystemClock
import java.io.File
import kotlin.concurrent.thread

/**
 * Restarts the app. It runs in its own process (":restart"), so it can stop
 * the app's main process, wait until it is really gone (Firestore's copy is
 * closed), and start the app again — whose launch then compacts the copy.
 */
class RestartActivity : Activity() {
  companion object {
    const val EXTRA_PID = "pid"
  }

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    val pid = intent.getIntExtra(EXTRA_PID, -1)

    thread(name = "car360-restart") {
      // the new launch must not find the old one still holding the copy
      stop(pid)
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
