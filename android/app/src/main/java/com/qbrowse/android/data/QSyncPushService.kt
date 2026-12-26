package com.qbrowse.android.data

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import android.provider.Settings
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import com.qbrowse.android.MainActivity
import com.qbrowse.android.R
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch

class QSyncPushService : Service() {
    private val serviceScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private var pollJob: Job? = null
    private var cachedIdToken: String = ""
    private var cachedIdTokenAtMs: Long = 0L

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) {
            stopSelf()
            return START_NOT_STICKY
        }

        ensureServiceChannel(this)
        val notif = buildServiceNotification()
        val fgsType = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC
        } else {
            0
        }
        runCatching {
            ServiceCompat.startForeground(this, SERVICE_NOTIF_ID, notif, fgsType)
        }.onFailure {
            isRunning = false
            stopSelf()
            return START_NOT_STICKY
        }

        isRunning = true
        ensurePollingLoop()
        return START_STICKY
    }

    private fun ensurePollingLoop() {
        if (pollJob?.isActive == true) return
        pollJob = serviceScope.launch {
            val prefsRepo = PreferencesRepository(applicationContext)
            val devId = runCatching {
                Settings.Secure.getString(applicationContext.contentResolver, Settings.Secure.ANDROID_ID)
            }.getOrNull()?.take(10) ?: "pixel"

            while (isActive) {
                if (isUiForeground) {
                    delay(2_000L)
                    continue
                }

                val stored = prefsRepo.preferencesFlow.first()
                val session = stored.qSyncSession
                if (
                    session.uid.isBlank() ||
                    session.refreshToken.isBlank() ||
                    session.passphrase.isBlank() ||
                    !stored.qSyncPrefs.pushNotificationsEnabled
                ) {
                    stopSelf()
                    break
                }

                val token = getFreshToken(prefsRepo, session)
                if (token != null) {
                    val pushed = QSyncClient.pullPushedTabsOnly(
                        uid = session.uid,
                        idToken = token,
                        passphrase = session.passphrase,
                        currentAndroidDeviceId = devId,
                    )
                    val unseen = QSyncNotificationWorker.claimUnseenPushedTabs(prefsRepo, pushed)
                    if (unseen.isNotEmpty()) {
                        val first = unseen.first()
                        QSyncNotificationWorker.postNewTabsNotification(
                            context = applicationContext,
                            title = first.title,
                            url = first.url,
                            count = unseen.size,
                            sourceName = first.fromDeviceName,
                            notificationId = first.id.hashCode(),
                        )
                    }
                }

                val isInteractive = (getSystemService(Context.POWER_SERVICE) as? PowerManager)?.isInteractive ?: true
                delay(if (isInteractive) 4_000L else 15_000L)
            }
        }
    }

    private suspend fun getFreshToken(prefsRepo: PreferencesRepository, session: QSyncSession): String? {
        val now = System.currentTimeMillis()
        if (cachedIdToken.isNotBlank() && now - cachedIdTokenAtMs < 45 * 60 * 1000L) {
            return cachedIdToken
        }
        val refreshed = QSyncClient.refreshIdToken(session.refreshToken)
        if (!refreshed.ok) return null
        cachedIdToken = refreshed.idToken
        cachedIdTokenAtMs = now
        if (refreshed.refreshToken.isNotBlank() && refreshed.refreshToken != session.refreshToken) {
            prefsRepo.saveQSyncSession(session.copy(refreshToken = refreshed.refreshToken))
        }
        return refreshed.idToken
    }

    private fun buildServiceNotification(): Notification {
        val openIntent = Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
        }
        val contentPendingIntent = PendingIntent.getActivity(
            this,
            SERVICE_NOTIF_ID,
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val pauseIntent = Intent(this, QSyncPushService::class.java).setAction(ACTION_STOP)
        val pausePendingIntent = PendingIntent.getService(
            this,
            SERVICE_NOTIF_ID + 1,
            pauseIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        return NotificationCompat.Builder(this, SERVICE_CHANNEL_ID)
            .setSmallIcon(R.drawable.qbrowse_logo)
            .setSilent(true)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setShowWhen(false)
            .setPriority(NotificationCompat.PRIORITY_MIN)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .setContentTitle("QSync active")
            .setContentText("Listening for tabs sent from your devices")
            .setContentIntent(contentPendingIntent)
            .addAction(0, "Pause", pausePendingIntent)
            .build()
    }

    override fun onTimeout(startId: Int, fgsType: Int) {
        QSyncNotificationWorker.schedule(applicationContext, true)
        pollJob?.cancel()
        isRunning = false
        stopSelf(startId)
    }

    override fun onDestroy() {
        pollJob?.cancel()
        pollJob = null
        isRunning = false
        serviceScope.cancel()
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    companion object {
        const val ACTION_START = "com.qbrowse.android.qsync.ACTION_START_PUSH_LISTENER"
        const val ACTION_STOP = "com.qbrowse.android.qsync.ACTION_STOP_PUSH_LISTENER"
        const val SERVICE_CHANNEL_ID = "qbrowse_qsync_bg_listener"
        const val SERVICE_NOTIF_ID = 991041

        @Volatile
        var isUiForeground: Boolean = false
            private set

        @Volatile
        var isRunning: Boolean = false
            private set

        fun setUiForeground(foreground: Boolean) {
            isUiForeground = foreground
        }

        fun ensureServiceChannel(context: Context) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
                val channel = NotificationChannel(
                    SERVICE_CHANNEL_ID,
                    "QSync Background Connection",
                    NotificationManager.IMPORTANCE_MIN,
                ).apply {
                    description = "Keeps QSync ready to deliver tabs sent from your devices"
                    setShowBadge(false)
                    setSound(null, null)
                    enableVibration(false)
                    enableLights(false)
                    lockscreenVisibility = Notification.VISIBILITY_SECRET
                }
                nm.createNotificationChannel(channel)
            }
        }

        fun start(context: Context) {
            val appCtx = context.applicationContext
            val intent = Intent(appCtx, QSyncPushService::class.java).setAction(ACTION_START)
            runCatching {
                ContextCompat.startForegroundService(appCtx, intent)
            }
        }

        fun stop(context: Context) {
            val appCtx = context.applicationContext
            runCatching {
                appCtx.stopService(Intent(appCtx, QSyncPushService::class.java))
            }
        }

        fun syncState(context: Context, shouldRun: Boolean, allowStart: Boolean) {
            if (!shouldRun) {
                stop(context)
            } else if (allowStart && !isRunning) {
                start(context)
            }
        }
    }
}
