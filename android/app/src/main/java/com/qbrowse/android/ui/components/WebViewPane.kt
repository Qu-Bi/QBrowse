package com.qbrowse.android.ui.components

import android.Manifest
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Rect
import android.graphics.RenderEffect
import android.graphics.Shader
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.provider.MediaStore
import android.provider.OpenableColumns
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.webkit.MimeTypeMap
import android.widget.FrameLayout
import java.io.File
import androidx.core.content.ContextCompat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import com.qbrowse.android.engine.GeckoEngine
import com.qbrowse.android.engine.QBrowseGeckoView
import com.qbrowse.android.media.MediaPlaybackController
import com.qbrowse.android.model.BackdropSnapshot
import com.qbrowse.android.model.BrowserTab
import com.qbrowse.android.model.ShieldSettings
import com.qbrowse.android.model.SiteCookieItem
import com.qbrowse.android.model.SitePermissionType
import com.qbrowse.android.model.SiteTlsInfo
import com.qbrowse.android.model.SmartDarkSettings
import com.qbrowse.android.model.SmartDarkSiteMode
import com.qbrowse.android.model.SpaceType
import com.qbrowse.android.model.WebAppManifestInfo
import com.qbrowse.android.model.WebContextMenuRequest
import com.qbrowse.android.model.WebPermissionPromptRequest
import com.qbrowse.android.model.extractHost
import com.qbrowse.android.nativecore.QBrowseNativeBridge
import com.qbrowse.android.viewmodel.WebViewCommand
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import kotlin.coroutines.resume
import org.json.JSONArray
import org.json.JSONObject
import org.mozilla.geckoview.AllowOrDeny
import org.mozilla.geckoview.ContentBlocking
import org.mozilla.geckoview.GeckoResult
import org.mozilla.geckoview.GeckoSession
import org.mozilla.geckoview.GeckoSessionSettings
import org.mozilla.geckoview.GeckoView
import org.mozilla.geckoview.MediaSession
import org.mozilla.geckoview.PanZoomController
import org.mozilla.geckoview.WebExtension
import org.mozilla.geckoview.WebRequestError
import org.mozilla.geckoview.WebResponse
import java.text.SimpleDateFormat
import java.util.Locale
import java.util.concurrent.atomic.AtomicBoolean

private class GeckoTabHolder(
    val tabId: Long,
    var space: SpaceType,
    var spaceId: String,
    val session: GeckoSession,
    var currentUrl: String = "",
    var currentTitle: String = "",
    var isLoading: Boolean = false,
    var progress: Float = 0f,
    var canGoBack: Boolean = false,
    var canGoForward: Boolean = false,
    var lastScrollY: Int = 0,
    var isDesktopMode: Boolean = false,
    var port: WebExtension.Port? = null,
    var lastStyleSig: String = "",
    var lastEraserSent: Boolean? = null,
    var lastActiveSent: Boolean? = null,
    @Volatile var isClosing: Boolean = false,
)

private tailrec fun Context.findActivity(): android.app.Activity? = when (this) {
    is android.app.Activity -> this
    is android.content.ContextWrapper -> baseContext.findActivity()
    else -> null
}

@Composable
fun WebViewPane(
    activeTab: BrowserTab?,
    allOpenTabIds: Set<Long> = emptySet(),
    hibernatedTabIds: Set<Long> = emptySet(),
    isVisible: Boolean = true,
    shieldSettings: ShieldSettings,
    pausedShieldDomains: List<String>,
    smartDarkSettings: SmartDarkSettings,
    pageZoomPercent: Int,
    blurBackdrop: Boolean = false,
    blurRadiusDp: Float = 28f,
    captureBackdropEnabled: Boolean = true,
    useTextureViewBackend: Boolean = false,
    nativeGeckoHost: com.qbrowse.android.NativeGeckoHost? = null,
    dynamicToolbarMaxHeightPx: Int = 0,
    bottomToolbarHiddenPx: Int = 0,
    floatBottomPillOverPages: Boolean = false,
    onScrollMetricsChanged: (scrollY: Int, scrollHeight: Int, viewportHeight: Int) -> Unit = { _, _, _ -> },
    onThreeFingerTap: () -> Unit = {},
    textHighlightHex: String = "#D4BC94",
    javaScriptEnabled: Boolean = true,
    backdropRefreshKey: Any = Unit,
    erasedSelectors: List<String> = emptyList(),
    qvaultPasskeyRps: List<String> = emptyList(),
    isElementEraserActive: Boolean = false,
    onElementErased: (host: String, selector: String) -> Unit = { _, _ -> },
    onScreenshotCaptured: (String?) -> Unit = {},
    onWebBackdropCaptured: (BackdropSnapshot?) -> Unit = {},
    commands: SharedFlow<WebViewCommand>,
    onScrollDelta: (dy: Int, scrollY: Int) -> Unit,
    onNavigationChanged: (
        tabId: Long,
        url: String,
        title: String,
        isLoading: Boolean,
        progress: Float,
        canGoBack: Boolean,
        canGoForward: Boolean,
    ) -> Unit,
    onAdBlocked: (Long) -> Unit,
    onTlsInfoReady: (SiteTlsInfo?) -> Unit,
    onLongPressContext: (WebContextMenuRequest) -> Unit,
    onMagnetLink: (String) -> Unit,
    onDownloadRequested: (fileName: String, url: String, userAgent: String, mimeType: String) -> Unit,
    onReaderHtmlReady: (html: String, baseUrl: String) -> Unit,
    onAiHtmlReady: (html: String, baseUrl: String) -> Unit,
    onFindResult: (activeOrdinal: Int, numberOfMatches: Int) -> Unit,
    onShowFileChooser: (allowMultiple: Boolean, mimeTypes: Array<String>, onResult: (Array<Uri>) -> Unit) -> Unit,
    onWebPrompt: (com.qbrowse.android.model.WebPromptRequest) -> Unit = {},
    onOpenNewTabFromWeb: (String) -> Unit = {},
    onFullScreenChanged: (Boolean) -> Unit = {},
    onRenderProcessCrash: () -> Unit = {},
    onPageLoadError: (tabId: Long, error: com.qbrowse.android.model.WebPageError?) -> Unit = { _, _ -> },
    onLoginFormFocus: (host: String, focused: Boolean) -> Unit = { _, _ -> },
    onLoginFormSubmitted: (host: String, url: String, title: String, username: String, password: String) -> Unit = { _, _, _, _, _ -> },
    onSiteDataInspected: (host: String, cookies: List<SiteCookieItem>, localStorageCount: Int, sessionStorageCount: Int) -> Unit = { _, _, _, _ -> },
    onPullToRefreshProgress: (progress: Float, triggered: Boolean) -> Unit = { _, _ -> },
    onPasskeyGetRequest: (reqId: String, rpId: String, allowCredIds: List<String>, reply: (JSONObject) -> Unit) -> Unit = { _, _, _, r ->
        r(JSONObject().put("fallbackToSystem", true))
    },
    onPasskeyCreateRequest: (reqId: String, rpId: String, rpName: String, username: String, displayName: String, reply: (JSONObject) -> Unit) -> Unit = { _, _, _, _, _, r ->
        r(JSONObject().put("fallbackToSystem", true))
    },
    onPasskeySaved: (
        rpId: String,
        rpName: String,
        username: String,
        displayName: String,
        credIdHex: String,
        userHandleHex: String,
        pubJwkJson: String,
        privJwkJson: String,
        backupEligible: Boolean,
    ) -> Unit = { _, _, _, _, _, _, _, _, _ -> },
    onPasskeySystemBlocked: (rpId: String, errorName: String) -> Unit = { _, _ -> },
    sitePermissions: Map<String, Map<String, Boolean>> = emptyMap(),
    onRequestAndroidPermissions: (permissions: Array<String>, onResult: (Boolean) -> Unit) -> Unit = { _, cb -> cb(false) },
    onRequestSitePermission: (request: WebPermissionPromptRequest) -> Unit = { it.onResolve(false, false, null, null) },
    onRememberSitePermissions: (host: String, permKeys: List<String>, allowed: Boolean) -> Unit = { _, _, _ -> },
    onPwaManifestDetected: (tabId: Long, info: WebAppManifestInfo) -> Unit = { _, _ -> },
    modifier: Modifier = Modifier,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val runtime = remember(context) { GeckoEngine.getRuntime(context) }
    val sessionCache = remember { LinkedHashMap<Long, GeckoTabHolder>() }
    val sessionLruOrder = remember { mutableListOf<Long>() }
    var activeHolder by remember { mutableStateOf<GeckoTabHolder?>(null) }
    var geckoViewRef by remember { mutableStateOf<QBrowseGeckoView?>(null) }

    val latestShieldSettings by rememberUpdatedState(shieldSettings)
    val latestPausedDomains by rememberUpdatedState(pausedShieldDomains)
    val latestSmartDark by rememberUpdatedState(smartDarkSettings)
    val latestPageZoom by rememberUpdatedState(pageZoomPercent)
    val latestHighlightHex by rememberUpdatedState(textHighlightHex)
    val latestErasedSelectors by rememberUpdatedState(erasedSelectors)
    val latestEraserActive by rememberUpdatedState(isElementEraserActive)
    val latestOnAdBlocked by rememberUpdatedState(onAdBlocked)
    val latestOnTlsInfo by rememberUpdatedState(onTlsInfoReady)
    val latestOnLongPress by rememberUpdatedState(onLongPressContext)
    val latestOnMagnet by rememberUpdatedState(onMagnetLink)
    val latestOnDownload by rememberUpdatedState(onDownloadRequested)
    val latestOnNav by rememberUpdatedState(onNavigationChanged)
    val latestOnScroll by rememberUpdatedState(onScrollDelta)
    val latestOnScrollMetrics by rememberUpdatedState(onScrollMetricsChanged)
    val latestFloatBottomPill by rememberUpdatedState(floatBottomPillOverPages)
    val latestOnFindResult by rememberUpdatedState(onFindResult)
    val latestOnReaderHtml by rememberUpdatedState(onReaderHtmlReady)
    val latestOnAiHtml by rememberUpdatedState(onAiHtmlReady)
    val latestOnShowFileChooser by rememberUpdatedState(onShowFileChooser)
    val latestOnWebPrompt by rememberUpdatedState(onWebPrompt)
    val latestOnOpenNewTabFromWeb by rememberUpdatedState(onOpenNewTabFromWeb)
    val latestOnFullScreen by rememberUpdatedState(onFullScreenChanged)
    val latestOnRenderCrash by rememberUpdatedState(onRenderProcessCrash)
    val latestOnPageLoadError by rememberUpdatedState(onPageLoadError)
    val latestOnLoginFormFocus by rememberUpdatedState(onLoginFormFocus)
    val latestOnLoginFormSubmitted by rememberUpdatedState(onLoginFormSubmitted)
    val latestOnSiteDataInspected by rememberUpdatedState(onSiteDataInspected)
    val latestOnPullToRefreshProgress by rememberUpdatedState(onPullToRefreshProgress)
    val latestOnElementErased by rememberUpdatedState(onElementErased)
    val latestOnScreenshotCaptured by rememberUpdatedState(onScreenshotCaptured)
    val latestOnWebBackdrop by rememberUpdatedState(onWebBackdropCaptured)
    val latestCaptureBackdropEnabled by rememberUpdatedState(captureBackdropEnabled)
    val latestIsVisible by rememberUpdatedState(isVisible)
    val latestOnThreeFingerTap by rememberUpdatedState(onThreeFingerTap)
    val latestOnPasskeyGetRequest by rememberUpdatedState(onPasskeyGetRequest)
    val latestOnPasskeyCreateRequest by rememberUpdatedState(onPasskeyCreateRequest)
    val latestOnPasskeySaved by rememberUpdatedState(onPasskeySaved)
    val latestOnPasskeySystemBlocked by rememberUpdatedState(onPasskeySystemBlocked)
    val latestQVaultPasskeyRps by rememberUpdatedState(qvaultPasskeyRps)
    val latestSitePermissions by rememberUpdatedState(sitePermissions)
    val latestOnRequestAndroidPermissions by rememberUpdatedState(onRequestAndroidPermissions)
    val latestOnRequestSitePermission by rememberUpdatedState(onRequestSitePermission)
    val latestOnRememberSitePermissions by rememberUpdatedState(onRememberSitePermissions)
    val latestOnPwaManifestDetected by rememberUpdatedState(onPwaManifestDetected)
    val latestActiveTab by rememberUpdatedState(activeTab)
    val isTouchingWebView = remember { AtomicBoolean(false) }
    val lastUserGestureMs = remember { java.util.concurrent.atomic.AtomicLong(0L) }

    val density = LocalDensity.current
    val backdropBlurPx by animateFloatAsState(
        targetValue = if (blurBackdrop) blurRadiusDp * density.density * 1.15f else 0f,
        animationSpec = tween(durationMillis = 160),
        label = "geckoBackdropBlur",
    )
    val pendingScrollshotResponses = remember { mutableMapOf<String, CompletableDeferred<JSONObject>>() }
    val backdropCapturer = remember { GeckoBackdropCapturer(scope) }
    val crashTimesByTab = remember { mutableMapOf<Long, MutableList<Long>>() }
    val mainHandler = remember { android.os.Handler(android.os.Looper.getMainLooper()) }

    fun closeHolderSafely(holder: GeckoTabHolder) {
        if (holder.isClosing) return
        holder.isClosing = true
        holder.lastActiveSent = false
        val port = holder.port
        holder.port = null
        runCatching { port?.disconnect() }
        GeckoEngine.clearSessionIfActive(context, holder.session)
        if (geckoViewRef?.session === holder.session) {
            // Release through QBrowseGeckoView so surfaceDestroyed() runs BEFORE setActive(false).
            runCatching { geckoViewRef?.releaseSession() }
        } else {
            runCatching {
                if (holder.session.isOpen) {
                    holder.session.setActive(false)
                    holder.session.setFocused(false)
                    holder.session.setPriorityHint(GeckoSession.PRIORITY_DEFAULT)
                }
            }
        }
        if (activeHolder === holder) {
            activeHolder = null
        }
        mainHandler.postDelayed({
            runCatching {
                holder.session.navigationDelegate = null
                holder.session.contentDelegate = null
                holder.session.progressDelegate = null
                holder.session.scrollDelegate = null
                holder.session.promptDelegate = null
                holder.session.permissionDelegate = null
                holder.session.mediaDelegate = null
                holder.session.historyDelegate = null
                holder.session.selectionActionDelegate = null
            }
            runCatching {
                if (holder.session.isOpen) holder.session.close()
            }
        }, 450L)
    }

    fun pushStylesToHolder(holder: GeckoTabHolder, force: Boolean = false) {
        val port = holder.port ?: return
        val url = holder.currentUrl.ifBlank { latestActiveTab?.url.orEmpty() }
        val host = extractHost(url).lowercase()
        val sd = latestSmartDark
        val siteMode = sd.modeForHost(host)
        val smartDarkActive = when (siteMode) {
            SmartDarkSiteMode.OFF -> false
            SmartDarkSiteMode.DYNAMIC, SmartDarkSiteMode.FILTER -> url.startsWith("http")
            SmartDarkSiteMode.AUTO -> sd.enabled && url.startsWith("http")
        }
        val sh = latestShieldSettings
        val shieldPaused = host.isNotBlank() && latestPausedDomains.any { it.equals(host, ignoreCase = true) }
        runCatching { holder.session.settings.useTrackingProtection = sh.enabled && !shieldPaused }
        val cosmetic = sh.enabled && !shieldPaused && sh.cosmeticHiding
        val annoyances = sh.enabled && !shieldPaused && sh.blockAnnoyances
        val ytAds = sh.enabled && !shieldPaused && sh.blockYoutubeAds
        val erased = latestErasedSelectors
        val passkeyRps = latestQVaultPasskeyRps
        val sig = "$smartDarkActive|${siteMode.name}|${sd.engine.name}|${sd.oledTrueBlack}|${sd.excludeMedia}|${sd.brightness}|${sd.contrast}|$cosmetic|$annoyances|$ytAds|$latestHighlightHex|$latestPageZoom|${erased.joinToString(",")}|${passkeyRps.joinToString(",")}|$latestFloatBottomPill"
        if (!force && holder.lastStyleSig == sig) return
        holder.lastStyleSig = sig

        val msg = JSONObject()
            .put("type", "applyStyles")
            .put("smartDark", smartDarkActive)
            .put("siteMode", siteMode.name)
            .put("engine", sd.engine.name)
            .put("oledTrueBlack", sd.oledTrueBlack)
            .put("excludeMedia", sd.excludeMedia)
            .put("brightness", sd.brightness.toDouble())
            .put("contrast", sd.contrast.toDouble())
            .put("cosmeticHiding", cosmetic)
            .put("blockAnnoyances", annoyances)
            .put("blockYoutubeAds", ytAds)
            .put("highlightHex", latestHighlightHex)
            .put("zoomPercent", latestPageZoom)
            .put("erasedSelectors", JSONArray(erased))
            .put("qvaultPasskeyRps", JSONArray(passkeyRps))
            .put("floatBottomPill", latestFloatBottomPill)
        runCatching { port.postMessage(msg) }
    }

    fun getOrCreateHolder(tab: BrowserTab): GeckoTabHolder {
        val targetSpaceId = tab.effectiveSpaceId
        sessionCache[tab.id]?.let { existing ->
            if (!existing.isClosing && existing.space == tab.space && existing.spaceId == targetSpaceId && existing.session.isOpen) {
                sessionLruOrder.remove(tab.id)
                sessionLruOrder.add(tab.id)
                return existing
            }
            sessionLruOrder.remove(tab.id)
            sessionCache.remove(tab.id)
            closeHolderSafely(existing)
        }

        val sessionSettings = GeckoSessionSettings.Builder()
            .usePrivateMode(tab.space == SpaceType.GHOST)
            .contextId(
                if (tab.space == SpaceType.GHOST) null else "qbrowse_personal",
            )
            .userAgentMode(
                if (tab.isDesktopMode) GeckoSessionSettings.USER_AGENT_MODE_DESKTOP
                else GeckoSessionSettings.USER_AGENT_MODE_MOBILE,
            )
            .viewportMode(
                if (tab.isDesktopMode) GeckoSessionSettings.VIEWPORT_MODE_DESKTOP
                else GeckoSessionSettings.VIEWPORT_MODE_MOBILE,
            )
            .useTrackingProtection(latestShieldSettings.enabled)
            .build()

        val session = GeckoSession(sessionSettings)
        val holder = GeckoTabHolder(
            tabId = tab.id,
            space = tab.space,
            spaceId = targetSpaceId,
            session = session,
            currentUrl = tab.url,
            currentTitle = tab.title,
            isDesktopMode = tab.isDesktopMode,
        )

        session.navigationDelegate = object : GeckoSession.NavigationDelegate {
            override fun onLocationChange(
                session: GeckoSession,
                url: String?,
                perms: List<GeckoSession.PermissionDelegate.ContentPermission>,
                hasUserGesture: Boolean,
            ) {
                if (holder.isClosing || !session.isOpen) return
                val cleanUrl = url.orEmpty()
                holder.currentUrl = cleanUrl
                val locHost = extractHost(cleanUrl).lowercase()
                val locPaused = locHost.isNotBlank() && latestPausedDomains.any { it.equals(locHost, ignoreCase = true) }
                runCatching { session.settings.useTrackingProtection = latestShieldSettings.enabled && !locPaused }
                latestOnNav(
                    holder.tabId,
                    cleanUrl,
                    holder.currentTitle.ifBlank { extractHost(cleanUrl).ifBlank { cleanUrl } },
                    holder.isLoading,
                    holder.progress,
                    holder.canGoBack,
                    holder.canGoForward,
                )
            }

            override fun onCanGoBack(session: GeckoSession, canGoBack: Boolean) {
                if (holder.isClosing || !session.isOpen) return
                holder.canGoBack = canGoBack
                latestOnNav(
                    holder.tabId,
                    holder.currentUrl,
                    holder.currentTitle,
                    holder.isLoading,
                    holder.progress,
                    holder.canGoBack,
                    holder.canGoForward,
                )
            }

            override fun onCanGoForward(session: GeckoSession, canGoForward: Boolean) {
                if (holder.isClosing || !session.isOpen) return
                holder.canGoForward = canGoForward
                latestOnNav(
                    holder.tabId,
                    holder.currentUrl,
                    holder.currentTitle,
                    holder.isLoading,
                    holder.progress,
                    holder.canGoBack,
                    holder.canGoForward,
                )
            }

            override fun onLoadRequest(
                session: GeckoSession,
                request: GeckoSession.NavigationDelegate.LoadRequest,
            ): GeckoResult<AllowOrDeny> {
                if (holder.isClosing || !session.isOpen) return GeckoResult.fromValue(AllowOrDeny.DENY)
                val reqUrl = request.uri
                if (reqUrl.startsWith("magnet:?", ignoreCase = true)) {
                    latestOnMagnet(reqUrl)
                    return GeckoResult.fromValue(AllowOrDeny.DENY)
                }
                if (reqUrl.startsWith("intent://", ignoreCase = true)) {
                    runCatching {
                        val intent = Intent.parseUri(reqUrl, Intent.URI_INTENT_SCHEME).apply {
                            addCategory(Intent.CATEGORY_BROWSABLE)
                            component = null
                            selector = null
                        }
                        val fallback = intent.getStringExtra("browser_fallback_url")
                        val started = runCatching {
                            context.startActivity(intent)
                            true
                        }.getOrDefault(false)
                        if (!started && !fallback.isNullOrBlank()) {
                            session.loadUri(fallback)
                        }
                    }
                    return GeckoResult.fromValue(AllowOrDeny.DENY)
                }
                if (reqUrl.startsWith("mailto:", ignoreCase = true) ||
                    reqUrl.startsWith("tel:", ignoreCase = true) ||
                    reqUrl.startsWith("sms:", ignoreCase = true)
                ) {
                    runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(reqUrl))) }
                    return GeckoResult.fromValue(AllowOrDeny.DENY)
                }
                if (reqUrl.startsWith("moz-extension://", ignoreCase = true) ||
                    reqUrl.startsWith("about:", ignoreCase = true) ||
                    reqUrl.startsWith("blob:", ignoreCase = true) ||
                    reqUrl.startsWith("data:", ignoreCase = true)
                ) {
                    return GeckoResult.fromValue(AllowOrDeny.ALLOW)
                }

                val sh = latestShieldSettings
                val pageHost = extractHost(holder.currentUrl).lowercase()
                val shieldPaused = pageHost.isNotBlank() && latestPausedDomains.any { it.equals(pageHost, ignoreCase = true) }

                if (sh.enabled && !shieldPaused && sh.httpsOnly && request.target == GeckoSession.NavigationDelegate.TARGET_WINDOW_CURRENT && reqUrl.startsWith("http://", ignoreCase = true)) {
                    val host = extractHost(reqUrl).lowercase()
                    if (host.isNotBlank() && host != "localhost" && !host.startsWith("127.") && !host.startsWith("10.") && !host.startsWith("192.168.") && !host.endsWith(".onion")) {
                        session.loadUri("https://" + reqUrl.substring(7))
                        return GeckoResult.fromValue(AllowOrDeny.DENY)
                    }
                }

                if (sh.enabled && !shieldPaused) {
                    val reqHost = extractHost(reqUrl).lowercase()
                    val isCaptchaHost = reqHost == "challenges.cloudflare.com" ||
                        reqHost.endsWith(".challenges.cloudflare.com") ||
                        reqHost == "hcaptcha.com" ||
                        reqHost.endsWith(".hcaptcha.com") ||
                        reqHost == "recaptcha.net" ||
                        reqHost.endsWith(".recaptcha.net") ||
                        reqHost == "arkoselabs.com" ||
                        reqHost.endsWith(".arkoselabs.com") ||
                        reqHost == "funcaptcha.com" ||
                        reqHost.endsWith(".funcaptcha.com") ||
                        ((reqHost.endsWith("google.com") || reqHost.endsWith("gstatic.com")) && reqUrl.contains("/recaptcha", ignoreCase = true))
                    if (isCaptchaHost) {
                        return GeckoResult.fromValue(AllowOrDeny.ALLOW)
                    }
                    val isCustomBlocked = sh.customBlockedDomains.any { d -> reqHost == d.lowercase() || reqHost.endsWith(".${d.lowercase()}") }
                    val isCategoryBlocked = (sh.blockTelemetry && isTelemetryHost(reqHost)) ||
                        (sh.blockMalware && isMalwareHost(reqHost)) ||
                        (sh.blockAnnoyances && isAnnoyanceHost(reqHost))
                    if (isCustomBlocked || isCategoryBlocked || QBrowseNativeBridge.checkShieldRequest(holder.tabId, reqUrl, holder.currentUrl, "main_frame")) {
                        latestOnAdBlocked(1L)
                        return GeckoResult.fromValue(AllowOrDeny.DENY)
                    }
                }

                return GeckoResult.fromValue(AllowOrDeny.ALLOW)
            }

            override fun onNewSession(
                session: GeckoSession,
                uri: String,
            ): GeckoResult<GeckoSession> {
                if (uri.isBlank()) return GeckoResult.fromValue(null)
                val sh = latestShieldSettings
                val host = extractHost(holder.currentUrl).lowercase()
                val shieldPaused = host.isNotBlank() && latestPausedDomains.any { it.equals(host, ignoreCase = true) }
                val hasRecentGesture = (System.currentTimeMillis() - lastUserGestureMs.get()) < 2_500L
                if (sh.enabled && !shieldPaused && sh.blockPopups && !hasRecentGesture) {
                    latestOnAdBlocked(1L)
                    return GeckoResult.fromValue(null)
                }
                latestOnOpenNewTabFromWeb(uri)
                return GeckoResult.fromValue(null)
            }

            override fun onLoadError(
                session: GeckoSession,
                uri: String?,
                error: WebRequestError,
            ): GeckoResult<String>? {
                val targetUrl = uri?.takeIf { it.isNotBlank() } ?: holder.currentUrl
                val mapped = mapGeckoLoadError(targetUrl, error)
                latestOnPageLoadError(holder.tabId, mapped)
                return GeckoResult.fromValue("about:blank")
            }
        }

        session.progressDelegate = object : GeckoSession.ProgressDelegate {
            override fun onPageStart(session: GeckoSession, url: String) {
                if (holder.isClosing || !session.isOpen) return
                if (url.startsWith("http://", ignoreCase = true) || url.startsWith("https://", ignoreCase = true)) {
                    latestOnPageLoadError(holder.tabId, null)
                }
                holder.currentUrl = url
                holder.isLoading = true
                holder.progress = 0.12f
                latestOnNav(
                    holder.tabId,
                    url,
                    holder.currentTitle.ifBlank { extractHost(url) },
                    true,
                    0.12f,
                    holder.canGoBack,
                    holder.canGoForward,
                )
            }

            override fun onProgressChange(session: GeckoSession, progress: Int) {
                if (holder.isClosing || !session.isOpen) return
                holder.progress = (progress / 100f).coerceIn(0f, 1f)
                latestOnNav(
                    holder.tabId,
                    holder.currentUrl,
                    holder.currentTitle,
                    holder.isLoading,
                    holder.progress,
                    holder.canGoBack,
                    holder.canGoForward,
                )
            }

            override fun onPageStop(session: GeckoSession, success: Boolean) {
                if (holder.isClosing || !session.isOpen) return
                holder.isLoading = false
                holder.progress = 1f
                latestOnNav(
                    holder.tabId,
                    holder.currentUrl,
                    holder.currentTitle,
                    false,
                    1f,
                    holder.canGoBack,
                    holder.canGoForward,
                )
                pushStylesToHolder(holder, force = true)
                geckoViewRef?.let { gv ->
                    if (session.isOpen && gv.session === session && gv.isAttachedToWindow) {
                        gv.postDelayed({
                            if (!session.isOpen || gv.session !== session || !gv.isAttachedToWindow) return@postDelayed
                            captureGeckoThumbnail(holder.tabId, gv)
                            if (latestCaptureBackdropEnabled && !gv.isLiveGlGlassActive() && latestIsVisible && gv.visibility == View.VISIBLE && !isTouchingWebView.get()) {
                                backdropCapturer.captureFast(gv, scrollY = holder.lastScrollY, force = true) { latestOnWebBackdrop(it) }
                            }
                        }, 280L)
                    }
                }
            }

            override fun onSecurityChange(
                session: GeckoSession,
                securityInfo: GeckoSession.ProgressDelegate.SecurityInformation,
            ) {
                val cert = securityInfo.certificate
                if (cert != null) {
                    val issuer = cert.issuerX500Principal?.name?.substringAfter("O=")?.substringBefore(",")
                        ?: cert.issuerX500Principal?.name.orEmpty()
                    val subject = cert.subjectX500Principal?.name?.substringAfter("CN=")?.substringBefore(",")
                        ?: cert.subjectX500Principal?.name.orEmpty()
                    val validUntil = runCatching {
                        SimpleDateFormat("MMM d, yyyy", Locale.getDefault()).format(cert.notAfter)
                    }.getOrDefault("")
                    latestOnTlsInfo(SiteTlsInfo(issuer = issuer, subject = subject, validUntil = validUntil))
                } else {
                    latestOnTlsInfo(null)
                }
            }
        }

        session.contentDelegate = object : GeckoSession.ContentDelegate {
            override fun onTitleChange(session: GeckoSession, title: String?) {
                val t = title?.trim().orEmpty()
                if (t.isNotBlank()) {
                    holder.currentTitle = t
                    latestOnNav(
                        holder.tabId,
                        holder.currentUrl,
                        t,
                        holder.isLoading,
                        holder.progress,
                        holder.canGoBack,
                        holder.canGoForward,
                    )
                }
            }

            override fun onFullScreen(session: GeckoSession, fullScreen: Boolean) {
                latestOnFullScreen(fullScreen)
            }

            override fun onContextMenu(
                session: GeckoSession,
                screenX: Int,
                screenY: Int,
                element: GeckoSession.ContentDelegate.ContextElement,
            ) {
                val target = element.linkUri ?: element.srcUri ?: return
                val isImg = element.type == GeckoSession.ContentDelegate.ContextElement.TYPE_IMAGE ||
                    element.type == GeckoSession.ContentDelegate.ContextElement.TYPE_VIDEO
                if (target.startsWith("http://") || target.startsWith("https://")) {
                    latestOnLongPress(
                        WebContextMenuRequest(
                            url = target,
                            imageUrl = element.srcUri,
                            isImage = isImg,
                        ),
                    )
                }
            }

            override fun onExternalResponse(session: GeckoSession, response: WebResponse) {
                val url = response.uri
                val disp = response.headers["Content-Disposition"].orEmpty()
                val extMatch = Regex("filename\\*\\s*=\\s*[^']*''([^;\\r\\n]+)", RegexOption.IGNORE_CASE)
                    .find(disp)?.groupValues?.getOrNull(1)
                val decodedExt = extMatch?.let {
                    runCatching { java.net.URLDecoder.decode(it.trim(), "UTF-8") }.getOrNull()
                }
                val name = decodedExt?.takeIf { it.isNotBlank() }
                    ?: disp.substringAfter("filename=", "")
                        .substringBefore(";")
                        .trim('"', ' ')
                        .takeIf { it.isNotBlank() }
                    ?: Uri.parse(url).lastPathSegment?.takeIf { it.isNotBlank() }
                    ?: "download.bin"
                val mime = response.headers["Content-Type"]
                    ?.substringBefore(';')
                    ?.trim()
                    .takeIf { !it.isNullOrBlank() }
                    ?: "*/*"
                latestOnDownload(name, url, "", mime)
            }

            override fun onFirstComposite(session: GeckoSession) {
                if (holder.isClosing || !session.isOpen) return
                geckoViewRef?.let { gv ->
                    if (session.isOpen && gv.session === session && gv.isAttachedToWindow && latestCaptureBackdropEnabled && !gv.isLiveGlGlassActive() && latestIsVisible && gv.visibility == View.VISIBLE && !isTouchingWebView.get()) {
                        backdropCapturer.captureFast(gv, scrollY = holder.lastScrollY, minIntervalMs = 800L, force = false) { latestOnWebBackdrop(it) }
                    }
                }
            }

            override fun onCrash(session: GeckoSession) {
                if (holder.isClosing) return
                val now = android.os.SystemClock.elapsedRealtime()
                val list = crashTimesByTab.getOrPut(holder.tabId) { mutableListOf() }
                list.removeAll { now - it > 30_000L }
                list.add(now)
                if (list.size <= 2) {
                    runCatching {
                        if (!session.isOpen) session.open(runtime)
                        if (holder.currentUrl.isNotBlank()) session.loadUri(holder.currentUrl)
                    }
                } else {
                    latestOnPageLoadError(
                        holder.tabId,
                        com.qbrowse.android.model.WebPageError(
                            url = holder.currentUrl,
                            category = 0,
                            code = -1,
                            badge = "RENDERER CRASH",
                            errorCodeLabel = "TAB_CRASHED_REPEATEDLY",
                            title = "Tab crashed repeatedly",
                            message = "This page ran out of memory or crashed multiple times. Tap Retry to reload.",
                            isSecurityError = false,
                        ),
                    )
                }
                latestOnRenderCrash()
            }

            override fun onKill(session: GeckoSession) {
                if (holder.isClosing) return
                val now = android.os.SystemClock.elapsedRealtime()
                val list = crashTimesByTab.getOrPut(holder.tabId) { mutableListOf() }
                list.removeAll { now - it > 30_000L }
                list.add(now)
                if (list.size <= 2) {
                    runCatching {
                        if (!session.isOpen) session.open(runtime)
                        if (holder.currentUrl.isNotBlank()) session.loadUri(holder.currentUrl)
                    }
                } else {
                    latestOnPageLoadError(
                        holder.tabId,
                        com.qbrowse.android.model.WebPageError(
                            url = holder.currentUrl,
                            category = 0,
                            code = -1,
                            badge = "RENDERER CRASH",
                            errorCodeLabel = "TAB_CRASHED_REPEATEDLY",
                            title = "Tab crashed repeatedly",
                            message = "This page ran out of memory or crashed multiple times. Tap Retry to reload.",
                            isSecurityError = false,
                        ),
                    )
                }
                latestOnRenderCrash()
            }
        }

        session.scrollDelegate = object : GeckoSession.ScrollDelegate {
            override fun onScrollChanged(session: GeckoSession, scrollX: Int, scrollY: Int) {
                if (holder.isClosing || !session.isOpen) return
                val dy = scrollY - holder.lastScrollY
                holder.lastScrollY = scrollY
                latestOnScroll(dy, scrollY)
                if (latestCaptureBackdropEnabled && latestIsVisible && !isTouchingWebView.get()) {
                    geckoViewRef?.let { gv ->
                        if (session.isOpen && gv.session === session && gv.isAttachedToWindow && gv.visibility == View.VISIBLE && !gv.isLiveGlGlassActive()) {
                            backdropCapturer.scheduleSettleCaptureFast(
                                gv,
                                delayMs = 950L,
                                minIntervalMs = 1500L,
                                isTouchingProvider = { isTouchingWebView.get() },
                                scrollYProvider = { holder.lastScrollY },
                            ) { latestOnWebBackdrop(it) }
                        }
                    }
                }
            }
        }

        session.promptDelegate = object : GeckoSession.PromptDelegate {
            override fun onFilePrompt(
                session: GeckoSession,
                prompt: GeckoSession.PromptDelegate.FilePrompt,
            ): GeckoResult<GeckoSession.PromptDelegate.PromptResponse> {
                val res = GeckoResult<GeckoSession.PromptDelegate.PromptResponse>()
                val allowMultiple = prompt.type == GeckoSession.PromptDelegate.FilePrompt.Type.MULTIPLE
                val mimes = prompt.mimeTypes?.filter { !it.isNullOrBlank() }?.toTypedArray() ?: emptyArray()
                latestOnShowFileChooser(allowMultiple, mimes) { pickedUris ->
                    if (pickedUris.isEmpty()) {
                        runCatching { res.complete(prompt.dismiss()) }
                    } else {
                        scope.launch(Dispatchers.IO) {
                            val limited = if (allowMultiple) pickedUris else arrayOf(pickedUris.first())
                            val localUris = copyContentUrisToUploadCache(context, limited)
                            withContext(Dispatchers.Main) {
                                val response = runCatching {
                                    if (allowMultiple) {
                                        prompt.confirm(context, localUris)
                                    } else {
                                        prompt.confirm(context, localUris.first())
                                    }
                                }.getOrElse { prompt.dismiss() }
                                runCatching { res.complete(response) }
                            }
                        }
                    }
                }
                return res
            }

            override fun onAlertPrompt(
                session: GeckoSession,
                prompt: GeckoSession.PromptDelegate.AlertPrompt,
            ): GeckoResult<GeckoSession.PromptDelegate.PromptResponse> {
                val res = GeckoResult<GeckoSession.PromptDelegate.PromptResponse>()
                val done = AtomicBoolean(false)
                val host = extractHost(holder.currentUrl).ifBlank { "Website" }
                latestOnWebPrompt(
                    com.qbrowse.android.model.WebPromptRequest.Alert(
                        title = prompt.title?.takeIf { it.isNotBlank() } ?: host,
                        message = prompt.message.orEmpty(),
                        onDismiss = {
                            if (done.compareAndSet(false, true)) {
                                runCatching { res.complete(prompt.dismiss()) }
                            }
                        },
                    ),
                )
                return res
            }

            override fun onButtonPrompt(
                session: GeckoSession,
                prompt: GeckoSession.PromptDelegate.ButtonPrompt,
            ): GeckoResult<GeckoSession.PromptDelegate.PromptResponse> {
                val res = GeckoResult<GeckoSession.PromptDelegate.PromptResponse>()
                val done = AtomicBoolean(false)
                val host = extractHost(holder.currentUrl).ifBlank { "Website" }
                latestOnWebPrompt(
                    com.qbrowse.android.model.WebPromptRequest.Confirm(
                        title = prompt.title?.takeIf { it.isNotBlank() } ?: host,
                        message = prompt.message.orEmpty(),
                        onResult = { ok ->
                            if (done.compareAndSet(false, true)) {
                                val btn = if (ok) {
                                    GeckoSession.PromptDelegate.ButtonPrompt.Type.POSITIVE
                                } else {
                                    GeckoSession.PromptDelegate.ButtonPrompt.Type.NEGATIVE
                                }
                                runCatching { res.complete(prompt.confirm(btn)) }
                            }
                        },
                    ),
                )
                return res
            }

            override fun onBeforeUnloadPrompt(
                session: GeckoSession,
                prompt: GeckoSession.PromptDelegate.BeforeUnloadPrompt,
            ): GeckoResult<GeckoSession.PromptDelegate.PromptResponse> {
                val res = GeckoResult<GeckoSession.PromptDelegate.PromptResponse>()
                val done = AtomicBoolean(false)
                latestOnWebPrompt(
                    com.qbrowse.android.model.WebPromptRequest.Confirm(
                        title = "Leave this page?",
                        message = "Changes you made may not be saved.",
                        positiveLabel = "Leave",
                        negativeLabel = "Stay",
                        onResult = { leave ->
                            if (done.compareAndSet(false, true)) {
                                val ans = if (leave) AllowOrDeny.ALLOW else AllowOrDeny.DENY
                                runCatching { res.complete(prompt.confirm(ans)) }
                            }
                        },
                    ),
                )
                return res
            }

            override fun onTextPrompt(
                session: GeckoSession,
                prompt: GeckoSession.PromptDelegate.TextPrompt,
            ): GeckoResult<GeckoSession.PromptDelegate.PromptResponse> {
                val res = GeckoResult<GeckoSession.PromptDelegate.PromptResponse>()
                val done = AtomicBoolean(false)
                val host = extractHost(holder.currentUrl).ifBlank { "Website" }
                latestOnWebPrompt(
                    com.qbrowse.android.model.WebPromptRequest.TextInput(
                        title = prompt.title?.takeIf { it.isNotBlank() } ?: host,
                        message = prompt.message.orEmpty(),
                        defaultValue = prompt.defaultValue.orEmpty(),
                        onResult = { text ->
                            if (done.compareAndSet(false, true)) {
                                runCatching {
                                    res.complete(if (text != null) prompt.confirm(text) else prompt.dismiss())
                                }
                            }
                        },
                    ),
                )
                return res
            }

            override fun onChoicePrompt(
                session: GeckoSession,
                prompt: GeckoSession.PromptDelegate.ChoicePrompt,
            ): GeckoResult<GeckoSession.PromptDelegate.PromptResponse> {
                val res = GeckoResult<GeckoSession.PromptDelegate.PromptResponse>()
                val done = AtomicBoolean(false)
                val isMultiple = prompt.type == GeckoSession.PromptDelegate.ChoicePrompt.Type.MULTIPLE
                val flattened = mutableListOf<com.qbrowse.android.model.WebChoiceItem>()
                fun collectChoices(arr: Array<GeckoSession.PromptDelegate.ChoicePrompt.Choice>?, prefix: String = "") {
                    arr?.forEach { c ->
                        if (c.separator) {
                            flattened.add(com.qbrowse.android.model.WebChoiceItem(id = c.id.orEmpty(), label = "", isSeparator = true, disabled = true))
                        } else if (!c.items.isNullOrEmpty()) {
                            flattened.add(com.qbrowse.android.model.WebChoiceItem(id = "", label = c.label.orEmpty(), disabled = true))
                            collectChoices(c.items, "  ")
                        } else {
                            flattened.add(
                                com.qbrowse.android.model.WebChoiceItem(
                                    id = c.id.orEmpty(),
                                    label = "$prefix${c.label.orEmpty()}",
                                    selected = c.selected,
                                    disabled = c.disabled,
                                ),
                            )
                        }
                    }
                }
                collectChoices(prompt.choices)
                latestOnWebPrompt(
                    com.qbrowse.android.model.WebPromptRequest.Choice(
                        title = prompt.title?.takeIf { it.isNotBlank() } ?: "Choose an option",
                        message = prompt.message.orEmpty(),
                        isMultiple = isMultiple,
                        items = flattened,
                        onConfirm = { ids ->
                            if (done.compareAndSet(false, true)) {
                                runCatching {
                                    if (isMultiple) {
                                        res.complete(prompt.confirm(ids.toTypedArray()))
                                    } else {
                                        val first = ids.firstOrNull()
                                        res.complete(if (first != null) prompt.confirm(first) else prompt.dismiss())
                                    }
                                }
                            }
                        },
                        onDismiss = {
                            if (done.compareAndSet(false, true)) {
                                runCatching { res.complete(prompt.dismiss()) }
                            }
                        },
                        anchorX = geckoViewRef?.lastTouchWindowX ?: -1f,
                        anchorY = geckoViewRef?.lastTouchWindowY ?: -1f,
                    ),
                )
                return res
            }

            override fun onDateTimePrompt(
                session: GeckoSession,
                prompt: GeckoSession.PromptDelegate.DateTimePrompt,
            ): GeckoResult<GeckoSession.PromptDelegate.PromptResponse> {
                val res = GeckoResult<GeckoSession.PromptDelegate.PromptResponse>()
                val done = AtomicBoolean(false)
                val hint = when (prompt.type) {
                    GeckoSession.PromptDelegate.DateTimePrompt.Type.TIME -> "HH:mm"
                    GeckoSession.PromptDelegate.DateTimePrompt.Type.DATETIME_LOCAL -> "YYYY-MM-DDTHH:mm"
                    GeckoSession.PromptDelegate.DateTimePrompt.Type.MONTH -> "YYYY-MM"
                    GeckoSession.PromptDelegate.DateTimePrompt.Type.WEEK -> "YYYY-Www"
                    else -> "YYYY-MM-DD"
                }
                latestOnWebPrompt(
                    com.qbrowse.android.model.WebPromptRequest.DateTime(
                        title = prompt.title?.takeIf { it.isNotBlank() } ?: "Select Date / Time",
                        defaultValue = prompt.defaultValue.orEmpty(),
                        typeHint = hint,
                        onResult = { value ->
                            if (done.compareAndSet(false, true)) {
                                runCatching {
                                    res.complete(if (!value.isNullOrBlank()) prompt.confirm(value) else prompt.dismiss())
                                }
                            }
                        },
                    ),
                )
                return res
            }

            override fun onAuthPrompt(
                session: GeckoSession,
                prompt: GeckoSession.PromptDelegate.AuthPrompt,
            ): GeckoResult<GeckoSession.PromptDelegate.PromptResponse> {
                val res = GeckoResult<GeckoSession.PromptDelegate.PromptResponse>()
                val done = AtomicBoolean(false)
                val opts = prompt.authOptions
                val onlyPass = (opts.flags and GeckoSession.PromptDelegate.AuthPrompt.AuthOptions.Flags.ONLY_PASSWORD) != 0
                val host = opts.uri?.let { extractHost(it) }?.ifBlank { null } ?: extractHost(holder.currentUrl).ifBlank { "Website" }
                latestOnWebPrompt(
                    com.qbrowse.android.model.WebPromptRequest.Auth(
                        title = prompt.title?.takeIf { it.isNotBlank() } ?: "Sign in to $host",
                        message = prompt.message.orEmpty(),
                        defaultUsername = opts.username.orEmpty(),
                        onlyPassword = onlyPass,
                        onResult = { user, pass ->
                            if (done.compareAndSet(false, true)) {
                                runCatching {
                                    if (pass == null) {
                                        res.complete(prompt.dismiss())
                                    } else if (onlyPass) {
                                        res.complete(prompt.confirm(pass))
                                    } else {
                                        res.complete(prompt.confirm(user.orEmpty(), pass))
                                    }
                                }
                            }
                        },
                    ),
                )
                return res
            }
        }

        session.permissionDelegate = object : GeckoSession.PermissionDelegate {
            private val mainHandler = Handler(Looper.getMainLooper())

            private fun isPermissionGranted(perm: String): Boolean =
                ContextCompat.checkSelfPermission(context, perm) == PackageManager.PERMISSION_GRANTED

            private fun completeWithOsCheck(res: GeckoResult<Int>, type: SitePermissionType) {
                when (type) {
                    SitePermissionType.NOTIFICATIONS -> {
                        com.qbrowse.android.data.WebNotificationManager.ensureChannel(context)
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
                            !isPermissionGranted(Manifest.permission.POST_NOTIFICATIONS)
                        ) {
                            latestOnRequestAndroidPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS)) { ok ->
                                res.complete(
                                    if (ok) GeckoSession.PermissionDelegate.ContentPermission.VALUE_ALLOW
                                    else GeckoSession.PermissionDelegate.ContentPermission.VALUE_DENY,
                                )
                            }
                        } else {
                            res.complete(GeckoSession.PermissionDelegate.ContentPermission.VALUE_ALLOW)
                        }
                    }
                    SitePermissionType.LOCATION -> {
                        val hasFine = isPermissionGranted(Manifest.permission.ACCESS_FINE_LOCATION)
                        val hasCoarse = isPermissionGranted(Manifest.permission.ACCESS_COARSE_LOCATION)
                        if (!hasFine && !hasCoarse) {
                            latestOnRequestAndroidPermissions(
                                arrayOf(
                                    Manifest.permission.ACCESS_FINE_LOCATION,
                                    Manifest.permission.ACCESS_COARSE_LOCATION,
                                ),
                            ) { ok ->
                                res.complete(
                                    if (ok) GeckoSession.PermissionDelegate.ContentPermission.VALUE_ALLOW
                                    else GeckoSession.PermissionDelegate.ContentPermission.VALUE_DENY,
                                )
                            }
                        } else {
                            res.complete(GeckoSession.PermissionDelegate.ContentPermission.VALUE_ALLOW)
                        }
                    }
                    else -> res.complete(GeckoSession.PermissionDelegate.ContentPermission.VALUE_ALLOW)
                }
            }

            override fun onAndroidPermissionsRequest(
                session: GeckoSession,
                permissions: Array<out String>?,
                callback: GeckoSession.PermissionDelegate.Callback,
            ) {
                val filtered: Array<String> = permissions?.filter { it.isNotBlank() }?.toTypedArray() ?: emptyArray()
                if (filtered.isEmpty() || filtered.all { isPermissionGranted(it) }) {
                    callback.grant()
                    return
                }
                val done = AtomicBoolean(false)
                mainHandler.post {
                    latestOnRequestAndroidPermissions(filtered) { granted ->
                        if (done.compareAndSet(false, true)) {
                            if (granted) callback.grant() else callback.reject()
                        }
                    }
                }
            }

            override fun onContentPermissionRequest(
                session: GeckoSession,
                perm: GeckoSession.PermissionDelegate.ContentPermission,
            ): GeckoResult<Int> {
                val autoAllow = perm.permission == GeckoSession.PermissionDelegate.PERMISSION_AUTOPLAY_AUDIBLE ||
                    perm.permission == GeckoSession.PermissionDelegate.PERMISSION_AUTOPLAY_INAUDIBLE ||
                    perm.permission == GeckoSession.PermissionDelegate.PERMISSION_PERSISTENT_STORAGE ||
                    perm.permission == GeckoSession.PermissionDelegate.PERMISSION_MEDIA_KEY_SYSTEM_ACCESS
                if (autoAllow) {
                    return GeckoResult.fromValue(GeckoSession.PermissionDelegate.ContentPermission.VALUE_ALLOW)
                }
                val mappedType = when (perm.permission) {
                    GeckoSession.PermissionDelegate.PERMISSION_DESKTOP_NOTIFICATION -> SitePermissionType.NOTIFICATIONS
                    GeckoSession.PermissionDelegate.PERMISSION_GEOLOCATION -> SitePermissionType.LOCATION
                    GeckoSession.PermissionDelegate.PERMISSION_STORAGE_ACCESS -> SitePermissionType.STORAGE_ACCESS
                    GeckoSession.PermissionDelegate.PERMISSION_XR -> SitePermissionType.XR
                    GeckoSession.PermissionDelegate.PERMISSION_LOCAL_DEVICE_ACCESS,
                    GeckoSession.PermissionDelegate.PERMISSION_LOCAL_NETWORK_ACCESS -> SitePermissionType.LOCAL_NETWORK
                    else -> return GeckoResult.fromValue(GeckoSession.PermissionDelegate.ContentPermission.VALUE_DENY)
                }
                val rawUri = perm.uri.orEmpty()
                val host = extractHost(rawUri).lowercase().ifBlank { rawUri.lowercase() }
                if (!perm.privateMode && host.isNotBlank()) {
                    val saved = latestSitePermissions[host]?.get(mappedType.key)
                    if (saved == false) {
                        return GeckoResult.fromValue(GeckoSession.PermissionDelegate.ContentPermission.VALUE_DENY)
                    }
                    if (saved == true) {
                        val res = GeckoResult<Int>()
                        mainHandler.post { completeWithOsCheck(res, mappedType) }
                        return res
                    }
                }
                val res = GeckoResult<Int>()
                val done = AtomicBoolean(false)
                mainHandler.post {
                    latestOnRequestSitePermission(
                        WebPermissionPromptRequest(
                            host = host.ifBlank { "This website" },
                            uri = rawUri,
                            permissions = listOf(mappedType),
                            isPrivate = perm.privateMode,
                            onResolve = { allowed, remember, _, _ ->
                                if (done.compareAndSet(false, true)) {
                                    if (remember && !perm.privateMode && host.isNotBlank()) {
                                        latestOnRememberSitePermissions(host, listOf(mappedType.key), allowed)
                                    }
                                    if (allowed) {
                                        completeWithOsCheck(res, mappedType)
                                    } else {
                                        res.complete(GeckoSession.PermissionDelegate.ContentPermission.VALUE_DENY)
                                    }
                                }
                            },
                        ),
                    )
                }
                return res
            }

            override fun onMediaPermissionRequest(
                session: GeckoSession,
                uri: String,
                video: Array<out GeckoSession.PermissionDelegate.MediaSource>?,
                audio: Array<out GeckoSession.PermissionDelegate.MediaSource>?,
                callback: GeckoSession.PermissionDelegate.MediaCallback,
            ) {
                val videoList = video?.toList().orEmpty()
                val audioList = audio?.toList().orEmpty()
                val hasScreen = videoList.any { it.source == GeckoSession.PermissionDelegate.MediaSource.SOURCE_SCREEN }
                val hasCamera = videoList.isNotEmpty() && !hasScreen
                val hasMic = audioList.isNotEmpty()
                val permTypes = buildList {
                    if (hasScreen) add(SitePermissionType.SCREEN_CAPTURE)
                    else if (hasCamera) add(SitePermissionType.CAMERA)
                    if (hasMic) add(SitePermissionType.MICROPHONE)
                }
                if (permTypes.isEmpty()) {
                    callback.reject()
                    return
                }
                val isPrivate = session.settings.usePrivateMode
                val host = extractHost(uri).lowercase().ifBlank { uri.lowercase() }
                val defaultVideo = videoList.firstOrNull {
                    it.name?.contains("front", ignoreCase = true) == true
                } ?: videoList.firstOrNull()
                val defaultAudio = audioList.firstOrNull()

                fun formatVideoLabel(src: GeckoSession.PermissionDelegate.MediaSource, idx: Int): String {
                    if (src.source == GeckoSession.PermissionDelegate.MediaSource.SOURCE_SCREEN) return "Screen"
                    val n = src.name.orEmpty()
                    return when {
                        n.contains("front", ignoreCase = true) -> "Front Camera"
                        n.contains("back", ignoreCase = true) -> "Back Camera"
                        n.contains("facing", ignoreCase = true) -> n
                        n.isNotBlank() -> n
                        else -> "Camera ${idx + 1}"
                    }
                }

                val videoOptions = videoList.mapIndexed { idx, src ->
                    src.id to formatVideoLabel(src, idx)
                }
                val audioOptions = audioList.mapIndexed { idx, src ->
                    src.id to (src.name?.takeIf { it.isNotBlank() } ?: "Microphone ${idx + 1}")
                }

                fun grantMediaWithOsCheck(
                    chosenVideo: GeckoSession.PermissionDelegate.MediaSource?,
                    chosenAudio: GeckoSession.PermissionDelegate.MediaSource?,
                ) {
                    val needed = mutableListOf<String>()
                    if (chosenVideo != null &&
                        chosenVideo.source == GeckoSession.PermissionDelegate.MediaSource.SOURCE_CAMERA &&
                        !isPermissionGranted(Manifest.permission.CAMERA)
                    ) {
                        needed.add(Manifest.permission.CAMERA)
                    }
                    if (chosenAudio != null && !isPermissionGranted(Manifest.permission.RECORD_AUDIO)) {
                        needed.add(Manifest.permission.RECORD_AUDIO)
                    }
                    if (needed.isEmpty()) {
                        callback.grant(chosenVideo, chosenAudio)
                    } else {
                        val osDone = AtomicBoolean(false)
                        latestOnRequestAndroidPermissions(needed.toTypedArray()) { ok ->
                            if (osDone.compareAndSet(false, true)) {
                                if (ok) callback.grant(chosenVideo, chosenAudio) else callback.reject()
                            }
                        }
                    }
                }

                if (!isPrivate && !hasScreen && host.isNotBlank()) {
                    val savedMap = latestSitePermissions[host].orEmpty()
                    val decisions = permTypes.map { savedMap[it.key] }
                    if (decisions.any { it == false }) {
                        callback.reject()
                        return
                    }
                    if (decisions.all { it == true }) {
                        mainHandler.post { grantMediaWithOsCheck(defaultVideo, defaultAudio) }
                        return
                    }
                }

                val done = AtomicBoolean(false)
                mainHandler.post {
                    latestOnRequestSitePermission(
                        WebPermissionPromptRequest(
                            host = host.ifBlank { "This website" },
                            uri = uri,
                            permissions = permTypes,
                            isPrivate = isPrivate,
                            videoSources = if (hasScreen) emptyList() else videoOptions,
                            audioSources = audioOptions,
                            onResolve = { allowed, remember, selectedVideoId, selectedAudioId ->
                                if (done.compareAndSet(false, true)) {
                                    if (remember && !isPrivate && !hasScreen && host.isNotBlank()) {
                                        latestOnRememberSitePermissions(host, permTypes.map { it.key }, allowed)
                                    }
                                    if (!allowed) {
                                        callback.reject()
                                    } else {
                                        val chosenVideo = videoList.firstOrNull { it.id == selectedVideoId } ?: defaultVideo
                                        val chosenAudio = audioList.firstOrNull { it.id == selectedAudioId } ?: defaultAudio
                                        grantMediaWithOsCheck(chosenVideo, chosenAudio)
                                    }
                                }
                            },
                        ),
                    )
                }
            }
        }

        session.mediaSessionDelegate = object : MediaSession.Delegate {
            override fun onActivated(s: GeckoSession, mediaSession: MediaSession) {
                MediaPlaybackController.onMediaActivated(
                    context = context,
                    tabId = holder.tabId,
                    geckoSession = s,
                    mediaSession = mediaSession,
                    fallbackTitle = holder.currentTitle.ifBlank { extractHost(holder.currentUrl) },
                )
            }

            override fun onDeactivated(s: GeckoSession, mediaSession: MediaSession) {
                MediaPlaybackController.onMediaDeactivated(s)
            }

            override fun onMetadata(s: GeckoSession, mediaSession: MediaSession, meta: MediaSession.Metadata) {
                MediaPlaybackController.onMetadata(
                    context = context,
                    geckoSession = s,
                    meta = meta,
                    fallbackTitle = holder.currentTitle.ifBlank { extractHost(holder.currentUrl) },
                )
            }

            override fun onPlay(s: GeckoSession, mediaSession: MediaSession) {
                MediaPlaybackController.onPlay(
                    context = context,
                    tabId = holder.tabId,
                    geckoSession = s,
                    mediaSession = mediaSession,
                    fallbackTitle = holder.currentTitle.ifBlank { extractHost(holder.currentUrl) },
                )
            }

            override fun onPause(s: GeckoSession, mediaSession: MediaSession) {
                MediaPlaybackController.onPause(s)
            }

            override fun onStop(s: GeckoSession, mediaSession: MediaSession) {
                MediaPlaybackController.onStop(s)
            }

            override fun onFullscreen(
                s: GeckoSession,
                mediaSession: MediaSession,
                enabled: Boolean,
                meta: MediaSession.ElementMetadata?,
            ) {
                MediaPlaybackController.onFullscreen(s, enabled)
            }
        }

        // CRITICAL: Open session BEFORE attaching WebExtension delegates so
        // `if (!session.isOpen) return@withExtension` does not skip Smart Dark,
        // Element Eraser, QVault, Reader Mode, and Find-in-Page!
        session.open(runtime)
        GeckoEngine.attachUserExtensionsToSession(context, session)

        GeckoEngine.withExtension(context) { ext ->
            if (!session.isOpen) return@withExtension
            session.webExtensionController.setMessageDelegate(
                ext,
                object : WebExtension.MessageDelegate {
                    override fun onConnect(port: WebExtension.Port) {
                        holder.port = port
                        port.setDelegate(
                            object : WebExtension.PortDelegate {
                                override fun onPortMessage(message: Any, p: WebExtension.Port) {
                                    val obj = message as? JSONObject ?: return
                                    when (obj.optString("type")) {
                                        "ready" -> {
                                            val msgUrl = obj.optString("url").trim()
                                            if (msgUrl.startsWith("http") && holder.currentUrl.isBlank()) {
                                                holder.currentUrl = msgUrl
                                            }
                                            pushStylesToHolder(holder, force = true)
                                            if (latestEraserActive) {
                                                runCatching {
                                                    p.postMessage(JSONObject().put("type", "setEraser").put("enabled", true))
                                                }
                                            }
                                        }
                                        "elementErased" -> {
                                            val h = obj.optString("host")
                                            val sel = obj.optString("selector")
                                            if (h.isNotBlank() && sel.isNotBlank()) {
                                                latestOnElementErased(h, sel)
                                            }
                                        }
                                        "htmlExtracted" -> {
                                            val target = obj.optString("target")
                                            val html = obj.optString("html")
                                            val u = obj.optString("url").ifBlank { holder.currentUrl }
                                            if (target == "ai") latestOnAiHtml(html, u)
                                            else latestOnReaderHtml(html, u)
                                        }
                                        "findResult" -> {
                                            latestOnFindResult(obj.optInt("activeOrdinal", 0), obj.optInt("count", 0))
                                        }
                                        "scrollMetrics" -> {
                                            if (holder.tabId == latestActiveTab?.id) {
                                                latestOnScrollMetrics(
                                                    obj.optInt("scrollY", 0),
                                                    obj.optInt("scrollHeight", 0),
                                                    obj.optInt("viewportHeight", 0),
                                                )
                                            }
                                        }
                                        "pageBottomColor" -> {
                                            if (holder.tabId == latestActiveTab?.id) {
                                                val rawColor = obj.optString("color").trim()
                                                if (rawColor.startsWith("#")) {
                                                    runCatching {
                                                        val c = android.graphics.Color.parseColor(rawColor)
                                                        geckoViewRef?.setPageClearColor(c)
                                                    }
                                                }
                                            }
                                        }
                                        "scrollshotInitResult", "scrollshotStepReady" -> {
                                            val reqId = obj.optString("reqId")
                                            if (reqId.isNotBlank()) {
                                                pendingScrollshotResponses.remove(reqId)?.complete(obj)
                                            }
                                        }
                                        "qvaultPasskeyGet" -> {
                                            val reqId = obj.optString("reqId")
                                            val rpId = obj.optString("rpId")
                                            val arr = obj.optJSONArray("allowCredentials")
                                            val allowIds = buildList {
                                                if (arr != null) {
                                                    for (i in 0 until arr.length()) {
                                                        val s = arr.optString(i).trim()
                                                        if (s.isNotBlank()) add(s)
                                                    }
                                                }
                                            }
                                            latestOnPasskeyGetRequest(reqId, rpId, allowIds) { replyObj ->
                                                runCatching {
                                                    replyObj.put("type", "qvaultPasskeyReply").put("reqId", reqId)
                                                    p.postMessage(replyObj)
                                                }
                                            }
                                        }
                                        "qvaultPasskeyCreate" -> {
                                            val reqId = obj.optString("reqId")
                                            val rpId = obj.optString("rpId")
                                            val rpName = obj.optString("rpName")
                                            val username = obj.optString("username")
                                            val displayName = obj.optString("displayName")
                                            latestOnPasskeyCreateRequest(reqId, rpId, rpName, username, displayName) { replyObj ->
                                                runCatching {
                                                    replyObj.put("type", "qvaultPasskeyReply").put("reqId", reqId)
                                                    p.postMessage(replyObj)
                                                }
                                            }
                                        }
                                        "qvaultPasskeySave" -> {
                                            val rpId = obj.optString("rpId")
                                            val rpName = obj.optString("rpName")
                                            val username = obj.optString("username")
                                            val displayName = obj.optString("displayName")
                                            val credIdHex = obj.optString("credentialIdHex")
                                            val userHandleHex = obj.optString("userHandleHex")
                                            val pubJwkJson = obj.optJSONObject("publicKeyJwk")?.toString().orEmpty()
                                            val privJwkJson = obj.optJSONObject("privateKeyJwk")?.toString().orEmpty()
                                            val backupEligible = obj.optBoolean("backupEligible", true)
                                            latestOnPasskeySaved(
                                                rpId,
                                                rpName,
                                                username,
                                                displayName,
                                                credIdHex,
                                                userHandleHex,
                                                pubJwkJson,
                                                privJwkJson,
                                                backupEligible,
                                            )
                                        }
                                        "passkeySystemBlocked" -> {
                                            latestOnPasskeySystemBlocked(
                                                obj.optString("rpId"),
                                                obj.optString("errorName"),
                                            )
                                        }
                                        "loginFormFocus" -> {
                                            latestOnLoginFormFocus(
                                                obj.optString("host"),
                                                obj.optBoolean("focused", false),
                                            )
                                        }
                                        "loginSubmitted" -> {
                                            latestOnLoginFormSubmitted(
                                                obj.optString("host"),
                                                obj.optString("url"),
                                                obj.optString("title"),
                                                obj.optString("username"),
                                                obj.optString("password"),
                                            )
                                        }
                                        "siteDataResult" -> {
                                            val host = obj.optString("host")
                                            val arr = obj.optJSONArray("cookies")
                                            val cookies = buildList {
                                                if (arr != null) {
                                                    for (i in 0 until arr.length()) {
                                                        val item = arr.optJSONObject(i) ?: continue
                                                        add(
                                                            SiteCookieItem(
                                                                name = item.optString("name"),
                                                                value = item.optString("value"),
                                                            ),
                                                        )
                                                    }
                                                }
                                            }
                                            latestOnSiteDataInspected(
                                                host,
                                                cookies,
                                                obj.optInt("localStorageCount", 0),
                                                obj.optInt("sessionStorageCount", 0),
                                            )
                                        }
                                        "pwaManifest" -> {
                                            val startUrl = obj.optString("startUrl").ifBlank { holder.currentUrl }
                                            if (startUrl.startsWith("http://", true) || startUrl.startsWith("https://", true)) {
                                                latestOnPwaManifestDetected(
                                                    holder.tabId,
                                                    WebAppManifestInfo(
                                                        startUrl = startUrl,
                                                        scope = obj.optString("scope").ifBlank { startUrl },
                                                        name = obj.optString("name").ifBlank { holder.currentTitle },
                                                        shortName = obj.optString("shortName"),
                                                        display = obj.optString("display").ifBlank { "standalone" },
                                                        themeColor = obj.optString("themeColor"),
                                                        backgroundColor = obj.optString("backgroundColor"),
                                                        iconUrl = obj.optString("iconUrl"),
                                                        manifestUrl = obj.optString("manifestUrl"),
                                                        isInstallablePwa = obj.optBoolean("isInstallablePwa", false),
                                                    ),
                                                )
                                            }
                                        }
                                    }
                                }

                                override fun onDisconnect(p: WebExtension.Port) {
                                    if (holder.port === p) holder.port = null
                                }
                            },
                        )
                        pushStylesToHolder(holder, force = true)
                    }
                },
                "qbrowse_tab",
            )
        }

        if (tab.url.isNotBlank()) {
            session.loadUri(tab.url)
        }
        sessionCache[tab.id] = holder
        sessionLruOrder.remove(tab.id)
        sessionLruOrder.add(tab.id)
        // Cap warm GeckoSessions to 3 to keep memory & CPU usage low
        while (sessionLruOrder.size > 3) {
            val evictId = sessionLruOrder.firstOrNull { cid ->
                if (cid == tab.id || cid == latestActiveTab?.id) return@firstOrNull false
                val h = sessionCache[cid] ?: return@firstOrNull true
                if (geckoViewRef?.session === h.session) return@firstOrNull false
                !MediaPlaybackController.isSessionPlaying(h.session)
            } ?: break
            sessionLruOrder.remove(evictId)
            sessionCache.remove(evictId)?.let { old ->
                closeHolderSafely(old)
            }
        }
        return holder
    }

    LaunchedEffect(activeTab?.id, activeTab?.isNewTab, activeTab?.space, activeTab?.effectiveSpaceId) {
        val tab = activeTab?.takeIf { !it.isNewTab }
        activeHolder = tab?.let { getOrCreateHolder(it) }
    }
    val latestActiveHolder by rememberUpdatedState(activeHolder)

    LaunchedEffect(activeTab?.id) {
        val id = activeTab?.id ?: return@LaunchedEffect
        if (sessionCache.containsKey(id)) {
            sessionLruOrder.remove(id)
            sessionLruOrder.add(id)
        }
    }

    val lifecycleOwner = LocalLifecycleOwner.current
    DisposableEffect(lifecycleOwner) {
        val observer = LifecycleEventObserver { _, event ->
            when (event) {
                Lifecycle.Event.ON_STOP -> {
                    backdropCapturer.cancelPending()
                    sessionCache.values.forEach { h ->
                        if (!MediaPlaybackController.isSessionPlaying(h.session)) {
                            runCatching {
                                h.lastActiveSent = false
                                h.session.setActive(false)
                                h.session.setFocused(false)
                                h.session.setPriorityHint(GeckoSession.PRIORITY_DEFAULT)
                            }
                        }
                    }
                }
                Lifecycle.Event.ON_START,
                Lifecycle.Event.ON_RESUME -> {
                    val cur = latestActiveHolder
                    if (latestIsVisible && cur != null) {
                        runCatching {
                            cur.session.setActive(true)
                            cur.session.setPriorityHint(GeckoSession.PRIORITY_HIGH)
                            cur.lastActiveSent = true
                            val gv = geckoViewRef
                            if (gv != null) {
                                if (gv.hasWindowFocus()) {
                                    cur.session.setFocused(true)
                                }
                                gv.requestRedrawAfterResume()
                            }
                        }
                    }
                }
                else -> Unit
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }

    LaunchedEffect(allOpenTabIds) {
        if (allOpenTabIds.isNotEmpty()) {
            val closedIds = sessionCache.keys.filter { it !in allOpenTabIds }
            closedIds.forEach { cid ->
                TabThumbnailCache.remove(cid)
                sessionLruOrder.remove(cid)
                sessionCache.remove(cid)?.let { h ->
                    closeHolderSafely(h)
                }
            }
        }
    }

    LaunchedEffect(hibernatedTabIds, activeTab?.id) {
        val activeId = activeTab?.id
        hibernatedTabIds.forEach { hid ->
            if (hid != activeId) {
                sessionLruOrder.remove(hid)
                sessionCache.remove(hid)?.let { h ->
                    closeHolderSafely(h)
                }
            }
        }
    }

    LaunchedEffect(shieldSettings, pausedShieldDomains) {
        runtime.settings.setGlobalPrivacyControl(shieldSettings.sendGpc)
        GeckoEngine.setOnAdsBlockedListener { count ->
            latestOnAdBlocked(count)
        }
        GeckoEngine.syncContentBlocking(shieldSettings)
        sessionCache.values.forEach { h ->
            if (!h.isClosing && h.session.isOpen) {
                val hHost = extractHost(h.currentUrl).lowercase()
                val hPaused = hHost.isNotBlank() && pausedShieldDomains.any { it.equals(hHost, ignoreCase = true) }
                runCatching { h.session.settings.useTrackingProtection = shieldSettings.enabled && !hPaused }
            }
        }
        GeckoEngine.setShieldConfig(
            JSONObject()
                .put("type", "setShieldConfig")
                .put("enabled", shieldSettings.enabled)
                .put("blockYoutubeAds", shieldSettings.blockYoutubeAds)
                .put("blockTelemetry", shieldSettings.blockTelemetry)
                .put("blockMalware", shieldSettings.blockMalware)
                .put("blockAnnoyances", shieldSettings.blockAnnoyances)
                .put("stripTrackingParams", shieldSettings.stripTrackingParams)
                .put("sendDnt", shieldSettings.sendDnt)
                .put("sendGpc", shieldSettings.sendGpc)
                .put("pausedDomains", JSONArray(pausedShieldDomains))
                .put("customBlockedDomains", JSONArray(shieldSettings.customBlockedDomains)),
        )
    }

    LaunchedEffect(
        activeHolder,
        activeTab?.url,
        smartDarkSettings,
        shieldSettings,
        pausedShieldDomains,
        textHighlightHex,
        pageZoomPercent,
        erasedSelectors,
        qvaultPasskeyRps,
        floatBottomPillOverPages,
        javaScriptEnabled,
    ) {
        val holder = activeHolder ?: return@LaunchedEffect
        val tab = activeTab ?: return@LaunchedEffect
        runtime.settings.javaScriptEnabled = javaScriptEnabled
        runtime.settings.contentBlocking.setEnhancedTrackingProtectionLevel(
            if (shieldSettings.enabled) ContentBlocking.EtpLevel.STRICT else ContentBlocking.EtpLevel.NONE,
        )
        if (holder.isDesktopMode != tab.isDesktopMode) {
            holder.isDesktopMode = tab.isDesktopMode
            holder.session.settings.userAgentMode =
                if (tab.isDesktopMode) GeckoSessionSettings.USER_AGENT_MODE_DESKTOP
                else GeckoSessionSettings.USER_AGENT_MODE_MOBILE
            holder.session.settings.viewportMode =
                if (tab.isDesktopMode) GeckoSessionSettings.VIEWPORT_MODE_DESKTOP
                else GeckoSessionSettings.VIEWPORT_MODE_MOBILE
        }
        pushStylesToHolder(holder, force = false)
    }

    LaunchedEffect(activeHolder, isElementEraserActive) {
        val holder = activeHolder ?: return@LaunchedEffect
        if (holder.lastEraserSent != isElementEraserActive) {
            holder.lastEraserSent = isElementEraserActive
            runCatching {
                holder.port?.postMessage(
                    JSONObject()
                        .put("type", "setEraser")
                        .put("enabled", isElementEraserActive),
                )
            }
        }
    }

    // Refresh tiny blurred pill backdrop when a web tab becomes visible (Eco/fallback only — GL mode is live 120 FPS)
    LaunchedEffect(activeTab?.id, activeTab?.url, isVisible, captureBackdropEnabled) {
        if (!captureBackdropEnabled || !isVisible || activeTab == null || activeTab.isNewTab) return@LaunchedEffect
        delay(220L)
        if (isTouchingWebView.get()) return@LaunchedEffect
        val gv = geckoViewRef ?: return@LaunchedEffect
        if (gv.isLiveGlGlassActive() || gv.visibility != View.VISIBLE) return@LaunchedEffect
        val holder = activeHolder ?: return@LaunchedEffect
        backdropCapturer.captureFast(gv, scrollY = holder.lastScrollY, force = true) { latestOnWebBackdrop(it) }
    }

    // Capture a single crisp ARGB_8888 backdrop snapshot only when an overlay/sheet opens over the webpage (fallback only)
    LaunchedEffect(blurBackdrop) {
        if (!captureBackdropEnabled || !blurBackdrop) return@LaunchedEffect
        val gv = geckoViewRef ?: return@LaunchedEffect
        if (gv.isLiveGlGlassActive()) return@LaunchedEffect
        val holder = activeHolder ?: return@LaunchedEffect
        backdropCapturer.captureNow(gv, scrollY = holder.lastScrollY, force = true) { latestOnWebBackdrop(it) }
    }

    LaunchedEffect(commands) {
        commands.collect { cmd ->
            if (cmd is WebViewCommand.ClearCache) {
                GeckoEngine.clearAllCaches()
                return@collect
            }
            val targetId = when (cmd) {
                is WebViewCommand.LoadUrl -> cmd.tabId
                is WebViewCommand.GoBack -> cmd.tabId
                is WebViewCommand.GoForward -> cmd.tabId
                is WebViewCommand.Reload -> cmd.tabId
                is WebViewCommand.StopLoading -> cmd.tabId
                is WebViewCommand.ExtractReader -> cmd.tabId
                is WebViewCommand.SummarizeWithAi -> cmd.tabId
                is WebViewCommand.FindInPage -> cmd.tabId
                is WebViewCommand.FindNext -> cmd.tabId
                is WebViewCommand.ClearFind -> cmd.tabId
                is WebViewCommand.AutofillCredentials -> cmd.tabId
                is WebViewCommand.CaptureScreenshot -> cmd.tabId
                is WebViewCommand.CaptureFullPageScreenshot -> cmd.tabId
                is WebViewCommand.CaptureRegionScreenshot -> cmd.tabId
                is WebViewCommand.CaptureThumbnail -> cmd.tabId
                is WebViewCommand.ScrollToFraction -> cmd.tabId
                is WebViewCommand.InspectSiteData -> cmd.tabId
                is WebViewCommand.ClearSiteStorage -> cmd.tabId
                WebViewCommand.ClearCache -> return@collect
            }
            val targetHolder = sessionCache[targetId] ?: return@collect
            val sess = targetHolder.session
            if (targetHolder.isClosing || !sess.isOpen) return@collect

            when (cmd) {
                is WebViewCommand.LoadUrl -> runCatching { sess.loadUri(cmd.url) }
                is WebViewCommand.GoBack -> if (targetHolder.canGoBack) runCatching { sess.goBack() }
                is WebViewCommand.GoForward -> if (targetHolder.canGoForward) runCatching { sess.goForward() }
                is WebViewCommand.Reload -> runCatching { sess.reload() }
                is WebViewCommand.StopLoading -> runCatching { sess.stop() }
                is WebViewCommand.ExtractReader -> {
                    targetHolder.port?.postMessage(JSONObject().put("type", "extractHtml").put("target", "reader"))
                }
                is WebViewCommand.SummarizeWithAi -> {
                    targetHolder.port?.postMessage(JSONObject().put("type", "extractHtml").put("target", "ai"))
                }
                is WebViewCommand.FindInPage -> {
                    targetHolder.port?.postMessage(
                        JSONObject()
                            .put("type", "find")
                            .put("query", cmd.query)
                            .put("forward", true)
                            .put("stepOnly", false),
                    )
                }
                is WebViewCommand.FindNext -> {
                    targetHolder.port?.postMessage(
                        JSONObject()
                            .put("type", "find")
                            .put("query", "")
                            .put("forward", cmd.forward)
                            .put("stepOnly", true),
                    )
                }
                is WebViewCommand.ClearFind -> {
                    targetHolder.port?.postMessage(JSONObject().put("type", "clearFind"))
                }
                is WebViewCommand.AutofillCredentials -> {
                    targetHolder.port?.postMessage(
                        JSONObject()
                            .put("type", "autofill")
                            .put("username", cmd.username)
                            .put("password", cmd.password),
                    )
                }
                is WebViewCommand.CaptureScreenshot -> {
                    geckoViewRef?.let { gv ->
                        gv.capturePixels().accept(
                            { bmp ->
                                if (bmp != null) {
                                    scope.launch(Dispatchers.IO) {
                                        val saved = saveBitmapToGallery(context, bmp)
                                        bmp.recycle()
                                        withContext(Dispatchers.Main) { latestOnScreenshotCaptured(saved) }
                                    }
                                } else {
                                    latestOnScreenshotCaptured(null)
                                }
                            },
                            { latestOnScreenshotCaptured(null) },
                        )
                    }
                }
                is WebViewCommand.CaptureFullPageScreenshot -> {
                    val gv = geckoViewRef
                    if (gv == null) {
                        latestOnScreenshotCaptured(null)
                    } else {
                        scope.launch {
                            val saved = captureFullPageScrollshot(
                                gv = gv,
                                holder = targetHolder,
                                context = context,
                                pendingResponses = pendingScrollshotResponses,
                            )
                            latestOnScreenshotCaptured(saved)
                        }
                    }
                }
                is WebViewCommand.CaptureRegionScreenshot -> {
                    geckoViewRef?.let { gv ->
                        gv.capturePixels().accept(
                            { bmp ->
                                if (bmp != null) {
                                    scope.launch(Dispatchers.IO) {
                                        val x0 = (bmp.width * cmd.leftFrac.coerceIn(0f, 0.95f)).toInt()
                                        val y0 = (bmp.height * cmd.topFrac.coerceIn(0f, 0.95f)).toInt()
                                        val x1 = (bmp.width * cmd.rightFrac.coerceIn(cmd.leftFrac + 0.05f, 1f)).toInt()
                                        val y1 = (bmp.height * cmd.bottomFrac.coerceIn(cmd.topFrac + 0.05f, 1f)).toInt()
                                        val cropW = (x1 - x0).coerceAtLeast(16)
                                        val cropH = (y1 - y0).coerceAtLeast(16)
                                        val cropped = Bitmap.createBitmap(bmp, x0, y0, cropW, cropH)
                                        bmp.recycle()
                                        val saved = saveBitmapToGallery(context, cropped)
                                        cropped.recycle()
                                        withContext(Dispatchers.Main) { latestOnScreenshotCaptured(saved) }
                                    }
                                } else {
                                    latestOnScreenshotCaptured(null)
                                }
                            },
                            { latestOnScreenshotCaptured(null) },
                        )
                    }
                }
                is WebViewCommand.CaptureThumbnail -> {
                    geckoViewRef?.let { gv ->
                        if (latestIsVisible && gv.visibility == View.VISIBLE && gv.isAttachedToWindow && gv.session === sess) {
                            captureGeckoThumbnail(cmd.tabId, gv)
                        }
                    }
                }
                is WebViewCommand.InspectSiteData -> {
                    targetHolder.port?.postMessage(JSONObject().put("type", "getSiteData"))
                }
                is WebViewCommand.ClearSiteStorage -> {
                    targetHolder.port?.postMessage(JSONObject().put("type", "clearSiteStorage"))
                }
                WebViewCommand.ClearCache -> Unit
                is WebViewCommand.ScrollToFraction -> {
                    runCatching {
                        targetHolder.port?.postMessage(
                            JSONObject()
                                .put("type", "scrollToFraction")
                                .put("fraction", cmd.fraction.coerceIn(0f, 1f).toDouble()),
                        )
                    }
                }
            }
        }
    }

    var lastMaxToolbarPx by remember { mutableIntStateOf(-1) }
    var lastBottomHiddenPx by remember { mutableIntStateOf(-1) }
    val hostGv = nativeGeckoHost?.geckoView

    DisposableEffect(hostGv) {
        if (hostGv != null) {
            geckoViewRef = hostGv
            attachGeckoTouchListener(
                gv = hostGv,
                isTouchingWebView = isTouchingWebView,
                lastUserGestureMs = lastUserGestureMs,
                backdropCapturer = backdropCapturer,
                lastScrollYProvider = { latestActiveHolder?.lastScrollY ?: 0 },
                onPullToRefreshProgress = { prog, trig -> latestOnPullToRefreshProgress(prog, trig) },
                onThreeFingerTap = { latestOnThreeFingerTap() },
            )
        }
        onDispose {
            if (hostGv != null) {
                hostGv.setOnTouchListener(null)
                hostGv.onApzInputResult = null
                hostGv.shouldQueryApzDetail = null
                hostGv.visibility = View.INVISIBLE
                hostGv.liveGlassRegistry.clearAllActive()
            }
            backdropCapturer.dispose()
            GeckoEngine.setActiveTabSession(context, null)
            geckoViewRef?.releaseSession()
            sessionCache.values.forEach { holder ->
                runCatching {
                    holder.port?.disconnect()
                    holder.session.close()
                }
            }
            sessionCache.clear()
        }
    }

    if (hostGv != null) {
        val targetTabId = activeTab?.takeIf { !it.isNewTab }?.id
        LaunchedEffect(hostGv, isVisible, activeTab?.id, activeHolder, dynamicToolbarMaxHeightPx, bottomToolbarHiddenPx) {
            geckoViewRef = hostGv
            if (targetTabId != null && activeHolder?.tabId != targetTabId) {
                // Wait 1 frame for activeHolder to switch to targetTabId instead of waking up the stale session.
                if (hostGv.visibility != View.INVISIBLE) {
                    hostGv.visibility = View.INVISIBLE
                }
                return@LaunchedEffect
            }
            val curHolder = activeHolder?.takeIf { !it.isClosing && it.session.isOpen }
            val shouldShow = isVisible && curHolder != null
            val targetVis = if (shouldShow) View.VISIBLE else View.INVISIBLE
            if (hostGv.visibility != targetVis) {
                hostGv.visibility = targetVis
            }
            if (hostGv.session !== curHolder?.session) {
                val oldSess = hostGv.session
                val oldHolder = oldSess?.let { s -> sessionCache.values.firstOrNull { it.session === s } }
                oldHolder?.lastActiveSent = false
                if (curHolder != null) {
                    hostGv.setSession(curHolder.session)
                    lastMaxToolbarPx = -1
                    lastBottomHiddenPx = -1
                } else {
                    runCatching { hostGv.releaseSession() }
                    hostGv.visibility = View.INVISIBLE
                }
            }
            val safeMaxPx = dynamicToolbarMaxHeightPx.coerceAtLeast(0)
            val safeHiddenPx = bottomToolbarHiddenPx.coerceIn(0, safeMaxPx)
            val maxChanged = safeMaxPx != lastMaxToolbarPx
            if (maxChanged) {
                lastMaxToolbarPx = safeMaxPx
                hostGv.setDynamicToolbarMaxHeight(safeMaxPx)
            }
            if (maxChanged || safeHiddenPx != lastBottomHiddenPx) {
                lastBottomHiddenPx = safeHiddenPx
                hostGv.setVerticalClipping(-safeHiddenPx)
            }
            val targetSess = (curHolder?.session ?: hostGv.session)?.takeIf { it.isOpen }
            GeckoEngine.setActiveTabSession(context, if (shouldShow) curHolder?.session else null)
            val wantActive = targetSess != null && (shouldShow || MediaPlaybackController.isSessionPlaying(targetSess))
            if (targetSess != null) {
                if (curHolder == null || curHolder.lastActiveSent != wantActive) {
                    curHolder?.lastActiveSent = wantActive
                    if (targetSess === hostGv.session) {
                        hostGv.setDesiredSessionActive(wantActive)
                    } else if (!wantActive && !MediaPlaybackController.isSessionPlaying(targetSess)) {
                        runCatching {
                            targetSess.setActive(false)
                            targetSess.setFocused(false)
                            targetSess.setPriorityHint(GeckoSession.PRIORITY_DEFAULT)
                        }
                    }
                }
            }
        }
    } else {
        AndroidView(
            factory = { ctx ->
                QBrowseGeckoView(ctx, LiveGlassRegistry()).apply {
                    setDynamicToolbarMaxHeight(0)
                    attachGeckoTouchListener(
                        gv = this,
                        isTouchingWebView = isTouchingWebView,
                        lastUserGestureMs = lastUserGestureMs,
                        backdropCapturer = backdropCapturer,
                        lastScrollYProvider = { latestActiveHolder?.lastScrollY ?: 0 },
                        onPullToRefreshProgress = { prog, trig -> latestOnPullToRefreshProgress(prog, trig) },
                        onThreeFingerTap = { latestOnThreeFingerTap() },
                    )
                    geckoViewRef = this
                }
            },
            update = { gv ->
                geckoViewRef = gv
                val targetTabId = activeTab?.takeIf { !it.isNewTab }?.id
                if (targetTabId != null && activeHolder?.tabId != targetTabId) {
                    if (gv.visibility != View.INVISIBLE) {
                        gv.visibility = View.INVISIBLE
                    }
                    return@AndroidView
                }
                val curHolder = activeHolder?.takeIf { !it.isClosing && it.session.isOpen }
                val shouldShow = isVisible && curHolder != null
                val targetVis = if (shouldShow) View.VISIBLE else View.INVISIBLE
                if (gv.visibility != targetVis) {
                    gv.visibility = targetVis
                }
                if (gv.session !== curHolder?.session) {
                    val oldSess = gv.session
                    val oldHolder = oldSess?.let { s -> sessionCache.values.firstOrNull { it.session === s } }
                    oldHolder?.lastActiveSent = false
                    if (curHolder != null) {
                        gv.setSession(curHolder.session)
                        lastMaxToolbarPx = -1
                        lastBottomHiddenPx = -1
                    } else {
                        runCatching { gv.releaseSession() }
                        gv.visibility = View.INVISIBLE
                    }
                }
                val safeMaxPx = dynamicToolbarMaxHeightPx.coerceAtLeast(0)
                val safeHiddenPx = bottomToolbarHiddenPx.coerceIn(0, safeMaxPx)
                val maxChanged = safeMaxPx != lastMaxToolbarPx
                if (maxChanged) {
                    lastMaxToolbarPx = safeMaxPx
                    gv.setDynamicToolbarMaxHeight(safeMaxPx)
                }
                if (maxChanged || safeHiddenPx != lastBottomHiddenPx) {
                    lastBottomHiddenPx = safeHiddenPx
                    gv.setVerticalClipping(-safeHiddenPx)
                }
                val targetSess = (curHolder?.session ?: gv.session)?.takeIf { it.isOpen }
                GeckoEngine.setActiveTabSession(context, if (shouldShow) curHolder?.session else null)
                val wantActive = targetSess != null && (shouldShow || MediaPlaybackController.isSessionPlaying(targetSess))
                if (targetSess != null) {
                    if (curHolder == null || curHolder.lastActiveSent != wantActive) {
                        curHolder?.lastActiveSent = wantActive
                        if (targetSess === gv.session) {
                            gv.setDesiredSessionActive(wantActive)
                        } else if (!wantActive && !MediaPlaybackController.isSessionPlaying(targetSess)) {
                            runCatching {
                                targetSess.setActive(false)
                                targetSess.setFocused(false)
                                targetSess.setPriorityHint(GeckoSession.PRIORITY_DEFAULT)
                            }
                        }
                    }
                }
            },
            modifier = modifier,
        )
    }
}

private fun attachGeckoTouchListener(
    gv: QBrowseGeckoView,
    isTouchingWebView: AtomicBoolean,
    lastUserGestureMs: java.util.concurrent.atomic.AtomicLong,
    backdropCapturer: GeckoBackdropCapturer,
    lastScrollYProvider: () -> Int,
    onPullToRefreshProgress: (progress: Float, triggered: Boolean) -> Unit,
    onThreeFingerTap: () -> Unit,
) {
    val density = gv.resources.displayMetrics.density.coerceAtLeast(1f)
    val startSlopPx = 56f * density
    val triggerDistPx = 150f * density
    val cancelUpPx = 12f * density
    val cancelHorizPx = 28f * density
    var ptrDownX = 0f
    var ptrDownY = 0f
    var ptrTracking = false
    var ptrActive = false
    var ptrProgress = 0f
    var ptrCrossedThreshold = false
    var ptrDraggedDown = false
    var apzAllowsPullDown = false
    var apzBlockedThisGesture = false
    var tfActive = false
    var tfStartMs = 0L
    var tfMaxPointers = 0
    var tfMaxDriftSq = 0f
    val tfStartX = FloatArray(4)
    val tfStartY = FloatArray(4)
    val tfIds = IntArray(4) { -1 }
    var tfCount = 0

    gv.shouldQueryApzDetail = { ptrTracking && !apzBlockedThisGesture && ptrDraggedDown }

    gv.onApzInputResult = { handled, scrollable, overscroll ->
        val canOverscrollVertically = (overscroll and PanZoomController.OVERSCROLL_FLAG_VERTICAL) != 0
        val canScrollUp = (scrollable and PanZoomController.SCROLLABLE_FLAG_TOP) != 0
        val allowed = (handled == PanZoomController.INPUT_RESULT_HANDLED ||
            handled == PanZoomController.INPUT_RESULT_UNHANDLED) &&
            !canScrollUp &&
            canOverscrollVertically
        if (!allowed) {
            apzAllowsPullDown = false
            apzBlockedThisGesture = true
            ptrTracking = false
            if (ptrActive) {
                ptrActive = false
                ptrProgress = 0f
                onPullToRefreshProgress(0f, false)
            }
        } else if (!apzBlockedThisGesture) {
            apzAllowsPullDown = true
        }
    }

    gv.setOnTouchListener { _, ev ->
        when (ev.actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                isTouchingWebView.set(true)
                lastUserGestureMs.set(System.currentTimeMillis())
                backdropCapturer.cancelPending()
                ptrDownX = ev.rawX
                ptrDownY = ev.rawY
                ptrTracking = lastScrollYProvider() <= 0 && ev.pointerCount == 1
                ptrActive = false
                ptrProgress = 0f
                ptrDraggedDown = false
                apzAllowsPullDown = false
                apzBlockedThisGesture = false
                tfActive = false
                tfMaxPointers = 1
                tfMaxDriftSq = 0f
                tfCount = 0
                tfStartMs = ev.eventTime
                tfIds[0] = ev.getPointerId(0)
                tfStartX[0] = ev.getX(0)
                tfStartY[0] = ev.getY(0)
                tfCount = 1
            }
            MotionEvent.ACTION_POINTER_DOWN -> {
                ptrDraggedDown = false
                apzAllowsPullDown = false
                apzBlockedThisGesture = false
                if (ptrActive) {
                    ptrTracking = false
                    ptrActive = false
                    ptrProgress = 0f
                    onPullToRefreshProgress(0f, false)
                } else {
                    ptrTracking = false
                }
                val pCount = ev.pointerCount
                if (pCount > tfMaxPointers) tfMaxPointers = pCount
                val idx = ev.actionIndex
                if (tfCount < 4) {
                    tfIds[tfCount] = ev.getPointerId(idx)
                    tfStartX[tfCount] = ev.getX(idx)
                    tfStartY[tfCount] = ev.getY(idx)
                    tfCount += 1
                }
                if (pCount >= 3 && !tfActive) {
                    tfActive = true
                    tfStartMs = ev.eventTime
                }
            }
            MotionEvent.ACTION_MOVE -> {
                if (ptrTracking && ev.pointerCount == 1) {
                    val scrollY = lastScrollYProvider()
                    val dx = ev.rawX - ptrDownX
                    val dy = ev.rawY - ptrDownY
                    if (dy > 8f * density) ptrDraggedDown = true
                    if (scrollY > 0 || apzBlockedThisGesture) {
                        if (ptrActive) {
                            onPullToRefreshProgress(0f, false)
                        }
                        ptrTracking = false
                        ptrActive = false
                        ptrProgress = 0f
                    } else if (!apzAllowsPullDown) {
                        if (ptrActive) {
                            ptrActive = false
                            ptrProgress = 0f
                            onPullToRefreshProgress(0f, false)
                        }
                        if (dy < -cancelUpPx || kotlin.math.abs(dx) > cancelHorizPx) {
                            ptrTracking = false
                        }
                    } else {
                        if (!ptrActive && dy > startSlopPx && dy > kotlin.math.abs(dx) * 2.0f) {
                            ptrActive = true
                        }
                        if (ptrActive) {
                            if (dy < startSlopPx * 0.5f) {
                                ptrActive = false
                                ptrProgress = 0f
                                onPullToRefreshProgress(0f, false)
                            } else {
                                ptrProgress = ((dy - startSlopPx) / triggerDistPx).coerceIn(0f, 1.15f)
                                if (!ptrCrossedThreshold && ptrProgress >= 1.0f) {
                                    ptrCrossedThreshold = true
                                    gv.performHapticFeedback(android.view.HapticFeedbackConstants.CONTEXT_CLICK)
                                } else if (ptrCrossedThreshold && ptrProgress < 0.92f) {
                                    ptrCrossedThreshold = false
                                }
                                onPullToRefreshProgress(ptrProgress, false)
                            }
                        } else if (dy < -cancelUpPx || kotlin.math.abs(dx) > cancelHorizPx) {
                            ptrTracking = false
                        }
                    }
                } else if (ptrActive) {
                    ptrTracking = false
                    ptrActive = false
                    ptrProgress = 0f
                    onPullToRefreshProgress(0f, false)
                }
                if (tfActive) {
                    val pCount = ev.pointerCount
                    for (i in 0 until pCount) {
                        val id = ev.getPointerId(i)
                        for (j in 0 until tfCount) {
                            if (tfIds[j] == id) {
                                val dx = ev.getX(i) - tfStartX[j]
                                val dy = ev.getY(i) - tfStartY[j]
                                val dSq = dx * dx + dy * dy
                                if (dSq > tfMaxDriftSq) tfMaxDriftSq = dSq
                                break
                            }
                        }
                    }
                }
            }
            MotionEvent.ACTION_UP -> {
                isTouchingWebView.set(false)
                if (ptrActive) {
                    val triggered = ptrProgress >= 1.0f
                    onPullToRefreshProgress(0f, triggered)
                }
                if (tfActive && tfMaxPointers >= 3 && (ev.eventTime - tfStartMs) < 420L && tfMaxDriftSq < 2500f) {
                    onThreeFingerTap()
                }
                ptrTracking = false
                ptrActive = false
                ptrProgress = 0f
                ptrCrossedThreshold = false
                ptrDraggedDown = false
                apzAllowsPullDown = false
                apzBlockedThisGesture = false
                tfActive = false
                tfMaxPointers = 0
                tfMaxDriftSq = 0f
                tfCount = 0
            }
            MotionEvent.ACTION_CANCEL -> {
                isTouchingWebView.set(false)
                if (ptrActive) {
                    onPullToRefreshProgress(0f, false)
                }
                ptrTracking = false
                ptrActive = false
                ptrProgress = 0f
                ptrCrossedThreshold = false
                ptrDraggedDown = false
                apzAllowsPullDown = false
                apzBlockedThisGesture = false
                tfActive = false
                tfMaxPointers = 0
                tfMaxDriftSq = 0f
                tfCount = 0
            }
        }
        false
    }
}

private fun captureGeckoThumbnail(tabId: Long, gv: QBrowseGeckoView) {
    if (gv.visibility != View.VISIBLE || gv.width <= 0 || gv.height <= 0 || !gv.isAttachedToWindow) return
    val tv = findTextureView(gv)
    if (tv != null && tv.isAvailable) {
        val maxW = 540f
        val scale = (maxW / gv.width.toFloat().coerceAtLeast(1f)).coerceAtMost(1f)
        val targetW = (gv.width * scale).toInt().coerceAtLeast(1)
        val targetH = (gv.height * scale).toInt().coerceAtLeast(1)
        val ok = runCatching {
            val bmp = Bitmap.createBitmap(targetW, targetH, Bitmap.Config.ARGB_8888)
            tv.getBitmap(bmp)
            TabThumbnailCache.put(tabId, bmp)
            true
        }.getOrDefault(false)
        if (ok) return
    }
    gv.capturePixels().accept(
        { full ->
            if (full != null) {
                runCatching {
                    val maxW = 540f
                    val scale = (maxW / full.width.toFloat().coerceAtLeast(1f)).coerceAtMost(1f)
                    val targetW = (full.width * scale).toInt().coerceAtLeast(1)
                    val targetH = (full.height * scale).toInt().coerceAtLeast(1)
                    val scaled = Bitmap.createScaledBitmap(full, targetW, targetH, true)
                    if (scaled !== full) full.recycle()
                    TabThumbnailCache.put(tabId, scaled)
                }
            }
        },
        { },
    )
}

private suspend fun captureGeckoPixelsSuspend(gv: QBrowseGeckoView): Bitmap? =
    suspendCancellableCoroutine { cont ->
        runCatching {
            gv.capturePixels().accept(
                { bmp -> if (cont.isActive) cont.resume(bmp) },
                { if (cont.isActive) cont.resume(null) },
            )
        }.onFailure {
            if (cont.isActive) cont.resume(null)
        }
    }

private suspend fun captureFullPageScrollshot(
    gv: QBrowseGeckoView,
    holder: GeckoTabHolder,
    context: Context,
    pendingResponses: MutableMap<String, CompletableDeferred<JSONObject>>,
): String? {
    val port = holder.port
    if (port == null) {
        val single = captureGeckoPixelsSuspend(gv) ?: return null
        return withContext(Dispatchers.IO) {
            saveBitmapToGallery(context, single).also { single.recycle() }
        }
    }

    val initReqId = "ss_init_${System.currentTimeMillis()}"
    val initDeferred = CompletableDeferred<JSONObject>()
    pendingResponses[initReqId] = initDeferred
    runCatching {
        port.postMessage(JSONObject().put("type", "scrollshotInit").put("reqId", initReqId))
    }.onFailure {
        pendingResponses.remove(initReqId)
    }

    val initObj = withTimeoutOrNull(1_500L) { initDeferred.await() }
    pendingResponses.remove(initReqId)
    if (initObj == null) {
        val single = captureGeckoPixelsSuspend(gv) ?: return null
        return withContext(Dispatchers.IO) {
            saveBitmapToGallery(context, single).also { single.recycle() }
        }
    }

    val originalY = initObj.optDouble("originalY", 0.0)
    val scrollHeight = initObj.optDouble("scrollHeight", 0.0).coerceAtLeast(1.0)
    val viewportHeight = initObj.optDouble("viewportHeight", 0.0).coerceAtLeast(1.0)

    if (scrollHeight <= viewportHeight * 1.05) {
        val single = captureGeckoPixelsSuspend(gv) ?: return null
        return withContext(Dispatchers.IO) {
            saveBitmapToGallery(context, single).also { single.recycle() }
        }
    }

    val frames = mutableListOf<Pair<Double, Bitmap>>()
    try {
        val maxSteps = 8
        var prevY = -1.0
        for (step in 0 until maxSteps) {
            val targetY = minOf(step * viewportHeight, (scrollHeight - viewportHeight).coerceAtLeast(0.0))
            val stepReqId = "ss_step_${step}_${System.currentTimeMillis()}"
            val stepDeferred = CompletableDeferred<JSONObject>()
            pendingResponses[stepReqId] = stepDeferred
            port.postMessage(
                JSONObject()
                    .put("type", "scrollshotStep")
                    .put("reqId", stepReqId)
                    .put("y", targetY)
                    .put("hideFixed", step > 0),
            )
            val stepObj = withTimeoutOrNull(1_500L) { stepDeferred.await() }
            pendingResponses.remove(stepReqId)
            val actualY = stepObj?.optDouble("actualY", targetY) ?: targetY
            if (step > 0 && kotlin.math.abs(actualY - prevY) < 4.0) break
            prevY = actualY

            delay(150L)
            val frame = captureGeckoPixelsSuspend(gv) ?: break
            frames.add(actualY to frame)
            if (actualY + viewportHeight >= scrollHeight - 4.0) break
        }

        if (frames.isEmpty()) return null
        return withContext(Dispatchers.IO) {
            runCatching {
                val firstBmp = frames.first().second
                val pxPerCss = firstBmp.height.toDouble() / viewportHeight
                val maxCssCovered = frames.maxOf { it.first } + viewportHeight
                val totalPxH = (maxCssCovered * pxPerCss).toInt().coerceIn(firstBmp.height, 10_000)
                val outW = firstBmp.width.coerceAtLeast(1)
                val stitched = Bitmap.createBitmap(outW, totalPxH, Bitmap.Config.ARGB_8888)
                val canvas = Canvas(stitched)
                canvas.drawColor(android.graphics.Color.parseColor("#0B0D14"))
                frames.forEach { (yCss, bmp) ->
                    val topPx = (yCss * pxPerCss).toInt().coerceIn(0, (totalPxH - bmp.height).coerceAtLeast(0))
                    canvas.drawBitmap(bmp, 0f, topPx.toFloat(), null)
                }
                val saved = saveBitmapToGallery(context, stitched)
                stitched.recycle()
                saved
            }.getOrNull().also {
                frames.forEach { (_, bmp) -> runCatching { bmp.recycle() } }
            }
        }
    } finally {
        runCatching {
            port.postMessage(JSONObject().put("type", "scrollshotRestore").put("originalY", originalY))
        }
    }
}

private fun sampleBackdropLuminance(bmp: Bitmap): Pair<Float, Float> {
    val w = bmp.width
    val h = bmp.height
    if (w <= 0 || h <= 0 || bmp.isRecycled) return 0.25f to 0.25f
    var avgSum = 0f
    var avgCount = 0
    for (gy in 0..3) {
        val y = ((gy + 0.5f) * h / 4f).toInt().coerceIn(0, h - 1)
        for (gx in 0..3) {
            val x = ((gx + 0.5f) * w / 4f).toInt().coerceIn(0, w - 1)
            val c = bmp.getPixel(x, y)
            val r = (c shr 16) and 0xFF
            val g = (c shr 8) and 0xFF
            val b = c and 0xFF
            avgSum += (0.299f * r + 0.587f * g + 0.114f * b) / 255f
            avgCount += 1
        }
    }
    var botSum = 0f
    val botY = (h * 0.90f).toInt().coerceIn(0, h - 1)
    for (gx in 0..5) {
        val x = ((gx + 0.5f) * w / 6f).toInt().coerceIn(0, w - 1)
        val c = bmp.getPixel(x, botY)
        val r = (c shr 16) and 0xFF
        val g = (c shr 8) and 0xFF
        val b = c and 0xFF
        botSum += (0.299f * r + 0.587f * g + 0.114f * b) / 255f
    }
    return (avgSum / avgCount.coerceAtLeast(1)) to (botSum / 6f)
}

private fun findTextureView(view: View): android.view.TextureView? {
    if (view is android.view.TextureView) return view
    if (view is ViewGroup) {
        for (i in 0 until view.childCount) {
            findTextureView(view.getChildAt(i))?.let { return it }
        }
    }
    return null
}

private class GeckoBackdropCapturer(
    private val scope: CoroutineScope,
) {
    private val inFlight = AtomicBoolean(false)
    private var lastCaptureMs = 0L
    private var lastFastCaptureMs = 0L
    private var versionCounter = 0L
    private var settleJob: kotlinx.coroutines.Job? = null
    private val mainHandler = android.os.Handler(android.os.Looper.getMainLooper())
    private var settleRunnable: Runnable? = null
    private var bufA: Bitmap? = null
    private var bufB: Bitmap? = null
    private var useBufA = true
    private var sheetBufA: Bitmap? = null
    private var sheetBufB: Bitmap? = null
    private var useSheetBufA = true
    @Volatile
    private var disposed = false

    fun cancelPending() {
        settleRunnable?.let { mainHandler.removeCallbacks(it) }
        settleRunnable = null
        settleJob?.cancel()
        settleJob = null
    }

    fun dispose() {
        disposed = true
        cancelPending()
        bufA?.let { runCatching { if (!it.isRecycled) it.recycle() } }
        bufB?.let { runCatching { if (!it.isRecycled) it.recycle() } }
        sheetBufA?.let { runCatching { if (!it.isRecycled) it.recycle() } }
        sheetBufB?.let { runCatching { if (!it.isRecycled) it.recycle() } }
        bufA = null
        bufB = null
        sheetBufA = null
        sheetBufB = null
    }

    private fun obtainSheetBuffer(width: Int, height: Int): Bitmap {
        val current = if (useSheetBufA) sheetBufA else sheetBufB
        val reusable = if (current != null && !current.isRecycled && current.width == width && current.height == height) {
            current
        } else {
            current?.let { runCatching { if (!it.isRecycled) it.recycle() } }
            Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888).also { created ->
                if (useSheetBufA) sheetBufA = created else sheetBufB = created
            }
        }
        useSheetBufA = !useSheetBufA
        return reusable
    }

    private fun obtainReusableBuffer(width: Int, height: Int): Bitmap {
        val current = if (useBufA) bufA else bufB
        val reusable = if (current != null && !current.isRecycled && current.width == width && current.height == height) {
            current
        } else {
            current?.let { runCatching { if (!it.isRecycled) it.recycle() } }
            Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888).also { created ->
                if (useBufA) bufA = created else bufB = created
            }
        }
        useBufA = !useBufA
        return reusable
    }

    fun scheduleSettleCaptureFast(
        gv: QBrowseGeckoView,
        delayMs: Long = 950L,
        minIntervalMs: Long = 1500L,
        isTouchingProvider: () -> Boolean = { false },
        scrollYProvider: () -> Int,
        onCaptured: (BackdropSnapshot) -> Unit,
    ) {
        if (disposed) return
        settleRunnable?.let { mainHandler.removeCallbacks(it) }
        val r = Runnable {
            settleRunnable = null
            if (!disposed && !isTouchingProvider() && gv.visibility == View.VISIBLE) {
                captureFast(
                    gv,
                    scrollY = scrollYProvider(),
                    minIntervalMs = minIntervalMs,
                    force = false,
                    onCaptured = onCaptured,
                )
            }
        }
        settleRunnable = r
        mainHandler.postDelayed(r, delayMs)
    }

    fun captureFast(
        gv: QBrowseGeckoView,
        scrollY: Int = 0,
        minIntervalMs: Long = 80L,
        force: Boolean = false,
        onCaptured: (BackdropSnapshot) -> Unit,
    ) {
        if (disposed || gv.width <= 0 || gv.height <= 0 || !gv.isAttachedToWindow || gv.session == null) return
        if (!force && gv.visibility != View.VISIBLE) return
        val now = System.currentTimeMillis()
        if (!force && now - lastFastCaptureMs < minIntervalMs) return
        val tv = findTextureView(gv)
        if (tv == null || !tv.isAvailable) {
            if (force || now - lastCaptureMs >= minIntervalMs.coerceAtLeast(900L)) {
                captureNow(gv, scrollY = scrollY, force = force, onCaptured = onCaptured)
            }
            return
        }
        lastFastCaptureMs = now
        val loc = IntArray(2)
        gv.getLocationInWindow(loc)
        val viewW = gv.width
        val viewH = gv.height
        val bmpW = (viewW * 0.10f).toInt().coerceIn(72, 128)
        val bmpH = (viewH * 0.10f).toInt().coerceIn(128, 256)
        runCatching {
            val targetBuf = obtainReusableBuffer(bmpW, bmpH)
            tv.getBitmap(targetBuf)
            val (avgLuma, botLuma) = sampleBackdropLuminance(targetBuf)
            versionCounter += 1L
            onCaptured(
                BackdropSnapshot(
                    bitmap = targetBuf.asImageBitmap(),
                    version = versionCounter,
                    webOriginX = loc[0].toFloat(),
                    webOriginY = loc[1].toFloat(),
                    webWidthPx = viewW,
                    webHeightPx = viewH,
                    capturedScrollY = scrollY,
                    averageLuminance = avgLuma,
                    bottomBarLuminance = botLuma,
                ),
            )
        }
    }

    fun captureNow(
        gv: QBrowseGeckoView,
        scrollY: Int = 0,
        force: Boolean = false,
        onCaptured: (BackdropSnapshot) -> Unit,
    ) {
        if (disposed || gv.width <= 0 || gv.height <= 0 || !gv.isAttachedToWindow || gv.session == null) return
        if (!force && gv.visibility != View.VISIBLE) return
        val now = System.currentTimeMillis()
        if (!force && now - lastCaptureMs < 260L) return
        val loc = IntArray(2)
        gv.getLocationInWindow(loc)
        val viewW = gv.width
        val viewH = gv.height

        val tv = findTextureView(gv)
        if (tv != null && tv.isAvailable) {
            val bmpW = (viewW * 0.25f).toInt().coerceIn(64, 360)
            val bmpH = (viewH * 0.25f).toInt().coerceIn(96, 720)
            val captured = runCatching {
                val small = obtainSheetBuffer(bmpW, bmpH)
                tv.getBitmap(small)
                small
            }.getOrNull()
            if (captured != null) {
                val (avgLuma, botLuma) = sampleBackdropLuminance(captured)
                lastCaptureMs = now
                versionCounter += 1L
                onCaptured(
                    BackdropSnapshot(
                        bitmap = captured.asImageBitmap(),
                        version = versionCounter,
                        webOriginX = loc[0].toFloat(),
                        webOriginY = loc[1].toFloat(),
                        webWidthPx = viewW,
                        webHeightPx = viewH,
                        capturedScrollY = scrollY,
                        averageLuminance = avgLuma,
                        bottomBarLuminance = botLuma,
                    ),
                )
                return
            }
        }

        if (!inFlight.compareAndSet(false, true)) return
        lastCaptureMs = now

        runCatching {
            gv.capturePixels().accept(
                { full ->
                    if (full == null || disposed) {
                        full?.recycle()
                        inFlight.set(false)
                        return@accept
                    }
                    scope.launch(Dispatchers.Default) {
                        val snap = runCatching {
                            val bmpW = (viewW * 0.25f).toInt().coerceIn(64, 360)
                            val bmpH = (viewH * 0.25f).toInt().coerceIn(96, 720)
                            val small = obtainSheetBuffer(bmpW, bmpH)
                            val canvas = Canvas(small)
                            canvas.drawBitmap(full, null, Rect(0, 0, bmpW, bmpH), null)
                            full.recycle()
                            val (avgLuma, botLuma) = sampleBackdropLuminance(small)
                            versionCounter += 1L
                            BackdropSnapshot(
                                bitmap = small.asImageBitmap(),
                                version = versionCounter,
                                webOriginX = loc[0].toFloat(),
                                webOriginY = loc[1].toFloat(),
                                webWidthPx = viewW,
                                webHeightPx = viewH,
                                capturedScrollY = scrollY,
                                averageLuminance = avgLuma,
                                bottomBarLuminance = botLuma,
                            )
                        }.getOrNull()
                        inFlight.set(false)
                        if (snap != null && !disposed) {
                            withContext(Dispatchers.Main) {
                                onCaptured(snap)
                            }
                        }
                    }
                },
                {
                    inFlight.set(false)
                },
            )
        }.onFailure {
            inFlight.set(false)
        }
    }
}

private fun copyContentUrisToUploadCache(context: Context, uris: Array<Uri>): Array<Uri> {
    val cacheDir = File(context.cacheDir, "gecko_uploads")
    runCatching {
        if (!cacheDir.exists()) cacheDir.mkdirs()
        val cutoff = System.currentTimeMillis() - 2L * 60L * 60L * 1000L
        cacheDir.listFiles()?.forEach { f ->
            if (f.lastModified() < cutoff) f.delete()
        }
    }
    val resolver = context.contentResolver
    return uris.mapIndexed { idx, uri ->
        if (uri.scheme.equals("file", ignoreCase = true)) {
            return@mapIndexed uri
        }
        runCatching {
            var displayName: String? = null
            resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c ->
                if (c.moveToFirst()) {
                    val col = c.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                    if (col >= 0) displayName = c.getString(col)
                }
            }
            val safeName = if (!displayName.isNullOrBlank()) {
                displayName!!.replace(Regex("[^a-zA-Z0-9._-]"), "_")
            } else {
                val ext = resolver.getType(uri)?.let { MimeTypeMap.getSingleton().getExtensionFromMimeType(it) }
                if (!ext.isNullOrBlank()) "upload_${System.currentTimeMillis()}_$idx.$ext"
                else "upload_${System.currentTimeMillis()}_$idx"
            }
            val outFile = File(cacheDir, "${System.currentTimeMillis()}_${idx}_$safeName")
            resolver.openInputStream(uri)?.use { input ->
                outFile.outputStream().use { output -> input.copyTo(output) }
            } ?: return@mapIndexed uri
            Uri.fromFile(outFile)
        }.getOrDefault(uri)
    }.toTypedArray()
}

private fun saveBitmapToGallery(context: Context, bmp: Bitmap): String? {
    return runCatching {
        val fileName = "QBrowse_${System.currentTimeMillis()}.png"
        val resolver = context.contentResolver
        val values = ContentValues().apply {
            put(MediaStore.Images.Media.DISPLAY_NAME, fileName)
            put(MediaStore.Images.Media.MIME_TYPE, "image/png")
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                put(MediaStore.Images.Media.RELATIVE_PATH, "${Environment.DIRECTORY_PICTURES}/QBrowse")
                put(MediaStore.Images.Media.IS_PENDING, 1)
            }
        }
        val uri = resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values) ?: return null
        resolver.openOutputStream(uri)?.use { out ->
            bmp.compress(Bitmap.CompressFormat.PNG, 100, out)
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            values.clear()
            values.put(MediaStore.Images.Media.IS_PENDING, 0)
            resolver.update(uri, values, null, null)
        }
        uri.toString()
    }.getOrNull()
}

private fun isTelemetryHost(host: String): Boolean =
    host.contains("analytics") ||
        host.contains("telemetry") ||
        host.contains("mixpanel") ||
        host.contains("segment.io") ||
        host.contains("amplitude.com") ||
        host.contains("hotjar.com") ||
        host.contains("clarity.ms")

private fun isMalwareHost(host: String): Boolean =
    host.endsWith(".xyz.top") || host.contains("coinhive") || host.contains("cryptoloot")

private fun isAnnoyanceHost(host: String): Boolean =
    host.contains("cookielaw") ||
        host.contains("onetrust") ||
        host.contains("trustarc") ||
        host.contains("quantcast.mgr")

private fun mapGeckoLoadError(
    url: String,
    error: WebRequestError,
): com.qbrowse.android.model.WebPageError {
    val isSec = error.category == WebRequestError.ERROR_CATEGORY_SECURITY
    val (title, msg, badge, label) = when (error.code) {
        WebRequestError.ERROR_OFFLINE -> listOf(
            "You're Offline",
            "No internet connection is available. Check your Wi-Fi or mobile data and try again — or hop around with Ghost below.",
            "NETWORK OFFLINE",
            "ERR_INTERNET_DISCONNECTED",
        )
        WebRequestError.ERROR_UNKNOWN_HOST -> listOf(
            "Server Not Found",
            "QBrowse couldn't resolve this domain's DNS address. Check the spelling or verify your internet connection.",
            "DNS RESOLUTION",
            "DNS_PROBE_FINISHED_NXDOMAIN",
        )
        WebRequestError.ERROR_CONNECTION_REFUSED -> listOf(
            "Connection Refused",
            "The remote server actively refused the connection. The site may be down or blocking requests.",
            "CONNECTION REFUSED",
            "ERR_CONNECTION_REFUSED",
        )
        WebRequestError.ERROR_NET_TIMEOUT -> listOf(
            "Connection Timed Out",
            "The server took too long to respond. Your network may be slow or the site may be temporarily overloaded.",
            "CONNECTION TIMEOUT",
            "ERR_CONNECTION_TIMED_OUT",
        )
        WebRequestError.ERROR_NET_RESET,
        WebRequestError.ERROR_NET_INTERRUPT -> listOf(
            "Connection Interrupted",
            "The network connection dropped while loading this page. Try reloading once your signal stabilizes.",
            "CONNECTION RESET",
            "ERR_CONNECTION_RESET",
        )
        WebRequestError.ERROR_PROXY_CONNECTION_REFUSED,
        WebRequestError.ERROR_UNKNOWN_PROXY_HOST -> listOf(
            "Proxy Tunnel Failed",
            "QBrowse could not reach the configured proxy or Tor exit circuit. Try switching circuit or disabling proxy.",
            "TUNNEL FAILED",
            "ERR_PROXY_CONNECTION_FAILED",
        )
        WebRequestError.ERROR_REDIRECT_LOOP -> listOf(
            "Too Many Redirects",
            "This page redirected in an endless loop. Clearing site cookies often resolves this.",
            "REDIRECT LOOP",
            "ERR_TOO_MANY_REDIRECTS",
        )
        WebRequestError.ERROR_MALFORMED_URI -> listOf(
            "Invalid Web Address",
            "The address entered isn't a valid URL. Try searching the web instead.",
            "INVALID ADDRESS",
            "ERR_INVALID_URL",
        )
        WebRequestError.ERROR_SECURITY_SSL,
        WebRequestError.ERROR_SECURITY_BAD_CERT -> listOf(
            "Your Connection Is Not Private",
            "The website's security certificate could not be verified. Attackers may be attempting to intercept your traffic.",
            "SECURITY WARNING",
            "ERR_CERT_AUTHORITY_INVALID",
        )
        else -> if (isSec) {
            listOf(
                "Security Check Failed",
                "QBrowse blocked this page because a secure TLS handshake could not be established.",
                "SECURITY WARNING",
                "ERR_SSL_PROTOCOL_ERROR",
            )
        } else {
            listOf(
                "Page Failed to Load",
                "Something interrupted the connection while reaching this site. Check your connection or try again.",
                "CONNECTION FAILED",
                "ERR_CONNECTION_FAILED",
            )
        }
    }
    return com.qbrowse.android.model.WebPageError(
        url = url,
        category = error.category,
        code = error.code,
        title = title,
        message = msg,
        badge = badge,
        errorCodeLabel = label,
        isSecurityError = isSec,
    )
}
