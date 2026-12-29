package com.qbrowse.android.data

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.net.wifi.WifiManager
import android.os.Build
import android.os.Environment
import android.os.IBinder
import android.os.PowerManager
import android.provider.MediaStore
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import com.qbrowse.android.MainActivity
import com.qbrowse.android.R
import com.qbrowse.android.model.TorrentUiItem
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream

object TorrentForegroundController {
    const val CHANNEL_ID = "qbrowse_torrents_v1"
    const val NOTIFICATION_ID = 4910
    const val ACTION_OPEN_TORRENTS_SHEET = "com.qbrowse.android.ACTION_OPEN_TORRENTS_SHEET"
    const val ACTION_PAUSE_ALL_TORRENTS = "com.qbrowse.android.ACTION_PAUSE_ALL_TORRENTS"

    internal const val ACTION_STOP = "com.qbrowse.android.TORRENT_SERVICE_STOP"

    @Volatile
    var activeCount: Int = 0
        private set

    @Volatile
    var summaryTitle: String = "Downloading torrents…"
        private set

    @Volatile
    var summaryText: String = ""
        private set

    @Volatile
    var summaryProgress: Int = -1
        private set

    @Volatile
    var isRunning: Boolean = false
        internal set

    fun ensureChannel(context: Context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
            if (nm.getNotificationChannel(CHANNEL_ID) == null) {
                val channel = NotificationChannel(
                    CHANNEL_ID,
                    "Torrent Downloads",
                    NotificationManager.IMPORTANCE_LOW,
                ).apply {
                    description = "Ongoing progress for active BitTorrent downloads"
                    setShowBadge(false)
                }
                nm.createNotificationChannel(channel)
            }
        }
    }

    fun updateState(context: Context, torrents: List<TorrentUiItem>) {
        val active = torrents.filter { !it.paused && (it.state == "downloading" || it.state == "initializing") }
        if (active.isEmpty()) {
            activeCount = 0
            if (isRunning) {
                runCatching {
                    val stopIntent = Intent(context, QBrowseTorrentService::class.java).setAction(ACTION_STOP)
                    context.startService(stopIntent)
                }
            }
            return
        }

        activeCount = active.size
        val totalBytes = active.sumOf { it.totalBytes }
        val progressBytes = active.sumOf { it.progressBytes }
        val speedBps = active.sumOf { it.downloadSpeedBps }
        val pct = if (totalBytes > 0L) ((progressBytes.toDouble() / totalBytes.toDouble()) * 100.0).toInt().coerceIn(0, 100) else -1

        summaryTitle = if (active.size == 1) {
            active.first().name.ifBlank { "Downloading torrent…" }
        } else {
            "Downloading ${active.size} torrents"
        }

        val speedStr = formatBytesShort(speedBps) + "/s"
        val peersTotal = active.sumOf { it.peersLive }
        val etaSec = active.mapNotNull { it.etaSeconds }.maxOrNull()
        val etaStr = etaSec?.takeIf { it > 0 }?.let { " • ${formatEtaShort(it)}" }.orEmpty()
        summaryText = if (totalBytes > 0L) {
            "${if (pct >= 0) "$pct% • " else ""}$speedStr • $peersTotal peers$etaStr"
        } else {
            "Finding peers… ($peersTotal live)"
        }
        summaryProgress = pct

        val appCtx = context.applicationContext
        if (isRunning) {
            ensureChannel(appCtx)
            val nm = appCtx.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
            nm?.notify(NOTIFICATION_ID, buildOngoingNotification(appCtx))
        } else {
            runCatching {
                val intent = Intent(appCtx, QBrowseTorrentService::class.java)
                ContextCompat.startForegroundService(appCtx, intent)
            }
        }
    }

    internal fun buildOngoingNotification(context: Context): Notification {
        ensureChannel(context)
        val openIntent = Intent(context, MainActivity::class.java).apply {
            action = ACTION_OPEN_TORRENTS_SHEET
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_NEW_TASK
        }
        val openPending = PendingIntent.getActivity(
            context,
            4911,
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )

        val pauseIntent = Intent(context, MainActivity::class.java).apply {
            action = ACTION_PAUSE_ALL_TORRENTS
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_NEW_TASK
        }
        val pausePending = PendingIntent.getActivity(
            context,
            4912,
            pauseIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )

        val builder = NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(R.drawable.qbrowse_logo)
            .setContentTitle(summaryTitle)
            .setContentText(summaryText)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setCategory(NotificationCompat.CATEGORY_PROGRESS)
            .setContentIntent(openPending)
            .addAction(0, "Pause All", pausePending)

        if (summaryProgress in 0..100) {
            builder.setProgress(100, summaryProgress, false)
        } else {
            builder.setProgress(0, 0, true)
        }
        return builder.build()
    }

    fun postTorrentCompleteNotification(
        context: Context,
        torrentId: Int,
        title: String,
        exportedCount: Int,
    ) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val granted = ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.POST_NOTIFICATIONS,
            ) == PackageManager.PERMISSION_GRANTED
            if (!granted) return
        }
        if (!NotificationManagerCompat.from(context).areNotificationsEnabled()) return
        DownloadNotificationHelper.ensureChannel(context)

        val openIntent = Intent(context, MainActivity::class.java).apply {
            action = ACTION_OPEN_TORRENTS_SHEET
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_NEW_TASK
        }
        val openPending = PendingIntent.getActivity(
            context,
            5100 + torrentId,
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )

        val body = if (exportedCount > 0) {
            "Saved $exportedCount file${if (exportedCount == 1) "" else "s"} to Downloads/QBrowse"
        } else {
            "Download complete — tap to view files"
        }
        val notif = NotificationCompat.Builder(context, DownloadNotificationHelper.CHANNEL_ID)
            .setSmallIcon(R.drawable.qbrowse_logo)
            .setContentTitle(title.ifBlank { "Torrent complete" })
            .setContentText(body)
            .setAutoCancel(true)
            .setContentIntent(openPending)
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .build()

        runCatching {
            NotificationManagerCompat.from(context).notify(5100 + torrentId, notif)
        }
    }

    fun sanitizeFolderName(raw: String): String {
        val cleaned = raw.trim()
            .replace(Regex("[\\\\/:*?\"<>|\\p{Cntrl}]"), "_")
            .replace(Regex("\\s+"), " ")
            .trim('.', ' ')
        return cleaned.take(80).ifBlank { "Torrent" }
    }

    fun resolveTorrentFileOnDisk(outputFolder: String, relativeFilePath: String): File? {
        if (outputFolder.isBlank() || relativeFilePath.isBlank()) return null
        val direct = File(outputFolder, relativeFilePath)
        if (direct.exists() && direct.isFile) return direct
        val normalized = relativeFilePath.replace('\\', File.separatorChar).replace('/', File.separatorChar)
        val alt = File(outputFolder, normalized)
        if (alt.exists() && alt.isFile) return alt
        return null
    }

    fun openTorrentFile(context: Context, outputFolder: String, relativeFilePath: String): Boolean {
        val file = resolveTorrentFileOnDisk(outputFolder, relativeFilePath) ?: return false
        val uri = runCatching {
            FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
        }.getOrNull() ?: return false
        val mime = DownloadNotificationHelper.resolveDownloadMimeType(file.name, null)
        val intent = Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(uri, mime)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        if (runCatching { context.startActivity(intent); true }.getOrDefault(false)) return true
        val chooser = Intent.createChooser(intent, "Open ${file.name}").apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        return runCatching { context.startActivity(chooser); true }.getOrDefault(false)
    }

    /**
     * Exports completed included files from the app's private external folder
     * into public `Downloads/QBrowse/<torrentName>/` via MediaStore (API 29+) or legacy Downloads dir.
     */
    fun exportTorrentFilesToPublicDownloads(context: Context, torrent: TorrentUiItem): Int {
        if (torrent.outputFolder.isBlank()) return 0
        val targets = torrent.files.filter { it.included && (torrent.finished || it.isComplete) }
        if (targets.isEmpty()) return 0
        val folderName = sanitizeFolderName(torrent.name)
        var exported = 0

        for (tf in targets) {
            val src = resolveTorrentFileOnDisk(torrent.outputFolder, tf.name) ?: continue
            val mime = DownloadNotificationHelper.resolveDownloadMimeType(src.name, null)
            val parentRel = File(tf.name).parent?.replace('\\', '/')?.trim('/')?.let { p ->
                if (p.isBlank()) "" else "/$p"
            }.orEmpty()
            val relDir = "${Environment.DIRECTORY_DOWNLOADS}/QBrowse/$folderName$parentRel"

            val ok = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                exportViaMediaStore(context, src, mime, relDir)
            } else {
                exportViaLegacyDir(src, folderName, parentRel)
            }
            if (ok) exported++
        }
        return exported
    }

    private fun exportViaMediaStore(
        context: Context,
        src: File,
        mime: String,
        relativePath: String,
    ): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return false
        return runCatching {
            val resolver = context.contentResolver
            val normalizedRel = if (relativePath.endsWith("/")) relativePath else "$relativePath/"
            // Skip duplicate if exact filename + relative path already exists with matching size
            val projection = arrayOf(MediaStore.Downloads._ID, MediaStore.Downloads.SIZE)
            val selection = "${MediaStore.Downloads.DISPLAY_NAME} = ? AND ${MediaStore.Downloads.RELATIVE_PATH} = ?"
            val alreadyExists = resolver.query(
                MediaStore.Downloads.EXTERNAL_CONTENT_URI,
                projection,
                selection,
                arrayOf(src.name, normalizedRel),
                null,
            )?.use { c ->
                c.moveToFirst() && c.getLong(1) == src.length()
            } ?: false
            if (alreadyExists) return@runCatching true

            val values = ContentValues().apply {
                put(MediaStore.Downloads.DISPLAY_NAME, src.name)
                put(MediaStore.Downloads.MIME_TYPE, mime)
                put(MediaStore.Downloads.RELATIVE_PATH, normalizedRel)
                put(MediaStore.Downloads.IS_PENDING, 1)
            }
            val uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values) ?: return@runCatching false
            try {
                resolver.openOutputStream(uri)?.use { out ->
                    FileInputStream(src).use { input -> input.copyTo(out) }
                } ?: throw IllegalStateException("Cannot open MediaStore output stream")
                values.clear()
                values.put(MediaStore.Downloads.IS_PENDING, 0)
                resolver.update(uri, values, null, null)
                true
            } catch (t: Throwable) {
                runCatching { resolver.delete(uri, null, null) }
                false
            }
        }.getOrDefault(false)
    }

    @Suppress("DEPRECATION")
    private fun exportViaLegacyDir(src: File, folderName: String, parentRel: String): Boolean {
        return runCatching {
            val base = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS)
            val dir = File(base, "QBrowse/$folderName$parentRel").apply { mkdirs() }
            val dst = File(dir, src.name)
            if (dst.exists() && dst.length() == src.length()) return@runCatching true
            FileInputStream(src).use { input ->
                FileOutputStream(dst).use { out -> input.copyTo(out) }
            }
            true
        }.getOrDefault(false)
    }

    private fun formatBytesShort(bytes: Long): String {
        val b = bytes.coerceAtLeast(0L)
        return when {
            b >= 1_073_741_824L -> String.format(java.util.Locale.US, "%.1f GB", b / 1_073_741_824.0)
            b >= 1_048_576L -> String.format(java.util.Locale.US, "%.1f MB", b / 1_048_576.0)
            b >= 1024L -> "${b / 1024L} KB"
            else -> "$b B"
        }
    }

    private fun formatEtaShort(seconds: Long): String {
        val s = seconds.coerceAtLeast(0L)
        val h = s / 3600L
        val m = (s % 3600L) / 60L
        val sec = s % 60L
        return when {
            h > 0 -> "${h}h ${m}m"
            m > 0 -> "${m}m ${sec}s"
            else -> "${sec}s"
        }
    }
}

class QBrowseTorrentService : Service() {
    private var wakeLock: PowerManager.WakeLock? = null
    private var wifiLock: WifiManager.WifiLock? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == TorrentForegroundController.ACTION_STOP || TorrentForegroundController.activeCount <= 0) {
            stopForeground(STOP_FOREGROUND_REMOVE)
            stopSelf()
            return START_NOT_STICKY
        }

        TorrentForegroundController.isRunning = true
        acquireLocks()
        val notif = TorrentForegroundController.buildOngoingNotification(this)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(
                TorrentForegroundController.NOTIFICATION_ID,
                notif,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC,
            )
        } else {
            startForeground(TorrentForegroundController.NOTIFICATION_ID, notif)
        }
        return START_NOT_STICKY
    }

    override fun onTimeout(startId: Int, fgsType: Int) {
        TorrentForegroundController.isRunning = false
        releaseLocks()
        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf(startId)
    }

    override fun onDestroy() {
        TorrentForegroundController.isRunning = false
        releaseLocks()
        super.onDestroy()
    }

    private fun acquireLocks() {
        if (wakeLock?.isHeld != true) {
            runCatching {
                val pm = getSystemService(Context.POWER_SERVICE) as? PowerManager
                wakeLock = pm?.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "qbrowse:torrent_dl")?.apply {
                    setReferenceCounted(false)
                    acquire(4 * 60 * 60 * 1000L)
                }
            }
        }
        if (wifiLock?.isHeld != true) {
            runCatching {
                val wm = applicationContext.getSystemService(Context.WIFI_SERVICE) as? WifiManager
                @Suppress("DEPRECATION")
                val mode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    WifiManager.WIFI_MODE_FULL_LOW_LATENCY
                } else {
                    WifiManager.WIFI_MODE_FULL_HIGH_PERF
                }
                wifiLock = wm?.createWifiLock(mode, "qbrowse:torrent_wifi")?.apply {
                    setReferenceCounted(false)
                    acquire()
                }
            }
        }
    }

    private fun releaseLocks() {
        runCatching { if (wakeLock?.isHeld == true) wakeLock?.release() }
        wakeLock = null
        runCatching { if (wifiLock?.isHeld == true) wifiLock?.release() }
        wifiLock = null
    }
}
