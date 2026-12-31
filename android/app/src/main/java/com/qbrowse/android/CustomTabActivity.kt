package com.qbrowse.android

import android.Manifest
import android.app.DownloadManager
import android.app.PendingIntent
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.view.ViewGroup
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
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.OpenInNew
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Share
import androidx.compose.material.icons.rounded.Shield
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.ComposeView
import androidx.compose.ui.platform.ViewCompositionStrategy
import androidx.compose.ui.text.PlatformTextStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.fragment.app.FragmentActivity
import androidx.lifecycle.lifecycleScope
import com.qbrowse.android.data.DownloadNotificationHelper
import com.qbrowse.android.data.PreferencesRepository
import com.qbrowse.android.data.StoredPreferences
import com.qbrowse.android.engine.GeckoEngine
import com.qbrowse.android.engine.QBrowseGeckoView
import com.qbrowse.android.model.PendingDownloadRequest
import com.qbrowse.android.model.SmartDarkSiteMode
import com.qbrowse.android.model.SpaceType
import com.qbrowse.android.model.extractHost
import com.qbrowse.android.theme.LocalQBrowseColors
import com.qbrowse.android.theme.QBrowseTheme
import com.qbrowse.android.theme.bounceClick
import com.qbrowse.android.theme.glassCard
import com.qbrowse.android.theme.liquidGlassSurface
import com.qbrowse.android.ui.components.LiveGlassRegistry
import com.qbrowse.android.ui.components.WebPromptOverlay
import com.qbrowse.android.ui.sheets.GlassModalDialog
import com.qbrowse.android.model.WebChoiceItem
import com.qbrowse.android.model.WebPromptRequest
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
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Lightweight Liquid Glass mini-browser launched for Android Custom Tabs intents
 * (e.g. articles opened from Google News, Discover, or Gmail). Shares cookies, Shield,
 * Smart Dark, and Passkey support with the main QBrowse app while keeping the main
 * tab stack untouched.
 */
class CustomTabActivity : FragmentActivity() {
    private var geckoView: QBrowseGeckoView? = null
    private var session: GeckoSession? = null
    private var canGoBack = false

    private var initialUrl = ""
    private var currentUrlState by mutableStateOf("")
    private var pageTitleState by mutableStateOf("")
    private var isLoadingState by mutableStateOf(false)
    private var progressState by mutableFloatStateOf(0f)
    private var prefsState by mutableStateOf(StoredPreferences())
    private var pendingGeoPrompt by mutableStateOf<Pair<String, (Boolean) -> Unit>?>(null)
    private var pendingDownloadState by mutableStateOf<PendingDownloadRequest?>(null)
    private var activeWebPrompt by mutableStateOf<WebPromptRequest?>(null)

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

        val targetUrl = intent?.dataString.orEmpty().trim()
        if (targetUrl.isBlank() ||
            (!targetUrl.startsWith("https://", ignoreCase = true) && !targetUrl.startsWith("http://", ignoreCase = true))
        ) {
            finish()
            return
        }
        initialUrl = targetUrl
        currentUrlState = targetUrl
        pageTitleState = extractHost(targetUrl)

        val defaultBg = android.graphics.Color.parseColor("#080B10")
        enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.dark(android.graphics.Color.TRANSPARENT),
            navigationBarStyle = SystemBarStyle.dark(defaultBg),
        )
        runCatching {
            val isPowerSave = (getSystemService(POWER_SERVICE) as? android.os.PowerManager)?.isPowerSaveMode == true
            if (Build.VERSION.SDK_INT >= 35) {
                window.setFrameRateBoostOnTouchEnabled(!isPowerSave)
                window.decorView.requestedFrameRate = if (isPowerSave) {
                    android.view.View.REQUESTED_FRAME_RATE_CATEGORY_NORMAL
                } else {
                    android.view.View.REQUESTED_FRAME_RATE_CATEGORY_HIGH
                }
            }
        }

        lifecycleScope.launch {
            PreferencesRepository(applicationContext).preferencesFlow.collect { stored ->
                prefsState = stored
                pushStylesToTab()
            }
        }

        val root = FrameLayout(this).apply {
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT,
            )
            setBackgroundColor(defaultBg)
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

        val topBarHeightPx = (64f * resources.displayMetrics.density).toInt()
        ViewCompat.setOnApplyWindowInsetsListener(geckoHost) { v, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars())
            val ime = insets.getInsets(WindowInsetsCompat.Type.ime()).bottom
            v.setPadding(bars.left, bars.top + topBarHeightPx, bars.right, maxOf(bars.bottom, ime))
            insets
        }

        val composeOverlay = ComposeView(this).apply {
            layoutParams = FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT,
            )
            setBackgroundColor(android.graphics.Color.TRANSPARENT)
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
                    val host = extractHost(currentUrlState).ifBlank { currentUrlState }
                    val isSecure = currentUrlState.startsWith("https://", ignoreCase = true)

                    Box(modifier = Modifier.fillMaxSize()) {
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .align(Alignment.TopCenter)
                                .statusBarsPadding()
                                .padding(horizontal = 10.dp, vertical = 6.dp),
                        ) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(52.dp)
                                    .liquidGlassSurface(
                                        shape = RoundedCornerShape(26.dp),
                                        backgroundColor = qColors.surfaceElevated,
                                        borderColor = qColors.uniformBorder,
                                        blurRadius = qColors.glassBlurDp.dp,
                                        elevation = 6.dp,
                                    )
                                    .padding(horizontal = 8.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                            ) {
                                Box(
                                    modifier = Modifier
                                        .size(34.dp)
                                        .glassCard(
                                            shape = CircleShape,
                                            backgroundColor = qColors.surfaceCard,
                                            borderColor = qColors.uniformBorder,
                                        )
                                        .bounceClick { finish() },
                                    contentAlignment = Alignment.Center,
                                ) {
                                    Icon(
                                        Icons.Rounded.Close,
                                        contentDescription = "Close",
                                        tint = qColors.textPrimary,
                                        modifier = Modifier.size(17.dp),
                                    )
                                }

                                Icon(
                                    imageVector = if (isSecure) Icons.Rounded.Lock else Icons.Rounded.Shield,
                                    contentDescription = null,
                                    tint = if (isSecure) qColors.shieldGreen else qColors.textSecondary,
                                    modifier = Modifier.size(14.dp),
                                )

                                Column(modifier = Modifier.weight(1f)) {
                                    Text(
                                        text = pageTitleState.ifBlank { host },
                                        color = qColors.textPrimary,
                                        fontSize = 12.5.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                    Text(
                                        text = host,
                                        color = qColors.textSecondary,
                                        fontSize = 10.5.sp,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                }

                                Box(
                                    modifier = Modifier
                                        .size(32.dp)
                                        .glassCard(
                                            shape = CircleShape,
                                            backgroundColor = qColors.surfaceCard,
                                            borderColor = qColors.uniformBorder,
                                        )
                                        .bounceClick { shareCurrentUrl() },
                                    contentAlignment = Alignment.Center,
                                ) {
                                    Icon(
                                        Icons.Rounded.Share,
                                        contentDescription = "Share",
                                        tint = qColors.textPrimary,
                                        modifier = Modifier.size(15.dp),
                                    )
                                }

                                Box(
                                    modifier = Modifier
                                        .size(32.dp)
                                        .glassCard(
                                            shape = CircleShape,
                                            backgroundColor = qColors.surfaceCard,
                                            borderColor = qColors.uniformBorder,
                                        )
                                        .bounceClick {
                                            if (isLoadingState) session?.stop() else session?.reload()
                                        },
                                    contentAlignment = Alignment.Center,
                                ) {
                                    Icon(
                                        if (isLoadingState) Icons.Rounded.Close else Icons.Rounded.Refresh,
                                        contentDescription = if (isLoadingState) "Stop" else "Reload",
                                        tint = qColors.textPrimary,
                                        modifier = Modifier.size(16.dp),
                                    )
                                }

                                Box(
                                    modifier = Modifier
                                        .size(32.dp)
                                        .glassCard(
                                            shape = CircleShape,
                                            backgroundColor = qColors.spaceAccent.copy(alpha = 0.18f),
                                            borderColor = qColors.spaceAccent.copy(alpha = 0.44f),
                                        )
                                        .bounceClick { openInQBrowse(currentUrlState) },
                                    contentAlignment = Alignment.Center,
                                ) {
                                    Icon(
                                        Icons.AutoMirrored.Rounded.OpenInNew,
                                        contentDescription = "Open in QBrowse",
                                        tint = qColors.spaceAccent,
                                        modifier = Modifier.size(15.dp),
                                    )
                                }
                            }

                            AnimatedVisibility(
                                visible = isLoadingState && progressState > 0f && progressState < 1f,
                                enter = fadeIn(),
                                exit = fadeOut(),
                            ) {
                                Box(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(horizontal = 20.dp, vertical = 2.dp)
                                        .height(2.dp)
                                        .background(Color.White.copy(alpha = 0.10f), CircleShape),
                                ) {
                                    Box(
                                        modifier = Modifier
                                            .fillMaxWidth(progressState.coerceIn(0.05f, 1f))
                                            .height(2.dp)
                                            .background(qColors.spaceAccent, CircleShape),
                                    )
                                }
                            }
                        }

                        pendingGeoPrompt?.let { (geoHost, cb) ->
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
                                    text = "$geoHost wants to access your device location.",
                                    color = qColors.textSecondary,
                                    fontSize = 13.sp,
                                )
                            }
                        }

                        activeWebPrompt?.let { prompt ->
                            WebPromptOverlay(
                                prompt = prompt,
                                onDismissPrompt = { activeWebPrompt = null },
                            )
                        }

                        pendingDownloadState?.let { req ->
                            var fileNameInput by remember(req.url, req.fileName) {
                                mutableStateOf(req.fileName)
                            }
                            val inputStyle = TextStyle(
                                color = qColors.textPrimary,
                                fontSize = 13.5.sp,
                                lineHeight = 18.sp,
                                platformStyle = PlatformTextStyle(includeFontPadding = false),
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
                                    BasicTextField(
                                        value = fileNameInput,
                                        onValueChange = { fileNameInput = it },
                                        singleLine = true,
                                        textStyle = inputStyle,
                                        cursorBrush = SolidColor(qColors.spaceAccent),
                                        keyboardOptions = KeyboardOptions(imeAction = ImeAction.Done),
                                        keyboardActions = KeyboardActions(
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
            .useTrackingProtection(prefsState.shieldSettings.enabled)
            .build()
        val s = GeckoSession(settings)
        session = s
        attachDelegates(s)
        // CRITICAL: Open session BEFORE attaching built-in qbrowse_tab WebExtension
        s.open(runtime)
        GeckoEngine.withExtension(applicationContext) { ext ->
            if (!s.isOpen) return@withExtension
            runCatching {
                s.webExtensionController.setMessageDelegate(
                    ext,
                    object : WebExtension.MessageDelegate {
                        override fun onConnect(port: WebExtension.Port) {
                            extPort = port
                            port.setDelegate(
                                object : WebExtension.PortDelegate {
                                    override fun onPortMessage(message: Any, p: WebExtension.Port) {
                                        val obj = message as? JSONObject ?: return
                                        if (obj.optString("type") == "pageBottomColor") {
                                            val raw = obj.optString("color").trim()
                                            if (raw.startsWith("#")) {
                                                runCatching {
                                                    val c = android.graphics.Color.parseColor(raw)
                                                    runOnUiThread { geckoView?.setPageClearColor(c) }
                                                }
                                            }
                                        }
                                    }

                                    override fun onDisconnect(p: WebExtension.Port) {
                                        if (extPort === p) extPort = null
                                    }
                                },
                            )
                            pushStylesToTab()
                        }
                    },
                    "qbrowse_tab",
                )
            }
        }
        gv.setSession(s)
        s.loadUri(initialUrl)

        onBackPressedDispatcher.addCallback(
            this,
            object : OnBackPressedCallback(true) {
                override fun handleOnBackPressed() {
                    if (canGoBack) {
                        session?.goBack()
                    } else {
                        finish()
                    }
                }
            },
        )
    }

    private fun attachDelegates(s: GeckoSession) {
        s.navigationDelegate = object : GeckoSession.NavigationDelegate {
            override fun onCanGoBack(session: GeckoSession, canGoBack: Boolean) {
                this@CustomTabActivity.canGoBack = canGoBack
            }

            override fun onLocationChange(
                session: GeckoSession,
                url: String?,
                perms: MutableList<GeckoSession.PermissionDelegate.ContentPermission>,
                hasUserGesture: Boolean,
            ) {
                if (!url.isNullOrBlank()) {
                    currentUrlState = url
                    pushStylesToTab()
                }
            }

            override fun onLoadRequest(
                session: GeckoSession,
                request: GeckoSession.NavigationDelegate.LoadRequest,
            ): GeckoResult<AllowOrDeny> {
                val uri = request.uri
                if (uri.startsWith("http://", ignoreCase = true) ||
                    uri.startsWith("https://", ignoreCase = true) ||
                    uri.startsWith("about:", ignoreCase = true) ||
                    uri.startsWith("blob:", ignoreCase = true) ||
                    uri.startsWith("data:", ignoreCase = true)
                ) {
                    return GeckoResult.fromValue(AllowOrDeny.ALLOW)
                }
                runCatching {
                    startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(uri)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                }
                return GeckoResult.fromValue(AllowOrDeny.DENY)
            }
        }

        s.progressDelegate = object : GeckoSession.ProgressDelegate {
            override fun onPageStart(session: GeckoSession, url: String) {
                isLoadingState = true
                progressState = 0.08f
                if (url.isNotBlank()) currentUrlState = url
            }

            override fun onProgressChange(session: GeckoSession, progress: Int) {
                progressState = (progress / 100f).coerceIn(0f, 1f)
            }

            override fun onPageStop(session: GeckoSession, success: Boolean) {
                isLoadingState = false
                progressState = 1f
                pushStylesToTab()
            }
        }

        s.contentDelegate = object : GeckoSession.ContentDelegate {
            override fun onTitleChange(session: GeckoSession, title: String?) {
                if (!title.isNullOrBlank()) {
                    pageTitleState = title
                }
            }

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
                pendingDownloadState = PendingDownloadRequest(fileName = name, url = url, mimeType = mime)
            }
        }

        s.promptDelegate = object : GeckoSession.PromptDelegate {
            override fun onAlertPrompt(
                session: GeckoSession,
                prompt: GeckoSession.PromptDelegate.AlertPrompt,
            ): GeckoResult<GeckoSession.PromptDelegate.PromptResponse> {
                val res = GeckoResult<GeckoSession.PromptDelegate.PromptResponse>()
                val done = AtomicBoolean(false)
                val host = extractHost(currentUrlState).ifBlank { "Website" }
                runOnUiThread {
                    activeWebPrompt = WebPromptRequest.Alert(
                        title = prompt.title?.takeIf { it.isNotBlank() } ?: host,
                        message = prompt.message.orEmpty(),
                        onDismiss = {
                            if (done.compareAndSet(false, true)) runCatching { res.complete(prompt.dismiss()) }
                        },
                    )
                }
                return res
            }

            override fun onButtonPrompt(
                session: GeckoSession,
                prompt: GeckoSession.PromptDelegate.ButtonPrompt,
            ): GeckoResult<GeckoSession.PromptDelegate.PromptResponse> {
                val res = GeckoResult<GeckoSession.PromptDelegate.PromptResponse>()
                val done = AtomicBoolean(false)
                val host = extractHost(currentUrlState).ifBlank { "Website" }
                runOnUiThread {
                    activeWebPrompt = WebPromptRequest.Confirm(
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
                    )
                }
                return res
            }

            override fun onBeforeUnloadPrompt(
                session: GeckoSession,
                prompt: GeckoSession.PromptDelegate.BeforeUnloadPrompt,
            ): GeckoResult<GeckoSession.PromptDelegate.PromptResponse> {
                val res = GeckoResult<GeckoSession.PromptDelegate.PromptResponse>()
                val done = AtomicBoolean(false)
                runOnUiThread {
                    activeWebPrompt = WebPromptRequest.Confirm(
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
                    )
                }
                return res
            }

            override fun onTextPrompt(
                session: GeckoSession,
                prompt: GeckoSession.PromptDelegate.TextPrompt,
            ): GeckoResult<GeckoSession.PromptDelegate.PromptResponse> {
                val res = GeckoResult<GeckoSession.PromptDelegate.PromptResponse>()
                val done = AtomicBoolean(false)
                val host = extractHost(currentUrlState).ifBlank { "Website" }
                runOnUiThread {
                    activeWebPrompt = WebPromptRequest.TextInput(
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
                    )
                }
                return res
            }

            override fun onChoicePrompt(
                session: GeckoSession,
                prompt: GeckoSession.PromptDelegate.ChoicePrompt,
            ): GeckoResult<GeckoSession.PromptDelegate.PromptResponse> {
                val res = GeckoResult<GeckoSession.PromptDelegate.PromptResponse>()
                val done = AtomicBoolean(false)
                val isMultiple = prompt.type == GeckoSession.PromptDelegate.ChoicePrompt.Type.MULTIPLE
                val flattened = mutableListOf<WebChoiceItem>()
                fun collectChoices(arr: Array<GeckoSession.PromptDelegate.ChoicePrompt.Choice>?, prefix: String = "") {
                    arr?.forEach { c ->
                        if (c.separator) {
                            flattened.add(WebChoiceItem(id = c.id.orEmpty(), label = "", isSeparator = true, disabled = true))
                        } else if (!c.items.isNullOrEmpty()) {
                            flattened.add(WebChoiceItem(id = "", label = c.label.orEmpty(), disabled = true))
                            collectChoices(c.items, "  ")
                        } else {
                            flattened.add(
                                WebChoiceItem(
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
                runOnUiThread {
                    activeWebPrompt = WebPromptRequest.Choice(
                        title = prompt.title?.takeIf { it.isNotBlank() } ?: "",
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
                        anchorX = geckoView?.lastTouchWindowX ?: -1f,
                        anchorY = geckoView?.lastTouchWindowY ?: -1f,
                    )
                }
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
                runOnUiThread {
                    activeWebPrompt = WebPromptRequest.DateTime(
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
                    )
                }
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
                val host = opts.uri?.let { extractHost(it) }?.ifBlank { null } ?: extractHost(currentUrlState).ifBlank { "Website" }
                runOnUiThread {
                    activeWebPrompt = WebPromptRequest.Auth(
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
                    )
                }
                return res
            }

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
                            if (allowMultiple) prompt.confirm(this@CustomTabActivity, uris)
                            else prompt.confirm(this@CustomTabActivity, uris.first())
                        }.getOrElse { prompt.dismiss() }
                        runCatching { res.complete(response) }
                    }
                }
                val pick = Intent(Intent.ACTION_GET_CONTENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE)
                    type = prompt.mimeTypes?.firstOrNull()?.takeIf { it.isNotBlank() } ?: "*/*"
                    if (allowMultiple) putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
                }
                runCatching { fileChooserLauncher.launch(Intent.createChooser(pick, "Choose file")) }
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
                val filtered: Array<String> = permissions?.filterNotNull()?.toTypedArray() ?: emptyArray()
                if (filtered.isEmpty()) {
                    callback.grant()
                    return
                }
                pendingPermCallback = { granted ->
                    if (granted) callback.grant() else callback.reject()
                }
                permissionLauncher.launch(filtered)
            }

            override fun onContentPermissionRequest(
                session: GeckoSession,
                perm: GeckoSession.PermissionDelegate.ContentPermission,
            ): GeckoResult<Int> {
                if (perm.permission == GeckoSession.PermissionDelegate.PERMISSION_GEOLOCATION) {
                    val res = GeckoResult<Int>()
                    val host = extractHost(perm.uri).ifBlank { extractHost(currentUrlState) }
                    val done = AtomicBoolean(false)
                    runOnUiThread {
                        pendingGeoPrompt = host to { allowed ->
                            if (!allowed) {
                                if (done.compareAndSet(false, true)) {
                                    res.complete(GeckoSession.PermissionDelegate.ContentPermission.VALUE_DENY)
                                }
                            } else if (ContextCompat.checkSelfPermission(this@CustomTabActivity, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED) {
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

    private fun pushStylesToTab() {
        val port = extPort ?: return
        val url = currentUrlState
        val host = extractHost(url).lowercase()
        val p = prefsState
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
            .put("qvaultPasskeyRps", JSONArray())
        runCatching { port.postMessage(msg) }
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

    private fun shareCurrentUrl() {
        val url = currentUrlState.ifBlank { initialUrl }
        val share = Intent(Intent.ACTION_SEND).apply {
            type = "text/plain"
            putExtra(Intent.EXTRA_SUBJECT, pageTitleState.ifBlank { extractHost(url) })
            putExtra(Intent.EXTRA_TEXT, url)
        }
        runCatching { startActivity(Intent.createChooser(share, "Share link")) }
    }

    private fun openInQBrowse(url: String) {
        val target = url.ifBlank { initialUrl }
        val openIntent = Intent(this, MainActivity::class.java).apply {
            action = Intent.ACTION_VIEW
            data = Uri.parse(target)
            setPackage(packageName)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        runCatching { startActivity(openIntent) }
        finish()
    }

    override fun onDestroy() {
        pendingGeoPrompt = null
        pendingDownloadState = null
        pendingFileCallback?.invoke(emptyArray())
        pendingFileCallback = null
        runCatching { extPort?.disconnect() }
        extPort = null
        geckoView?.releaseSession()
        runCatching { session?.close() }
        session = null
        geckoView?.destroy()
        geckoView = null
        GeckoEngine.detachActivityDelegate(geckoActivityDelegate)
        geckoActivityDelegate = null
        super.onDestroy()
    }
}
