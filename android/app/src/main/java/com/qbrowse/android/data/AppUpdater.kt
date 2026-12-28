package com.qbrowse.android.data

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.content.FileProvider
import com.qbrowse.android.BuildConfig
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.isActive
import kotlinx.coroutines.withContext
import okhttp3.Call
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.security.MessageDigest
import java.util.concurrent.TimeUnit

enum class UpdateChannel(val label: String) {
    STABLE("Stable"),
    BETA("Beta"),
}

data class ReleaseAsset(
    val name: String,
    val downloadUrl: String,
    val sizeBytes: Long,
)

data class AppUpdateInfo(
    val versionName: String,
    val tagName: String,
    val releaseNotes: String,
    val apkUrl: String,
    val apkName: String,
    val apkSizeBytes: Long,
    val expectedSha256: String?,
    val htmlUrl: String,
    val channel: UpdateChannel,
)

data class AppUpdateState(
    val isChecking: Boolean = false,
    val availableUpdate: AppUpdateInfo? = null,
    val isDownloading: Boolean = false,
    val downloadProgress: Float = 0f,
    val downloadedBytes: Long = 0L,
    val totalBytes: Long = 0L,
    val downloadedApkPath: String? = null,
    val needsInstallPermission: Boolean = false,
    val statusMessage: String? = null,
    val errorMessage: String? = null,
    val showModal: Boolean = false,
)

private data class ParsedVersion(
    val major: Int,
    val minor: Int,
    val patch: Int,
    val isPrerelease: Boolean,
    val preBuild: Int,
)

private fun parseVersion(raw: String): ParsedVersion? {
    val clean = raw.trim().removePrefix("v").removePrefix("V")
    val match = Regex("""^(\d+)\.(\d+)\.(\d+)(?:-[A-Za-z]+\.?(\d+))?""").find(clean) ?: return null
    val major = match.groupValues[1].toIntOrNull() ?: return null
    val minor = match.groupValues[2].toIntOrNull() ?: return null
    val patch = match.groupValues[3].toIntOrNull() ?: return null
    val hasPre = clean.contains('-')
    val preBuild = match.groupValues[4].toIntOrNull() ?: 0
    return ParsedVersion(major, minor, patch, isPrerelease = hasPre, preBuild = preBuild)
}

fun isNewerVersion(remote: String, current: String): Boolean {
    val r = parseVersion(remote) ?: return false
    val c = parseVersion(current) ?: return false
    if (r.major != c.major) return r.major > c.major
    if (r.minor != c.minor) return r.minor > c.minor
    if (r.patch != c.patch) return r.patch > c.patch
    if (r.isPrerelease != c.isPrerelease) return !r.isPrerelease
    return r.preBuild > c.preBuild
}

fun extractVersionFromRelease(tagName: String, body: String): String {
    val tagClean = tagName.trim()
    if (parseVersion(tagClean) != null) {
        return tagClean.removePrefix("v").removePrefix("V")
    }
    val bodyMatch = Regex("""v?(\d+\.\d+\.\d+(?:-[A-Za-z]+\.?\d+)?)""").find(body)
    if (bodyMatch != null) {
        return bodyMatch.groupValues[1]
    }
    return tagClean
}

fun selectBestApkAsset(assets: List<ReleaseAsset>, supportedAbis: Array<String>): ReleaseAsset? {
    val apks = assets.filter { it.name.endsWith(".apk", ignoreCase = true) }
    if (apks.isEmpty()) return null
    for (abi in supportedAbis) {
        val exact = apks.firstOrNull { it.name.contains(abi, ignoreCase = true) }
        if (exact != null) return exact
    }
    return apks.firstOrNull { it.name.contains("universal", ignoreCase = true) }
        ?: apks.firstOrNull { it.name.contains("arm64-v8a", ignoreCase = true) }
        ?: apks.firstOrNull()
}

fun parseSha256ForFile(sumsText: String, fileName: String): String? {
    val target = fileName.trim()
    for (line in sumsText.lineSequence()) {
        val trimmed = line.trim()
        if (trimmed.isEmpty()) continue
        val parts = trimmed.split(Regex("""\s+"""), limit = 2)
        if (parts.size < 2) continue
        val hash = parts[0].trim().lowercase()
        val name = parts[1].trim().removePrefix("*").substringAfterLast('/')
        if (hash.length == 64 && hash.all { it in '0'..'9' || it in 'a'..'f' } && name.equals(target, ignoreCase = true)) {
            return hash
        }
    }
    return null
}

object AppUpdater {
    private const val UPDATES_DIR = "updates"
    private const val APK_FILE_NAME = "qbrowse-update.apk"
    private const val APK_PART_NAME = "qbrowse-update.apk.part"

    private val client: OkHttpClient by lazy {
        OkHttpClient.Builder()
            .connectTimeout(12, TimeUnit.SECONDS)
            .readTimeout(45, TimeUnit.SECONDS)
            .followRedirects(true)
            .build()
    }

    suspend fun checkForUpdate(
        channel: UpdateChannel,
        currentVersion: String = BuildConfig.VERSION_NAME,
        repo: String = BuildConfig.UPDATE_REPO,
    ): Result<AppUpdateInfo?> = withContext(Dispatchers.IO) {
        runCatching {
            val endpoint = when (channel) {
                UpdateChannel.STABLE -> "https://api.github.com/repos/$repo/releases/latest"
                UpdateChannel.BETA -> "https://api.github.com/repos/$repo/releases/tags/android-testing"
            }
            val obj = fetchReleaseJson(endpoint, currentVersion)
                ?: if (channel == UpdateChannel.BETA) {
                    fetchReleaseJson("https://api.github.com/repos/$repo/releases/latest", currentVersion)
                } else {
                    null
                }
                ?: return@runCatching null

            val isPrerelease = obj.optBoolean("prerelease", false)
            if (channel == UpdateChannel.STABLE && isPrerelease) {
                return@runCatching null
            }
            val tagName = obj.optString("tag_name").trim()
            val body = obj.optString("body").trim()
            val htmlUrl = obj.optString("html_url").trim()
            val remoteVersion = extractVersionFromRelease(tagName, body)

            val assetsArr = obj.optJSONArray("assets") ?: return@runCatching null
            val assets = mutableListOf<ReleaseAsset>()
            for (i in 0 until assetsArr.length()) {
                val a = assetsArr.optJSONObject(i) ?: continue
                val name = a.optString("name").trim()
                val url = a.optString("browser_download_url").trim()
                val size = a.optLong("size", 0L)
                if (name.isNotBlank() && url.isNotBlank()) {
                    assets.add(ReleaseAsset(name, url, size))
                }
            }

            val apk = selectBestApkAsset(assets, Build.SUPPORTED_ABIS) ?: return@runCatching null
            if (!isNewerVersion(remoteVersion, currentVersion)) {
                return@runCatching null
            }

            val sumsAsset = assets.firstOrNull {
                it.name.equals("SHA256SUMS.txt", ignoreCase = true) ||
                    it.name.equals("SHA256SUMS-android.txt", ignoreCase = true)
            }
            val expectedSha256 = sumsAsset?.let { fetchTextSafe(it.downloadUrl, currentVersion) }
                ?.let { parseSha256ForFile(it, apk.name) }

            AppUpdateInfo(
                versionName = remoteVersion,
                tagName = tagName,
                releaseNotes = body.ifBlank { "Bug fixes, stability improvements, and performance polish." },
                apkUrl = apk.downloadUrl,
                apkName = apk.name,
                apkSizeBytes = apk.sizeBytes,
                expectedSha256 = expectedSha256,
                htmlUrl = htmlUrl,
                channel = channel,
            )
        }
    }

    private fun fetchReleaseJson(url: String, currentVersion: String): JSONObject? {
        val req = Request.Builder()
            .url(url)
            .header("Accept", "application/vnd.github+json")
            .header("User-Agent", "QBrowse-Android/$currentVersion")
            .build()
        return client.newCall(req).execute().use { resp ->
            if (!resp.isSuccessful) return@use null
            val raw = resp.body?.string().orEmpty()
            if (raw.isBlank()) null else JSONObject(raw)
        }
    }

    private fun fetchTextSafe(url: String, currentVersion: String): String? = runCatching {
        val req = Request.Builder()
            .url(url)
            .header("User-Agent", "QBrowse-Android/$currentVersion")
            .build()
        client.newCall(req).execute().use { resp ->
            if (!resp.isSuccessful) null else resp.body?.string()
        }
    }.getOrNull()

    suspend fun downloadUpdateApk(
        context: Context,
        info: AppUpdateInfo,
        onCallCreated: (Call) -> Unit,
        onProgress: (Long, Long) -> Unit,
    ): Result<File> = withContext(Dispatchers.IO) {
        val dir = File(context.cacheDir, UPDATES_DIR).apply { mkdirs() }
        val partFile = File(dir, APK_PART_NAME)
        val outFile = File(dir, APK_FILE_NAME)
        runCatching {
            if (partFile.exists()) partFile.delete()
            if (outFile.exists()) outFile.delete()

            val req = Request.Builder()
                .url(info.apkUrl)
                .header("User-Agent", "QBrowse-Android/${BuildConfig.VERSION_NAME}")
                .build()
            val call = client.newCall(req)
            onCallCreated(call)

            call.execute().use { resp ->
                if (!resp.isSuccessful) {
                    error("Download failed (HTTP ${resp.code})")
                }
                val body = resp.body ?: error("Empty download response")
                val total = if (body.contentLength() > 0L) body.contentLength() else info.apkSizeBytes
                val digest = MessageDigest.getInstance("SHA-256")
                var downloaded = 0L
                val buffer = ByteArray(32 * 1024)
                var lastReportMs = 0L

                body.byteStream().use { input ->
                    FileOutputStream(partFile).use { output ->
                        while (true) {
                            if (!currentCoroutineContext().isActive) {
                                error("Download cancelled")
                            }
                            val read = input.read(buffer)
                            if (read <= 0) break
                            output.write(buffer, 0, read)
                            digest.update(buffer, 0, read)
                            downloaded += read
                            val now = System.currentTimeMillis()
                            if (now - lastReportMs >= 80L || (total > 0L && downloaded >= total)) {
                                lastReportMs = now
                                onProgress(downloaded, total)
                            }
                        }
                        output.flush()
                    }
                }

                if (info.expectedSha256 != null) {
                    val actualHex = digest.digest().joinToString("") { "%02x".format(it) }
                    if (!actualHex.equals(info.expectedSha256, ignoreCase = true)) {
                        partFile.delete()
                        error("Checksum verification failed — download discarded")
                    }
                }
            }

            if (!partFile.renameTo(outFile)) {
                partFile.copyTo(outFile, overwrite = true)
                partFile.delete()
            }
            outFile
        }.onFailure {
            runCatching { partFile.delete() }
        }
    }

    fun canRequestPackageInstalls(context: Context): Boolean =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            runCatching { context.packageManager.canRequestPackageInstalls() }.getOrDefault(false)
        } else {
            true
        }

    fun createInstallPermissionIntent(context: Context): Intent =
        Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES).apply {
            data = Uri.parse("package:${context.packageName}")
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }

    fun createInstallApkIntent(context: Context, apkFile: File): Intent {
        val uri = FileProvider.getUriForFile(
            context,
            "${BuildConfig.APPLICATION_ID}.fileprovider",
            apkFile,
        )
        return Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(uri, "application/vnd.android.package-archive")
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
        }
    }

    fun cleanupCachedUpdates(context: Context) {
        runCatching {
            val dir = File(context.cacheDir, UPDATES_DIR)
            if (dir.exists()) {
                dir.listFiles()?.forEach { it.delete() }
            }
        }
    }

    fun formatBytes(bytes: Long): String {
        if (bytes <= 0L) return ""
        val mb = bytes / (1024.0 * 1024.0)
        return if (mb >= 1.0) "%.1f MB".format(mb) else "${(bytes / 1024.0).toInt()} KB"
    }
}
