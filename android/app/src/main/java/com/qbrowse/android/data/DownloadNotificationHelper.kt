package com.qbrowse.android.data

import android.Manifest
import android.app.DownloadManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.webkit.MimeTypeMap
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.qbrowse.android.MainActivity
import com.qbrowse.android.R
import java.util.Collections

object DownloadNotificationHelper {
    const val CHANNEL_ID = "qbrowse_downloads_v1"
    const val ACTION_OPEN_DOWNLOAD = "com.qbrowse.android.ACTION_OPEN_DOWNLOAD"
    const val ACTION_OPEN_DOWNLOADS_SHEET = "com.qbrowse.android.ACTION_OPEN_DOWNLOADS_SHEET"
    const val EXTRA_DOWNLOAD_ID = "qbrowse_download_id"

    private val notifiedCompletedIds: MutableSet<Long> = Collections.synchronizedSet(HashSet())

    fun isDownloadCompleted(context: Context, downloadId: Long): Boolean {
        if (downloadId < 0L) return false
        val dm = context.getSystemService(Context.DOWNLOAD_SERVICE) as? DownloadManager ?: return false
        return runCatching {
            dm.query(DownloadManager.Query().setFilterById(downloadId))?.use { c ->
                if (!c.moveToFirst()) return@use false
                val statusIdx = c.getColumnIndex(DownloadManager.COLUMN_STATUS)
                statusIdx >= 0 && c.getInt(statusIdx) == DownloadManager.STATUS_SUCCESSFUL
            } ?: false
        }.getOrDefault(false)
    }

    fun resolveDownloadMimeType(fileName: String, rawMime: String?): String {
        val cleanRaw = rawMime?.substringBefore(';')?.trim()?.lowercase().orEmpty()
        val ext = fileName.substringAfterLast('.', "").lowercase()
        val inferred = when (ext) {
            "apk" -> "application/vnd.android.package-archive"
            "pdf" -> "application/pdf"
            "zip" -> "application/zip"
            "png" -> "image/png"
            "jpg", "jpeg" -> "image/jpeg"
            "webp" -> "image/webp"
            "gif" -> "image/gif"
            "mp4" -> "video/mp4"
            "mp3" -> "audio/mpeg"
            "txt" -> "text/plain"
            else -> if (ext.isNotBlank()) MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext) else null
        }
        return if (cleanRaw.isBlank() || cleanRaw == "*/*" || cleanRaw == "application/octet-stream") {
            inferred ?: "application/octet-stream"
        } else {
            cleanRaw
        }
    }

    fun buildOpenFileIntent(
        context: Context,
        downloadId: Long,
        fallbackFileName: String? = null,
    ): Intent? {
        if (downloadId < 0L) return null
        val dm = context.getSystemService(Context.DOWNLOAD_SERVICE) as? DownloadManager ?: return null
        var title = fallbackFileName.orEmpty()
        var dmMime: String? = null
        var status = -1
        runCatching {
            dm.query(DownloadManager.Query().setFilterById(downloadId))?.use { c ->
                if (c.moveToFirst()) {
                    val statusIdx = c.getColumnIndex(DownloadManager.COLUMN_STATUS)
                    val titleIdx = c.getColumnIndex(DownloadManager.COLUMN_TITLE)
                    val mimeIdx = c.getColumnIndex(DownloadManager.COLUMN_MEDIA_TYPE)
                    if (statusIdx >= 0) status = c.getInt(statusIdx)
                    if (titleIdx >= 0) title = c.getString(titleIdx).orEmpty().ifBlank { title }
                    if (mimeIdx >= 0) dmMime = c.getString(mimeIdx)
                }
            }
        }
        if (status != -1 && status != DownloadManager.STATUS_SUCCESSFUL) return null
        val uri = runCatching { dm.getUriForDownloadedFile(downloadId) }.getOrNull() ?: return null
        val mime = resolveDownloadMimeType(title, dmMime)
        return Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(uri, mime)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
        }
    }

    fun openDownloadedFile(
        context: Context,
        downloadId: Long,
        fallbackFileName: String? = null,
    ): Boolean {
        val openIntent = buildOpenFileIntent(context, downloadId, fallbackFileName)
        if (openIntent != null) {
            if (runCatching { context.startActivity(openIntent); true }.getOrDefault(false)) {
                return true
            }
            val chooser = Intent.createChooser(openIntent, "Open file").apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            if (runCatching { context.startActivity(chooser); true }.getOrDefault(false)) {
                return true
            }
        }
        val viewDownloads = Intent(DownloadManager.ACTION_VIEW_DOWNLOADS).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        return runCatching { context.startActivity(viewDownloads); true }.getOrDefault(false)
    }

    fun ensureChannel(context: Context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
            val channel = NotificationChannel(
                CHANNEL_ID,
                "Downloads",
                NotificationManager.IMPORTANCE_DEFAULT,
            ).apply {
                description = "Notifications when file downloads complete"
                setShowBadge(true)
            }
            nm.createNotificationChannel(channel)
        }
    }

    fun postDownloadCompleteNotification(
        context: Context,
        downloadId: Long,
        fallbackFileName: String? = null,
    ) {
        if (downloadId < 0L) return
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val granted = ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.POST_NOTIFICATIONS,
            ) == PackageManager.PERMISSION_GRANTED
            if (!granted) return
        }
        if (!NotificationManagerCompat.from(context).areNotificationsEnabled()) return

        val dm = context.getSystemService(Context.DOWNLOAD_SERVICE) as? DownloadManager ?: return
        var status = -1
        var fileName = fallbackFileName.orEmpty().ifBlank { "Downloaded file" }
        runCatching {
            dm.query(DownloadManager.Query().setFilterById(downloadId))?.use { c ->
                if (c.moveToFirst()) {
                    val statusIdx = c.getColumnIndex(DownloadManager.COLUMN_STATUS)
                    val titleIdx = c.getColumnIndex(DownloadManager.COLUMN_TITLE)
                    if (statusIdx >= 0) status = c.getInt(statusIdx)
                    if (titleIdx >= 0) {
                        val t = c.getString(titleIdx)
                        if (!t.isNullOrBlank()) fileName = t
                    }
                }
            }
        }
        if (status != DownloadManager.STATUS_SUCCESSFUL) return
        if (!notifiedCompletedIds.add(downloadId)) return

        ensureChannel(context)
        val openFileIntent = buildOpenFileIntent(context, downloadId, fileName)
        val targetIntent = if (openFileIntent != null && openFileIntent.resolveActivity(context.packageManager) != null) {
            openFileIntent
        } else {
            Intent(context, MainActivity::class.java).apply {
                action = ACTION_OPEN_DOWNLOAD
                putExtra(EXTRA_DOWNLOAD_ID, downloadId)
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
            }
        }
        val reqCode = (downloadId and 0x7FFFFFFFL).toInt()
        val pendingIntent = PendingIntent.getActivity(
            context,
            reqCode,
            targetIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val notif = NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(R.drawable.qbrowse_logo)
            .setColor(0xFF6366F1.toInt())
            .setContentTitle("Download complete")
            .setContentText(fileName)
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .setCategory(NotificationCompat.CATEGORY_STATUS)
            .setAutoCancel(true)
            .setContentIntent(pendingIntent)
            .build()

        runCatching {
            NotificationManagerCompat.from(context).notify(reqCode, notif)
        }.onFailure {
            notifiedCompletedIds.remove(downloadId)
        }
    }
}

class DownloadNotificationReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        when (intent.action) {
            DownloadManager.ACTION_DOWNLOAD_COMPLETE -> {
                val id = intent.getLongExtra(DownloadManager.EXTRA_DOWNLOAD_ID, -1L)
                if (id >= 0L) {
                    DownloadNotificationHelper.postDownloadCompleteNotification(context, id)
                }
            }
            DownloadManager.ACTION_NOTIFICATION_CLICKED -> {
                val ids = intent.getLongArrayExtra(DownloadManager.EXTRA_NOTIFICATION_CLICK_DOWNLOAD_IDS)
                val firstId = ids?.firstOrNull() ?: -1L
                if (firstId >= 0L &&
                    DownloadNotificationHelper.isDownloadCompleted(context, firstId) &&
                    DownloadNotificationHelper.openDownloadedFile(context, firstId)
                ) {
                    return
                }
                val openApp = Intent(context, MainActivity::class.java).apply {
                    action = DownloadNotificationHelper.ACTION_OPEN_DOWNLOADS_SHEET
                    putExtra(DownloadNotificationHelper.EXTRA_DOWNLOAD_ID, firstId)
                    flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
                }
                runCatching { context.startActivity(openApp) }
            }
        }
    }
}
