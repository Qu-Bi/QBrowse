package com.qbrowse.android.data

import com.qbrowse.android.BuildConfig
import com.qbrowse.android.model.BookmarkEntry
import com.qbrowse.android.model.BrowserTab
import com.qbrowse.android.model.CustomSpace
import com.qbrowse.android.model.DesktopSyncedTab
import com.qbrowse.android.model.HistoryEntry
import com.qbrowse.android.model.PinnedSite
import com.qbrowse.android.model.PushedTabItem
import com.qbrowse.android.model.QSyncProfile
import com.qbrowse.android.model.SpaceCustomization
import com.qbrowse.android.model.SpaceType
import com.qbrowse.android.model.SyncedDeviceInfo
import com.qbrowse.android.model.VaultCredentialItem
import com.qbrowse.android.model.extractHost
import com.qbrowse.android.model.spaceTypeFromId
import com.qbrowse.android.nativecore.QBrowseNativeBridge
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.time.Instant
import java.util.concurrent.TimeUnit

data class QSyncAuthResult(
    val ok: Boolean,
    val uid: String = "",
    val email: String = "",
    val idToken: String = "",
    val refreshToken: String = "",
    val error: String? = null,
)

data class SyncedDesktopSettings(
    val accentColorHex: String? = null,
    val customWallpaperUrl: String? = null,
    val customWallpaperSource: String? = null,
    val wallpaperDimming: Float? = null,
    val blurWallpaper: Boolean? = null,
    val wallpaperBlur: Float? = null,
    val isForceDark: Boolean? = null,
    val darkExcludeMedia: Boolean? = null,
    val darkExclusions: List<String>? = null,
    val isAdblockEnabled: Boolean? = null,
    val adblockLevel: String? = null,
    val cosmetic: Boolean? = null,
    val adblockAnnoyances: Boolean? = null,
    val adblockTelemetry: Boolean? = null,
    val adblockMalware: Boolean? = null,
    val adblockYoutubeAds: Boolean? = null,
    val httpsOnly: Boolean? = null,
    val block3rdParty: Boolean? = null,
    val dnt: Boolean? = null,
    val gpc: Boolean? = null,
    val blockPopups: Boolean? = null,
    val adblockAllowlist: List<String>? = null,
    val adblockCustomBlockedDomains: List<String>? = null,
    val searchEngine: String? = null,
    val glassBlurDp: Float? = null,
    val glassTintOpacity: Float? = null,
    val textHighlightHex: String? = null,
    val spaceCustomizations: Map<SpaceType, SpaceCustomization>? = null,
    val customSpaces: List<CustomSpace>? = null,
)

@kotlinx.serialization.Serializable
data class SyncedMobileSettings(
    val dockActions: List<String>? = null,
    val addressBarPosition: String? = null,
    val collapsePillOnScroll: Boolean? = null,
    val floatBottomPillOverPages: Boolean? = null,
    val swipePillTabs: Boolean? = null,
    val surfaceMode: String? = null,
    val preset: String? = null,
    val hapticsEnabled: Boolean? = null,
    val hideStatusBar: Boolean? = null,
    val tabSwitcherLayout: String? = null,
    val use24HourClock: Boolean? = null,
    val restoreTabsOnStartup: Boolean? = null,
    val defaultDesktopMode: Boolean? = null,
    val pageZoomPercent: Int? = null,
    val clipboardLinkSuggestions: Boolean? = null,
    val recentSearchesEnabled: Boolean? = null,
    val wifiOnlyTorrents: Boolean? = null,
    val stopSeedingOnComplete: Boolean? = null,
    val updatedAtMs: Long = 0L,
)

data class QSyncPullResult(
    val ok: Boolean,
    val error: String? = null,
    val desktopTabs: List<DesktopSyncedTab> = emptyList(),
    val remoteDevices: List<SyncedDeviceInfo> = emptyList(),
    val pushedTabs: List<PushedTabItem> = emptyList(),
    val deviceAliases: Map<String, String> = emptyMap(),
    val pinnedSites: List<PinnedSite>? = null,
    val vaultItems: List<VaultCredentialItem> = emptyList(),
    val vaultDeletedIds: Set<String> = emptySet(),
    val historyEntries: List<HistoryEntry> = emptyList(),
    val bookmarks: List<BookmarkEntry> = emptyList(),
    val siteNotes: Map<String, String> = emptyMap(),
    val syncedSettings: SyncedDesktopSettings? = null,
    val syncedMobileSettings: SyncedMobileSettings? = null,
    val syncedProfile: QSyncProfile? = null,
    val customSpaces: List<CustomSpace>? = null,
)

/**
 * Real Firebase Auth + Firestore REST + Rust AES-256-GCM E2EE sync client.
 * 100% compatible with QBrowse Desktop's `users/{uid}` Firestore schema.
 */
object QSyncClient {
    private val jsonMedia = "application/json; charset=utf-8".toMediaType()
    private val http = OkHttpClient.Builder()
        .connectTimeout(8, TimeUnit.SECONDS)
        .readTimeout(12, TimeUnit.SECONDS)
        .build()

    val isConfigured: Boolean
        get() = BuildConfig.FIREBASE_API_KEY.isNotBlank() && BuildConfig.FIREBASE_PROJECT_ID.isNotBlank()

    fun defaultAndroidDeviceName(): String {
        val model = android.os.Build.MODEL.orEmpty().trim()
        val mfg = android.os.Build.MANUFACTURER.orEmpty().trim().replaceFirstChar { it.uppercase() }
        if (model.isBlank()) return "QBrowse Android"
        return if (mfg.isNotBlank() && !model.startsWith(mfg, ignoreCase = true)) "$mfg $model" else model
    }

    fun inferDevicePlatform(rawPlatform: String?, deviceId: String, deviceName: String): Pair<String, String> {
        val p = rawPlatform?.trim()?.lowercase().orEmpty()
        when (p) {
            "win32", "windows", "win" -> return "windows" to "Windows"
            "linux" -> return "linux" to "Linux"
            "darwin", "macos", "mac", "osx" -> return "macos" to "macOS"
            "android" -> return "android" to "Android"
            "ios", "iphone", "ipad" -> return "ios" to "iOS"
        }
        val idLow = deviceId.trim().lowercase()
        if (idLow.startsWith("android_")) return "android" to "Android"
        if (idLow.startsWith("ios_")) return "ios" to "iOS"
        val nameLow = deviceName.trim().lowercase()
        return when {
            Regex("\\b(android|pixel|galaxy|samsung|oneplus|xiaomi|redmi|poco|phone|mobile)\\b").containsMatchIn(nameLow) -> "android" to "Android"
            Regex("\\b(iphone|ipad|ios)\\b").containsMatchIn(nameLow) -> "ios" to "iOS"
            Regex("\\b(linux|ubuntu|arch|fedora|debian|manjaro|nixos|cachyos|endeavouros)\\b").containsMatchIn(nameLow) -> "linux" to "Linux"
            Regex("\\b(macos|macbook|imac|mac studio|mac mini|mac)\\b").containsMatchIn(nameLow) -> "macos" to "macOS"
            Regex("\\b(windows|win10|win11|win32|surface)\\b").containsMatchIn(nameLow) -> "windows" to "Windows"
            else -> "unknown" to "Desktop"
        }
    }

    private fun parseAllPushedTabsFromFields(
        fields: JSONObject,
        passphrase: String,
        ownDevKey: String,
        rawAndroidDeviceId: String,
    ): List<PushedTabItem> {
        val collected = mutableListOf<PushedTabItem>()
        val inboxFields = fields.optJSONObject("deviceInbox")
            ?.optJSONObject("mapValue")
            ?.optJSONObject("fields")
        if (inboxFields != null) {
            val candidateKeys = buildList {
                if (ownDevKey.isNotBlank()) add(ownDevKey)
                if (rawAndroidDeviceId.isNotBlank() && rawAndroidDeviceId != ownDevKey) add(rawAndroidDeviceId)
            }
            for (key in candidateKeys) {
                val plain = decryptEncryptedContainer(inboxFields.optJSONObject(key), passphrase)
                if (plain != null) {
                    collected.addAll(parsePushedTabsPayload(plain, ownDevKey, rawAndroidDeviceId))
                }
            }
        }
        val broadcastPlain = decryptEncryptedContainer(fields.optJSONObject("pushedTabs"), passphrase)
        if (broadcastPlain != null) {
            collected.addAll(parsePushedTabsPayload(broadcastPlain, ownDevKey, rawAndroidDeviceId))
        }
        return collected
            .distinctBy { it.id }
            .sortedByDescending { it.timestampMs }
    }

    private fun parsePushedTabsPayload(
        rawJson: String,
        ownDevKey: String,
        rawAndroidDeviceId: String,
    ): List<PushedTabItem> {
        val trimmed = rawJson.trimStart()
        if (!trimmed.startsWith("{")) return emptyList()
        return runCatching {
            val obj = JSONObject(trimmed)
            val fromId = obj.optNonNullString("fromDeviceId").orEmpty()
            if (fromId.isNotBlank() && (fromId == ownDevKey || fromId == rawAndroidDeviceId)) {
                return@runCatching emptyList()
            }
            val targetId = obj.optNonNullString("targetDeviceId")
            if (!targetId.isNullOrBlank() && targetId != ownDevKey && targetId != rawAndroidDeviceId) {
                return@runCatching emptyList()
            }
            val fromName = obj.optNonNullString("deviceName") ?: "QBrowse Device"
            val ts = obj.optLong("lastSynced", System.currentTimeMillis())
            val arr = obj.optJSONArray("tabs") ?: return@runCatching emptyList()
            val out = mutableListOf<PushedTabItem>()
            for (i in 0 until arr.length()) {
                val item = arr.optJSONObject(i) ?: continue
                val tabUrl = item.optString("url").trim()
                if (!tabUrl.startsWith("http://", ignoreCase = true) && !tabUrl.startsWith("https://", ignoreCase = true)) {
                    continue
                }
                val itemId = item.optString("id").ifBlank { "${ts}_${tabUrl.hashCode()}" }
                out.add(
                    PushedTabItem(
                        id = itemId,
                        title = item.optString("title").ifBlank { tabUrl },
                        url = tabUrl,
                        spaceId = item.optNonNullString("spaceId") ?: CustomSpace.PERSONAL_ID,
                        fromDeviceId = fromId,
                        fromDeviceName = fromName,
                        targetDeviceId = targetId,
                        timestampMs = ts,
                    ),
                )
            }
            out
        }.getOrDefault(emptyList())
    }

    suspend fun signIn(email: String, password: String): QSyncAuthResult = withContext(Dispatchers.IO) {
        if (!isConfigured) {
            return@withContext QSyncAuthResult(ok = false, error = "Firebase keys not found in .env at build time.")
        }
        val url = "https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${BuildConfig.FIREBASE_API_KEY}"
        val payload = JSONObject()
            .put("email", email.trim())
            .put("password", password)
            .put("returnSecureToken", true)
            .toString()
        executeAuthRequest(url, payload, email.trim())
    }

    suspend fun signUp(email: String, password: String): QSyncAuthResult = withContext(Dispatchers.IO) {
        if (!isConfigured) {
            return@withContext QSyncAuthResult(ok = false, error = "Firebase keys not found in .env at build time.")
        }
        val url = "https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${BuildConfig.FIREBASE_API_KEY}"
        val payload = JSONObject()
            .put("email", email.trim())
            .put("password", password)
            .put("returnSecureToken", true)
            .toString()
        executeAuthRequest(url, payload, email.trim())
    }

    suspend fun refreshIdToken(refreshToken: String): QSyncAuthResult = withContext(Dispatchers.IO) {
        if (!isConfigured || refreshToken.isBlank()) {
            return@withContext QSyncAuthResult(ok = false, error = "Missing refresh token")
        }
        val url = "https://securetoken.googleapis.com/v1/token?key=${BuildConfig.FIREBASE_API_KEY}"
        val body = "grant_type=refresh_token&refresh_token=${java.net.URLEncoder.encode(refreshToken, "UTF-8")}"
        runCatching {
            val req = Request.Builder()
                .url(url)
                .post(body.toRequestBody("application/x-www-form-urlencoded".toMediaType()))
                .build()
            http.newCall(req).execute().use { resp ->
                val text = resp.body?.string().orEmpty()
                val obj = JSONObject(text)
                if (!resp.isSuccessful) {
                    return@use QSyncAuthResult(ok = false, error = obj.optJSONObject("error")?.optString("message") ?: "Session expired")
                }
                QSyncAuthResult(
                    ok = true,
                    uid = obj.optString("user_id"),
                    idToken = obj.optString("id_token"),
                    refreshToken = obj.optString("refresh_token", refreshToken),
                )
            }
        }.getOrElse { QSyncAuthResult(ok = false, error = it.message ?: "Network error") }
    }

    private fun executeAuthRequest(url: String, payload: String, email: String): QSyncAuthResult {
        return runCatching {
            val req = Request.Builder().url(url).post(payload.toRequestBody(jsonMedia)).build()
            http.newCall(req).execute().use { resp ->
                val text = resp.body?.string().orEmpty()
                val obj = JSONObject(text)
                if (!resp.isSuccessful) {
                    val rawMsg = obj.optJSONObject("error")?.optString("message") ?: "Authentication failed"
                    val friendly = when {
                        rawMsg.contains("INVALID_LOGIN_CREDENTIALS") || rawMsg.contains("INVALID_PASSWORD") -> "Invalid email or password"
                        rawMsg.contains("EMAIL_EXISTS") -> "Account already exists — try Sign In"
                        rawMsg.contains("WEAK_PASSWORD") -> "Password must be at least 6 characters"
                        else -> rawMsg
                    }
                    return@use QSyncAuthResult(ok = false, error = friendly)
                }
                QSyncAuthResult(
                    ok = true,
                    uid = obj.optString("localId"),
                    email = obj.optString("email", email),
                    idToken = obj.optString("idToken"),
                    refreshToken = obj.optString("refreshToken"),
                )
            }
        }.getOrElse { QSyncAuthResult(ok = false, error = it.message ?: "Network error") }
    }

    suspend fun pullAndDecryptUserDoc(
        uid: String,
        idToken: String,
        passphrase: String,
        currentAndroidDeviceId: String = "",
    ): QSyncPullResult = withContext(Dispatchers.IO) {
        if (!isConfigured || uid.isBlank() || idToken.isBlank()) {
            return@withContext QSyncPullResult(ok = false, error = "Not authenticated")
        }
        val url = "https://firestore.googleapis.com/v1/projects/${BuildConfig.FIREBASE_PROJECT_ID}/databases/(default)/documents/users/$uid"
        runCatching {
            val req = Request.Builder()
                .url(url)
                .header("Authorization", "Bearer $idToken")
                .get()
                .build()
            http.newCall(req).execute().use { resp ->
                val text = resp.body?.string().orEmpty()
                if (resp.code == 404) {
                    return@use QSyncPullResult(ok = true)
                }
                if (!resp.isSuccessful) {
                    return@use QSyncPullResult(ok = false, error = "Cloud sync HTTP ${resp.code}")
                }
                val doc = JSONObject(text)
                val fields = doc.optJSONObject("fields") ?: return@use QSyncPullResult(ok = true)

                val desktopTabs = mutableListOf<DesktopSyncedTab>()
                var devicePinnedResult: ParsedPinsResult? = null
                var newestDevicePinnedTs = -1L
                var spacesFromDevices: List<CustomSpace>? = null
                var pinnedSites: List<PinnedSite>? = null
                val vaultItems = mutableListOf<VaultCredentialItem>()
                val historyEntries = mutableListOf<HistoryEntry>()

                // 0. Parse deviceAliases map so renamed devices show consistently across Desktop & Mobile
                val deviceAliases = mutableMapOf<String, String>()
                val aliasFields = fields.optJSONObject("deviceAliases")
                    ?.optJSONObject("mapValue")
                    ?.optJSONObject("fields")
                if (aliasFields != null) {
                    val aliasKeys = aliasFields.keys()
                    while (aliasKeys.hasNext()) {
                        val k = aliasKeys.next()
                        val v = aliasFields.optJSONObject(k)?.optString("stringValue")?.trim().orEmpty()
                        if (v.isNotBlank()) deviceAliases[k] = v
                    }
                }

                // 1. Decrypt `devices` map (tabs & metadata per desktop/device)
                val remoteDevices = mutableListOf<SyncedDeviceInfo>()
                val ownDevKey = if (currentAndroidDeviceId.isNotBlank()) "android_$currentAndroidDeviceId" else ""
                val devicesMap = fields.optJSONObject("devices")
                    ?.optJSONObject("mapValue")
                    ?.optJSONObject("fields")
                if (devicesMap != null) {
                    val keys = devicesMap.keys()
                    while (keys.hasNext()) {
                        val devId = keys.next()
                        if (ownDevKey.isNotBlank() && devId == ownDevKey) continue
                        val devFields = devicesMap.optJSONObject(devId)
                            ?.optJSONObject("mapValue")
                            ?.optJSONObject("fields") ?: continue
                        val fieldRawName = devFields.optJSONObject("deviceName")?.optString("stringValue")
                            ?: devFields.optJSONObject("name")?.optString("stringValue")
                            ?: "Desktop"
                        val fieldPlatform = devFields.optJSONObject("platform")?.optString("stringValue")
                        val fieldOsLabel = devFields.optJSONObject("osLabel")?.optString("stringValue")
                        val fieldHostname = devFields.optJSONObject("hostname")?.optString("stringValue").orEmpty()
                        val fieldLastSyncedMs = parseFirestoreTimestampMs(devFields.optJSONObject("lastSynced"))
                            ?: parseIsoToEpochMs(devFields.optJSONObject("updatedAt")?.optString("stringValue"))
                            ?: System.currentTimeMillis()
                        val encJson = decryptFirestoreField(devFields.optJSONObject("encrypted"), passphrase)
                            ?: decryptFirestoreField(devFields.optJSONObject("tabs"), passphrase)
                        val decObj = encJson?.trimStart()?.takeIf { it.startsWith("{") }?.let { runCatching { JSONObject(it) }.getOrNull() }
                        val rawDevName = decObj?.optNonNullString("deviceName") ?: fieldRawName
                        val effectiveName = deviceAliases[devId]?.takeIf { it.isNotBlank() } ?: rawDevName
                        val (plat, inferredLabel) = inferDevicePlatform(
                            rawPlatform = decObj?.optNonNullString("platform") ?: fieldPlatform,
                            deviceId = devId,
                            deviceName = rawDevName,
                        )
                        val resolvedOsLabel = decObj?.optNonNullString("osLabel") ?: fieldOsLabel?.takeIf { it.isNotBlank() } ?: inferredLabel
                        val resolvedHost = decObj?.optNonNullString("hostname") ?: fieldHostname
                        val beforeCount = desktopTabs.size
                        if (encJson != null) {
                            parseTabsJson(encJson, devId, effectiveName, fieldLastSyncedMs, desktopTabs)
                            val devPins = parsePinnedSitesJson(encJson, onlyFromObject = true)
                            if (devPins.sites.isNotEmpty() && fieldLastSyncedMs >= newestDevicePinnedTs) {
                                newestDevicePinnedTs = fieldLastSyncedMs
                                devicePinnedResult = devPins
                            }
                            if (spacesFromDevices == null) {
                                spacesFromDevices = parseCustomSpacesFromJsonString(encJson)
                            }
                        }
                        val tabCountForDev = (desktopTabs.size - beforeCount).coerceAtLeast(0)
                        remoteDevices.add(
                            SyncedDeviceInfo(
                                deviceId = devId,
                                deviceName = effectiveName,
                                platform = plat,
                                osLabel = resolvedOsLabel,
                                hostname = resolvedHost,
                                lastSyncedMs = decObj?.optLong("lastSynced", 0L)?.takeIf { it > 0L } ?: fieldLastSyncedMs,
                                tabCount = tabCountForDev,
                            ),
                        )
                    }
                }
                remoteDevices.sortByDescending { it.lastSyncedMs }

                // 2. Fallback: root `tabs.encrypted`
                val rootTabsField = fields.optJSONObject("tabs")
                val rootTabsTs = parseIsoToEpochMs(
                    rootTabsField?.optJSONObject("mapValue")?.optJSONObject("fields")
                        ?.optJSONObject("updatedAt")?.optString("stringValue"),
                ) ?: 0L
                val rootTabsPlain = decryptEncryptedContainer(rootTabsField, passphrase)
                if (desktopTabs.isEmpty() && rootTabsPlain != null) {
                    parseTabsJson(rootTabsPlain, "desktop_root", "Desktop", if (rootTabsTs > 0L) rootTabsTs else System.currentTimeMillis(), desktopTabs)
                }

                // 3. Pinned tabs / shortcuts (prefer explicit per-space spaceIds, then newest timestamp)
                val rootPinnedField = fields.optJSONObject("pinnedTabs")
                val rootPinnedTs = parseIsoToEpochMs(
                    rootPinnedField?.optJSONObject("mapValue")?.optJSONObject("fields")
                        ?.optJSONObject("updatedAt")?.optString("stringValue"),
                ) ?: 0L
                val pinnedPlain = decryptEncryptedContainer(rootPinnedField, passphrase)
                val parsedRootPinned = if (pinnedPlain != null) parsePinnedSitesJson(pinnedPlain, onlyFromObject = false) else null
                val parsedTabsPinned = if (rootTabsPlain != null) parsePinnedSitesJson(rootTabsPlain, onlyFromObject = true) else null
                val pinCandidates = buildList {
                    if (parsedRootPinned != null && parsedRootPinned.sites.isNotEmpty()) add(parsedRootPinned to rootPinnedTs)
                    if (parsedTabsPinned != null && parsedTabsPinned.sites.isNotEmpty()) add(parsedTabsPinned to rootTabsTs)
                    if (devicePinnedResult != null && devicePinnedResult!!.sites.isNotEmpty()) add(devicePinnedResult!! to newestDevicePinnedTs.coerceAtLeast(0L))
                }
                val resolvedPinned = pinCandidates
                    .maxWithOrNull(
                        compareBy<Pair<ParsedPinsResult, Long>> { it.first.hasExplicitSpaceIds }
                            .thenBy { it.second }
                            .thenBy { it.first.sites.map { p -> p.effectiveSpaceId.lowercase() }.distinct().size },
                    )
                    ?.first
                    ?.sites
                if (!resolvedPinned.isNullOrEmpty()) {
                    pinnedSites = resolvedPinned.distinctBy { "${it.effectiveSpaceId.lowercase()}|${it.url.trim().trimEnd('/').lowercase()}" }
                }

                // 4. Vault items
                val vaultPlain = decryptEncryptedContainer(fields.optJSONObject("vault"), passphrase)
                if (vaultPlain != null) {
                    val trimmed = vaultPlain.trimStart()
                    val arr = when {
                        trimmed.startsWith("[") -> JSONArray(trimmed)
                        trimmed.startsWith("{") -> JSONObject(trimmed).optJSONArray("items")
                        else -> null
                    }
                    if (arr != null) {
                        for (i in 0 until arr.length()) {
                            val o = arr.optJSONObject(i) ?: continue
                            val domain = o.optNonNullString("url").orEmpty()
                            val rawTitle = o.optNonNullString("title").orEmpty()
                            var cleanTitle = rawTitle
                            var metaObj: JSONObject? = null
                            val sepIdx = rawTitle.indexOf("|||")
                            if (sepIdx != -1) {
                                cleanTitle = rawTitle.substring(0, sepIdx)
                                val metaStr = rawTitle.substring(sepIdx + 3)
                                metaObj = runCatching { JSONObject(metaStr) }.getOrNull()
                            }
                            if (cleanTitle.isBlank()) cleanTitle = domain

                            val passkeyObj = o.optJSONObject("passkeyData") ?: metaObj?.optJSONObject("passkeyData")
                            val cardObj = o.optJSONObject("cardData") ?: metaObj?.optJSONObject("cardData")
                            val addressObj = o.optJSONObject("addressData") ?: metaObj?.optJSONObject("addressData")

                            val rawType = o.optNonNullString("itemType")
                                ?: o.optNonNullString("type")
                                ?: metaObj?.optNonNullString("type")
                                ?: metaObj?.optNonNullString("itemType")
                                ?: "login"
                            val effectiveType = when {
                                passkeyObj != null || rawType == "passkey" -> "passkey"
                                cardObj != null || rawType == "card" -> "card"
                                addressObj != null || rawType == "address" -> "address"
                                rawType == "totp" -> "totp"
                                else -> "login"
                            }

                            val rawPass = o.optNonNullString("password").orEmpty()
                            val totp = o.optNonNullString("totpSecret")
                                ?: metaObj?.optNonNullString("totpSecret")
                                ?: if (effectiveType == "totp") rawPass.takeIf { it.isNotBlank() } else null
                            val notes = o.optNonNullString("notes")
                                ?: metaObj?.optNonNullString("notes")
                                ?: ""

                            val expMonth = cardObj?.optNonNullString("expMonth")
                            val expYear = cardObj?.optNonNullString("expYear")
                            val cardExpiry = if (expMonth != null && expYear != null) "$expMonth/${expYear.takeLast(2)}" else null

                            val addrParts = listOfNotNull(
                                addressObj?.optNonNullString("fullName"),
                                addressObj?.optNonNullString("streetAddress"),
                                addressObj?.optNonNullString("city"),
                                addressObj?.optNonNullString("postalCode"),
                                addressObj?.optNonNullString("country"),
                            )

                            vaultItems.add(
                                VaultCredentialItem(
                                    id = o.optNonNullString("id") ?: "v_$i",
                                    title = cleanTitle,
                                    username = o.optNonNullString("username").orEmpty(),
                                    password = rawPass,
                                    domain = domain,
                                    totpSecret = totp,
                                    notes = notes,
                                    itemType = effectiveType,
                                    passkeyRpId = passkeyObj?.optNonNullString("rpId"),
                                    passkeyCredentialId = passkeyObj?.optNonNullString("credentialId"),
                                    passkeyPrivateKeyJson = passkeyObj?.optJSONObject("privateKey")?.toString(),
                                    passkeyPublicKeyJson = passkeyObj?.optJSONObject("publicKey")?.toString(),
                                    passkeyUserHandle = passkeyObj?.optNonNullString("userHandle"),
                                    passkeyBackupEligible = passkeyObj?.optBoolean("backupEligible", true) ?: true,
                                    cardholderName = cardObj?.optNonNullString("cardholderName"),
                                    cardNumber = cardObj?.optNonNullString("number"),
                                    cardExpiry = cardExpiry,
                                    cardCvv = cardObj?.optNonNullString("cvv"),
                                    cardBrand = cardObj?.optNonNullString("brand"),
                                    addressSummary = addrParts.takeIf { it.isNotEmpty() }?.joinToString(", "),
                                ),
                            )
                        }
                    }
                }

                // 5. History (up to 200 items, safe unique IDs + lastVisit/timestamp support)
                val histPlain = decryptEncryptedContainer(fields.optJSONObject("history"), passphrase)
                if (histPlain != null && histPlain.trimStart().startsWith("[")) {
                    val arr = JSONArray(histPlain)
                    for (i in 0 until minOf(arr.length(), 200)) {
                        val o = arr.optJSONObject(i) ?: continue
                        val u = o.optNonNullString("url") ?: continue
                        val rawId = o.optNonNullString("id")
                        val entryId = if (rawId != null) "${rawId}_$i" else "h_${i}_${u.hashCode()}"
                        val ts = o.optLong("lastVisit", 0L).takeIf { it > 0L }
                            ?: o.optLong("timestamp", 0L).takeIf { it > 0L }
                            ?: parseIsoToEpochMs(o.optNonNullString("lastVisit"))
                            ?: parseIsoToEpochMs(o.optNonNullString("timestamp"))
                            ?: System.currentTimeMillis()
                        historyEntries.add(
                            HistoryEntry(
                                id = entryId,
                                url = u,
                                title = o.optNonNullString("title") ?: u,
                                visitedAtMs = ts,
                            ),
                        )
                    }
                }

                // 5b. Vault deleted tombstones
                val vaultDeletedIds = mutableSetOf<String>()
                val deletedPlain = decryptEncryptedContainer(fields.optJSONObject("vaultDeletedIds"), passphrase)
                if (deletedPlain != null && deletedPlain.trimStart().startsWith("[")) {
                    val arr = JSONArray(deletedPlain)
                    for (i in 0 until arr.length()) {
                        val idStr = arr.optString(i).trim()
                        if (idStr.isNotBlank()) vaultDeletedIds.add(idStr)
                    }
                }

                // 5c. Bookmarks
                val bookmarksList = mutableListOf<BookmarkEntry>()
                val bookmarksPlain = decryptEncryptedContainer(fields.optJSONObject("bookmarks"), passphrase)
                if (bookmarksPlain != null && bookmarksPlain.trimStart().startsWith("[")) {
                    val arr = JSONArray(bookmarksPlain)
                    for (i in 0 until arr.length()) {
                        val o = arr.optJSONObject(i) ?: continue
                        val u = o.optNonNullString("url") ?: continue
                        val rawSpaceId = o.optNonNullString("spaceId") ?: CustomSpace.PERSONAL_ID
                        val sp = spaceTypeFromId(rawSpaceId)
                        val rawId = o.optNonNullString("id")
                        bookmarksList.add(
                            BookmarkEntry(
                                id = if (rawId != null) "${rawId}_$i" else "bm_${i}_${u.hashCode()}",
                                url = u,
                                title = o.optNonNullString("title") ?: u,
                                space = sp,
                                spaceId = rawSpaceId,
                                createdAtMs = o.optLong("createdAt", System.currentTimeMillis()),
                            ),
                        )
                    }
                }

                // 5d. Annotations -> Site Notes
                val pulledSiteNotes = mutableMapOf<String, String>()
                val annPlain = decryptEncryptedContainer(fields.optJSONObject("annotations"), passphrase)
                if (annPlain != null && annPlain.trimStart().startsWith("[")) {
                    val arr = JSONArray(annPlain)
                    for (i in 0 until arr.length()) {
                        val o = arr.optJSONObject(i) ?: continue
                        val note = o.optNonNullString("note") ?: continue
                        val rawUrl = o.optNonNullString("url") ?: o.optNonNullString("host") ?: continue
                        val host = extractHost(rawUrl).lowercase()
                        if (host.isNotBlank()) {
                            val existing = pulledSiteNotes[host]
                            pulledSiteNotes[host] = if (existing.isNullOrBlank()) note else "$existing\n$note"
                        }
                    }
                }

                // 6. Desktop Settings (accent color, URL/live wallpaper, dimming/blur, Shield & Smart Dark)
                var syncedSettings: SyncedDesktopSettings? = null
                val settingsPlain = decryptEncryptedContainer(fields.optJSONObject("settings"), passphrase)
                if (settingsPlain != null && settingsPlain.trimStart().startsWith("{")) {
                    val sObj = JSONObject(settingsPlain)
                    val wpSource = sObj.optNonNullString("customWallpaperSource")
                    val presetWpCandidates = buildList {
                        val activeId = sObj.optNonNullString("_syncActivePresetId")
                            ?: sObj.optNonNullString("_syncActivePreset")
                        if (!activeId.isNullOrBlank()) {
                            sObj.optJSONObject("_syncPresetOverrides")?.optJSONObject(activeId)?.let { ov ->
                                add(ov.optNonNullString("customWallpaperOriginalUrl"))
                                add(ov.optNonNullString("customWallpaper"))
                                add(ov.optNonNullString("wallpaperUrl"))
                            }
                            sObj.optJSONArray("_syncCustomPresets")?.let { arr ->
                                for (i in 0 until arr.length()) {
                                    val p = arr.optJSONObject(i) ?: continue
                                    if (p.optNonNullString("id") == activeId) {
                                        add(p.optNonNullString("customWallpaperOriginalUrl"))
                                        add(p.optNonNullString("customWallpaper"))
                                        add(p.optNonNullString("wallpaperUrl"))
                                    }
                                }
                            }
                        }
                    }
                    val wpUrl = (listOf(
                        sObj.optNonNullString("customWallpaperOriginalUrl"),
                        sObj.optNonNullString("customWallpaper"),
                        sObj.optNonNullString("customWallpaperUrl"),
                        sObj.optNonNullString("wallpaperUrl"),
                    ) + presetWpCandidates).filterNotNull().firstOrNull { u ->
                        u.startsWith("http://", ignoreCase = true) || u.startsWith("https://", ignoreCase = true)
                    }
                    val dimPct = if (sObj.has("wallpaperDimming")) {
                        sObj.optDouble("wallpaperDimming", Double.NaN).takeIf { !it.isNaN() }?.toFloat()?.div(100f)
                    } else null
                    val blurOn = if (sObj.has("blurWallpaper")) sObj.optBoolean("blurWallpaper", false) else null
                    val blurPx = if (sObj.has("wallpaperBlur")) {
                        sObj.optDouble("wallpaperBlur", Double.NaN).takeIf { !it.isNaN() }?.toFloat()
                    } else null
                    val glassBlurVal = if (sObj.has("glassBlur")) {
                        sObj.optDouble("glassBlur", Double.NaN).takeIf { !it.isNaN() }?.toFloat()?.coerceIn(8f, 36f)
                    } else null
                    val glassOpacityVal = if (sObj.has("glassOpacity")) {
                        sObj.optDouble("glassOpacity", Double.NaN).takeIf { !it.isNaN() }?.let { raw ->
                            val normalized = if (raw > 1.0) raw / 100.0 else raw
                            normalized.toFloat().coerceIn(0.22f, 0.85f)
                        }
                    } else null

                    syncedSettings = SyncedDesktopSettings(
                        accentColorHex = sObj.optNonNullString("_syncAccentColor"),
                        customWallpaperUrl = wpUrl,
                        customWallpaperSource = wpSource,
                        wallpaperDimming = dimPct?.coerceIn(0f, 0.85f),
                        blurWallpaper = blurOn,
                        wallpaperBlur = blurPx?.coerceIn(4f, 40f),
                        isForceDark = if (sObj.has("_syncIsForceDark")) sObj.optBoolean("_syncIsForceDark") else null,
                        darkExcludeMedia = if (sObj.has("_syncDarkExcludeMedia")) sObj.optBoolean("_syncDarkExcludeMedia") else null,
                        darkExclusions = sObj.optJSONArray("_syncDarkExclusions")?.toStringList(),
                        isAdblockEnabled = if (sObj.has("_syncIsAdblockEnabled")) sObj.optBoolean("_syncIsAdblockEnabled") else null,
                        adblockLevel = sObj.optNonNullString("adblockLevel"),
                        cosmetic = if (sObj.has("cosmetic")) sObj.optBoolean("cosmetic") else null,
                        adblockAnnoyances = if (sObj.has("adblockAnnoyances")) sObj.optBoolean("adblockAnnoyances") else null,
                        adblockTelemetry = if (sObj.has("adblockTelemetry")) sObj.optBoolean("adblockTelemetry") else null,
                        adblockMalware = if (sObj.has("adblockMalware")) sObj.optBoolean("adblockMalware") else null,
                        adblockYoutubeAds = if (sObj.has("adblockYoutubeAds")) sObj.optBoolean("adblockYoutubeAds") else null,
                        httpsOnly = if (sObj.has("httpsOnly")) sObj.optBoolean("httpsOnly") else null,
                        block3rdParty = if (sObj.has("block3rdParty")) sObj.optBoolean("block3rdParty") else null,
                        dnt = if (sObj.has("dnt")) sObj.optBoolean("dnt") else null,
                        gpc = if (sObj.has("gpc")) sObj.optBoolean("gpc") else null,
                        blockPopups = if (sObj.has("blockPopups")) sObj.optBoolean("blockPopups") else null,
                        adblockAllowlist = sObj.optJSONArray("adblockAllowlist")?.toStringList(),
                        adblockCustomBlockedDomains = sObj.optJSONArray("adblockCustomBlockedDomains")?.toStringList(),
                        searchEngine = sObj.optNonNullString("searchEngine"),
                        glassBlurDp = glassBlurVal,
                        glassTintOpacity = glassOpacityVal,
                        textHighlightHex = sObj.optNonNullString("textHighlightColor"),
                        spaceCustomizations = buildMap {
                            val scObj = sObj.optJSONObject("spaceCustomizations")
                            if (scObj != null) {
                                SpaceType.entries.forEach { sp ->
                                    val entry = scObj.optJSONObject(sp.name.lowercase()) ?: scObj.optJSONObject(sp.name)
                                    if (entry != null) {
                                        put(
                                            sp,
                                            SpaceCustomization(
                                                customLabel = entry.optNonNullString("customLabel") ?: entry.optNonNullString("name").orEmpty(),
                                                accentHex = entry.optNonNullString("accentHex") ?: entry.optNonNullString("color").orEmpty(),
                                                iconId = entry.optNonNullString("iconId") ?: entry.optNonNullString("icon").orEmpty(),
                                            ),
                                        )
                                    }
                                }
                            }
                        }.takeIf { it.isNotEmpty() },
                        customSpaces = parseCustomSpacesFromObject(sObj),
                    )
                }

                val resolvedCustomSpaces = syncedSettings?.customSpaces
                    ?: rootTabsPlain?.let { parseCustomSpacesFromJsonString(it) }
                    ?: spacesFromDevices

                // 7. Profile (username, statusQuote, avatarPreset, customAvatarUrl)
                var syncedProfile: QSyncProfile? = null
                val profileField = fields.optJSONObject("profile")
                val profilePlain = decryptEncryptedContainer(profileField, passphrase)
                if (profilePlain != null && profilePlain.trimStart().startsWith("{")) {
                    val pObj = JSONObject(profilePlain)
                    syncedProfile = QSyncProfile(
                        username = pObj.optNonNullString("username") ?: pObj.optNonNullString("name").orEmpty(),
                        statusQuote = pObj.optNonNullString("statusQuote").orEmpty(),
                        avatarPreset = pObj.optNonNullString("avatarPreset") ?: pObj.optNonNullString("avatar") ?: "rocket",
                        customAvatarUrl = pObj.optNonNullString("customAvatarUrl") ?: pObj.optNonNullString("avatarUrl").orEmpty(),
                        updatedAt = pObj.optNonNullString("updatedAt").orEmpty(),
                    )
                } else {
                    val pFields = profileField?.optJSONObject("mapValue")?.optJSONObject("fields")
                    val plainName = pFields?.optJSONObject("username")?.optString("stringValue")?.takeIf { it.isNotBlank() }
                        ?: pFields?.optJSONObject("name")?.optString("stringValue")?.takeIf { it.isNotBlank() }
                    val plainAvatar = pFields?.optJSONObject("customAvatarUrl")?.optString("stringValue")?.takeIf { it.isNotBlank() }
                        ?: pFields?.optJSONObject("avatarUrl")?.optString("stringValue")?.takeIf { it.isNotBlank() }
                    if (plainName != null || plainAvatar != null) {
                        syncedProfile = QSyncProfile(
                            username = plainName.orEmpty(),
                            customAvatarUrl = plainAvatar.orEmpty(),
                        )
                    } else if (settingsPlain != null && settingsPlain.trimStart().startsWith("{")) {
                        val sObj = JSONObject(settingsPlain)
                        val sName = sObj.optNonNullString("obUsername") ?: sObj.optNonNullString("profileUsername").orEmpty()
                        val sAvatar = sObj.optNonNullString("customAvatarUrl") ?: sObj.optNonNullString("avatarUrl").orEmpty()
                        if (sName.isNotBlank() || sAvatar.isNotBlank()) {
                            syncedProfile = QSyncProfile(username = sName, customAvatarUrl = sAvatar)
                        }
                    }
                }

                // 8. Pushed tabs (per-device deviceInbox + broadcast pushedTabs)
                val pushedTabsList = parseAllPushedTabsFromFields(fields, passphrase, ownDevKey, currentAndroidDeviceId)

                // 9. Mobile-specific settings (dock, pill mode, haptics, layout, etc.)
                val mobileSettingsPlain = decryptEncryptedContainer(fields.optJSONObject("mobileSettings"), passphrase)
                val syncedMobileSettings = mobileSettingsPlain?.let { parseMobileSettingsJson(it) }

                QSyncPullResult(
                    ok = true,
                    desktopTabs = desktopTabs.distinctBy { "${it.deviceId}|${it.url}" },
                    remoteDevices = remoteDevices,
                    pushedTabs = pushedTabsList,
                    deviceAliases = deviceAliases,
                    pinnedSites = pinnedSites,
                    vaultItems = vaultItems,
                    vaultDeletedIds = vaultDeletedIds,
                    historyEntries = historyEntries,
                    bookmarks = bookmarksList,
                    siteNotes = pulledSiteNotes,
                    syncedSettings = syncedSettings,
                    syncedMobileSettings = syncedMobileSettings,
                    syncedProfile = syncedProfile,
                    customSpaces = resolvedCustomSpaces,
                )
            }
        }.getOrElse { QSyncPullResult(ok = false, error = it.message ?: "Sync failed") }
    }

    suspend fun pullPushedTabsOnly(
        uid: String,
        idToken: String,
        passphrase: String,
        currentAndroidDeviceId: String = "",
    ): List<PushedTabItem> = withContext(Dispatchers.IO) {
        if (!isConfigured || uid.isBlank() || idToken.isBlank() || passphrase.isBlank()) return@withContext emptyList()
        val url = "https://firestore.googleapis.com/v1/projects/${BuildConfig.FIREBASE_PROJECT_ID}/databases/(default)/documents/users/$uid?mask.fieldPaths=pushedTabs&mask.fieldPaths=deviceInbox"
        runCatching {
            val req = Request.Builder()
                .url(url)
                .header("Authorization", "Bearer $idToken")
                .get()
                .build()
            http.newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) return@use emptyList()
                val doc = JSONObject(resp.body?.string().orEmpty())
                val fields = doc.optJSONObject("fields") ?: return@use emptyList()
                val ownDevKey = if (currentAndroidDeviceId.isNotBlank()) "android_$currentAndroidDeviceId" else ""
                parseAllPushedTabsFromFields(fields, passphrase, ownDevKey, currentAndroidDeviceId)
            }
        }.getOrDefault(emptyList())
    }

    suspend fun saveDeviceAlias(
        uid: String,
        idToken: String,
        targetDeviceId: String,
        alias: String,
    ): Boolean = withContext(Dispatchers.IO) {
        if (!isConfigured || uid.isBlank() || idToken.isBlank() || targetDeviceId.isBlank()) return@withContext false
        val safeKey = targetDeviceId.replace("`", "")
        val cleaned = alias.trim().take(60)
        val encodedKey = java.net.URLEncoder.encode(safeKey, "UTF-8")
        val url = "https://firestore.googleapis.com/v1/projects/${BuildConfig.FIREBASE_PROJECT_ID}/databases/(default)/documents/users/$uid?updateMask.fieldPaths=deviceAliases.%60$encodedKey%60"
        val body = if (cleaned.isNotBlank()) {
            JSONObject().put(
                "fields",
                JSONObject().put(
                    "deviceAliases",
                    JSONObject().put(
                        "mapValue",
                        JSONObject().put(
                            "fields",
                            JSONObject().put(safeKey, JSONObject().put("stringValue", cleaned)),
                        ),
                    ),
                ),
            )
        } else {
            JSONObject().put("fields", JSONObject())
        }
        runCatching {
            val req = Request.Builder()
                .url(url)
                .header("Authorization", "Bearer $idToken")
                .patch(body.toString().toRequestBody(jsonMedia))
                .build()
            http.newCall(req).execute().use { it.isSuccessful }
        }.getOrDefault(false)
    }

    suspend fun removeRemoteDevice(
        uid: String,
        idToken: String,
        targetDeviceId: String,
    ): Boolean = withContext(Dispatchers.IO) {
        if (!isConfigured || uid.isBlank() || idToken.isBlank() || targetDeviceId.isBlank()) return@withContext false
        val safeKey = targetDeviceId.replace("`", "")
        val encodedKey = java.net.URLEncoder.encode(safeKey, "UTF-8")
        val url = "https://firestore.googleapis.com/v1/projects/${BuildConfig.FIREBASE_PROJECT_ID}/databases/(default)/documents/users/$uid" +
            "?updateMask.fieldPaths=devices.%60$encodedKey%60" +
            "&updateMask.fieldPaths=deviceTabs.%60$encodedKey%60" +
            "&updateMask.fieldPaths=deviceAliases.%60$encodedKey%60" +
            "&updateMask.fieldPaths=deviceInbox.%60$encodedKey%60" +
            "&updateMask.fieldPaths=fcmTokens.%60$encodedKey%60"
        val body = JSONObject().put("fields", JSONObject())
        runCatching {
            val req = Request.Builder()
                .url(url)
                .header("Authorization", "Bearer $idToken")
                .patch(body.toString().toRequestBody(jsonMedia))
                .build()
            http.newCall(req).execute().use { it.isSuccessful }
        }.getOrDefault(false)
    }

    suspend fun saveFcmToken(
        uid: String,
        idToken: String,
        deviceKey: String,
        token: String,
    ): Boolean = withContext(Dispatchers.IO) {
        if (!isConfigured || uid.isBlank() || idToken.isBlank() || deviceKey.isBlank() || token.isBlank()) {
            return@withContext false
        }
        val safeKey = deviceKey.replace("`", "")
        val encodedKey = java.net.URLEncoder.encode(safeKey, "UTF-8")
        val url = "https://firestore.googleapis.com/v1/projects/${BuildConfig.FIREBASE_PROJECT_ID}/databases/(default)/documents/users/$uid?updateMask.fieldPaths=fcmTokens.%60$encodedKey%60"
        val nowIso = java.time.Instant.now().toString()
        val entryFields = JSONObject()
            .put("token", JSONObject().put("stringValue", token.trim()))
            .put("updatedAt", JSONObject().put("stringValue", nowIso))
            .put("platform", JSONObject().put("stringValue", "android"))
        val body = JSONObject().put(
            "fields",
            JSONObject().put(
                "fcmTokens",
                JSONObject().put(
                    "mapValue",
                    JSONObject().put(
                        "fields",
                        JSONObject().put(safeKey, JSONObject().put("mapValue", JSONObject().put("fields", entryFields))),
                    ),
                ),
            ),
        )
        runCatching {
            val req = Request.Builder()
                .url(url)
                .header("Authorization", "Bearer $idToken")
                .patch(body.toString().toRequestBody(jsonMedia))
                .build()
            http.newCall(req).execute().use { it.isSuccessful }
        }.getOrDefault(false)
    }

    suspend fun removeFcmToken(
        uid: String,
        idToken: String,
        deviceKey: String,
    ): Boolean = withContext(Dispatchers.IO) {
        if (!isConfigured || uid.isBlank() || idToken.isBlank() || deviceKey.isBlank()) return@withContext false
        val safeKey = deviceKey.replace("`", "")
        val encodedKey = java.net.URLEncoder.encode(safeKey, "UTF-8")
        val url = "https://firestore.googleapis.com/v1/projects/${BuildConfig.FIREBASE_PROJECT_ID}/databases/(default)/documents/users/$uid?updateMask.fieldPaths=fcmTokens.%60$encodedKey%60"
        val body = JSONObject().put("fields", JSONObject())
        runCatching {
            val req = Request.Builder()
                .url(url)
                .header("Authorization", "Bearer $idToken")
                .patch(body.toString().toRequestBody(jsonMedia))
                .build()
            http.newCall(req).execute().use { it.isSuccessful }
        }.getOrDefault(false)
    }

    suspend fun pushAndroidTabs(
        uid: String,
        idToken: String,
        passphrase: String,
        deviceId: String,
        tabs: List<BrowserTab>,
        customSpaces: List<CustomSpace> = CustomSpace.DEFAULT_SPACES,
        deviceName: String = defaultAndroidDeviceName(),
    ) = withContext(Dispatchers.IO) {
        if (!isConfigured || uid.isBlank() || idToken.isBlank() || passphrase.isBlank()) return@withContext
        val nonGhost = tabs.filter { it.space != SpaceType.GHOST && !it.isNewTab }
        val payloadArr = JSONArray().apply {
            nonGhost.forEach { t ->
                put(
                    JSONObject()
                        .put("id", t.id.toString())
                        .put("title", t.title)
                        .put("url", t.url)
                        .put("spaceId", t.effectiveSpaceId),
                )
            }
        }
        val spacesArr = JSONArray().apply {
            customSpaces.forEach { sp ->
                put(
                    JSONObject()
                        .put("id", sp.id)
                        .put("name", sp.name)
                        .put("icon", sp.icon)
                        .put("showGitHub", sp.showGitHub)
                        .put("isBuiltIn", sp.isBuiltIn)
                        .apply { if (sp.accentHex.isNotBlank()) put("accentHex", sp.accentHex) },
                )
            }
        }
        val orderArr = JSONArray().apply { customSpaces.forEach { put(it.id) } }
        val nowMs = System.currentTimeMillis()
        val nowIso = Instant.ofEpochMilli(nowMs).toString()
        val resolvedName = deviceName.trim().ifBlank { defaultAndroidDeviceName() }
        val modelName = android.os.Build.MODEL.orEmpty().trim()
        val env = QBrowseNativeBridge.syncEncrypt(
            passphrase,
            JSONObject()
                .put("tabs", payloadArr)
                .put("customSpaces", spacesArr)
                .put("spaceOrder", orderArr)
                .put("deviceName", resolvedName)
                .put("platform", "android")
                .put("osLabel", "Android")
                .put("hostname", modelName)
                .put("deviceType", "mobile")
                .put("appVersion", BuildConfig.VERSION_NAME)
                .put("lastSynced", nowMs)
                .toString(),
        ) ?: return@withContext

        val devKey = "android_$deviceId"
        val body = JSONObject().put(
            "fields",
            JSONObject().put(
                "devices",
                JSONObject().put(
                    "mapValue",
                    JSONObject().put(
                        "fields",
                        JSONObject().put(
                            devKey,
                            JSONObject().put(
                                "mapValue",
                                JSONObject().put(
                                    "fields",
                                    JSONObject()
                                        .put("deviceId", JSONObject().put("stringValue", devKey))
                                        .put("deviceName", JSONObject().put("stringValue", resolvedName))
                                        .put("platform", JSONObject().put("stringValue", "android"))
                                        .put("osLabel", JSONObject().put("stringValue", "Android"))
                                        .put("hostname", JSONObject().put("stringValue", modelName))
                                        .put("deviceType", JSONObject().put("stringValue", "mobile"))
                                        .put("appVersion", JSONObject().put("stringValue", BuildConfig.VERSION_NAME))
                                        .put("lastSynced", JSONObject().put("integerValue", nowMs.toString()))
                                        .put("updatedAt", JSONObject().put("stringValue", nowIso))
                                        .put(
                                            "encrypted",
                                            JSONObject().put(
                                                "mapValue",
                                                JSONObject().put(
                                                    "fields",
                                                    JSONObject()
                                                        .put("salt", JSONObject().put("stringValue", env.salt))
                                                        .put("iv", JSONObject().put("stringValue", env.iv))
                                                        .put("cipher", JSONObject().put("stringValue", env.cipher)),
                                                ),
                                            ),
                                        ),
                                ),
                            ),
                        ),
                    ),
                ),
            ),
        )
        val url = "https://firestore.googleapis.com/v1/projects/${BuildConfig.FIREBASE_PROJECT_ID}/databases/(default)/documents/users/$uid?updateMask.fieldPaths=devices.%60$devKey%60"
        runCatching {
            val req = Request.Builder()
                .url(url)
                .header("Authorization", "Bearer $idToken")
                .patch(body.toString().toRequestBody(jsonMedia))
                .build()
            http.newCall(req).execute().close()
        }
    }

    suspend fun pushPinnedSites(
        uid: String,
        idToken: String,
        passphrase: String,
        pinnedSites: List<PinnedSite>,
    ): Boolean = withContext(Dispatchers.IO) {
        if (!isConfigured || uid.isBlank() || idToken.isBlank() || passphrase.isBlank()) return@withContext false
        val payloadArr = JSONArray().apply {
            pinnedSites.forEach { p ->
                val cleanHost = com.qbrowse.android.model.extractHost(p.url)
                put(
                    JSONObject()
                        .put("id", p.id)
                        .put("title", p.title)
                        .put("domain", cleanHost)
                        .put("url", p.url)
                        .put("spaceId", p.effectiveSpaceId),
                )
            }
        }
        patchEncryptedContainer(uid, idToken, passphrase, "pinnedTabs", payloadArr.toString())
    }

    suspend fun pushProfile(
        uid: String,
        idToken: String,
        passphrase: String,
        profile: QSyncProfile,
    ): Boolean = withContext(Dispatchers.IO) {
        if (!isConfigured || uid.isBlank() || idToken.isBlank() || passphrase.isBlank()) return@withContext false
        val nowIso = Instant.now().toString()
        val payload = JSONObject()
            .put("username", profile.username)
            .put("statusQuote", profile.statusQuote)
            .put("avatarPreset", profile.avatarPreset)
            .put("customAvatarUrl", profile.customAvatarUrl)
            .put("updatedAt", nowIso)
            .toString()
        val env = QBrowseNativeBridge.syncEncrypt(passphrase, payload) ?: return@withContext false
        val body = JSONObject().put(
            "fields",
            JSONObject().put(
                "profile",
                JSONObject().put(
                    "mapValue",
                    JSONObject().put(
                        "fields",
                        JSONObject()
                            .put("updatedAt", JSONObject().put("stringValue", nowIso))
                            .put(
                                "encrypted",
                                JSONObject().put(
                                    "mapValue",
                                    JSONObject().put(
                                        "fields",
                                        JSONObject()
                                            .put("salt", JSONObject().put("stringValue", env.salt))
                                            .put("iv", JSONObject().put("stringValue", env.iv))
                                            .put("cipher", JSONObject().put("stringValue", env.cipher)),
                                    ),
                                ),
                            ),
                    ),
                ),
            ),
        )
        val url = "https://firestore.googleapis.com/v1/projects/${BuildConfig.FIREBASE_PROJECT_ID}/databases/(default)/documents/users/$uid?updateMask.fieldPaths=profile"
        runCatching {
            val req = Request.Builder()
                .url(url)
                .header("Authorization", "Bearer $idToken")
                .patch(body.toString().toRequestBody(jsonMedia))
                .build()
            http.newCall(req).execute().use { it.isSuccessful }
        }.getOrDefault(false)
    }

    suspend fun pushTabToDevices(
        uid: String,
        idToken: String,
        passphrase: String,
        title: String,
        tabUrl: String,
        spaceId: String = "personal",
        deviceId: String = "",
        deviceName: String = defaultAndroidDeviceName(),
        targetDeviceId: String? = null,
        targetDeviceName: String? = null,
    ): Boolean = withContext(Dispatchers.IO) {
        if (!isConfigured || uid.isBlank() || idToken.isBlank() || passphrase.isBlank() || tabUrl.isBlank()) {
            return@withContext false
        }
        val nowMs = System.currentTimeMillis()
        val nowIso = Instant.ofEpochMilli(nowMs).toString()
        val arr = JSONArray().put(
            JSONObject()
                .put("id", "push_$nowMs")
                .put("title", title.ifBlank { tabUrl })
                .put("url", tabUrl)
                .put("spaceId", spaceId),
        )
        val fromId = if (deviceId.isNotBlank()) "android_$deviceId" else "android_${android.os.Build.MODEL.ifBlank { "mobile" }}"
        val payloadObj = JSONObject()
            .put("tabs", arr)
            .put("deviceName", deviceName.trim().ifBlank { defaultAndroidDeviceName() })
            .put("fromPlatform", "android")
            .put("fromDeviceId", fromId)
            .put("lastSynced", nowMs)
        if (!targetDeviceId.isNullOrBlank()) payloadObj.put("targetDeviceId", targetDeviceId)
        if (!targetDeviceName.isNullOrBlank()) payloadObj.put("targetDeviceName", targetDeviceName)
        val env = QBrowseNativeBridge.syncEncrypt(passphrase, payloadObj.toString()) ?: return@withContext false

        val containerMap = JSONObject().put(
            "mapValue",
            JSONObject().put(
                "fields",
                JSONObject()
                    .put("updatedAt", JSONObject().put("stringValue", nowIso))
                    .put(
                        "encrypted",
                        JSONObject().put(
                            "mapValue",
                            JSONObject().put(
                                "fields",
                                JSONObject()
                                    .put("salt", JSONObject().put("stringValue", env.salt))
                                    .put("iv", JSONObject().put("stringValue", env.iv))
                                    .put("cipher", JSONObject().put("stringValue", env.cipher)),
                            ),
                        ),
                    ),
            ),
        )
        val trimmedTarget = targetDeviceId?.trim().orEmpty()
        val (body, url) = if (trimmedTarget.isNotBlank()) {
            val safeTarget = trimmedTarget.replace("`", "")
            val encodedTarget = java.net.URLEncoder.encode(safeTarget, "UTF-8")
            val inboxBody = JSONObject().put(
                "fields",
                JSONObject().put(
                    "deviceInbox",
                    JSONObject().put(
                        "mapValue",
                        JSONObject().put(
                            "fields",
                            JSONObject().put(safeTarget, containerMap),
                        ),
                    ),
                ),
            )
            inboxBody to "https://firestore.googleapis.com/v1/projects/${BuildConfig.FIREBASE_PROJECT_ID}/databases/(default)/documents/users/$uid?updateMask.fieldPaths=deviceInbox.%60$encodedTarget%60"
        } else {
            val broadcastBody = JSONObject().put(
                "fields",
                JSONObject().put("pushedTabs", containerMap),
            )
            broadcastBody to "https://firestore.googleapis.com/v1/projects/${BuildConfig.FIREBASE_PROJECT_ID}/databases/(default)/documents/users/$uid?updateMask.fieldPaths=pushedTabs"
        }
        runCatching {
            val req = Request.Builder()
                .url(url)
                .header("Authorization", "Bearer $idToken")
                .patch(body.toString().toRequestBody(jsonMedia))
                .build()
            http.newCall(req).execute().use { it.isSuccessful }
        }.getOrDefault(false)
    }

    suspend fun pushHistory(
        uid: String,
        idToken: String,
        passphrase: String,
        history: List<HistoryEntry>,
    ): Boolean = withContext(Dispatchers.IO) {
        if (!isConfigured || uid.isBlank() || idToken.isBlank() || passphrase.isBlank()) return@withContext false
        val arr = JSONArray().apply {
            history.take(200).forEach { h ->
                put(
                    JSONObject()
                        .put("id", h.id)
                        .put("url", h.url)
                        .put("title", h.title)
                        .put("timestamp", h.visitedAtMs)
                        .put("lastVisit", h.visitedAtMs),
                )
            }
        }
        patchEncryptedContainer(uid, idToken, passphrase, "history", arr.toString())
    }

    suspend fun pushBookmarks(
        uid: String,
        idToken: String,
        passphrase: String,
        bookmarks: List<BookmarkEntry>,
    ): Boolean = withContext(Dispatchers.IO) {
        if (!isConfigured || uid.isBlank() || idToken.isBlank() || passphrase.isBlank()) return@withContext false
        val arr = JSONArray().apply {
            bookmarks.forEach { b ->
                put(
                    JSONObject()
                        .put("id", b.id)
                        .put("url", b.url)
                        .put("title", b.title)
                        .put("spaceId", b.effectiveSpaceId)
                        .put("createdAt", b.createdAtMs),
                )
            }
        }
        patchEncryptedContainer(uid, idToken, passphrase, "bookmarks", arr.toString())
    }

    suspend fun pushVault(
        uid: String,
        idToken: String,
        passphrase: String,
        items: List<VaultCredentialItem>,
    ): Boolean = withContext(Dispatchers.IO) {
        if (!isConfigured || uid.isBlank() || idToken.isBlank() || passphrase.isBlank()) return@withContext false
        val arr = JSONArray().apply {
            items.forEach { item ->
                val obj = JSONObject()
                    .put("id", item.id)
                    .put("title", item.title)
                    .put("username", item.username)
                    .put("password", item.password)
                    .put("url", item.domain)
                    .put("itemType", item.itemType)
                    .put("type", item.itemType)
                if (!item.totpSecret.isNullOrBlank()) obj.put("totpSecret", item.totpSecret)
                if (item.notes.isNotBlank()) obj.put("notes", item.notes)
                if (item.itemType == "passkey" && !item.passkeyCredentialId.isNullOrBlank()) {
                    val pk = JSONObject()
                        .put("rpId", item.passkeyRpId.orEmpty())
                        .put("credentialId", item.passkeyCredentialId)
                        .put("userHandle", item.passkeyUserHandle.orEmpty())
                        .put("backupEligible", item.passkeyBackupEligible)
                    item.passkeyPrivateKeyJson?.takeIf { it.isNotBlank() }?.let { raw ->
                        runCatching { pk.put("privateKey", JSONObject(raw)) }
                    }
                    item.passkeyPublicKeyJson?.takeIf { it.isNotBlank() }?.let { raw ->
                        runCatching { pk.put("publicKey", JSONObject(raw)) }
                    }
                    obj.put("passkeyData", pk)
                }
                if (item.itemType == "card" && !item.cardNumber.isNullOrBlank()) {
                    val parts = item.cardExpiry?.split("/") ?: emptyList()
                    val card = JSONObject()
                        .put("cardholderName", item.cardholderName.orEmpty())
                        .put("number", item.cardNumber)
                        .put("cvv", item.cardCvv.orEmpty())
                        .put("brand", item.cardBrand.orEmpty())
                    if (parts.size == 2) {
                        card.put("expMonth", parts[0].trim())
                        card.put("expYear", parts[1].trim())
                    }
                    obj.put("cardData", card)
                }
                put(obj)
            }
        }
        patchEncryptedContainer(uid, idToken, passphrase, "vault", arr.toString())
    }

    suspend fun pushVaultDeletedIds(
        uid: String,
        idToken: String,
        passphrase: String,
        deletedIds: Set<String>,
    ): Boolean = withContext(Dispatchers.IO) {
        if (!isConfigured || uid.isBlank() || idToken.isBlank() || passphrase.isBlank()) return@withContext false
        val arr = JSONArray().apply { deletedIds.take(500).forEach { put(it) } }
        patchEncryptedContainer(uid, idToken, passphrase, "vaultDeletedIds", arr.toString())
    }

    suspend fun pushCustomSpacesToSettings(
        uid: String,
        idToken: String,
        passphrase: String,
        customSpaces: List<CustomSpace>,
    ): Boolean = withContext(Dispatchers.IO) {
        if (!isConfigured || uid.isBlank() || idToken.isBlank() || passphrase.isBlank()) return@withContext false
        val docUrl = "https://firestore.googleapis.com/v1/projects/${BuildConfig.FIREBASE_PROJECT_ID}/databases/(default)/documents/users/$uid"
        val existingObj = runCatching {
            val req = Request.Builder().url(docUrl).header("Authorization", "Bearer $idToken").get().build()
            http.newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) return@runCatching JSONObject()
                val text = resp.body?.string().orEmpty()
                val fields = JSONObject(text).optJSONObject("fields")
                val plain = decryptEncryptedContainer(fields?.optJSONObject("settings"), passphrase)
                if (plain != null && plain.trimStart().startsWith("{")) JSONObject(plain) else JSONObject()
            }
        }.getOrElse { JSONObject() }

        val spacesArr = JSONArray().apply {
            customSpaces.take(CustomSpace.MAX_SPACES).forEach { sp ->
                put(
                    JSONObject()
                        .put("id", sp.id)
                        .put("name", sp.name)
                        .put("icon", sp.icon)
                        .put("showGitHub", sp.showGitHub)
                        .put("isBuiltIn", sp.isBuiltIn)
                        .apply { if (sp.accentHex.isNotBlank()) put("accentHex", sp.accentHex) },
                )
            }
        }
        val orderArr = JSONArray().apply { customSpaces.take(CustomSpace.MAX_SPACES).forEach { put(it.id) } }
        existingObj.put("customSpaces", spacesArr)
        existingObj.put("_syncSpaceOrder", orderArr)
        existingObj.put("spaceOrder", orderArr)
        patchEncryptedContainer(uid, idToken, passphrase, "settings", existingObj.toString())
    }

    private val mobileSettingsJson = kotlinx.serialization.json.Json {
        ignoreUnknownKeys = true
        isLenient = true
        encodeDefaults = true
    }

    internal fun serializeMobileSettingsJson(settings: SyncedMobileSettings): String =
        mobileSettingsJson.encodeToString(SyncedMobileSettings.serializer(), settings)

    internal fun parseMobileSettingsJson(raw: String): SyncedMobileSettings? {
        val trimmed = raw.trimStart()
        if (!trimmed.startsWith("{")) return null
        return runCatching {
            mobileSettingsJson.decodeFromString(SyncedMobileSettings.serializer(), trimmed)
        }.getOrNull()?.let { parsed ->
            parsed.copy(
                dockActions = parsed.dockActions?.filter { it.isNotBlank() }?.takeIf { it.isNotEmpty() },
                pageZoomPercent = parsed.pageZoomPercent?.coerceIn(50, 200),
            )
        }
    }

    suspend fun pushMobileSettings(
        uid: String,
        idToken: String,
        passphrase: String,
        settings: SyncedMobileSettings,
    ): Boolean = withContext(Dispatchers.IO) {
        if (!isConfigured || uid.isBlank() || idToken.isBlank() || passphrase.isBlank()) return@withContext false
        patchEncryptedContainer(uid, idToken, passphrase, "mobileSettings", serializeMobileSettingsJson(settings))
    }

    private fun patchEncryptedContainer(
        uid: String,
        idToken: String,
        passphrase: String,
        fieldName: String,
        plainPayload: String,
    ): Boolean {
        val nowIso = Instant.ofEpochMilli(System.currentTimeMillis()).toString()
        val env = QBrowseNativeBridge.syncEncrypt(passphrase, plainPayload) ?: return false
        val body = JSONObject().put(
            "fields",
            JSONObject().put(
                fieldName,
                JSONObject().put(
                    "mapValue",
                    JSONObject().put(
                        "fields",
                        JSONObject()
                            .put("updatedAt", JSONObject().put("stringValue", nowIso))
                            .put(
                                "encrypted",
                                JSONObject().put(
                                    "mapValue",
                                    JSONObject().put(
                                        "fields",
                                        JSONObject()
                                            .put("salt", JSONObject().put("stringValue", env.salt))
                                            .put("iv", JSONObject().put("stringValue", env.iv))
                                            .put("cipher", JSONObject().put("stringValue", env.cipher)),
                                    ),
                                ),
                            ),
                    ),
                ),
            ),
        )
        val url = "https://firestore.googleapis.com/v1/projects/${BuildConfig.FIREBASE_PROJECT_ID}/databases/(default)/documents/users/$uid?updateMask.fieldPaths=$fieldName"
        return runCatching {
            val req = Request.Builder()
                .url(url)
                .header("Authorization", "Bearer $idToken")
                .patch(body.toString().toRequestBody(jsonMedia))
                .build()
            http.newCall(req).execute().use { it.isSuccessful }
        }.getOrDefault(false)
    }

    private data class ParsedPinsResult(
        val sites: List<PinnedSite>,
        val hasExplicitSpaceIds: Boolean,
    )

    private fun parsePinnedSitesJson(raw: String, onlyFromObject: Boolean): ParsedPinsResult {
        val trimmed = raw.trimStart()
        val arr = when {
            !onlyFromObject && trimmed.startsWith("[") -> runCatching { JSONArray(trimmed) }.getOrNull()
            trimmed.startsWith("{") -> runCatching {
                val obj = JSONObject(trimmed)
                obj.optJSONArray("pinnedTabs")
                    ?: obj.optJSONArray("items")
                    ?: obj.optJSONArray("pinned")
            }.getOrNull()
            else -> null
        } ?: return ParsedPinsResult(emptyList(), hasExplicitSpaceIds = false)

        var hasAnySpaceId = false
        val parsed = (0 until arr.length()).mapNotNull { i ->
            val o = arr.optJSONObject(i) ?: return@mapNotNull null
            val rawUrl = o.optNonNullString("url")
                ?: o.optNonNullString("domain")
                ?: o.optNonNullString("href")
                ?: return@mapNotNull null
            if (rawUrl.startsWith("qbrowse://", ignoreCase = true)) return@mapNotNull null
            val normalizedUrl = if (rawUrl.contains("://")) rawUrl else "https://$rawUrl"
            val title = o.optNonNullString("title")
                ?: o.optNonNullString("name")
                ?: com.qbrowse.android.model.extractHost(normalizedUrl).ifBlank { normalizedUrl }
            val rawSpace = (o.optNonNullString("spaceId") ?: o.optNonNullString("space"))?.trim().orEmpty()
            if (rawSpace.isNotBlank()) hasAnySpaceId = true
            val normalizedSpaceId = when (rawSpace.lowercase()) {
                "", "private", "personal" -> CustomSpace.PERSONAL_ID
                "work" -> CustomSpace.WORK_ID
                "ghost" -> CustomSpace.GHOST_ID
                else -> rawSpace
            }
            val space = spaceTypeFromId(normalizedSpaceId)
            PinnedSite(
                id = o.optNonNullString("id") ?: "sync_pin_$i",
                title = title,
                url = normalizedUrl,
                space = space,
                spaceId = normalizedSpaceId,
            )
        }
        return ParsedPinsResult(sites = parsed, hasExplicitSpaceIds = hasAnySpaceId)
    }

    private fun JSONObject.optNonNullString(key: String): String? {
        if (!has(key) || isNull(key)) return null
        val s = optString(key).trim()
        return s.takeIf { it.isNotBlank() && !it.equals("null", ignoreCase = true) }
    }

    private fun JSONArray.toStringList(): List<String> =
        (0 until length()).mapNotNull { i -> optString(i).trim().takeIf { it.isNotBlank() } }

    private fun decryptEncryptedContainer(containerField: JSONObject?, passphrase: String): String? {
        val fields = containerField?.optJSONObject("mapValue")?.optJSONObject("fields") ?: return null
        val encField = fields.optJSONObject("encrypted") ?: return null
        return decryptFirestoreField(encField, passphrase)
    }

    private fun decryptFirestoreField(encField: JSONObject?, passphrase: String): String? {
        val encMap = encField?.optJSONObject("mapValue")?.optJSONObject("fields") ?: return null
        val salt = encMap.optJSONObject("salt")?.optString("stringValue") ?: return null
        val iv = encMap.optJSONObject("iv")?.optString("stringValue") ?: return null
        val cipher = encMap.optJSONObject("cipher")?.optString("stringValue") ?: return null
        return QBrowseNativeBridge.syncDecrypt(passphrase, salt, iv, cipher)
    }

    private fun parseFirestoreTimestampMs(fieldObj: JSONObject?): Long? {
        if (fieldObj == null) return null
        fieldObj.optString("integerValue").toLongOrNull()?.let { return it }
        if (fieldObj.has("doubleValue")) {
            val d = fieldObj.optDouble("doubleValue", -1.0)
            if (d > 0) return d.toLong()
        }
        return parseIsoToEpochMs(fieldObj.optString("stringValue"))
    }

    private fun parseIsoToEpochMs(raw: String?): Long? {
        val clean = raw?.trim().orEmpty()
        if (clean.isBlank()) return null
        clean.toLongOrNull()?.let { return it }
        return runCatching { Instant.parse(clean).toEpochMilli() }.getOrNull()
    }

    private fun parseTabsJson(
        raw: String,
        deviceId: String,
        deviceName: String,
        fallbackLastSyncedMs: Long,
        out: MutableList<DesktopSyncedTab>,
    ) {
        val trimmed = raw.trimStart()
        val resolvedLastSynced = runCatching {
            if (trimmed.startsWith("{")) {
                val obj = JSONObject(trimmed)
                val ts = obj.optLong("lastSynced", 0L)
                if (ts > 0L) ts else fallbackLastSyncedMs
            } else {
                fallbackLastSyncedMs
            }
        }.getOrDefault(fallbackLastSyncedMs)

        fun collectArr(arr: JSONArray?, forcedSpaceId: String? = null) {
            if (arr == null) return
            for (i in 0 until arr.length()) {
                val o = arr.optJSONObject(i) ?: continue
                val u = o.optString("url").trim()
                if (u.isBlank() || (!u.startsWith("http://", ignoreCase = true) && !u.startsWith("https://", ignoreCase = true))) {
                    continue
                }
                val resolvedSpaceId = forcedSpaceId ?: (o.optNonNullString("spaceId") ?: CustomSpace.PERSONAL_ID)
                val space = spaceTypeFromId(resolvedSpaceId)
                val rawId = o.optString("id").ifBlank { i.toString() }
                out.add(
                    DesktopSyncedTab(
                        id = "${deviceId}_${rawId}_${u.hashCode()}",
                        title = o.optString("title").ifBlank { u },
                        url = u,
                        space = space,
                        spaceId = resolvedSpaceId,
                        deviceId = deviceId,
                        deviceName = deviceName,
                        lastSyncedMs = resolvedLastSynced,
                    ),
                )
            }
        }

        if (trimmed.startsWith("[")) {
            runCatching { collectArr(JSONArray(trimmed)) }
        } else if (trimmed.startsWith("{")) {
            runCatching {
                val obj = JSONObject(trimmed)
                val mainArr = obj.optJSONArray("tabs")
                if (mainArr != null && mainArr.length() > 0) {
                    collectArr(mainArr)
                } else {
                    collectArr(obj.optJSONArray("privateTabs"), CustomSpace.PERSONAL_ID)
                    collectArr(obj.optJSONArray("workTabs"), CustomSpace.WORK_ID)
                    val customObj = obj.optJSONObject("customSpaceTabs")
                    if (customObj != null) {
                        val keys = customObj.keys()
                        while (keys.hasNext()) {
                            val sId = keys.next()
                            collectArr(customObj.optJSONArray(sId), sId)
                        }
                    }
                }
            }
        }
    }

    private fun parseCustomSpacesFromJsonString(raw: String): List<CustomSpace>? {
        val trimmed = raw.trimStart()
        if (!trimmed.startsWith("{")) return null
        return runCatching { parseCustomSpacesFromObject(JSONObject(trimmed)) }.getOrNull()
    }

    private fun parseCustomSpacesFromObject(obj: JSONObject): List<CustomSpace>? {
        val arr = obj.optJSONArray("customSpaces") ?: return null
        if (arr.length() == 0) return null
        val parsed = mutableListOf<CustomSpace>()
        for (i in 0 until arr.length()) {
            val o = arr.optJSONObject(i) ?: continue
            val id = o.optNonNullString("id") ?: continue
            val name = o.optNonNullString("name") ?: id.replaceFirstChar { it.uppercase() }
            parsed.add(
                CustomSpace(
                    id = id,
                    name = name,
                    icon = o.optNonNullString("icon") ?: if (id == CustomSpace.PERSONAL_ID) "User" else "Layers",
                    showGitHub = o.optBoolean("showGitHub", id == CustomSpace.WORK_ID),
                    isBuiltIn = o.optBoolean("isBuiltIn", id == CustomSpace.PERSONAL_ID),
                    accentHex = o.optNonNullString("accentHex") ?: o.optNonNullString("color").orEmpty(),
                ),
            )
        }
        if (parsed.isEmpty()) return null
        val orderArr = obj.optJSONArray("_syncSpaceOrder") ?: obj.optJSONArray("spaceOrder")
        val ordered = if (orderArr != null && orderArr.length() > 0) {
            val orderIds = orderArr.toStringList()
            val byId = parsed.associateBy { it.id }
            val result = orderIds.mapNotNull { byId[it] }.toMutableList()
            parsed.forEach { sp -> if (result.none { it.id == sp.id }) result.add(sp) }
            result
        } else {
            parsed
        }
        val withPersonal = if (ordered.any { it.id == CustomSpace.PERSONAL_ID }) {
            ordered
        } else {
            listOf(CustomSpace.DEFAULT_SPACES.first()) + ordered
        }
        return withPersonal.take(CustomSpace.MAX_SPACES)
    }
}
