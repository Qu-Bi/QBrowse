package com.qbrowse.android.data

import android.content.Context
import android.os.Handler
import android.os.Looper
import com.google.firebase.messaging.FirebaseMessaging
import com.qbrowse.android.BuildConfig
import com.qbrowse.android.engine.GeckoEngine
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import org.mozilla.geckoview.GeckoResult
import org.mozilla.geckoview.WebPushDelegate
import org.mozilla.geckoview.WebPushSubscription
import java.security.SecureRandom
import java.util.Base64
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import kotlin.coroutines.resume

@Serializable
data class StoredWebPushSubscription(
    val scope: String,
    val channelId: String,
    val endpoint: String,
    val manageSecret: String,
    val appServerKeyB64: String = "",
    val publicKeyB64: String,
    val privateKeyPkcs8B64: String,
    val authSecretB64: String,
)

/**
 * Bridges W3C Push API (`pushManager.subscribe`) in GeckoView to Firebase Cloud Messaging
 * via QBrowse's zero-knowledge `webPushRelay` Cloud Function v2.
 */
object WebPushManager {
    private const val PREFS_NAME = "qbrowse_web_push"
    private const val KEY_SUBSCRIPTIONS = "subscriptions_json"
    private val JSON_MEDIA = "application/json; charset=utf-8".toMediaType()
    private val json = Json { ignoreUnknownKeys = true; encodeDefaults = true }
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val random = SecureRandom()
    private val storeLock = Any()

    private val httpClient: OkHttpClient by lazy {
        OkHttpClient.Builder()
            .connectTimeout(10, TimeUnit.SECONDS)
            .readTimeout(12, TimeUnit.SECONDS)
            .writeTimeout(10, TimeUnit.SECONDS)
            .build()
    }

    private fun relayBaseUrl(): String {
        val projectId = BuildConfig.FIREBASE_PROJECT_ID.trim().ifBlank { "qbrowse-74811" }
        return "https://europe-west1-$projectId.cloudfunctions.net/webPushRelay"
    }

    fun createDelegate(context: Context): WebPushDelegate {
        val appCtx = context.applicationContext
        return object : WebPushDelegate {
            override fun onSubscribe(scopeUri: String, appServerKey: ByteArray?): GeckoResult<WebPushSubscription> {
                val result = GeckoResult<WebPushSubscription>()
                scope.launch {
                    runCatching {
                        val fcmToken = fetchFcmToken(appCtx)
                            ?: error("FCM not available for Web Push")
                        val existing = loadSubscriptions(appCtx).firstOrNull { it.scope == scopeUri }
                        val keys = WebPushCrypto.generateKeys()
                        val manageSecret = generateManageSecret()

                        val payload = JSONObject()
                            .put("fcmToken", fcmToken)
                            .put("scope", scopeUri)
                            .put("manageSecret", manageSecret)
                        if (existing != null) {
                            payload.put("oldChannelId", existing.channelId)
                        }

                        val req = Request.Builder()
                            .url("${relayBaseUrl()}/register")
                            .post(payload.toString().toRequestBody(JSON_MEDIA))
                            .build()

                        val respJson = httpClient.newCall(req).execute().use { resp ->
                            if (!resp.isSuccessful) {
                                error("webPushRelay register HTTP ${resp.code}")
                            }
                            JSONObject(resp.body?.string().orEmpty())
                        }
                        val channelId = respJson.optString("channelId").trim()
                        val endpoint = respJson.optString("endpoint").trim()
                        require(channelId.isNotBlank() && endpoint.isNotBlank()) {
                            "Invalid register response"
                        }

                        val stored = StoredWebPushSubscription(
                            scope = scopeUri,
                            channelId = channelId,
                            endpoint = endpoint,
                            manageSecret = manageSecret,
                            appServerKeyB64 = appServerKey?.let { encodeB64(it) }.orEmpty(),
                            publicKeyB64 = encodeB64(keys.publicKey65),
                            privateKeyPkcs8B64 = encodeB64(keys.privateKeyPkcs8),
                            authSecretB64 = encodeB64(keys.authSecret16),
                        )
                        upsertSubscription(appCtx, stored)
                        WebPushSubscription(
                            scopeUri,
                            endpoint,
                            appServerKey,
                            keys.publicKey65,
                            keys.authSecret16,
                        )
                    }.onSuccess { sub ->
                        Handler(Looper.getMainLooper()).post { result.complete(sub) }
                    }.onFailure { err ->
                        Handler(Looper.getMainLooper()).post { result.completeExceptionally(err) }
                    }
                }
                return result
            }

            override fun onGetSubscription(scopeUri: String): GeckoResult<WebPushSubscription> {
                val stored = loadSubscriptions(appCtx).firstOrNull { it.scope == scopeUri }
                    ?: return GeckoResult.fromValue(null)
                val sub = runCatching {
                    WebPushSubscription(
                        stored.scope,
                        stored.endpoint,
                        stored.appServerKeyB64.takeIf { it.isNotBlank() }?.let { decodeB64(it) },
                        decodeB64(stored.publicKeyB64),
                        decodeB64(stored.authSecretB64),
                    )
                }.getOrNull()
                return GeckoResult.fromValue(sub)
            }

            override fun onUnsubscribe(scopeUri: String): GeckoResult<Void> {
                val removed = removeSubscription(appCtx, scopeUri)
                if (removed != null) {
                    scope.launch {
                        runCatching {
                            val payload = JSONObject()
                                .put("channelId", removed.channelId)
                                .put("manageSecret", removed.manageSecret)
                            val req = Request.Builder()
                                .url("${relayBaseUrl()}/unregister")
                                .post(payload.toString().toRequestBody(JSON_MEDIA))
                                .build()
                            httpClient.newCall(req).execute().close()
                        }
                    }
                }
                return GeckoResult.fromValue(null)
            }
        }
    }

    fun handleIncomingFcmPush(context: Context, data: Map<String, String>) {
        val appCtx = context.applicationContext
        val channelId = data["channelId"].orEmpty().trim()
        val scopeUri = data["scope"].orEmpty().trim()
        val stored = loadSubscriptions(appCtx).firstOrNull {
            (channelId.isNotBlank() && it.channelId == channelId) ||
                (scopeUri.isNotBlank() && it.scope == scopeUri)
        } ?: return

        val bodyB64 = data["body_b64"].orEmpty().trim()
        val rawBody = if (bodyB64.isNotBlank()) {
            runCatching { Base64.getDecoder().decode(bodyB64) }.getOrNull() ?: ByteArray(0)
        } else {
            ByteArray(0)
        }
        val decrypted = if (rawBody.isNotEmpty()) {
            WebPushCrypto.decryptPayload(
                privateKeyPkcs8 = decodeB64(stored.privateKeyPkcs8B64),
                uaPublicKey65 = decodeB64(stored.publicKeyB64),
                authSecret16 = decodeB64(stored.authSecretB64),
                body = rawBody,
                contentEncoding = data["encoding"].orEmpty(),
                cryptoKeyHeader = data["crypto_key"].orEmpty(),
                encryptionHeader = data["encryption"].orEmpty(),
            )
        } else {
            null
        }

        WebNotificationManager.ensureChannel(appCtx)
        val latch = CountDownLatch(1)
        val listener: () -> Unit = { latch.countDown() }
        WebNotificationManager.addOneShotShownListener(listener)
        try {
            Handler(Looper.getMainLooper()).post {
                runCatching {
                    val controller = GeckoEngine.getRuntime(appCtx).webPushController
                    if (decrypted != null) {
                        controller.onPushEvent(stored.scope, decrypted)
                    } else {
                        controller.onPushEvent(stored.scope)
                    }
                }
            }
            // Wait briefly so Android keeps the FCM worker alive while Gecko runs the Service Worker
            runCatching { latch.await(4500L, TimeUnit.MILLISECONDS) }
        } finally {
            WebNotificationManager.removeShownListener(listener)
        }
    }

    fun onFcmTokenRotated(context: Context, newToken: String) {
        if (newToken.isBlank()) return
        val appCtx = context.applicationContext
        val subs = loadSubscriptions(appCtx)
        if (subs.isEmpty()) return
        runCatching {
            val arr = JSONArray()
            subs.take(50).forEach { s ->
                arr.put(
                    JSONObject()
                        .put("channelId", s.channelId)
                        .put("manageSecret", s.manageSecret),
                )
            }
            val payload = JSONObject()
                .put("newFcmToken", newToken)
                .put("channels", arr)
            val req = Request.Builder()
                .url("${relayBaseUrl()}/refresh-token")
                .post(payload.toString().toRequestBody(JSON_MEDIA))
                .build()
            httpClient.newCall(req).execute().close()
        }
    }

    private suspend fun fetchFcmToken(context: Context): String? {
        if (!FcmTokenRegistrar.isFcmConfigured(context)) return null
        return withTimeoutOrNull(10_000L) {
            runCatching {
                suspendCancellableCoroutine<String?> { cont ->
                    FirebaseMessaging.getInstance().token.addOnCompleteListener { task ->
                        if (cont.isActive) {
                            cont.resume(if (task.isSuccessful) task.result else null)
                        }
                    }
                }
            }.getOrNull()
        }
    }

    private fun generateManageSecret(): String {
        val bytes = ByteArray(24)
        random.nextBytes(bytes)
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes)
    }

    private fun encodeB64(bytes: ByteArray): String = Base64.getEncoder().encodeToString(bytes)
    private fun decodeB64(raw: String): ByteArray = Base64.getDecoder().decode(raw)

    private fun loadSubscriptions(context: Context): List<StoredWebPushSubscription> =
        synchronized(storeLock) {
            val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            val raw = prefs.getString(KEY_SUBSCRIPTIONS, null) ?: return emptyList()
            val decoded = SecretCrypto.decrypt(raw)
            if (decoded.isBlank()) return emptyList()
            runCatching { json.decodeFromString<List<StoredWebPushSubscription>>(decoded) }.getOrDefault(emptyList())
        }

    private fun saveSubscriptions(context: Context, list: List<StoredWebPushSubscription>) {
        synchronized(storeLock) {
            val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            val encrypted = SecretCrypto.encrypt(json.encodeToString(list))
            prefs.edit().putString(KEY_SUBSCRIPTIONS, encrypted).apply()
        }
    }

    private fun upsertSubscription(context: Context, sub: StoredWebPushSubscription) {
        synchronized(storeLock) {
            val next = loadSubscriptions(context).filterNot { it.scope == sub.scope } + sub
            saveSubscriptions(context, next)
        }
    }

    private fun removeSubscription(context: Context, scopeUri: String): StoredWebPushSubscription? =
        synchronized(storeLock) {
            val current = loadSubscriptions(context)
            val removed = current.firstOrNull { it.scope == scopeUri }
            if (removed != null) {
                saveSubscriptions(context, current.filterNot { it.scope == scopeUri })
            }
            removed
        }
}
