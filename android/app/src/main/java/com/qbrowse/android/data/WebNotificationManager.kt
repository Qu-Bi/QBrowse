package com.qbrowse.android.data

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.media.AudioAttributes
import android.media.RingtoneManager
import android.net.Uri
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.qbrowse.android.MainActivity
import com.qbrowse.android.R
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import org.mozilla.geckoview.WebNotification
import org.mozilla.geckoview.WebNotificationDelegate
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicInteger

object WebNotificationManager {
    const val CHANNEL_ID = "qbrowse_web_notifications"
    const val ACTION_WEB_NOTIFICATION_CLICK = "com.qbrowse.android.webnotif.CLICK"
    const val ACTION_WEB_NOTIFICATION_DISMISS = "com.qbrowse.android.webnotif.DISMISS"
    const val EXTRA_WEB_NOTIF_ID = "web_notif_id"
    const val EXTRA_WEB_NOTIF_URL = "web_notif_url"
    const val EXTRA_WEB_NOTIF_ACTION = "web_notif_action"
    const val EXTRA_WEB_NOTIF_PRIVATE = "web_notif_private"

    private val activeNotifications = ConcurrentHashMap<Int, WebNotification>()
    private val tagToId = ConcurrentHashMap<String, Int>()
    private val oneShotShownListeners = java.util.concurrent.CopyOnWriteArrayList<() -> Unit>()
    private val nextId = AtomicInteger(410_000)
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    fun addOneShotShownListener(listener: () -> Unit) {
        oneShotShownListeners.add(listener)
    }

    fun removeShownListener(listener: () -> Unit) {
        oneShotShownListeners.remove(listener)
    }

    fun ensureChannel(context: Context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
            val soundUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)
            val audioAttrs = AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_NOTIFICATION)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build()
            val channel = NotificationChannel(
                CHANNEL_ID,
                "Website Notifications",
                NotificationManager.IMPORTANCE_HIGH,
            ).apply {
                description = "Notifications from websites you allow"
                enableVibration(true)
                enableLights(true)
                setShowBadge(true)
                lockscreenVisibility = Notification.VISIBILITY_PUBLIC
                setSound(soundUri, audioAttrs)
            }
            nm.createNotificationChannel(channel)
        }
    }

    fun canPostNotifications(context: Context): Boolean {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val granted = ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.POST_NOTIFICATIONS,
            ) == PackageManager.PERMISSION_GRANTED
            if (!granted) return false
        }
        return NotificationManagerCompat.from(context).areNotificationsEnabled()
    }

    fun createDelegate(context: Context): WebNotificationDelegate {
        val appCtx = context.applicationContext
        return object : WebNotificationDelegate {
            override fun onShowNotification(notification: WebNotification) {
                if (!canPostNotifications(appCtx)) {
                    runCatching { notification.dismiss() }
                    return
                }
                ensureChannel(appCtx)
                val tagKey = if (!notification.tag.isNullOrBlank()) {
                    "${notification.origin.orEmpty()}|${notification.tag}"
                } else {
                    null
                }
                val notifId = tagKey?.let {
                    tagToId.getOrPut(it) { (it.hashCode() and 0x0FFFFFFF) + 400_000 }
                } ?: nextId.getAndIncrement()

                activeNotifications[notifId] = notification
                runCatching { notification.show() }

                val sourceUrl = notification.source?.takeIf { it.isNotBlank() } ?: notification.origin.orEmpty()
                val host = runCatching { Uri.parse(sourceUrl).host }
                    .getOrNull()
                    ?.removePrefix("www.")
                    ?.takeIf { it.isNotBlank() }
                    ?: "Website"

                val baseBuilder = buildNotification(
                    appCtx = appCtx,
                    notification = notification,
                    notifId = notifId,
                    sourceUrl = sourceUrl,
                    host = host,
                    largeIcon = null,
                    onlyAlertOnce = false,
                )
                runCatching {
                    NotificationManagerCompat.from(appCtx).notify(notifId, baseBuilder.build())
                }
                if (oneShotShownListeners.isNotEmpty()) {
                    val snapshot = oneShotShownListeners.toList()
                    oneShotShownListeners.clear()
                    snapshot.forEach { cb -> runCatching { cb() } }
                }

                val imageUrl = notification.imageUrl
                if (!notification.privateBrowsing && !imageUrl.isNullOrBlank() && imageUrl.startsWith("http", ignoreCase = true)) {
                    scope.launch {
                        val bmp = fetchLargeIcon(imageUrl) ?: return@launch
                        if (activeNotifications[notifId] !== notification) {
                            bmp.recycle()
                            return@launch
                        }
                        val updatedBuilder = buildNotification(
                            appCtx = appCtx,
                            notification = notification,
                            notifId = notifId,
                            sourceUrl = sourceUrl,
                            host = host,
                            largeIcon = bmp,
                            onlyAlertOnce = true,
                        )
                        runCatching {
                            NotificationManagerCompat.from(appCtx).notify(notifId, updatedBuilder.build())
                        }
                    }
                }
            }

            override fun onCloseNotification(notification: WebNotification) {
                val tagKey = if (!notification.tag.isNullOrBlank()) {
                    "${notification.origin.orEmpty()}|${notification.tag}"
                } else {
                    null
                }
                val notifId = tagKey?.let { tagToId.remove(it) }
                    ?: activeNotifications.entries.firstOrNull { it.value === notification }?.key
                    ?: return
                activeNotifications.remove(notifId)
                tagToId.entries.removeIf { it.value == notifId }
                runCatching {
                    NotificationManagerCompat.from(appCtx).cancel(notifId)
                }
            }
        }
    }

    private fun buildNotification(
        appCtx: Context,
        notification: WebNotification,
        notifId: Int,
        sourceUrl: String,
        host: String,
        largeIcon: Bitmap?,
        onlyAlertOnce: Boolean,
    ): NotificationCompat.Builder {
        val clickIntent = Intent(appCtx, MainActivity::class.java).apply {
            action = ACTION_WEB_NOTIFICATION_CLICK
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            putExtra(EXTRA_WEB_NOTIF_ID, notifId)
            putExtra(EXTRA_WEB_NOTIF_URL, sourceUrl)
            putExtra(EXTRA_WEB_NOTIF_PRIVATE, notification.privateBrowsing)
        }
        val clickPendingIntent = PendingIntent.getActivity(
            appCtx,
            notifId,
            clickIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val dismissIntent = Intent(appCtx, WebNotificationReceiver::class.java).apply {
            action = ACTION_WEB_NOTIFICATION_DISMISS
            putExtra(EXTRA_WEB_NOTIF_ID, notifId)
        }
        val dismissPendingIntent = PendingIntent.getBroadcast(
            appCtx,
            notifId,
            dismissIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )

        val title = if (notification.privateBrowsing) {
            "Private notification"
        } else {
            notification.title?.takeIf { it.isNotBlank() } ?: host
        }
        val text = if (notification.privateBrowsing) {
            "Tap to open QBrowse"
        } else {
            notification.text.orEmpty()
        }
        val subText = if (notification.privateBrowsing) "Ghost Space" else host

        val builder = NotificationCompat.Builder(appCtx, CHANNEL_ID)
            .setSmallIcon(R.drawable.qbrowse_logo)
            .setColor(0xFF6366F1.toInt())
            .setContentTitle(title)
            .setContentText(text)
            .setSubText(subText)
            .setSilent(notification.silent)
            .setOnlyAlertOnce(onlyAlertOnce)
            .setAutoCancel(true)
            .setPriority(if (notification.silent) NotificationCompat.PRIORITY_LOW else NotificationCompat.PRIORITY_HIGH)
            .setVisibility(if (notification.privateBrowsing) NotificationCompat.VISIBILITY_PRIVATE else NotificationCompat.VISIBILITY_PUBLIC)
            .setContentIntent(clickPendingIntent)
            .setDeleteIntent(dismissPendingIntent)

        if (!notification.privateBrowsing && text.isNotBlank()) {
            builder.setStyle(NotificationCompat.BigTextStyle().bigText(text))
        }
        if (largeIcon != null) {
            builder.setLargeIcon(largeIcon)
        }

        val actions = notification.actions
        if (actions != null) {
            actions.take(2).forEachIndexed { idx, act ->
                val actionTitle = act?.title?.takeIf { it.isNotBlank() } ?: return@forEachIndexed
                val actionIntent = Intent(appCtx, MainActivity::class.java).apply {
                    action = ACTION_WEB_NOTIFICATION_CLICK
                    flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
                    putExtra(EXTRA_WEB_NOTIF_ID, notifId)
                    putExtra(EXTRA_WEB_NOTIF_URL, sourceUrl)
                    putExtra(EXTRA_WEB_NOTIF_ACTION, act.name)
                    putExtra(EXTRA_WEB_NOTIF_PRIVATE, notification.privateBrowsing)
                }
                val actionPending = PendingIntent.getActivity(
                    appCtx,
                    notifId * 31 + idx + 1,
                    actionIntent,
                    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
                )
                builder.addAction(0, actionTitle, actionPending)
            }
        }
        return builder
    }

    fun handleClickIntent(context: Context, intent: Intent): Pair<String, Boolean>? {
        val notifId = intent.getIntExtra(EXTRA_WEB_NOTIF_ID, -1)
        val actionName = intent.getStringExtra(EXTRA_WEB_NOTIF_ACTION)
        val url = intent.getStringExtra(EXTRA_WEB_NOTIF_URL).orEmpty()
        val isPrivate = intent.getBooleanExtra(EXTRA_WEB_NOTIF_PRIVATE, false)
        if (notifId != -1) {
            runCatching { NotificationManagerCompat.from(context).cancel(notifId) }
            val notif = activeNotifications.remove(notifId)
            tagToId.entries.removeIf { it.value == notifId }
            if (notif != null) {
                runCatching {
                    if (!actionName.isNullOrBlank()) notif.click(actionName) else notif.click()
                }
            }
        }
        return if (url.isNotBlank()) url to isPrivate else null
    }

    fun handleDismiss(notifId: Int) {
        if (notifId == -1) return
        val notif = activeNotifications.remove(notifId)
        tagToId.entries.removeIf { it.value == notifId }
        if (notif != null) {
            runCatching { notif.dismiss() }
        }
    }

    private fun fetchLargeIcon(imageUrl: String): Bitmap? = runCatching {
        val conn = (URL(imageUrl).openConnection() as HttpURLConnection).apply {
            connectTimeout = 3_000
            readTimeout = 3_000
            instanceFollowRedirects = true
        }
        try {
            if (conn.responseCode !in 200..299) return@runCatching null
            val bytes = conn.inputStream.use { it.readBytes() }
            if (bytes.isEmpty() || bytes.size > 4 * 1024 * 1024) return@runCatching null
            val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
            var sample = 1
            val maxDim = maxOf(bounds.outWidth, bounds.outHeight)
            while (maxDim / (sample * 2) >= 192) {
                sample *= 2
            }
            val decodeOpts = BitmapFactory.Options().apply { inSampleSize = sample.coerceAtLeast(1) }
            BitmapFactory.decodeByteArray(bytes, 0, bytes.size, decodeOpts)
        } finally {
            conn.disconnect()
        }
    }.getOrNull()
}

class WebNotificationReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) {
        if (intent?.action == WebNotificationManager.ACTION_WEB_NOTIFICATION_DISMISS) {
            val notifId = intent.getIntExtra(WebNotificationManager.EXTRA_WEB_NOTIF_ID, -1)
            WebNotificationManager.handleDismiss(notifId)
        }
    }
}
