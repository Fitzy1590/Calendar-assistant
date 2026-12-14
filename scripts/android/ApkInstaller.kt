package __PACKAGE__

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.webkit.JavascriptInterface
import android.webkit.WebView
import androidx.core.content.FileProvider
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import kotlin.concurrent.thread

/**
 * In-app update for Android (exposed to the page as `CAApkInstaller`, see src/lib/updates.ts).
 * Downloads the APK from this project's GitHub release into the app cache, checks GitHub's SHA-256 and that the file
 * is this app, then hands it to Android's installer. Android's own "Install" confirmation cannot be skipped, and it
 * refuses a file signed with a different key than the installed app.
 * Copied into the generated Android project by scripts/android-installer.mjs.
 */
class ApkInstaller(private val activity: Activity, private val web: WebView) {
    private val prefix = "https://github.com/Fitzy1590/Calendar-assistant/releases/download/"
    @Volatile private var busy = false

    private fun emit(kind: String, vararg extra: Pair<String, Any>) {
        val o = JSONObject().put("kind", kind)
        for ((k, v) in extra) o.put(k, v)
        web.post { web.evaluateJavascript("window.dispatchEvent(new CustomEvent('ca-apk',{detail:$o}))", null) }
    }

    private fun urlOk(u: String) =
        u.startsWith(prefix) && u.endsWith(".apk") && !u.contains("..") && !u.contains('?') && !u.contains('#') &&
            u.substringAfterLast('/').all { it.isLetterOrDigit() || it == '.' || it == '-' || it == '_' }

    @JavascriptInterface
    fun install(url: String, sha256: String) {
        if (busy) return
        val want = sha256.removePrefix("sha256:").lowercase()
        if (!urlOk(url) || !Regex("[0-9a-f]{64}").matches(want)) {
            emit("error", "message" to "That download isn't from the Calendar Assistant releases, so it was not installed.")
            return
        }
        if (Build.VERSION.SDK_INT >= 26 && !activity.packageManager.canRequestPackageInstalls()) {
            // one-time: the user allows this app to install apps, then presses the button again
            activity.startActivity(
                Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${activity.packageName}"))
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
            )
            emit("permission")
            return
        }
        busy = true
        thread {
            try {
                val file = download(url, want)
                val info = activity.packageManager.getPackageArchiveInfo(file.path, 0)
                if (info?.packageName != activity.packageName) {
                    file.delete()
                    throw IllegalStateException("That file isn't Calendar Assistant, so it was not installed.")
                }
                val uri = FileProvider.getUriForFile(activity, "${activity.packageName}.fileprovider", file)
                val intent = Intent(Intent.ACTION_VIEW)
                    .setDataAndType(uri, "application/vnd.android.package-archive")
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
                activity.runOnUiThread { activity.startActivity(intent) }
                emit("installing")
            } catch (e: Exception) {
                emit("error", "message" to (e.message ?: "The update failed."))
            } finally {
                busy = false
            }
        }
    }

    private fun download(url: String, want: String): File {
        val dir = File(activity.cacheDir, "updates").apply { mkdirs() }
        dir.listFiles()?.forEach { it.delete() }
        val file = File(dir, "update.apk")
        val conn = URL(url).openConnection() as HttpURLConnection
        conn.connectTimeout = 20000
        conn.readTimeout = 30000
        conn.setRequestProperty("User-Agent", "CalendarAssistant-updater")
        try {
            if (conn.responseCode !in 200..299) throw IllegalStateException("GitHub answered ${conn.responseCode} for the download.")
            val total = conn.contentLengthLong
            val md = MessageDigest.getInstance("SHA-256")
            var received = 0L
            var last = 0L
            conn.inputStream.use { input ->
                file.outputStream().use { out ->
                    val buf = ByteArray(64 * 1024)
                    while (true) {
                        val n = input.read(buf)
                        if (n < 0) break
                        out.write(buf, 0, n)
                        md.update(buf, 0, n)
                        received += n
                        if (received - last >= 256 * 1024) {
                            last = received
                            emit("progress", "received" to received, "total" to total)
                        }
                    }
                }
            }
            val got = md.digest().joinToString("") { "%02x".format(it) }
            if (got != want) {
                file.delete()
                throw IllegalStateException("The download didn't match GitHub's checksum, so it was not installed.")
            }
            return file
        } finally {
            conn.disconnect()
        }
    }
}
