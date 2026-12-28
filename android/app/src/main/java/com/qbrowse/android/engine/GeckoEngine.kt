package com.qbrowse.android.engine

import android.content.Context
import org.json.JSONObject
import org.mozilla.geckoview.AllowOrDeny
import org.mozilla.geckoview.ContentBlocking
import org.mozilla.geckoview.GeckoResult
import org.mozilla.geckoview.GeckoRuntime
import org.mozilla.geckoview.GeckoRuntimeSettings
import org.mozilla.geckoview.StorageController
import org.mozilla.geckoview.WebExtension
import org.mozilla.geckoview.WebExtensionController

data class InstalledAddonInfo(
    val id: String,
    val name: String,
    val version: String,
    val description: String,
    val enabled: Boolean,
    val allowedInPrivate: Boolean,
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
    private var latestShieldConfigJson: JSONObject? = null
    @Volatile
    private var onAdsBlockedListener: ((Long) -> Unit)? = null
    private val pendingExtCallbacks = mutableListOf<(WebExtension) -> Unit>()
    private var installingExt = false
    @Volatile
    private var pendingActivityDelegate: GeckoRuntime.ActivityDelegate? = null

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
                    .antiTracking(ContentBlocking.AntiTracking.STRICT)
                    .safeBrowsing(ContentBlocking.SafeBrowsing.DEFAULT)
                    .cookieBehavior(ContentBlocking.CookieBehavior.ACCEPT_NON_TRACKERS)
                    .enhancedTrackingProtectionLevel(ContentBlocking.EtpLevel.STRICT)
                    .build(),
            )
            .build()

        val rt = GeckoRuntime.create(appCtx, settings)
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
        ensureExtensionInstalled(rt)
        return rt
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
                                            .put("port", torProxyPort),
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

    fun setTorProxyPort(port: Int) {
        torProxyPort = port.coerceAtLeast(0)
        runCatching {
            runtimePort?.postMessage(
                JSONObject()
                    .put("type", "setProxy")
                    .put("port", torProxyPort),
            )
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

    fun listUserExtensions(context: Context, onResult: (List<InstalledAddonInfo>) -> Unit) {
        val rt = getRuntime(context)
        rt.webExtensionController.list().accept(
            { list ->
                val mapped = (list ?: emptyList())
                    .filter { !it.isBuiltIn && it.id != EXT_ID }
                    .map { ext ->
                        val meta = ext.metaData
                        InstalledAddonInfo(
                            id = ext.id,
                            name = meta?.name?.takeIf { it.isNotBlank() } ?: ext.id,
                            version = meta?.version.orEmpty(),
                            description = meta?.description.orEmpty(),
                            enabled = meta?.enabled ?: true,
                            allowedInPrivate = meta?.allowedInPrivateBrowsing ?: false,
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
                    onComplete(Result.success(ext.metaData?.name?.takeIf { it.isNotBlank() } ?: ext.id))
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
