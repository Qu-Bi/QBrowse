package com.qbrowse.android.data

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.media.AudioAttributes
import android.media.RingtoneManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import androidx.work.workDataOf
import com.qbrowse.android.MainActivity
import com.qbrowse.android.R
import com.qbrowse.android.model.PushedTabItem
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import java.util.concurrent.TimeUnit

class QSyncNotificationWorker(
    appContext: Context,
    workerParams: WorkerParameters,
) : CoroutineWorker(appContext, workerParams) {

    enum class NotificationStatus {
        READY,
        MISSING_RUNTIME_PERMISSION,
        APP_NOTIFICATIONS_DISABLED,
        CHANNEL_BLOCKED,
    }

    override suspend fun doWork(): Result {
        val prefsRepo = PreferencesRepository(applicationContext)
        val stored = prefsRepo.preferencesFlow.first()
        val session = stored.qSyncSession
        if (
            session.uid.isBlank() ||
            session.refreshToken.isBlank() ||
            session.passphrase.isBlank() ||
            !stored.qSyncPrefs.pushNotificationsEnabled
        ) {
            return Result.success()
        }

        val refreshed = QSyncClient.refreshIdToken(session.refreshToken)
        if (!refreshed.ok) return Result.retry()

        val updatedSession = session.copy(refreshToken = refreshed.refreshToken)
        prefsRepo.saveQSyncSession(updatedSession)

        val devId = runCatching {
            Settings.Secure.getString(applicationContext.contentResolver, Settings.Secure.ANDROID_ID)
        }.getOrNull()?.take(10) ?: "pixel"

        val pushedTabs = QSyncClient.pullPushedTabsOnly(
            uid = session.uid,
            idToken = refreshed.idToken,
            passphrase = session.passphrase,
            currentAndroidDeviceId = devId,
        )

        val unseenPushed = claimUnseenPushedTabs(prefsRepo, pushedTabs)
        if (unseenPushed.isNotEmpty()) {
            val firstPush = unseenPushed.first()
            postNewTabsNotification(
                context = applicationContext,
                title = firstPush.title,
                url = firstPush.url,
                count = unseenPushed.size,
                sourceName = firstPush.fromDeviceName,
                notificationId = firstPush.id.hashCode(),
                spaceId = firstPush.spaceId,
            )
        }

        val burstStep = inputData.getInt(KEY_BURST_STEP, -1)
        if (burstStep in 0 until MAX_BURST_STEPS) {
            scheduleBurstChecks(applicationContext, step = burstStep + 1)
        }

        return Result.success()
    }

    companion object {
        private const val WORK_NAME = "qbrowse_qsync_push_sync"
        private const val IMMEDIATE_WORK_NAME = "qbrowse_qsync_push_immediate"
        private const val KEY_BURST_STEP = "qbrowse_burst_step"
        private const val MAX_BURST_STEPS = 4
        const val CHANNEL_ID = "qbrowse_qsync_push_v3"
        const val EXTRA_OPEN_IN_NEW_TAB = "qbrowse_open_in_new_tab"
        const val EXTRA_SPACE_ID = "qbrowse_open_space_id"

        private val pushedTabDedupeMutex = Mutex()

        suspend fun claimUnseenPushedTabs(
            prefsRepo: PreferencesRepository,
            items: List<PushedTabItem>,
        ): List<PushedTabItem> = pushedTabDedupeMutex.withLock {
            if (items.isEmpty()) return@withLock emptyList()
            val valid = items.filter {
                it.url.startsWith("http://", ignoreCase = true) ||
                    it.url.startsWith("https://", ignoreCase = true)
            }
            if (valid.isEmpty()) return@withLock emptyList()
            val seen = prefsRepo.preferencesFlow.first().seenPushedTabIds
            val unseen = valid.filter { it.id !in seen }
            if (unseen.isEmpty()) return@withLock emptyList()
            prefsRepo.setSeenPushedTabIds((seen + unseen.map { it.id }).distinct().takeLast(50))
            unseen
        }

        fun getNotificationStatus(context: Context): NotificationStatus {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                val granted = ContextCompat.checkSelfPermission(
                    context,
                    Manifest.permission.POST_NOTIFICATIONS,
                ) == PackageManager.PERMISSION_GRANTED
                if (!granted) return NotificationStatus.MISSING_RUNTIME_PERMISSION
            }
            if (!NotificationManagerCompat.from(context).areNotificationsEnabled()) {
                return NotificationStatus.APP_NOTIFICATIONS_DISABLED
            }
            ensureChannel(context)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
                val channel = nm?.getNotificationChannel(CHANNEL_ID)
                if (channel != null && channel.importance == NotificationManager.IMPORTANCE_NONE) {
                    return NotificationStatus.CHANNEL_BLOCKED
                }
            }
            return NotificationStatus.READY
        }

        fun hasNotificationPermission(context: Context): Boolean =
            getNotificationStatus(context) == NotificationStatus.READY

        fun openNotificationSettings(context: Context) {
            val status = getNotificationStatus(context)
            val intent = if (status == NotificationStatus.CHANNEL_BLOCKED && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                Intent(Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS).apply {
                    putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
                    putExtra(Settings.EXTRA_CHANNEL_ID, CHANNEL_ID)
                }
            } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).apply {
                    putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
                }
            } else {
                Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
                    data = Uri.fromParts("package", context.packageName, null)
                }
            }
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            runCatching { context.startActivity(intent) }.onFailure {
                runCatching {
                    val fallback = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
                        data = Uri.fromParts("package", context.packageName, null)
                        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    }
                    context.startActivity(fallback)
                }
            }
        }

        fun schedule(context: Context, enabled: Boolean) {
            val wm = WorkManager.getInstance(context.applicationContext)
            if (!enabled) {
                wm.cancelUniqueWork(WORK_NAME)
                wm.cancelUniqueWork(IMMEDIATE_WORK_NAME)
                return
            }
            ensureChannel(context)
            val fcmActive = FcmTokenRegistrar.isFcmConfigured(context)
            val constraints = Constraints.Builder()
                .setRequiredNetworkType(NetworkType.CONNECTED)
                .apply {
                    if (fcmActive) setRequiresBatteryNotLow(true)
                }
                .build()
            val intervalMinutes = if (fcmActive) 30L else 15L
            val req = PeriodicWorkRequestBuilder<QSyncNotificationWorker>(intervalMinutes, TimeUnit.MINUTES)
                .setConstraints(constraints)
                .build()
            wm.enqueueUniquePeriodicWork(WORK_NAME, ExistingPeriodicWorkPolicy.UPDATE, req)
        }

        fun scheduleBurstChecks(context: Context, step: Int = 0) {
            val wm = WorkManager.getInstance(context.applicationContext)
            val constraints = Constraints.Builder()
                .setRequiredNetworkType(NetworkType.CONNECTED)
                .build()
            val delaySec = if (step <= 0) 8L else 25L
            val req = OneTimeWorkRequestBuilder<QSyncNotificationWorker>()
                .setConstraints(constraints)
                .setInitialDelay(delaySec, TimeUnit.SECONDS)
                .setInputData(workDataOf(KEY_BURST_STEP to step))
                .build()
            wm.enqueueUniqueWork(IMMEDIATE_WORK_NAME, ExistingWorkPolicy.REPLACE, req)
        }

        fun scheduleImmediateCheck(context: Context) {
            scheduleBurstChecks(context, step = 0)
        }

        fun ensureChannel(context: Context) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
                runCatching { nm.deleteNotificationChannel("qbrowse_qsync_bg_listener") }
                runCatching { nm.cancel(991041) }
                val soundUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)
                val audioAttrs = AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_NOTIFICATION)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .build()
                val channel = NotificationChannel(
                    CHANNEL_ID,
                    "QSync Tab Push Alerts",
                    NotificationManager.IMPORTANCE_HIGH,
                ).apply {
                    description = "Heads-up alerts when tabs are sent to this phone via QSync"
                    enableVibration(true)
                    enableLights(true)
                    setShowBadge(true)
                    lockscreenVisibility = Notification.VISIBILITY_PUBLIC
                    setSound(soundUri, audioAttrs)
                }
                nm.createNotificationChannel(channel)
            }
        }

        fun postNewTabsNotification(
            context: Context,
            title: String,
            url: String,
            count: Int,
            sourceName: String = "Desktop",
            notificationId: Int = url.hashCode(),
            spaceId: String? = null,
        ): Boolean {
            if (!hasNotificationPermission(context)) {
                return false
            }
            ensureChannel(context)
            val intent = Intent(Intent.ACTION_VIEW, Uri.parse(url), context, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
                putExtra(EXTRA_OPEN_IN_NEW_TAB, true)
                if (!spaceId.isNullOrBlank()) {
                    putExtra(EXTRA_SPACE_ID, spaceId)
                }
            }
            val pendingIntent = PendingIntent.getActivity(
                context,
                notificationId,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )
            val headline = if (count == 1) "Tab from $sourceName: $title" else "$count tabs sent from $sourceName"
            val notif = NotificationCompat.Builder(context, CHANNEL_ID)
                .setSmallIcon(R.drawable.qbrowse_logo)
                .setColor(0xFF6366F1.toInt())
                .setContentTitle(headline)
                .setContentText(url)
                .setStyle(NotificationCompat.BigTextStyle().bigText(url))
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setCategory(NotificationCompat.CATEGORY_MESSAGE)
                .setDefaults(NotificationCompat.DEFAULT_ALL)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setContentIntent(pendingIntent)
                .addAction(0, "Open Tab", pendingIntent)
                .setAutoCancel(true)
                .build()

            return runCatching {
                NotificationManagerCompat.from(context).notify(notificationId, notif)
                true
            }.getOrDefault(false)
        }

        fun postTestNotification(context: Context): Boolean {
            if (!hasNotificationPermission(context)) {
                return false
            }
            ensureChannel(context)
            val launchIntent = Intent(context, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
            }
            val testNotifId = 991042
            val pendingIntent = PendingIntent.getActivity(
                context,
                testNotifId,
                launchIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )
            val notif = NotificationCompat.Builder(context, CHANNEL_ID)
                .setSmallIcon(R.drawable.qbrowse_logo)
                .setColor(0xFF6366F1.toInt())
                .setContentTitle("QSync Push Active")
                .setContentText("Push notifications from QBrowse Desktop are working!")
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setCategory(NotificationCompat.CATEGORY_STATUS)
                .setDefaults(NotificationCompat.DEFAULT_ALL)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setContentIntent(pendingIntent)
                .setAutoCancel(true)
                .build()

            return runCatching {
                val nmc = NotificationManagerCompat.from(context)
                nmc.cancel(testNotifId)
                nmc.notify(testNotifId, notif)
                true
            }.getOrDefault(false)
        }
    }
}
