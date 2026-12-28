package com.qbrowse.android

import android.Manifest
import android.app.ActivityManager
import android.app.DownloadManager
import android.app.PendingIntent
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.BitmapFactory
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.view.View
import android.view.ViewGroup
import android.webkit.MimeTypeMap
import android.widget.FrameLayout
import androidx.activity.OnBackPressedCallback
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.IntentSenderRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.OpenInNew
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.ComposeView
import androidx.compose.ui.platform.ViewCompositionStrategy
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.fragment.app.FragmentActivity
import androidx.lifecycle.lifecycleScope
import com.qbrowse.android.data.DownloadNotificationHelper
import com.qbrowse.android.data.PreferencesRepository
import com.qbrowse.android.data.PwaManager
import com.qbrowse.android.data.StoredPreferences
import com.qbrowse.android.engine.GeckoEngine
import com.qbrowse.android.engine.QBrowseGeckoView
import com.qbrowse.android.model.SmartDarkSiteMode
import com.qbrowse.android.model.SpaceType
import com.qbrowse.android.model.extractHost
import com.qbrowse.android.theme.LocalQBrowseColors
import com.qbrowse.android.theme.QBrowseTheme
import com.qbrowse.android.theme.bounceClick
import com.qbrowse.android.theme.glassCard
import com.qbrowse.android.theme.liquidGlassSurface
import com.qbrowse.android.ui.components.LiveGlassRegistry
import com.qbrowse.android.ui.sheets.GlassModalDialog
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject
import org.mozilla.geckoview.AllowOrDeny
import org.mozilla.geckoview.GeckoResult
import org.mozilla.geckoview.GeckoRuntime
import org.mozilla.geckoview.GeckoSession
import org.mozilla.geckoview.GeckoSessionSettings
import org.mozilla.geckoview.WebExtension
import org.mozilla.geckoview.WebResponse
import java.io.File
import java.util.concurrent.atomic.AtomicBoolean

class WebAppActivity : FragmentActivity() {
    companion object {
        const val ACTION_LAUNCH_PWA = "com.qbrowse.android.action.LAUNCH_PWA"
        const val EXTRA_PWA_ID = "extra_pwa_id"
        const val EXTRA_PWA_NAME = "extra_pwa_name"
        const val EXTRA_PWA_START_URL = "extra_pwa_start_url"
        const val EXTRA_PWA_SCOPE = "extra_pwa_scope"
        const val EXTRA_PWA_DISPLAY = "extra_pwa_display"
        const val EXTRA_PWA_THEME_COLOR = "extra_pwa_theme_color"
        const val EXTRA_PWA_BG_COLOR = "extra_pwa_bg_color"
        const val EXTRA_PWA_ICON_PATH = "extra_pwa_icon_path"
    }

    private var geckoView: QBrowseGeckoView? = null
    private var session: GeckoSession? = null
    private var canGoBack = false

    private var pwaName = "Web App"
    private var startUrl = ""
    private var scopeUrl = ""
    private var displayMode = "standalone"

    private var currentUrlState by mutableStateOf("")
    private var isLoadingState by mutableStateOf(false)
    private var progressState by mutableFloatStateOf(0f)
    private var outOfScopeState by mutableStateOf(false)
    private var prefsState by mutableStateOf(StoredPreferences())
    private var pendingGeoPrompt by mutableStateOf<Pair<String, (Boolean) -> Unit>?>(null)
    private var pendingDownloadState by mutableStateOf<com.qbrowse.android.model.PendingDownloadRequest?>(null)

    private var pendingFileCallback: ((Array<Uri>) -> Unit)? = null
    private var pendingPermCallback: ((Boolean) -> Unit)? = null
    private var pendingGeckoResult: GeckoResult<Intent>? = null
    private var geckoActivityDelegate: GeckoRuntime.ActivityDelegate? = null
    private var extPort: WebExtension.Port? = null

    private val geckoIntentSenderLauncher = registerForActivityResult(
        ActivityResultContracts.StartIntentSenderForResult(),
    ) { res ->
        val pending = pendingGeckoResult
        pendingGeckoResult = null
        runCatching {
            if (res.resultCode == RESULT_OK) {
                pending?.complete(res.data ?: Intent())
            } else {
                pending?.completeExceptionally(Exception("Cancelled"))
            }
        }
    }

    private val fileChooserLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult(),
    ) { result ->
        val data = result.data
        val uris = if (result.resultCode == RESULT_OK && data != null) {
            val clip = data.clipData
            if (clip != null && clip.itemCount > 0) {
                (0 until clip.itemCount).mapNotNull { clip.getItemAt(it).uri }
            } else {
                listOfNotNull(data.data)
            }
        } else {
            emptyList()
        }
        pendingFileCallback?.invoke(uris.toTypedArray())
        pendingFileCallback = null
    }

    private val permissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions(),
    ) { results ->
        val granted = results.values.all { it }
        pendingPermCallback?.invoke(granted)
        pendingPermCallback = null
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        pwaName = intent.getStringExtra(EXTRA_PWA_NAME)?.takeIf { it.isNotBlank() } ?: "Web App"
        startUrl = intent.getStringExtra(EXTRA_PWA_START_URL)?.takeIf { it.isNotBlank() }
            ?: intent.dataString.orEmpty()
        scopeUrl = intent.getStringExtra(EXTRA_PWA_SCOPE)?.takeIf { it.isNotBlank() } ?: startUrl
        displayMode = intent.getStringExtra(EXTRA_PWA_DISPLAY)?.lowercase()?.takeIf { it.isNotBlank() } ?: "standalone"
        val themeColorHex = intent.getStringExtra(EXTRA_PWA_THEME_COLOR).orEmpty()
        val bgColorHex = intent.getStringExtra(EXTRA_PWA_BG_COLOR).orEmpty()
        val iconPath = intent.getStringExtra(EXTRA_PWA_ICON_PATH).orEmpty()

        if (startUrl.isBlank() ||
            (!startUrl.startsWith("https://", ignoreCase = true) && !startUrl.startsWith("http://", ignoreCase = true))
        ) {
            finish()
            return
        }
        val safeIconPath = runCatching {
            if (iconPath.isBlank()) return@runCatching ""
            val allowedDir = File(filesDir, "pwa_icons").canonicalPath
            val candidate = File(iconPath).canonicalPath
            if (candidate.startsWith(allowedDir)) candidate else ""
        }.getOrDefault("")
        currentUrlState = startUrl

        val defaultBg = android.graphics.Color.parseColor("#080B10")
        val themeColorInt = PwaManager.parseColorSafe(themeColorHex, defaultBg)
        val bgColorInt = PwaManager.parseColorSafe(bgColorHex, defaultBg)

        enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.dark(themeColorInt),
            navigationBarStyle = SystemBarStyle.dark(bgColorInt),
        )
        applyTaskDescription(pwaName, safeIconPath, themeColorInt)

        lifecycleScope.launch {
            PreferencesRepository(applicationContext).preferencesFlow.collect { stored ->
                prefsState = stored
                pushStylesToPwa()
            }
        }

        if (displayMode == "fullscreen") {
            val controller = WindowCompat.getInsetsController(window, window.decorView)
            controller.systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            controller.hide(WindowInsetsCompat.Type.systemBars())
        }

        val root = FrameLayout(this).apply {
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT,
            )
            setBackgroundColor(bgColorInt)
        }

        val geckoHost = FrameLayout(this).apply {
            layoutParams = FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT,
            )
        }

        val gv = QBrowseGeckoView(this, LiveGlassRegistry()).apply {
            layoutParams = FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT,
            )
            setLiveGlassMode(false)
            setDynamicToolbarMaxHeight(0)
        }
        geckoView = gv
        geckoHost.addView(gv)

        ViewCompat.setOnApplyWindowInsetsListener(geckoHost) { v, insets ->
            if (displayMode == "fullscreen") {
                val ime = insets.getInsets(WindowInsetsCompat.Type.ime()).bottom
                v.setPadding(0, 0, 0, ime)
            } else {
                val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars())
                val ime = insets.getInsets(WindowInsetsCompat.Type.ime()).bottom
                v.setPadding(bars.left, bars.top, bars.right, maxOf(bars.bottom, ime))
            }
            insets
        }

        val composeOverlay = ComposeView(this).apply {
            layoutParams = FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT,
            )
            setViewCompositionStrategy(ViewCompositionStrategy.DisposeOnViewTreeLifecycleDestroyed)
            setContent {
                val p = prefsState
                QBrowseTheme(
                    space = SpaceType.PERSONAL,
                    surfaceMode = p.surfaceMode,
                    userAccentHex = p.userAccentHex,
                    glassBlurDp = p.glassBlurDp,
                    glassTintOpacity = p.glassTintOpacity,
                ) {
                    val qColors = LocalQBrowseColors.current
                    val showBar = displayMode == "minimal-ui" || outOfScopeState
                    Box(modifier = Modifier.fillMaxSize()) {
                        AnimatedVisibility(
                            visible = isLoadingState && progressState > 0f && progressState < 1f,
                            enter = fadeIn(),
                            exit = fadeOut(),
                            modifier = Modifier
                                .align(Alignment.TopStart)
                                .then(if (displayMode == "fullscreen") Modifier else Modifier.statusBarsPadding()),
                        ) {
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth(progressState.coerceIn(0.05f, 1f))
                                    .height(2.dp)
                                    .background(
                                        Brush.horizontalGradient(
                                            listOf(
                                                qColors.spaceAccent.copy(alpha = 0.5f),
                                                qColors.spaceAccent,
                                            ),
                                        ),
                                    ),
                            )
                        }

                        AnimatedVisibility(
                            visible = showBar,
                            enter = fadeIn(),
                            exit = fadeOut(),
                            modifier = Modifier
                                .align(Alignment.TopCenter)
                                .statusBarsPadding()
                                .padding(horizontal = 12.dp, vertical = 8.dp),
                        ) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .liquidGlassSurface(
                                        shape = RoundedCornerShape(999.dp),
                                        blurRadius = qColors.glassBlurDp.dp,
                                    )
                                    .padding(horizontal = 10.dp, vertical = 7.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                Box(
                                    modifier = Modifier
                                        .size(30.dp)
                                        .glassCard(shape = CircleShape)
                                        .bounceClick {
                                            if (outOfScopeState && canGoBack) {
                                                session?.goBack()
                                            } else {
                                                finish()
                                            }
                                        },
                                    contentAlignment = Alignment.Center,
                                ) {
                                    Icon(
                                        imageVector = Icons.Rounded.Close,
                                        contentDescription = "Close",
                                        tint = qColors.textPrimary,
                                        modifier = Modifier.size(16.dp),
                                    )
                                }
                                Icon(
                                    imageVector = Icons.Rounded.Lock,
                                    contentDescription = null,
                                    tint = qColors.shieldGreen,
                                    modifier = Modifier.size(13.dp),
                                )
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(
                                        text = extractHost(currentUrlState).ifBlank { pwaName },
                                        color = qColors.textPrimary,
                                        fontSize = 12.5.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                }
                                Box(
                                    modifier = Modifier
                                        .size(30.dp)
                                        .glassCard(shape = CircleShape)
                                        .bounceClick { session?.reload() },
                                    contentAlignment = Alignment.Center,
                                ) {
                                    Icon(
                                        imageVector = Icons.Rounded.Refresh,
                                        contentDescription = "Reload",
                                        tint = qColors.textPrimary,
                                        modifier = Modifier.size(15.dp),
                                    )
                                }
                                Box(
                                    modifier = Modifier
                                        .size(30.dp)
                                        .glassCard(shape = CircleShape)
                                        .bounceClick { openInQBrowse(currentUrlState) },
                                    contentAlignment = Alignment.Center,
                                ) {
                                    Icon(
                                        imageVector = Icons.AutoMirrored.Rounded.OpenInNew,
                                        contentDescription = "Open in QBrowse",
                                        tint = qColors.spaceAccent,
                                        modifier = Modifier.size(15.dp),
                                    )
                                }
                            }
                        }

                        pendingGeoPrompt?.let { (host, cb) ->
                            GlassModalDialog(
                                title = "Location Permission",
                                onDismiss = {
                                    pendingGeoPrompt = null
                                    cb(false)
                                },
                                confirmLabel = "Allow",
                                onConfirm = {
                                    pendingGeoPrompt = null
                                    cb(true)
                                },
                                dismissLabel = "Block",
                            ) {
                                Text(
                                    text = "$host wants to access your device location.",
                                    color = qColors.textSecondary,
                                    fontSize = 13.sp,
                                )
                            }
                        }

                        pendingDownloadState?.let { req ->
                            var fileNameInput by androidx.compose.runtime.remember(req.url, req.fileName) {
                                mutableStateOf(req.fileName)
                            }
                            val inputStyle = androidx.compose.ui.text.TextStyle(
                                color = qColors.textPrimary,
                                fontSize = 13.5.sp,
                                lineHeight = 18.sp,
                                platformStyle = androidx.compose.ui.text.PlatformTextStyle(includeFontPadding = false),
                            )
                            GlassModalDialog(
                                title = "Download file?",
                                onDismiss = { pendingDownloadState = null },
                                confirmLabel = "Download",
                                dismissLabel = "Cancel",
                                confirmEnabled = fileNameInput.isNotBlank(),
                                onConfirm = {
                                    val clean = fileNameInput.trim().replace(Regex("[\\\\/:*?\"<>|]"), "_").ifBlank { req.fileName }
                                    pendingDownloadState = null
                                    enqueueDownload(clean, req.url, req.mimeType)
                                },
                            ) {
                                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                    Text(
                                        text = extractHost(req.url).ifBlank { req.url },
                                        color = qColors.textSecondary,
                                        fontSize = 11.5.sp,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                    androidx.compose.foundation.text.BasicTextField(
                                        value = fileNameInput,
                                        onValueChange = { fileNameInput = it },
                                        singleLine = true,
                                        textStyle = inputStyle,
                                        cursorBrush = androidx.compose.ui.graphics.SolidColor(qColors.spaceAccent),
                                        keyboardOptions = androidx.compose.foundation.text.KeyboardOptions(
                                            imeAction = androidx.compose.ui.text.input.ImeAction.Done,
                                        ),
                                        keyboardActions = androidx.compose.foundation.text.KeyboardActions(
                                            onDone = {
                                                if (fileNameInput.isNotBlank()) {
                                                    val clean = fileNameInput.trim().replace(Regex("[\\\\/:*?\"<>|]"), "_").ifBlank { req.fileName }
                                                    pendingDownloadState = null
                                                    enqueueDownload(clean, req.url, req.mimeType)
                                                }
                                            },
                                        ),
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .height(44.dp)
                                            .glassCard(
                                                shape = RoundedCornerShape(14.dp),
                                                backgroundColor = qColors.surfaceCard,
                                                borderColor = qColors.uniformBorder,
                                            )
                                            .padding(horizontal = 12.dp),
                                        decorationBox = { inner ->
                                            Box(contentAlignment = Alignment.CenterStart) {
                                                inner()
                                            }
                                        },
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }

        root.addView(geckoHost, 0)
        root.addView(composeOverlay, 1)
        setContentView(root)
        ViewCompat.requestApplyInsets(geckoHost)

        val delegate = object : GeckoRuntime.ActivityDelegate {
            override fun onStartActivityForResult(intent: PendingIntent): GeckoResult<Intent> {
                val result = GeckoResult<Intent>()
                runOnUiThread {
                    if (isFinishing || isDestroyed) {
                        result.completeExceptionally(IllegalStateException("Activity unavailable"))
                        return@runOnUiThread
                    }
                    pendingGeckoResult = result
                    try {
                        geckoIntentSenderLauncher.launch(
                            IntentSenderRequest.Builder(intent.intentSender).build(),
                        )
                    } catch (t: Throwable) {
                        pendingGeckoResult = null
                        result.completeExceptionally(t)
                    }
                }
                return result
            }
        }
        geckoActivityDelegate = delegate
        GeckoEngine.attachActivityDelegate(applicationContext, delegate)

        val runtime = GeckoEngine.getRuntime(applicationContext)
        val settings = GeckoSessionSettings.Builder()
            .usePrivateMode(false)
            .contextId("qbrowse_personal")
            .useTrackingProtection(true)
            .build()
        val s = GeckoSession(settings)
        configureSessionDelegates(s)
        s.open(runtime)
        GeckoEngine.withExtension(applicationContext) { ext ->
            if (!s.isOpen) return@withExtension
            s.webExtensionController.setMessageDelegate(
                ext,
                object : WebExtension.MessageDelegate {
                    override fun onConnect(port: WebExtension.Port) {
                        extPort = port
                        port.setDelegate(
                            object : WebExtension.PortDelegate {
                                override fun onPortMessage(message: Any, p: WebExtension.Port) {
                                    val obj = message as? JSONObject ?: return
                                    if (obj.optString("type") == "ready") {
                                        pushStylesToPwa()
                                    }
                                }
                            },
                        )
                        pushStylesToPwa()
                    }
                },
                "qbrowse_tab",
            )
        }
        s.loadUri(startUrl)
        session = s
        gv.setSession(s)
        s.setActive(true)
        s.setPriorityHint(GeckoSession.PRIORITY_HIGH)

        onBackPressedDispatcher.addCallback(
            this,
            object : OnBackPressedCallback(true) {
                override fun handleOnBackPressed() {
                    if (canGoBack) {
                        session?.goBack()
                    } else {
                        isEnabled = false
                        onBackPressedDispatcher.onBackPressed()
                    }
                }
            },
        )
    }

    private fun configureSessionDelegates(s: GeckoSession) {
        s.navigationDelegate = object : GeckoSession.NavigationDelegate {
            override fun onLocationChange(
                session: GeckoSession,
                url: String?,
                perms: List<GeckoSession.PermissionDelegate.ContentPermission>,
                hasUserGesture: Boolean,
            ) {
                val clean = url.orEmpty()
                currentUrlState = clean
                outOfScopeState = clean.isNotBlank() && !PwaManager.isUrlInScope(clean, scopeUrl, startUrl)
            }

            override fun onCanGoBack(session: GeckoSession, canGoBack: Boolean) {
                this@WebAppActivity.canGoBack = canGoBack
            }

            override fun onLoadRequest(
                session: GeckoSession,
                request: GeckoSession.NavigationDelegate.LoadRequest,
            ): GeckoResult<AllowOrDeny> {
                val reqUrl = request.uri
                if (reqUrl.startsWith("intent://", ignoreCase = true)) {
                    runCatching {
                        val parsed = Intent.parseUri(reqUrl, Intent.URI_INTENT_SCHEME).apply {
                            addCategory(Intent.CATEGORY_BROWSABLE)
                            component = null
                            selector = null
                        }
                        val fallback = parsed.getStringExtra("browser_fallback_url")
                        val started = runCatching { startActivity(parsed); true }.getOrDefault(false)
                        if (!started && !fallback.isNullOrBlank()) session.loadUri(fallback)
                    }
                    return GeckoResult.fromValue(AllowOrDeny.DENY)
                }
                if (reqUrl.startsWith("mailto:", true) ||
                    reqUrl.startsWith("tel:", true) ||
                    reqUrl.startsWith("sms:", true)
                ) {
                    runCatching { startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(reqUrl))) }
                    return GeckoResult.fromValue(AllowOrDeny.DENY)
                }
                return GeckoResult.fromValue(AllowOrDeny.ALLOW)
            }

            override fun onNewSession(session: GeckoSession, uri: String): GeckoResult<GeckoSession> {
                if (uri.isNotBlank()) session.loadUri(uri)
                return GeckoResult.fromValue(null)
            }
        }

        s.progressDelegate = object : GeckoSession.ProgressDelegate {
            override fun onPageStart(session: GeckoSession, url: String) {
                isLoadingState = true
                progressState = 0.12f
            }

            override fun onProgressChange(session: GeckoSession, progress: Int) {
                progressState = (progress / 100f).coerceIn(0f, 1f)
            }

            override fun onPageStop(session: GeckoSession, success: Boolean) {
                isLoadingState = false
                progressState = 1f
            }
        }

        s.contentDelegate = object : GeckoSession.ContentDelegate {
            override fun onExternalResponse(session: GeckoSession, response: WebResponse) {
                val url = response.uri
                val disp = response.headers["Content-Disposition"].orEmpty()
                val name = disp.substringAfter("filename=", "")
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
                pendingDownloadState = com.qbrowse.android.model.PendingDownloadRequest(
                    fileName = name,
                    url = url,
                    mimeType = mime,
                )
            }
        }

        s.promptDelegate = object : GeckoSession.PromptDelegate {
            override fun onFilePrompt(
                session: GeckoSession,
                prompt: GeckoSession.PromptDelegate.FilePrompt,
            ): GeckoResult<GeckoSession.PromptDelegate.PromptResponse> {
                val res = GeckoResult<GeckoSession.PromptDelegate.PromptResponse>()
                val allowMultiple = prompt.type == GeckoSession.PromptDelegate.FilePrompt.Type.MULTIPLE
                pendingFileCallback?.invoke(emptyArray())
                pendingFileCallback = { uris ->
                    if (uris.isEmpty()) {
                        runCatching { res.complete(prompt.dismiss()) }
                    } else {
                        val response = runCatching {
                            if (allowMultiple) prompt.confirm(this@WebAppActivity, uris)
                            else prompt.confirm(this@WebAppActivity, uris.first())
                        }.getOrElse { prompt.dismiss() }
                        runCatching { res.complete(response) }
                    }
                }
                val mimes = prompt.mimeTypes?.mapNotNull { raw ->
                    val t = raw.trim().lowercase()
                    when {
                        t.isEmpty() -> null
                        t.startsWith(".") -> MimeTypeMap.getSingleton().getMimeTypeFromExtension(t.removePrefix("."))
                        t.contains("/") -> t
                        else -> null
                    }
                }?.distinct().orEmpty()
                val pickIntent = Intent(Intent.ACTION_GET_CONTENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE)
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                    if (mimes.size == 1) {
                        type = mimes[0]
                    } else {
                        type = "*/*"
                        if (mimes.size > 1) putExtra(Intent.EXTRA_MIME_TYPES, mimes.toTypedArray())
                    }
                    if (allowMultiple) putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
                }
                runCatching { fileChooserLauncher.launch(Intent.createChooser(pickIntent, "Choose file")) }
                    .onFailure {
                        pendingFileCallback = null
                        runCatching { res.complete(prompt.dismiss()) }
                    }
                return res
            }
        }

        s.permissionDelegate = object : GeckoSession.PermissionDelegate {
            override fun onAndroidPermissionsRequest(
                session: GeckoSession,
                permissions: Array<out String>?,
                callback: GeckoSession.PermissionDelegate.Callback,
            ) {
                val filtered = permissions?.filter { it.isNotBlank() }?.toTypedArray() ?: emptyArray()
                if (filtered.isEmpty() || filtered.all {
                        ContextCompat.checkSelfPermission(this@WebAppActivity, it) == PackageManager.PERMISSION_GRANTED
                    }
                ) {
                    callback.grant()
                    return
                }
                val done = AtomicBoolean(false)
                pendingPermCallback = { ok ->
                    if (done.compareAndSet(false, true)) {
                        if (ok) callback.grant() else callback.reject()
                    }
                }
                permissionLauncher.launch(filtered)
            }

            override fun onContentPermissionRequest(
                session: GeckoSession,
                perm: GeckoSession.PermissionDelegate.ContentPermission,
            ): GeckoResult<Int> {
                if (perm.permission == GeckoSession.PermissionDelegate.PERMISSION_DESKTOP_NOTIFICATION) {
                    com.qbrowse.android.data.WebNotificationManager.ensureChannel(this@WebAppActivity)
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
                        ContextCompat.checkSelfPermission(this@WebAppActivity, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
                    ) {
                        val res = GeckoResult<Int>()
                        val done = AtomicBoolean(false)
                        pendingPermCallback = { ok ->
                            if (done.compareAndSet(false, true)) {
                                res.complete(
                                    if (ok) GeckoSession.PermissionDelegate.ContentPermission.VALUE_ALLOW
                                    else GeckoSession.PermissionDelegate.ContentPermission.VALUE_DENY,
                                )
                            }
                        }
                        permissionLauncher.launch(arrayOf(Manifest.permission.POST_NOTIFICATIONS))
                        return res
                    }
                    return GeckoResult.fromValue(GeckoSession.PermissionDelegate.ContentPermission.VALUE_ALLOW)
                }
                if (perm.permission == GeckoSession.PermissionDelegate.PERMISSION_GEOLOCATION) {
                    val res = GeckoResult<Int>()
                    val host = extractHost(perm.uri).ifBlank { extractHost(currentUrlState) }.ifBlank { pwaName }
                    val done = AtomicBoolean(false)
                    runOnUiThread {
                        pendingGeoPrompt = host to { allowed ->
                            if (!allowed) {
                                if (done.compareAndSet(false, true)) {
                                    res.complete(GeckoSession.PermissionDelegate.ContentPermission.VALUE_DENY)
                                }
                            } else if (ContextCompat.checkSelfPermission(this@WebAppActivity, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED) {
                                if (done.compareAndSet(false, true)) {
                                    res.complete(GeckoSession.PermissionDelegate.ContentPermission.VALUE_ALLOW)
                                }
                            } else {
                                pendingPermCallback = { osOk ->
                                    if (done.compareAndSet(false, true)) {
                                        res.complete(
                                            if (osOk) GeckoSession.PermissionDelegate.ContentPermission.VALUE_ALLOW
                                            else GeckoSession.PermissionDelegate.ContentPermission.VALUE_DENY,
                                        )
                                    }
                                }
                                permissionLauncher.launch(
                                    arrayOf(
                                        Manifest.permission.ACCESS_FINE_LOCATION,
                                        Manifest.permission.ACCESS_COARSE_LOCATION,
                                    ),
                                )
                            }
                        }
                    }
                    return res
                }
                val allow = perm.permission == GeckoSession.PermissionDelegate.PERMISSION_AUTOPLAY_AUDIBLE ||
                    perm.permission == GeckoSession.PermissionDelegate.PERMISSION_AUTOPLAY_INAUDIBLE ||
                    perm.permission == GeckoSession.PermissionDelegate.PERMISSION_PERSISTENT_STORAGE ||
                    perm.permission == GeckoSession.PermissionDelegate.PERMISSION_MEDIA_KEY_SYSTEM_ACCESS
                return GeckoResult.fromValue(
                    if (allow) GeckoSession.PermissionDelegate.ContentPermission.VALUE_ALLOW
                    else GeckoSession.PermissionDelegate.ContentPermission.VALUE_DENY,
                )
            }
        }
    }

    private fun enqueueDownload(fileName: String, url: String, mimeType: String) {
        runCatching {
            val dm = getSystemService(DOWNLOAD_SERVICE) as? DownloadManager ?: return
            val resolvedMime = DownloadNotificationHelper.resolveDownloadMimeType(fileName, mimeType)
            val req = DownloadManager.Request(Uri.parse(url))
                .setTitle(fileName)
                .setMimeType(resolvedMime)
                .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE)
                .setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, fileName)
            dm.enqueue(req)
        }
    }

    private fun openInQBrowse(url: String) {
        val target = url.ifBlank { startUrl }
        val intent = Intent(this, MainActivity::class.java).apply {
            action = Intent.ACTION_VIEW
            data = Uri.parse(target)
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
        }
        runCatching { startActivity(intent) }
        finish()
    }

    private fun applyTaskDescription(name: String, iconPath: String, colorInt: Int) {
        runCatching {
            val bmp = iconPath.takeIf { it.isNotBlank() && File(it).exists() }?.let {
                BitmapFactory.decodeFile(it)
            }
            @Suppress("DEPRECATION")
            val desc = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P && bmp != null) {
                ActivityManager.TaskDescription(name, bmp, colorInt)
            } else {
                ActivityManager.TaskDescription(name, bmp, colorInt)
            }
            setTaskDescription(desc)
        }
    }

    private fun pushStylesToPwa() {
        val port = extPort ?: return
        val p = prefsState
        val url = currentUrlState.ifBlank { startUrl }
        val host = extractHost(url).lowercase()
        val sd = p.smartDarkSettings
        val siteMode = sd.modeForHost(host)
        val smartDarkActive = when (siteMode) {
            SmartDarkSiteMode.OFF -> false
            SmartDarkSiteMode.DYNAMIC, SmartDarkSiteMode.FILTER -> url.startsWith("http")
            SmartDarkSiteMode.AUTO -> sd.enabled && url.startsWith("http")
        }
        val sh = p.shieldSettings
        val shieldPaused = host.isNotBlank() && p.pausedShieldDomains.any { it.equals(host, ignoreCase = true) }
        val msg = JSONObject()
            .put("type", "applyStyles")
            .put("smartDark", smartDarkActive)
            .put("siteMode", siteMode.name)
            .put("engine", sd.engine.name)
            .put("oledTrueBlack", sd.oledTrueBlack)
            .put("excludeMedia", sd.excludeMedia)
            .put("brightness", sd.brightness.toDouble())
            .put("contrast", sd.contrast.toDouble())
            .put("cosmeticHiding", sh.enabled && !shieldPaused && sh.cosmeticHiding)
            .put("blockAnnoyances", sh.enabled && !shieldPaused && sh.blockAnnoyances)
            .put("blockYoutubeAds", sh.enabled && !shieldPaused && sh.blockYoutubeAds)
            .put("highlightHex", p.textHighlightHex)
            .put("zoomPercent", p.pageZoomPercent)
            .put("erasedSelectors", JSONArray(p.erasedSelectorsByHost[host].orEmpty()))
            .put("qvaultPasskeyRps", JSONArray(emptyList<String>()))
        runCatching { port.postMessage(msg) }
    }

    override fun onStart() {
        super.onStart()
        geckoActivityDelegate?.let { GeckoEngine.attachActivityDelegate(applicationContext, it) }
        session?.setActive(true)
        session?.setPriorityHint(GeckoSession.PRIORITY_HIGH)
        geckoView?.requestRedrawAfterResume()
    }

    override fun onResume() {
        super.onResume()
        geckoActivityDelegate?.let { GeckoEngine.attachActivityDelegate(applicationContext, it) }
        session?.setActive(true)
        session?.setFocused(true)
        geckoView?.requestRedrawAfterResume()
    }

    override fun onStop() {
        session?.setFocused(false)
        session?.setActive(false)
        super.onStop()
    }

    override fun onDestroy() {
        pendingGeoPrompt = null
        pendingFileCallback?.invoke(emptyArray())
        pendingFileCallback = null
        pendingPermCallback = null
        extPort?.disconnect()
        extPort = null
        GeckoEngine.detachActivityDelegate(geckoActivityDelegate)
        geckoActivityDelegate = null
        geckoView?.destroy()
        geckoView = null
        session?.let { s ->
            runCatching { if (s.isOpen) s.close() }
        }
        session = null
        super.onDestroy()
    }
}
