package com.qbrowse.android

import android.app.PendingIntent
import android.app.PictureInPictureParams
import android.content.Intent
import android.content.res.Configuration
import android.os.Build
import android.os.Bundle
import android.os.PowerManager
import android.util.Rational
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.platform.ComposeView
import androidx.compose.ui.platform.ViewCompositionStrategy
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import com.qbrowse.android.media.MediaPlaybackController
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.IntentSenderRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.viewModels
import androidx.core.content.pm.ShortcutInfoCompat
import androidx.core.content.pm.ShortcutManagerCompat
import androidx.core.graphics.drawable.IconCompat
import androidx.fragment.app.FragmentActivity
import com.qbrowse.android.data.AppIconManager
import com.qbrowse.android.engine.GeckoEngine
import com.qbrowse.android.engine.QBrowseGeckoView
import com.qbrowse.android.ui.QBrowseApp
import com.qbrowse.android.ui.components.LiveGlassRegistry
import com.qbrowse.android.viewmodel.BrowserViewModel
import com.qbrowse.android.widget.QBrowseSearchWidgetProvider
import org.mozilla.geckoview.GeckoResult
import org.mozilla.geckoview.GeckoRuntime

class NativeGeckoHost(
    val container: FrameLayout,
    val geckoView: QBrowseGeckoView,
    val liveGlassRegistry: LiveGlassRegistry,
    private val onInsetConfigChanged: (hideStatusBar: Boolean, applyStatusTopInset: Boolean) -> Unit,
    private val onLiveGlassConfigChanged: (enabled: Boolean, blurRadiusDp: Float, tintOpacity: Float) -> Unit,
) {
    fun updateInsets(hideStatusBar: Boolean, applyStatusTopInset: Boolean) {
        onInsetConfigChanged(hideStatusBar, applyStatusTopInset)
    }

    fun updateLiveGlass(enabled: Boolean, blurRadiusDp: Float, tintOpacity: Float) {
        onLiveGlassConfigChanged(enabled, blurRadiusDp, tintOpacity)
    }
}

class MainActivity : FragmentActivity() {
    private val viewModel: BrowserViewModel by viewModels()
    private var pendingGeckoResult: GeckoResult<Intent>? = null
    private val isInPipModeState = mutableStateOf(false)
    private var hostGeckoView: QBrowseGeckoView? = null
    private var geckoActivityDelegate: GeckoRuntime.ActivityDelegate? = null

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

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.dark(android.graphics.Color.TRANSPARENT),
            navigationBarStyle = SystemBarStyle.dark(android.graphics.Color.TRANSPARENT),
        )
        enableHighRefreshRate()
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
        GeckoEngine.setPendingActivityDelegate(delegate)
        handleIncomingIntent(intent)
        publishDynamicShortcuts()
        val baseBgColor = android.graphics.Color.parseColor("#080B10")
        val rootContainer = FrameLayout(this).apply {
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT,
            )
            setBackgroundColor(baseBgColor)
        }
        val geckoHost = FrameLayout(this).apply {
            layoutParams = FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT,
            )
            setBackgroundColor(android.graphics.Color.TRANSPARENT)
        }
        val liveGlassRegistry = LiveGlassRegistry()
        val geckoView = QBrowseGeckoView(this, liveGlassRegistry).apply {
            layoutParams = FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT,
            )
            setDynamicToolbarMaxHeight(0)
            visibility = View.INVISIBLE
        }
        hostGeckoView = geckoView
        geckoHost.addView(geckoView)

        var lastStatusTop = 0
        var lastImeBottom = 0
        var hideStatusBarFlag = false
        var applyStatusTopFlag = false
        fun applyHostPadding() {
            val topPad = if (applyStatusTopFlag && !hideStatusBarFlag) lastStatusTop else 0
            if (geckoHost.paddingTop != topPad || geckoHost.paddingBottom != lastImeBottom ||
                geckoHost.paddingLeft != 0 || geckoHost.paddingRight != 0
            ) {
                geckoHost.setPadding(0, topPad, 0, lastImeBottom)
                geckoView.post { geckoView.refreshWindowOrigin() }
            }
        }
        ViewCompat.setOnApplyWindowInsetsListener(geckoHost) { _, insets ->
            lastStatusTop = insets.getInsets(WindowInsetsCompat.Type.statusBars()).top
            lastImeBottom = insets.getInsets(WindowInsetsCompat.Type.ime()).bottom
            applyHostPadding()
            insets
        }
        val nativeGeckoHost = NativeGeckoHost(
            container = geckoHost,
            geckoView = geckoView,
            liveGlassRegistry = liveGlassRegistry,
            onInsetConfigChanged = { hideStatus, applyTop ->
                if (hideStatusBarFlag != hideStatus || applyStatusTopFlag != applyTop) {
                    hideStatusBarFlag = hideStatus
                    applyStatusTopFlag = applyTop
                    applyHostPadding()
                    ViewCompat.requestApplyInsets(geckoHost)
                }
            },
            onLiveGlassConfigChanged = { enabled, blurRadiusDp, tintOpacity ->
                liveGlassRegistry.updateStyle(blurRadiusDp, tintOpacity)
                geckoView.setLiveGlassMode(enabled)
            },
        )

        val composeView = ComposeView(this).apply {
            layoutParams = FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT,
            )
            setBackgroundColor(android.graphics.Color.TRANSPARENT)
            setViewCompositionStrategy(ViewCompositionStrategy.DisposeOnViewTreeLifecycleDestroyed)
            setContent {
                QBrowseApp(
                    viewModel = viewModel,
                    nativeGeckoHost = nativeGeckoHost,
                    isInPipMode = isInPipModeState.value,
                    onEnterPip = { enterBrowserPip() },
                )
            }
        }
        rootContainer.addView(geckoHost, 0)
        rootContainer.addView(composeView, 1)
        setContentView(rootContainer)
        ViewCompat.requestApplyInsets(geckoHost)
        window.decorView.post {
            if (!isDestroyed) enableHighRefreshRate()
        }
        window.decorView.postDelayed({
            if (!isDestroyed) {
                GeckoEngine.getRuntime(applicationContext)
            }
        }, 250L)
    }

    override fun onAttachedToWindow() {
        super.onAttachedToWindow()
        enableHighRefreshRate()
    }

    override fun onResume() {
        super.onResume()
        enableHighRefreshRate()
        viewModel.onAppForegrounded()
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) enableHighRefreshRate()
    }

    private fun enableHighRefreshRate() {
        runCatching {
            val isPowerSave = (getSystemService(POWER_SERVICE) as? PowerManager)?.isPowerSaveMode == true
            val lp = window.attributes
            if (lp.preferredDisplayModeId != 0 || lp.preferredRefreshRate != 0f) {
                lp.preferredDisplayModeId = 0
                lp.preferredRefreshRate = 0f
                window.attributes = lp
            }
            if (Build.VERSION.SDK_INT >= 35) {
                window.setFrameRateBoostOnTouchEnabled(!isPowerSave)
                window.decorView.requestedFrameRate = View.REQUESTED_FRAME_RATE_CATEGORY_DEFAULT
            }
            hostGeckoView?.applyAdaptiveRefreshRate(isPowerSave)
        }
    }

    override fun onStop() {
        viewModel.onAppBackgrounded()
        super.onStop()
        AppIconManager.applyPendingIconIfNeeded(applicationContext)
    }

    override fun onUserLeaveHint() {
        super.onUserLeaveHint()
        val media = MediaPlaybackController.state.value
        if (media.isPlaying && media.isFullscreenVideo) {
            enterBrowserPip()
        }
    }

    override fun onPictureInPictureModeChanged(isInPictureInPictureMode: Boolean, newConfig: Configuration) {
        super.onPictureInPictureModeChanged(isInPictureInPictureMode, newConfig)
        isInPipModeState.value = isInPictureInPictureMode
    }

    fun enterBrowserPip() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            runCatching {
                val params = PictureInPictureParams.Builder()
                    .setAspectRatio(Rational(16, 9))
                    .build()
                enterPictureInPictureMode(params)
            }
        }
    }

    override fun onDestroy() {
        hostGeckoView?.destroy()
        hostGeckoView = null
        GeckoEngine.detachActivityDelegate(geckoActivityDelegate)
        geckoActivityDelegate = null
        super.onDestroy()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleIncomingIntent(intent)
    }

    private fun handleIncomingIntent(intent: Intent?) {
        if (intent == null) return
        val qAction = intent.getStringExtra(QBrowseSearchWidgetProvider.EXTRA_QBROWSE_ACTION)
        if (!qAction.isNullOrBlank()) {
            when (qAction) {
                QBrowseSearchWidgetProvider.ACTION_OPEN_OMNIBOX -> viewModel.openOmnibox()
                QBrowseSearchWidgetProvider.ACTION_NEW_TAB -> viewModel.newTab()
                QBrowseSearchWidgetProvider.ACTION_NEW_GHOST_TAB -> viewModel.openNewGhostTab()
                QBrowseSearchWidgetProvider.ACTION_NEW_TOR_TAB -> viewModel.openNewTorTab()
                QBrowseSearchWidgetProvider.ACTION_SCAN_QR -> viewModel.openQrScanner()
            }
            return
        }
        when (intent.action) {
            com.qbrowse.android.data.WebNotificationManager.ACTION_WEB_NOTIFICATION_CLICK -> {
                val clicked = com.qbrowse.android.data.WebNotificationManager.handleClickIntent(this, intent)
                if (clicked != null) {
                    viewModel.focusTabMatchingUrl(clicked.first, clicked.second)
                }
            }
            com.qbrowse.android.data.DownloadNotificationHelper.ACTION_OPEN_DOWNLOAD -> {
                val downloadId = intent.getLongExtra(com.qbrowse.android.data.DownloadNotificationHelper.EXTRA_DOWNLOAD_ID, -1L)
                if (!com.qbrowse.android.data.DownloadNotificationHelper.openDownloadedFile(this, downloadId)) {
                    viewModel.openSheet(com.qbrowse.android.model.ActiveSheet.DOWNLOADS)
                }
            }
            Intent.ACTION_VIEW -> {
                val data = intent.dataString ?: return
                if (data.startsWith("magnet:?", ignoreCase = true) ||
                    data.startsWith("http://", ignoreCase = true) ||
                    data.startsWith("https://", ignoreCase = true)
                ) {
                    if (intent.getBooleanExtra(com.qbrowse.android.data.QSyncNotificationWorker.EXTRA_OPEN_IN_NEW_TAB, false)) {
                        val spaceId = intent.getStringExtra(com.qbrowse.android.data.QSyncNotificationWorker.EXTRA_SPACE_ID)
                        viewModel.openPushedTabFromNotification(data, spaceId)
                    } else {
                        viewModel.navigateActiveTab(data)
                    }
                }
            }
            Intent.ACTION_SEND -> {
                val shared = intent.getStringExtra(Intent.EXTRA_TEXT)?.trim()
                if (!shared.isNullOrBlank()) {
                    viewModel.openExternalUrlOrSearch(shared)
                }
            }
            Intent.ACTION_PROCESS_TEXT -> {
                val selected = intent.getCharSequenceExtra(Intent.EXTRA_PROCESS_TEXT)?.toString()?.trim()
                if (!selected.isNullOrBlank()) {
                    viewModel.openExternalUrlOrSearch(selected)
                }
            }
        }
    }

    private fun publishDynamicShortcuts() {
        runCatching {
            val specs = listOf(
                Triple("new_tab", "New Tab", QBrowseSearchWidgetProvider.ACTION_NEW_TAB),
                Triple("ghost_tab", "Ghost Tab", QBrowseSearchWidgetProvider.ACTION_NEW_GHOST_TAB),
                Triple("tor_onion", "Tor Onion", QBrowseSearchWidgetProvider.ACTION_NEW_TOR_TAB),
                Triple("scan_qr", "Scan QR", QBrowseSearchWidgetProvider.ACTION_SCAN_QR),
            )
            val shortcuts = specs.map { (id, label, action) ->
                val launchIntent = Intent(this, MainActivity::class.java).apply {
                    this.action = Intent.ACTION_MAIN
                    putExtra(QBrowseSearchWidgetProvider.EXTRA_QBROWSE_ACTION, action)
                    flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
                }
                ShortcutInfoCompat.Builder(this, id)
                    .setShortLabel(label)
                    .setLongLabel(label)
                    .setIcon(IconCompat.createWithResource(this, R.drawable.qbrowse_logo))
                    .setIntent(launchIntent)
                    .build()
            }
            ShortcutManagerCompat.setDynamicShortcuts(this, shortcuts)
        }
    }
}
