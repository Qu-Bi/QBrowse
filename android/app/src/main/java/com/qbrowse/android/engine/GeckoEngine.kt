package com.qbrowse.android.engine

import android.content.Context
import android.os.Handler
import android.os.Looper
import org.json.JSONObject
import org.mozilla.geckoview.AllowOrDeny
import org.mozilla.geckoview.ContentBlocking
import org.mozilla.geckoview.GeckoPreferenceController
import org.mozilla.geckoview.GeckoResult
import org.mozilla.geckoview.GeckoRuntime
import org.mozilla.geckoview.GeckoRuntimeSettings
import org.mozilla.geckoview.GeckoSession
import org.mozilla.geckoview.StorageController
import org.mozilla.geckoview.WebExtension
import org.mozilla.geckoview.WebExtensionController
import java.util.concurrent.ConcurrentHashMap

data class InstalledAddonInfo(
    val id: String,
    val name: String,
    val version: String,
    val description: String,
    val enabled: Boolean,
    val allowedInPrivate: Boolean,
    val optionsPageUrl: String = "",
    val hasAction: Boolean = false,
    val badgeText: String = "",
    val extension: WebExtension,
)

/**
 * Process-wide GeckoView runtime + built-in QBrowse WebExtension host.
 * Enables native in-app WebAuthn / Passkeys / FIDO2 hardware keys,
 * strict ETP, and Tor SOCKS5 proxy routing for Ghost spaces.
 */
object GeckoEngine {
    private const val EXT_URI = "resource://android/assets/qbrowse_ext/"
    private const val EXT_ID = "qbrowse-bridge@qbrowse.app"

    @Volatile
    private var runtime: GeckoRuntime? = null

    @Volatile
    private var builtInExtension: WebExtension? = null

    private var runtimePort: WebExtension.Port? = null
    private var torProxyPort: Int = 0
    private var torRequired: Boolean = false
    private var latestShieldConfigJson: JSONObject? = null
    @Volatile
    private var onAdsBlockedListener: ((Long) -> Unit)? = null
    private val pendingExtCallbacks = mutableListOf<(WebExtension) -> Unit>()
    private var installingExt = false
    @Volatile
    private var pendingActivityDelegate: GeckoRuntime.ActivityDelegate? = null
    private val extensionActions = ConcurrentHashMap<String, WebExtension.Action>()
    private val sessionActions = ConcurrentHashMap<String, WebExtension.Action>()
    private val userExtensions = java.util.concurrent.CopyOnWriteArrayList<WebExtension>()
    private val registeredExtIds = ConcurrentHashMap.newKeySet<String>()
    @Volatile
    private var activeTabSession: GeckoSession? = null
    @Volatile
    private var extensionAnchorSession: GeckoSession? = null
    private val actionClickSeq = java.util.concurrent.atomic.AtomicLong(0L)
    private val actionClickHandled = java.util.concurrent.atomic.AtomicBoolean(false)
    @Volatile
    var onExtensionPopupRequested: ((String, GeckoSession) -> Unit)? = null
    @Volatile
    var onExtensionPopupUrlChanged: ((String) -> Unit)? = null
    @Volatile
    var onExtensionPopupCloseRequested: (() -> Unit)? = null
    @Volatile
    var onExtensionOpenTabRequested: ((String) -> Unit)? = null
    @Volatile
    var onExtensionActionsChanged: (() -> Unit)? = null

    @Synchronized
    fun getRuntime(context: Context): GeckoRuntime {
        runtime?.let { return it }
        val appCtx = context.applicationContext
        val settings = GeckoRuntimeSettings.Builder()
            .consoleOutput(false)
            .javaScriptEnabled(true)
            .preferredColorScheme(GeckoRuntimeSettings.COLOR_SCHEME_DARK)
            .globalPrivacyControlEnabled(true)
            .webFontsEnabled(true)
            .automaticFontSizeAdjustment(true)
            .extensionsWebAPIEnabled(true)
            .glMsaaLevel(0)
            .contentBlocking(
                ContentBlocking.Settings.Builder()
                    .antiTracking(ContentBlocking.AntiTracking.DEFAULT)
                    .safeBrowsing(ContentBlocking.SafeBrowsing.DEFAULT)
                    .cookieBehavior(ContentBlocking.CookieBehavior.ACCEPT_NON_TRACKERS)
                    .enhancedTrackingProtectionLevel(ContentBlocking.EtpLevel.DEFAULT)
                    .build(),
            )
            .build()

        val rt = GeckoRuntime.create(appCtx, settings)
        applySmoothScrollingPrefs()
        rt.webNotificationDelegate = com.qbrowse.android.data.WebNotificationManager.createDelegate(appCtx)
        rt.webPushController.setDelegate(com.qbrowse.android.data.WebPushManager.createDelegate(appCtx))
        rt.settings.setFetchPriorityEnabled(true)
        pendingActivityDelegate?.let { rt.activityDelegate = it }
        rt.webExtensionController.setPromptDelegate(
            object : WebExtensionController.PromptDelegate {
                override fun onInstallPromptRequest(
                    extension: WebExtension,
                    permissions: Array<out String>,
                    origins: Array<out String>,
                    dataCollectionPermissions: Array<out String>,
                ): GeckoResult<WebExtension.PermissionPromptResponse> {
                    return GeckoResult.fromValue(
                        WebExtension.PermissionPromptResponse(true, false, false),
                    )
                }

                override fun onUpdatePrompt(
                    extension: WebExtension,
                    newPermissions: Array<out String>,
                    newOrigins: Array<out String>,
                    newDataCollectionPermissions: Array<out String>,
                ): GeckoResult<AllowOrDeny> {
                    return GeckoResult.fromValue(AllowOrDeny.ALLOW)
                }

                override fun onOptionalPrompt(
                    extension: WebExtension,
                    permissions: Array<out String>,
                    origins: Array<out String>,
                    dataCollectionPermissions: Array<out String>,
                ): GeckoResult<AllowOrDeny> {
                    return GeckoResult.fromValue(AllowOrDeny.ALLOW)
                }
            },
        )
        runtime = rt
        val mainHandler = Handler(Looper.getMainLooper())
        rt.webExtensionController.setAddonManagerDelegate(
            object : WebExtensionController.AddonManagerDelegate {
                override fun onReady(extension: WebExtension) {
                    if (extension.isBuiltIn || extension.id == EXT_ID) return
                    registerUserExtensionDelegates(appCtx, extension)
                    activeTabSession?.takeIf { it.isOpen }?.let { sess ->
                        attachUserExtensionToSession(appCtx, sess, extension)
                    }
                    mainHandler.post { onExtensionActionsChanged?.invoke() }
                }

                override fun onInstalled(extension: WebExtension) {
                    if (extension.isBuiltIn || extension.id == EXT_ID) return
                    registerUserExtensionDelegates(appCtx, extension)
                    activeTabSession?.takeIf { it.isOpen }?.let { sess ->
                        attachUserExtensionToSession(appCtx, sess, extension)
                    }
                    mainHandler.post { onExtensionActionsChanged?.invoke() }
                }

                override fun onEnabled(extension: WebExtension) {
                    if (extension.isBuiltIn || extension.id == EXT_ID) return
                    registerUserExtensionDelegates(appCtx, extension)
                    activeTabSession?.takeIf { it.isOpen }?.let { sess ->
                        attachUserExtensionToSession(appCtx, sess, extension)
                    }
                    mainHandler.post { onExtensionActionsChanged?.invoke() }
                }

                override fun onDisabled(extension: WebExtension) {
                    registeredExtIds.remove(extension.id)
                    extensionActions.remove(extension.id)
                    sessionActions.keys.removeAll { it.endsWith(":${extension.id}") }
                    mainHandler.post { onExtensionActionsChanged?.invoke() }
                }

                override fun onUninstalled(extension: WebExtension) {
                    userExtensions.removeAll { it.id == extension.id }
                    registeredExtIds.remove(extension.id)
                    extensionActions.remove(extension.id)
                    sessionActions.keys.removeAll { it.endsWith(":${extension.id}") }
                    mainHandler.post { onExtensionActionsChanged?.invoke() }
                }
            },
        )
        ensureExtensionInstalled(rt)
        rt.webExtensionController.list().accept(
            { list ->
                (list ?: emptyList())
                    .filter { !it.isBuiltIn && it.id != EXT_ID }
                    .forEach { ext -> registerUserExtensionDelegates(appCtx, ext) }
                mainHandler.post { onExtensionActionsChanged?.invoke() }
            },
            {},
        )
        return rt
    }

    private fun applySmoothScrollingPrefs() {
        runCatching {
            val branch = GeckoPreferenceController.PREF_BRANCH_USER
            GeckoPreferenceController.setGeckoPrefs(
                listOf(
                    GeckoPreferenceController.SetGeckoPreference.setStringPref("apz.fling_friction", "0.0020", branch),
                    GeckoPreferenceController.SetGeckoPreference.setStringPref("apz.max_velocity_inches_per_ms", "0.14", branch),
                    GeckoPreferenceController.SetGeckoPreference.setStringPref("apz.touch_start_tolerance", "0.035", branch),
                    GeckoPreferenceController.SetGeckoPreference.setStringPref("apz.touch_move_tolerance", "0.015", branch),
                    GeckoPreferenceController.SetGeckoPreference.setStringPref("apz.fling_accel_base_mult", "1.15", branch),
                    GeckoPreferenceController.SetGeckoPreference.setStringPref("apz.fling_accel_supplemental_mult", "1.05", branch),
                    GeckoPreferenceController.SetGeckoPreference.setStringPref("apz.android.chrome_fling_physics.friction", "0.015", branch),
                    GeckoPreferenceController.SetGeckoPreference.setBoolPref("apz.wr.activate_all_scroll_frames", true, branch),
                ),
            )
        }
    }

    private fun ensureExtensionInstalled(rt: GeckoRuntime) {
        if (builtInExtension != null || installingExt) return
        installingExt = true
        rt.webExtensionController
            .ensureBuiltIn(EXT_URI, EXT_ID)
            .accept(
                { ext ->
                    installingExt = false
                    if (ext != null) {
                        builtInExtension = ext
                        ext.setMessageDelegate(
                            object : WebExtension.MessageDelegate {
                                override fun onConnect(port: WebExtension.Port) {
                                    runtimePort = port
                                    port.setDelegate(
                                        object : WebExtension.PortDelegate {
                                            override fun onPortMessage(message: Any, p: WebExtension.Port) {
                                                val obj = message as? JSONObject ?: return
                                                if (obj.optString("type") == "adsBlocked") {
                                                    val count = obj.optLong("count", 1L).coerceAtLeast(1L)
                                                    onAdsBlockedListener?.invoke(count)
                                                }
                                            }
                                        },
                                    )
                                    port.postMessage(
                                        JSONObject()
                                            .put("type", "setProxy")
                                            .put("port", torProxyPort)
                                            .put("required", torRequired),
                                    )
                                    latestShieldConfigJson?.let { cfg ->
                                        runCatching { port.postMessage(cfg) }
                                    }
                                }
                            },
                            "qbrowse_runtime",
                        )
                        val queued = synchronized(pendingExtCallbacks) {
                            pendingExtCallbacks.toList().also { pendingExtCallbacks.clear() }
                        }
                        queued.forEach { cb -> runCatching { cb(ext) } }
                    }
                },
                {
                    installingExt = false
                },
            )
    }

    fun withExtension(context: Context, onReady: (WebExtension) -> Unit) {
        val rt = getRuntime(context)
        val existing = builtInExtension
        if (existing != null) {
            onReady(existing)
            return
        }
        synchronized(pendingExtCallbacks) {
            pendingExtCallbacks.add(onReady)
        }
        ensureExtensionInstalled(rt)
    }

    fun setTorProxyPort(port: Int, required: Boolean = port > 0) {
        torProxyPort = port.coerceAtLeast(0)
        torRequired = required
        runCatching {
            runtimePort?.postMessage(
                JSONObject()
                    .put("type", "setProxy")
                    .put("port", torProxyPort)
                    .put("required", torRequired),
            )
        }
    }

    fun setBlockThirdPartyCookies(block: Boolean) {
        runCatching {
            runtime?.settings?.contentBlocking?.setCookieBehavior(
                if (block) ContentBlocking.CookieBehavior.ACCEPT_FIRST_PARTY
                else ContentBlocking.CookieBehavior.ACCEPT_NON_TRACKERS,
            )
        }
    }

    fun syncContentBlocking(shieldSettings: com.qbrowse.android.model.ShieldSettings) {
        val cb = runtime?.settings?.contentBlocking ?: return
        runCatching {
            when {
                !shieldSettings.enabled -> {
                    cb.setEnhancedTrackingProtectionLevel(ContentBlocking.EtpLevel.NONE)
                    cb.setAntiTracking(ContentBlocking.AntiTracking.NONE)
                    cb.setCookieBehavior(ContentBlocking.CookieBehavior.ACCEPT_ALL)
                }
                shieldSettings.level == com.qbrowse.android.model.ShieldLevel.STRICT -> {
                    cb.setEnhancedTrackingProtectionLevel(ContentBlocking.EtpLevel.STRICT)
                    cb.setAntiTracking(ContentBlocking.AntiTracking.STRICT)
                    cb.setCookieBehavior(
                        if (shieldSettings.blockThirdPartyCookies) ContentBlocking.CookieBehavior.ACCEPT_FIRST_PARTY
                        else ContentBlocking.CookieBehavior.ACCEPT_NON_TRACKERS,
                    )
                }
                else -> {
                    cb.setEnhancedTrackingProtectionLevel(ContentBlocking.EtpLevel.DEFAULT)
                    cb.setAntiTracking(ContentBlocking.AntiTracking.DEFAULT)
                    cb.setCookieBehavior(
                        if (shieldSettings.blockThirdPartyCookies) ContentBlocking.CookieBehavior.ACCEPT_FIRST_PARTY
                        else ContentBlocking.CookieBehavior.ACCEPT_NON_TRACKERS,
                    )
                }
            }
        }
    }

    fun setOnAdsBlockedListener(listener: ((Long) -> Unit)?) {
        onAdsBlockedListener = listener
    }

    fun setShieldConfig(configJson: JSONObject) {
        latestShieldConfigJson = configJson
        runCatching {
            runtimePort?.postMessage(configJson)
        }
    }

    fun setPendingActivityDelegate(delegate: GeckoRuntime.ActivityDelegate?) {
        pendingActivityDelegate = delegate
        runtime?.let { it.activityDelegate = delegate }
    }

    fun attachActivityDelegate(context: Context, delegate: GeckoRuntime.ActivityDelegate) {
        pendingActivityDelegate = delegate
        getRuntime(context).activityDelegate = delegate
    }

    fun detachActivityDelegate(context: Context) {
        pendingActivityDelegate = null
        runtime?.let { rt ->
            if (rt.activityDelegate != null) {
                rt.activityDelegate = null
            }
        }
    }

    fun detachActivityDelegate(delegate: GeckoRuntime.ActivityDelegate?) {
        if (delegate == null) return
        if (pendingActivityDelegate === delegate) {
            pendingActivityDelegate = null
        }
        runtime?.let { rt ->
            if (rt.activityDelegate === delegate) {
                rt.activityDelegate = null
            }
        }
    }

    fun clearAllCaches() {
        runCatching {
            runtime?.storageController?.clearData(StorageController.ClearFlags.ALL_CACHES)
        }
    }

    fun clearSiteData() {
        runCatching {
            runtime?.storageController?.clearData(StorageController.ClearFlags.SITE_DATA)
        }
    }

    fun clearSiteDataForHost(host: String, onDone: () -> Unit = {}) {
        val clean = host.trim().lowercase().removePrefix("www.")
        if (clean.isBlank()) {
            onDone()
            return
        }
        val sc = runtime?.storageController
        if (sc == null) {
            onDone()
            return
        }
        val flags = StorageController.ClearFlags.SITE_DATA or
            StorageController.ClearFlags.ALL_CACHES or
            StorageController.ClearFlags.PERMISSIONS
        sc.clearDataFromHost(clean, flags).accept(
            {
                sc.clearDataFromBaseDomain(clean, flags).accept({ onDone() }, { onDone() })
            },
            {
                sc.clearDataFromBaseDomain(clean, flags).accept({ onDone() }, { onDone() })
            },
        )
    }

    fun clearPermissionsForHost(host: String) {
        val clean = host.trim().lowercase().removePrefix("www.")
        if (clean.isBlank()) return
        val sc = runtime?.storageController ?: return
        runCatching {
            sc.clearDataFromHost(clean, StorageController.ClearFlags.PERMISSIONS)
            sc.clearDataFromBaseDomain(clean, StorageController.ClearFlags.PERMISSIONS)
        }
    }

    fun clearAllPermissions(context: Context) {
        runCatching {
            getRuntime(context).storageController.clearData(StorageController.ClearFlags.PERMISSIONS)
        }
    }

    private fun buildPopupSession(appCtx: Context, displayName: String): GeckoSession {
        actionClickHandled.set(true)
        val mainHandler = Handler(Looper.getMainLooper())
        val popupSession = GeckoSession()
        popupSession.contentDelegate = object : GeckoSession.ContentDelegate {
            override fun onCloseRequest(session: GeckoSession) {
                mainHandler.post { onExtensionPopupCloseRequested?.invoke() }
            }
        }
        popupSession.navigationDelegate = object : GeckoSession.NavigationDelegate {
            override fun onLocationChange(
                session: GeckoSession,
                url: String?,
                perms: MutableList<GeckoSession.PermissionDelegate.ContentPermission>,
                hasUserGesture: Boolean,
            ) {
                if (!url.isNullOrBlank()) {
                    mainHandler.post { onExtensionPopupUrlChanged?.invoke(url) }
                }
            }

            override fun onLoadRequest(
                session: GeckoSession,
                request: GeckoSession.NavigationDelegate.LoadRequest,
            ): GeckoResult<AllowOrDeny> {
                val uri = request.uri
                val allowedInsidePopup = uri.startsWith("moz-extension://", ignoreCase = true) ||
                    uri.startsWith("about:", ignoreCase = true) ||
                    uri.startsWith("data:", ignoreCase = true) ||
                    uri.startsWith("blob:", ignoreCase = true) ||
                    uri.startsWith("javascript:", ignoreCase = true)
                return if (allowedInsidePopup) {
                    GeckoResult.fromValue(AllowOrDeny.ALLOW)
                } else {
                    mainHandler.post { onExtensionOpenTabRequested?.invoke(uri) }
                    GeckoResult.fromValue(AllowOrDeny.DENY)
                }
            }

            override fun onNewSession(session: GeckoSession, uri: String): GeckoResult<GeckoSession> {
                if (uri.isNotBlank()) {
                    mainHandler.post { onExtensionOpenTabRequested?.invoke(uri) }
                }
                return GeckoResult.fromValue(null)
            }
        }
        popupSession.open(getRuntime(appCtx))
        popupSession.setActive(true)
        popupSession.setFocused(true)
        mainHandler.post { onExtensionPopupRequested?.invoke(displayName, popupSession) }
        return popupSession
    }

    private fun ensureActiveTabForExtension(context: Context): Pair<GeckoSession, Boolean> {
        val rt = getRuntime(context)
        val current = activeTabSession
        if (current != null && current.isOpen) {
            runCatching { rt.webExtensionController.setTabActive(current, true) }
            return current to false
        }
        val existingAnchor = extensionAnchorSession
        if (existingAnchor != null && existingAnchor.isOpen) {
            runCatching { rt.webExtensionController.setTabActive(existingAnchor, true) }
            return existingAnchor to false
        }
        val anchor = GeckoSession()
        anchor.open(rt)
        anchor.loadUri("about:blank")
        extensionAnchorSession = anchor
        runCatching { rt.webExtensionController.setTabActive(anchor, true) }
        return anchor to true
    }

    fun setActiveTabSession(context: Context, session: GeckoSession?) {
        val rt = if (session != null) getRuntime(context) else runtime ?: run {
            activeTabSession = null
            return
        }
        val old = activeTabSession
        if (old === session) {
            if (session != null && session.isOpen) {
                runCatching { rt.webExtensionController.setTabActive(session, true) }
            }
            return
        }
        if (old != null && old.isOpen) {
            runCatching { rt.webExtensionController.setTabActive(old, false) }
        }
        activeTabSession = session
        if (session != null && session.isOpen) {
            runCatching { rt.webExtensionController.setTabActive(session, true) }
            attachUserExtensionsToSession(context, session)
        }
    }

    fun clearSessionIfActive(context: Context, session: GeckoSession) {
        if (activeTabSession === session) {
            setActiveTabSession(context, null)
        } else if (session.isOpen) {
            runtime?.let { rt -> runCatching { rt.webExtensionController.setTabActive(session, false) } }
        }
    }

    private fun actionChanged(prev: WebExtension.Action?, next: WebExtension.Action): Boolean {
        return prev == null ||
            prev.badgeText != next.badgeText ||
            prev.title != next.title ||
            prev.enabled != next.enabled
    }

    private fun registerUserExtensionDelegates(
        context: Context,
        ext: WebExtension,
        forceReattach: Boolean = false,
    ) {
        userExtensions.removeAll { it.id == ext.id }
        userExtensions.add(ext)
        if (!forceReattach && !registeredExtIds.add(ext.id)) return
        registeredExtIds.add(ext.id)
        val appCtx = context.applicationContext
        val mainHandler = Handler(Looper.getMainLooper())
        val displayName = ext.metaData.name?.takeIf { it.isNotBlank() } ?: ext.id
        ext.setActionDelegate(
            object : WebExtension.ActionDelegate {
                override fun onBrowserAction(
                    extension: WebExtension,
                    session: GeckoSession?,
                    action: WebExtension.Action,
                ) {
                    val prev = extensionActions.put(extension.id, action)
                    if (actionChanged(prev, action)) {
                        mainHandler.post { onExtensionActionsChanged?.invoke() }
                    }
                }

                override fun onPageAction(
                    extension: WebExtension,
                    session: GeckoSession?,
                    action: WebExtension.Action,
                ) {
                    val prev = extensionActions.put(extension.id, action)
                    if (actionChanged(prev, action)) {
                        mainHandler.post { onExtensionActionsChanged?.invoke() }
                    }
                }

                override fun onTogglePopup(
                    extension: WebExtension,
                    action: WebExtension.Action,
                ): GeckoResult<GeckoSession> {
                    return GeckoResult.fromValue(buildPopupSession(appCtx, displayName))
                }

                override fun onOpenPopup(
                    extension: WebExtension,
                    action: WebExtension.Action,
                ): GeckoResult<GeckoSession> {
                    return GeckoResult.fromValue(buildPopupSession(appCtx, displayName))
                }
            },
        )
        ext.setTabDelegate(
            object : WebExtension.TabDelegate {
                override fun onNewTab(
                    source: WebExtension,
                    createDetails: WebExtension.CreateTabDetails,
                ): GeckoResult<GeckoSession> {
                    actionClickHandled.set(true)
                    val uri = createDetails.url
                    if (!uri.isNullOrBlank()) {
                        mainHandler.post { onExtensionOpenTabRequested?.invoke(uri) }
                    }
                    return GeckoResult.fromValue(null)
                }

                override fun onOpenOptionsPage(source: WebExtension) {
                    actionClickHandled.set(true)
                    val optionsUrl = source.metaData.optionsPageUrl
                    if (!optionsUrl.isNullOrBlank()) {
                        mainHandler.post { onExtensionOpenTabRequested?.invoke(optionsUrl) }
                    }
                }
            },
        )
    }

    private fun attachUserExtensionToSession(context: Context, session: GeckoSession, ext: WebExtension) {
        if (!session.isOpen) return
        val appCtx = context.applicationContext
        val mainHandler = Handler(Looper.getMainLooper())
        val displayName = ext.metaData.name?.takeIf { it.isNotBlank() } ?: ext.id
        val sessionKeyPrefix = "${session.hashCode()}:"
        runCatching {
            session.webExtensionController.setActionDelegate(
                ext,
                object : WebExtension.ActionDelegate {
                    override fun onBrowserAction(
                        extension: WebExtension,
                        s: GeckoSession?,
                        action: WebExtension.Action,
                    ) {
                        sessionActions["$sessionKeyPrefix${extension.id}"] = action
                        val prev = extensionActions.put(extension.id, action)
                        if (actionChanged(prev, action)) {
                            mainHandler.post { onExtensionActionsChanged?.invoke() }
                        }
                    }

                    override fun onPageAction(
                        extension: WebExtension,
                        s: GeckoSession?,
                        action: WebExtension.Action,
                    ) {
                        sessionActions["$sessionKeyPrefix${extension.id}"] = action
                        val prev = extensionActions.put(extension.id, action)
                        if (actionChanged(prev, action)) {
                            mainHandler.post { onExtensionActionsChanged?.invoke() }
                        }
                    }

                    override fun onTogglePopup(
                        extension: WebExtension,
                        action: WebExtension.Action,
                    ): GeckoResult<GeckoSession> {
                        return GeckoResult.fromValue(buildPopupSession(appCtx, displayName))
                    }

                    override fun onOpenPopup(
                        extension: WebExtension,
                        action: WebExtension.Action,
                    ): GeckoResult<GeckoSession> {
                        return GeckoResult.fromValue(buildPopupSession(appCtx, displayName))
                    }
                },
            )
        }
    }

    fun attachUserExtensionsToSession(context: Context, session: GeckoSession) {
        if (!session.isOpen || userExtensions.isEmpty()) return
        userExtensions.forEach { ext ->
            attachUserExtensionToSession(context, session, ext)
        }
    }

    fun openExtension(
        context: Context,
        addon: InstalledAddonInfo,
        onOpenUrl: (String) -> Unit,
        onStatusMessage: (String) -> Unit = {},
    ): Boolean {
        val mainHandler = Handler(Looper.getMainLooper())
        val (tabSession, newlyCreatedAnchor) = ensureActiveTabForExtension(context)
        val optionsUrl = addon.optionsPageUrl.takeIf { it.isNotBlank() }
            ?: addon.extension.metaData.optionsPageUrl.orEmpty()

        fun currentAction(): WebExtension.Action? =
            sessionActions["${tabSession.hashCode()}:${addon.id}"] ?: extensionActions[addon.id]

        registerUserExtensionDelegates(context, addon.extension, forceReattach = currentAction() == null)

        fun triggerClick(act: WebExtension.Action) {
            val token = actionClickSeq.incrementAndGet()
            actionClickHandled.set(false)
            runCatching { act.click() }
            mainHandler.postDelayed({
                if (actionClickSeq.get() == token && !actionClickHandled.get()) {
                    if (optionsUrl.isNotBlank()) {
                        onOpenUrl(optionsUrl)
                    } else {
                        onStatusMessage("${addon.name} has no popup on this page (runs in background)")
                    }
                }
            }, 900L)
        }

        val initialAct = currentAction()
        if (initialAct != null) {
            mainHandler.postDelayed({
                triggerClick(currentAction() ?: initialAct)
            }, if (newlyCreatedAnchor) 180L else 50L)
            return true
        }

        mainHandler.postDelayed({
            val fresh = currentAction()
            when {
                fresh != null -> triggerClick(fresh)
                optionsUrl.isNotBlank() -> onOpenUrl(optionsUrl)
                else -> onStatusMessage("${addon.name} runs automatically in the background")
            }
        }, 280L)
        return true
    }

    fun getCachedUserExtensions(): List<InstalledAddonInfo> {
        val active = activeTabSession
        return userExtensions
            .filter { !it.isBuiltIn && it.id != EXT_ID }
            .map { ext ->
                val meta = ext.metaData
                val act = active?.let { sessionActions["${it.hashCode()}:${ext.id}"] }
                    ?: extensionActions[ext.id]
                InstalledAddonInfo(
                    id = ext.id,
                    name = meta.name?.takeIf { it.isNotBlank() } ?: ext.id,
                    version = meta.version.orEmpty(),
                    description = meta.description.orEmpty(),
                    enabled = meta.enabled,
                    allowedInPrivate = meta.allowedInPrivateBrowsing,
                    optionsPageUrl = meta.optionsPageUrl.orEmpty(),
                    hasAction = act != null,
                    badgeText = act?.badgeText.orEmpty(),
                    extension = ext,
                )
            }
    }

    fun listUserExtensions(context: Context, onResult: (List<InstalledAddonInfo>) -> Unit) {
        val rt = getRuntime(context)
        rt.webExtensionController.list().accept(
            { list ->
                val active = activeTabSession
                val mapped = (list ?: emptyList())
                    .filter { !it.isBuiltIn && it.id != EXT_ID }
                    .map { ext ->
                        registerUserExtensionDelegates(context, ext)
                        val meta = ext.metaData
                        val act = active?.let { sessionActions["${it.hashCode()}:${ext.id}"] }
                            ?: extensionActions[ext.id]
                        InstalledAddonInfo(
                            id = ext.id,
                            name = meta.name?.takeIf { it.isNotBlank() } ?: ext.id,
                            version = meta.version.orEmpty(),
                            description = meta.description.orEmpty(),
                            enabled = meta.enabled,
                            allowedInPrivate = meta.allowedInPrivateBrowsing,
                            optionsPageUrl = meta.optionsPageUrl.orEmpty(),
                            hasAction = act != null,
                            badgeText = act?.badgeText.orEmpty(),
                            extension = ext,
                        )
                    }
                onResult(mapped)
            },
            { onResult(emptyList()) },
        )
    }

    fun installExtension(context: Context, uri: String, onComplete: (Result<String>) -> Unit) {
        val rt = getRuntime(context)
        rt.webExtensionController.install(uri.trim()).accept(
            { ext ->
                if (ext != null) {
                    registerUserExtensionDelegates(context, ext)
                    onComplete(Result.success(ext.metaData.name?.takeIf { it.isNotBlank() } ?: ext.id))
                } else {
                    onComplete(Result.failure(IllegalStateException("Extension installation returned null")))
                }
            },
            { err ->
                onComplete(Result.failure(err ?: IllegalStateException("Failed to install extension")))
            },
        )
    }

    fun setExtensionEnabled(context: Context, ext: WebExtension, enabled: Boolean, onComplete: (Boolean) -> Unit) {
        val ctrl = getRuntime(context).webExtensionController
        val res = if (enabled) {
            ctrl.enable(ext, WebExtensionController.EnableSource.USER)
        } else {
            ctrl.disable(ext, WebExtensionController.EnableSource.USER)
        }
        res.accept({ onComplete(true) }, { onComplete(false) })
    }

    fun setExtensionPrivateAllowed(context: Context, ext: WebExtension, allowed: Boolean, onComplete: (Boolean) -> Unit) {
        getRuntime(context).webExtensionController.setAllowedInPrivateBrowsing(ext, allowed).accept(
            { onComplete(true) },
            { onComplete(false) },
        )
    }

    fun uninstallExtension(context: Context, ext: WebExtension, onComplete: (Boolean) -> Unit) {
        getRuntime(context).webExtensionController.uninstall(ext).accept(
            { onComplete(true) },
            { onComplete(false) },
        )
    }
}
