package expo.modules.car360files

import android.annotation.TargetApi
import android.content.ActivityNotFoundException
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * "Download" for files the app makes (the vehicle report PDF): the file goes
 * into the phone's Downloads folder through MediaStore, so no storage
 * permission is needed and it shows up in Files / My Files right away.
 */
class FileExportModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("CarFiles")

    AsyncFunction("saveToDownloads") { uri: String, name: String, mime: String ->
      // before Android 10 this needs the storage permission, which Car360 doesn't ask for
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
        throw CodedException("ERR_UNSUPPORTED", "Saving to Downloads needs Android 10 or later", null)
      }
      saveQ(uri, name, mime)
    }

    AsyncFunction("open") { uri: String, mime: String ->
      val intent = Intent(Intent.ACTION_VIEW)
        .setDataAndType(Uri.parse(uri), mime)
        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
      try {
        (appContext.currentActivity ?: context).startActivity(intent)
      } catch (e: ActivityNotFoundException) {
        throw CodedException("ERR_NO_VIEWER", "No app can open this file", e)
      }
    }
  }

  @TargetApi(Build.VERSION_CODES.Q)
  private fun saveQ(uri: String, name: String, mime: String): String {
    val resolver = context.contentResolver
    val values = ContentValues().apply {
      put(MediaStore.MediaColumns.DISPLAY_NAME, name)
      put(MediaStore.MediaColumns.MIME_TYPE, mime)
      put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS)
      // hidden from other apps until it's fully written
      put(MediaStore.MediaColumns.IS_PENDING, 1)
    }
    val target = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
      ?: throw CodedException("ERR_SAVE", "Could not create the file in Downloads", null)
    try {
      val input = resolver.openInputStream(Uri.parse(uri))
        ?: throw CodedException("ERR_READ", "Could not read the file", null)
      input.use { src ->
        val output = resolver.openOutputStream(target)
          ?: throw CodedException("ERR_SAVE", "Could not write the file", null)
        output.use { dst -> src.copyTo(dst) }
      }
      val done = ContentValues().apply { put(MediaStore.MediaColumns.IS_PENDING, 0) }
      resolver.update(target, done, null, null)
    } catch (e: Exception) {
      resolver.delete(target, null, null)
      throw if (e is CodedException) e else CodedException("ERR_SAVE", e.message ?: "Could not save the file", e)
    }
    return target.toString()
  }
}
