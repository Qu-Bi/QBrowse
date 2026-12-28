package com.qbrowse.android.data

import android.content.Context
import android.provider.Settings
import com.google.firebase.FirebaseApp
import com.google.firebase.messaging.FirebaseMessaging
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withTimeoutOrNull
import kotlin.coroutines.resume

class QSyncFirebaseMessagingService : FirebaseMessagingService() {
    override fun onNewToken(token: String) {
        if (token.isBlank()) return
        runCatching {
            runBlocking(Dispatchers.IO) {
                withTimeoutOrNull(12_000L) {
                    WebPushManager.onFcmTokenRotated(applicationContext, token)
                    val prefsRepo = PreferencesRepository(applicationContext)
                    val stored = prefsRepo.preferencesFlow.first()
                    val session = stored.qSyncSession
                    if (
                        session.uid.isBlank() ||
                        session.refreshToken.isBlank() ||
                        session.passphrase.isBlank() ||
                        !stored.qSyncPrefs.pushNotificationsEnabled
                    ) {
                        return@withTimeoutOrNull
                    }
                    val refreshed = QSyncClient.refreshIdToken(session.refreshToken)
                    if (!refreshed.ok) return@withTimeoutOrNull
                    if (refreshed.refreshToken.isNotBlank() && refreshed.refreshToken != session.refreshToken) {
                        prefsRepo.saveQSyncSession(session.copy(refreshToken = refreshed.refreshToken))
                    }
                    val devId = runCatching {
                        Settings.Secure.getString(applicationContext.contentResolver, Settings.Secure.ANDROID_ID)
                    }.getOrNull()?.take(10) ?: "pixel"
                    QSyncClient.saveFcmToken(
                        uid = session.uid,
                        idToken = refreshed.idToken,
                        deviceKey = "android_$devId",
                        token = token,
                    )
                }
            }
        }
    }

    override fun onMessageReceived(message: RemoteMessage) {
        val type = message.data["type"].orEmpty()
        if (type == "web_push") {
            WebPushManager.handleIncomingFcmPush(applicationContext, message.data)
            return
        }
        if (type.isNotBlank() && type != "qsync_wake" && type != "qsync_tab") {
            return
        }
        runCatching {
            runBlocking(Dispatchers.IO) {
                withTimeoutOrNull(15_000L) {
                    val prefsRepo = PreferencesRepository(applicationContext)
                    val stored = prefsRepo.preferencesFlow.first()
                    val session = stored.qSyncSession
                    if (
                        session.uid.isBlank() ||
                        session.refreshToken.isBlank() ||
                        session.passphrase.isBlank() ||
                        !stored.qSyncPrefs.pushNotificationsEnabled
                    ) {
                        return@withTimeoutOrNull
                    }
                    val refreshed = QSyncClient.refreshIdToken(session.refreshToken)
                    if (!refreshed.ok) return@withTimeoutOrNull
                    if (refreshed.refreshToken.isNotBlank() && refreshed.refreshToken != session.refreshToken) {
                        prefsRepo.saveQSyncSession(session.copy(refreshToken = refreshed.refreshToken))
                    }
                    val devId = runCatching {
                        Settings.Secure.getString(applicationContext.contentResolver, Settings.Secure.ANDROID_ID)
                    }.getOrNull()?.take(10) ?: "pixel"
                    val pushed = QSyncClient.pullPushedTabsOnly(
                        uid = session.uid,
                        idToken = refreshed.idToken,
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
                            spaceId = first.spaceId,
                        )
                    }
                }
            }
        }
    }
}

object FcmTokenRegistrar {
    fun isFcmConfigured(context: Context): Boolean = runCatching {
        FirebaseApp.getApps(context.applicationContext).isNotEmpty()
    }.getOrDefault(false)

    suspend fun syncTokenToFirestore(
        context: Context,
        uid: String,
        idToken: String,
        deviceId: String,
        enabled: Boolean,
    ) {
        if (uid.isBlank() || idToken.isBlank() || deviceId.isBlank()) return
        if (!isFcmConfigured(context)) return

        val deviceKey = "android_$deviceId"
        if (!enabled) {
            QSyncClient.removeFcmToken(uid, idToken, deviceKey)
            return
        }
        val token = runCatching {
            suspendCancellableCoroutine<String?> { cont ->
                FirebaseMessaging.getInstance().token.addOnCompleteListener { task ->
                    if (cont.isActive) {
                        cont.resume(if (task.isSuccessful) task.result else null)
                    }
                }
            }
        }.getOrNull()
        if (!token.isNullOrBlank()) {
            QSyncClient.saveFcmToken(uid, idToken, deviceKey, token)
        }
    }
}
