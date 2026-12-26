package com.qbrowse.android.data

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import com.qbrowse.android.MainActivity
import com.qbrowse.android.R
import kotlinx.coroutines.flow.first
import java.util.concurrent.TimeUnit

class QSyncNotificationWorker(
    appContext: Context,
    workerParams: WorkerParameters,
) : CoroutineWorker(appContext, workerParams) {

    override suspend fun doWork(): Result {
        val prefsRepo = PreferencesRepository(applicationContext)
        val stored = prefsRepo.preferencesFlow.first()
        val session = stored.qSyncSession
        if (session.uid.isBlank() || session.refreshToken.isBlank() || !stored.qSyncPrefs.pushNotificationsEnabled) {
            return Result.success()
        }

        val refreshed = QSyncClient.refreshIdToken(session.refreshToken)
        if (!refreshed.ok) return Result.retry()

        val updatedSession = session.copy(refreshToken = refreshed.refreshToken)
        prefsRepo.saveQSyncSession(updatedSession)

        val devId = runCatching {
            android.provider.Settings.Secure.getString(applicationContext.contentResolver, android.provider.Settings.Secure.ANDROID_ID)
        }.getOrNull()?.take(10) ?: "pixel"
        val pull = QSyncClient.pullAndDecryptUserDoc(session.uid, refreshed.idToken, session.passphrase, currentAndroidDeviceId = devId)
        if (!pull.ok) return Result.retry()

        val seenPushIds = stored.seenPushedTabIds
        val unseenPushed = pull.pushedTabs.filter { it.id !in seenPushIds }
        if (unseenPushed.isNotEmpty()) {
            prefsRepo.setSeenPushedTabIds((seenPushIds + unseenPushed.map { it.id }).distinct().takeLast(50))
            val firstPush = unseenPushed.first()
            postNewTabsNotification(
                context = applicationContext,
                title = firstPush.title,
                url = firstPush.url,
                count = unseenPushed.size,
                sourceName = firstPush.fromDeviceName,
            )
            return Result.success()
        }

        val currentUrls = pull.desktopTabs.map { it.url }.toSet()
        val seenUrls = stored.lastNotifiedDesktopTabUrls
        val newTabs = if (seenUrls.isEmpty()) {
            emptyList()
        } else {
            pull.desktopTabs.filter { !seenUrls.contains(it.url) }
        }
        prefsRepo.setLastNotifiedDesktopTabUrls(currentUrls)

        if (newTabs.isNotEmpty()) {
            postNewTabsNotification(
                context = applicationContext,
                title = newTabs.first().title,
                url = newTabs.first().url,
                count = newTabs.size,
            )
        }
        return Result.success()
    }

    companion object {
        private const val WORK_NAME = "qbrowse_qsync_push_sync"
        const val CHANNEL_ID = "qbrowse_qsync_push"

        fun schedule(context: Context, enabled: Boolean) {
            val wm = WorkManager.getInstance(context.applicationContext)
            if (!enabled) {
                wm.cancelUniqueWork(WORK_NAME)
                return
            }
            val constraints = Constraints.Builder()
                .setRequiredNetworkType(NetworkType.CONNECTED)
                .build()
            val req = PeriodicWorkRequestBuilder<QSyncNotificationWorker>(15, TimeUnit.MINUTES)
                .setConstraints(constraints)
                .build()
            wm.enqueueUniquePeriodicWork(WORK_NAME, ExistingPeriodicWorkPolicy.UPDATE, req)
        }

        fun ensureChannel(context: Context) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
                val channel = NotificationChannel(
                    CHANNEL_ID,
                    "QSync Cloud Push",
                    NotificationManager.IMPORTANCE_DEFAULT,
                ).apply {
                    description = "Notifications when tabs or items are pushed from QBrowse Desktop"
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
        ) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
                ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
            ) {
                return
            }
            ensureChannel(context)
            val intent = Intent(Intent.ACTION_VIEW, Uri.parse(url), context, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
            }
            val pendingIntent = PendingIntent.getActivity(
                context,
                url.hashCode(),
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )
            val headline = if (count == 1) "Tab from $sourceName: $title" else "$count tabs sent from $sourceName"
            val notif = NotificationCompat.Builder(context, CHANNEL_ID)
                .setSmallIcon(R.drawable.qbrowse_logo)
                .setContentTitle(headline)
                .setContentText(url)
                .setContentIntent(pendingIntent)
                .setAutoCancel(true)
                .build()

            runCatching {
                NotificationManagerCompat.from(context).notify(url.hashCode(), notif)
            }
        }
    }
}
