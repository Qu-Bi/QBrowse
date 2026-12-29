package com.qbrowse.android.ui

import android.Manifest
import android.app.Activity
import android.app.DownloadManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.webkit.MimeTypeMap
import android.widget.FrameLayout
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.layout.offset
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.IntOffset
import kotlin.math.roundToInt
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.activity.BackEventCompat
import androidx.activity.compose.PredictiveBackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.OpenInNew
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.Article
import androidx.compose.material.icons.rounded.CameraAlt
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.Cookie
import androidx.compose.material.icons.rounded.Crop
import androidx.compose.material.icons.rounded.Devices
import androidx.compose.material.icons.rounded.Download
import androidx.compose.material.icons.rounded.Extension
import androidx.compose.material.icons.rounded.Fingerprint
import androidx.compose.material.icons.rounded.Image
import androidx.compose.material.icons.rounded.Key
import androidx.compose.material.icons.rounded.KeyboardArrowDown
import androidx.compose.material.icons.rounded.KeyboardArrowUp
import androidx.compose.material.icons.rounded.Link
import androidx.compose.material.icons.rounded.LocationOn
import androidx.compose.material.icons.rounded.Mic
import androidx.compose.material.icons.rounded.Monitor
import androidx.compose.material.icons.rounded.Notifications
import androidx.compose.material.icons.rounded.ScreenShare
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.Share
import androidx.compose.material.icons.rounded.Translate
import androidx.compose.material.icons.rounded.Videocam
import androidx.compose.material.icons.rounded.ViewInAr
import androidx.compose.material.icons.rounded.VisibilityOff
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricPrompt
import androidx.fragment.app.FragmentActivity
import kotlinx.coroutines.launch
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.blur
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.CompositingStrategy
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.text.PlatformTextStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import com.qbrowse.android.i18n.LocalQStrings
import com.qbrowse.android.i18n.qStringsFor
import com.qbrowse.android.model.ActiveSheet
import com.qbrowse.android.model.AddressBarPosition
import com.qbrowse.android.model.BackdropSnapshot
import com.qbrowse.android.model.DockAction
import com.qbrowse.android.model.DownloadsTab
import com.qbrowse.android.model.PasskeyPromptDecision
import com.qbrowse.android.model.PasskeyPromptRequest
import com.qbrowse.android.model.PillState
import com.qbrowse.android.model.SitePermissionType
import com.qbrowse.android.model.SpaceType
import com.qbrowse.android.model.WebAppManifestInfo
import com.qbrowse.android.model.WebContextMenuRequest
import com.qbrowse.android.model.WebPermissionPromptRequest
import com.qbrowse.android.model.extractHost
import com.qbrowse.android.ui.sheets.GlassModalDialog
import coil.compose.AsyncImage
import coil.request.ImageRequest
import org.json.JSONObject
import com.qbrowse.android.theme.LocalBackdropBlurAvailable
import com.qbrowse.android.theme.LocalHazeState
import com.qbrowse.android.theme.LocalHideStatusBar
import com.qbrowse.android.theme.LocalLiveGlGlassActive
import com.qbrowse.android.theme.LocalLiveGlassRegistry
import com.qbrowse.android.theme.LocalQBrowseColors
import com.qbrowse.android.theme.LocalWebBackdropState
import com.qbrowse.android.theme.LocalWebScrollYState
import com.qbrowse.android.theme.LocalWebViewBlurred
import com.qbrowse.android.theme.QBrowseMotion
import com.qbrowse.android.theme.QBrowseTheme
import com.qbrowse.android.theme.bounceClick
import com.qbrowse.android.theme.glassCard
import com.qbrowse.android.theme.liquidGlassSurface
import com.qbrowse.android.theme.qStatusBarsPadding
import com.qbrowse.android.ui.components.FaviconImage
import com.qbrowse.android.ui.components.GhostHopArcadePage
import com.qbrowse.android.ui.components.MorphingBottomPill
import com.qbrowse.android.ui.components.NewTabPage
import com.qbrowse.android.ui.components.OmniboxOverlay
import com.qbrowse.android.ui.components.QBrowseIcons
import com.qbrowse.android.ui.components.QBrowseSwitch
import com.qbrowse.android.ui.components.QrScannerOverlay
import com.qbrowse.android.ui.components.ReaderOverlay
import com.qbrowse.android.ui.components.TabSwitcherScreen
import com.qbrowse.android.ui.components.TopModeBottomNavBar
import com.qbrowse.android.ui.components.WallpaperBackdrop
import com.qbrowse.android.ui.components.WebBackdropBlurLayer
import com.qbrowse.android.ui.components.WebBackdropGlassContainer
import com.qbrowse.android.ui.components.WebErrorOverlay
import com.qbrowse.android.ui.components.WebViewPane
import com.qbrowse.android.ui.components.rememberGifImageLoader
import com.qbrowse.android.ui.sheets.BookmarksSheet
import com.qbrowse.android.ui.sheets.CookiesSheet
import com.qbrowse.android.ui.sheets.DownloadsSheet
import com.qbrowse.android.ui.sheets.ExtensionsSheet
import com.qbrowse.android.ui.sheets.GlassSheetContainer
import com.qbrowse.android.ui.sheets.HistorySheet
import com.qbrowse.android.ui.sheets.LocalAiSheet
import com.qbrowse.android.ui.sheets.NotesSheet
import com.qbrowse.android.ui.sheets.PresetStudioSheet
import com.qbrowse.android.ui.sheets.QSyncAuthSheet
import com.qbrowse.android.ui.sheets.QVaultSheet
import com.qbrowse.android.ui.sheets.QuickMenuSheet
import com.qbrowse.android.ui.sheets.ReadingListSheet
import com.qbrowse.android.ui.sheets.SettingsSheet
import com.qbrowse.android.ui.sheets.SettingsTab
import com.qbrowse.android.ui.sheets.SiteInfoSheet
import com.qbrowse.android.ui.sheets.TorControlSheet
import com.qbrowse.android.viewmodel.BrowserViewModel
import dev.chrisbanes.haze.HazeStyle
import dev.chrisbanes.haze.HazeTint
import dev.chrisbanes.haze.hazeEffect
import dev.chrisbanes.haze.hazeSource
import dev.chrisbanes.haze.rememberHazeState
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay

@Composable
fun QBrowseApp(
    viewModel: BrowserViewModel,
    nativeGeckoHost: com.qbrowse.android.NativeGeckoHost? = null,
    isInPipMode: Boolean = false,
    onEnterPip: () -> Unit = {},
) {
    val state by viewModel.uiState.collectAsState()
    val context = LocalContext.current
    val hazeState = rememberHazeState()

    var pendingFileCallback by remember { mutableStateOf<((Array<Uri>) -> Unit)?>(null) }
    val fileChooserLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.StartActivityForResult(),
    ) { result ->
        val data = result.data
        val uris = if (result.resultCode == Activity.RESULT_OK && data != null) {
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

    val wallpaperPickerLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.OpenDocument(),
    ) { uri ->
        if (uri != null) {
            runCatching {
                context.contentResolver.takePersistableUriPermission(
                    uri,
                    Intent.FLAG_GRANT_READ_URI_PERMISSION,
                )
            }
            val mime = runCatching { context.contentResolver.getType(uri) }.getOrNull().orEmpty()
            val isVid = mime.startsWith("video/") ||
                com.qbrowse.android.model.WallpaperConfig.isVideoUri(uri.toString()) ||
                uri.toString().contains("video", ignoreCase = true)
            viewModel.importLocalWallpaper(uri, mime.ifBlank { if (isVid) "video/mp4" else "image/*" })
        }
    }

    var isWebFullScreen by remember { mutableStateOf(false) }
    var initialSettingsTab by remember { mutableStateOf(SettingsTab.GENERAL) }
    var openTabSwitcherDesktopTabs by remember { mutableStateOf(false) }
    var installedAddons by remember { mutableStateOf<List<com.qbrowse.android.engine.InstalledAddonInfo>>(emptyList()) }
    var activeExtensionPopup by remember { mutableStateOf<Pair<String, org.mozilla.geckoview.GeckoSession>?>(null) }
    var activeExtensionPopupUrl by remember { mutableStateOf("") }
    var activeWebPrompt by remember { mutableStateOf<com.qbrowse.android.model.WebPromptRequest?>(null) }

    fun checkDefaultBrowserHeld(): Boolean = runCatching {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            val rm = context.getSystemService(android.app.role.RoleManager::class.java)
            rm?.isRoleHeld(android.app.role.RoleManager.ROLE_BROWSER) == true
        } else {
            val probe = Intent(Intent.ACTION_VIEW, android.net.Uri.parse("https://example.com"))
            val resolved = context.packageManager.resolveActivity(probe, android.content.pm.PackageManager.MATCH_DEFAULT_ONLY)
            resolved?.activityInfo?.packageName == context.packageName
        }
    }.getOrDefault(false)

    var isDefaultBrowser by remember { mutableStateOf(checkDefaultBrowserHeld()) }
    val defaultBrowserLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.StartActivityForResult(),
    ) {
        isDefaultBrowser = checkDefaultBrowserHeld()
    }
    fun requestDefaultBrowser() {
        runCatching {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                val rm = context.getSystemService(android.app.role.RoleManager::class.java)
                if (rm != null && rm.isRoleAvailable(android.app.role.RoleManager.ROLE_BROWSER)) {
                    defaultBrowserLauncher.launch(rm.createRequestRoleIntent(android.app.role.RoleManager.ROLE_BROWSER))
                    return
                }
            }
            defaultBrowserLauncher.launch(Intent(android.provider.Settings.ACTION_MANAGE_DEFAULT_APPS_SETTINGS))
        }.onFailure {
            viewModel.showToast("Open Android Settings → Default Apps to choose QBrowse")
        }
    }

    DisposableEffect(context) {
        com.qbrowse.android.engine.GeckoEngine.onExtensionPopupRequested = { title, session ->
            activeExtensionPopup?.second?.let { old -> runCatching { if (old.isOpen) old.close() } }
            activeExtensionPopupUrl = ""
            activeExtensionPopup = title to session
            viewModel.closeSheet()
        }
        com.qbrowse.android.engine.GeckoEngine.onExtensionPopupUrlChanged = { url ->
            activeExtensionPopupUrl = url
        }
        com.qbrowse.android.engine.GeckoEngine.onExtensionPopupCloseRequested = {
            activeExtensionPopup?.second?.let { old -> runCatching { if (old.isOpen) old.close() } }
            activeExtensionPopupUrl = ""
            activeExtensionPopup = null
        }
        com.qbrowse.android.engine.GeckoEngine.onExtensionOpenTabRequested = { url ->
            activeExtensionPopup?.second?.let { old -> runCatching { if (old.isOpen) old.close() } }
            activeExtensionPopupUrl = ""
            activeExtensionPopup = null
            viewModel.closeSheet()
            viewModel.newTab(url = url)
        }
        com.qbrowse.android.engine.GeckoEngine.onExtensionActionsChanged = {
            installedAddons = com.qbrowse.android.engine.GeckoEngine.getCachedUserExtensions()
        }
        com.qbrowse.android.engine.GeckoEngine.listUserExtensions(context) { installedAddons = it }
        onDispose {
            com.qbrowse.android.engine.GeckoEngine.onExtensionPopupRequested = null
            com.qbrowse.android.engine.GeckoEngine.onExtensionPopupUrlChanged = null
            com.qbrowse.android.engine.GeckoEngine.onExtensionPopupCloseRequested = null
            com.qbrowse.android.engine.GeckoEngine.onExtensionOpenTabRequested = null
            com.qbrowse.android.engine.GeckoEngine.onExtensionActionsChanged = null
        }
    }

    LaunchedEffect(state.activeSheet) {
        if (state.activeSheet == ActiveSheet.QUICK_MENU || state.activeSheet == ActiveSheet.EXTENSIONS) {
            com.qbrowse.android.engine.GeckoEngine.listUserExtensions(context) { installedAddons = it }
        }
        if (state.activeSheet == ActiveSheet.SETTINGS) {
            isDefaultBrowser = checkDefaultBrowserHeld()
        }
    }
    val rootView = LocalView.current
    val lifecycleOwner = LocalLifecycleOwner.current
    var lastResumeSyncMs by remember { mutableLongStateOf(0L) }

    val gemmaPickerLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.OpenDocument(),
    ) { uri ->
        if (uri != null) viewModel.importGemmaModelUri(uri)
    }

    var notificationStatus by remember {
        mutableStateOf(com.qbrowse.android.data.QSyncNotificationWorker.getNotificationStatus(context))
    }
    val hasNotificationPermission = notificationStatus == com.qbrowse.android.data.QSyncNotificationWorker.NotificationStatus.READY
    val notificationBlockMessage = when (notificationStatus) {
        com.qbrowse.android.data.QSyncNotificationWorker.NotificationStatus.CHANNEL_BLOCKED ->
            "QSync tab alert channel is muted in Android Settings"
        com.qbrowse.android.data.QSyncNotificationWorker.NotificationStatus.APP_NOTIFICATIONS_DISABLED ->
            "Notifications are disabled for QBrowse in Android Settings"
        else ->
            "Notifications blocked by Android — allow to get QSync tab alerts"
    }
    var askedNotifPermThisSession by remember { mutableStateOf(false) }

    val notificationPermissionLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestPermission(),
    ) { granted ->
        notificationStatus = com.qbrowse.android.data.QSyncNotificationWorker.getNotificationStatus(context)
        if (!granted && notificationStatus != com.qbrowse.android.data.QSyncNotificationWorker.NotificationStatus.READY) {
            viewModel.showToast("Enable notifications in Android Settings to receive QSync pushes")
        }
    }

    val pendingAndroidPermQueue = remember { mutableStateListOf<Pair<Array<String>, (Boolean) -> Unit>>() }
    var activeAndroidPermReq by remember { mutableStateOf<Pair<Array<String>, (Boolean) -> Unit>?>(null) }
    val runtimePermissionsLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestMultiplePermissions(),
    ) { results ->
        val current = activeAndroidPermReq
        if (current != null) {
            val reqPerms = current.first
            val needsLoc = reqPerms.contains(Manifest.permission.ACCESS_FINE_LOCATION) &&
                reqPerms.contains(Manifest.permission.ACCESS_COARSE_LOCATION)
            val locOk = !needsLoc ||
                results[Manifest.permission.ACCESS_FINE_LOCATION] == true ||
                results[Manifest.permission.ACCESS_COARSE_LOCATION] == true
            val othersOk = reqPerms
                .filterNot { needsLoc && (it == Manifest.permission.ACCESS_FINE_LOCATION || it == Manifest.permission.ACCESS_COARSE_LOCATION) }
                .all { perm ->
                    results[perm] == true ||
                        ContextCompat.checkSelfPermission(context, perm) == PackageManager.PERMISSION_GRANTED
                }
            current.second(locOk && othersOk)
        }
        activeAndroidPermReq = if (pendingAndroidPermQueue.isNotEmpty()) {
            pendingAndroidPermQueue.removeAt(0)
        } else {
            null
        }
    }
    LaunchedEffect(activeAndroidPermReq) {
        val req = activeAndroidPermReq ?: return@LaunchedEffect
        runtimePermissionsLauncher.launch(req.first)
    }
    fun requestAndroidPermissions(perms: Array<String>, onResult: (Boolean) -> Unit) {
        val unique = perms.distinct().filter { it.isNotBlank() }.toTypedArray()
        if (unique.isEmpty() || unique.all {
                ContextCompat.checkSelfPermission(context, it) == PackageManager.PERMISSION_GRANTED
            }
        ) {
            onResult(true)
            return
        }
        val req = unique to onResult
        if (activeAndroidPermReq == null) {
            activeAndroidPermReq = req
        } else {
            pendingAndroidPermQueue.add(req)
        }
    }

    LaunchedEffect(state.qSyncAccount.isSignedIn, state.qSyncPrefs.pushNotificationsEnabled, state.activeSheet) {
        notificationStatus = com.qbrowse.android.data.QSyncNotificationWorker.getNotificationStatus(context)
        if (
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            state.qSyncAccount.isSignedIn &&
            state.qSyncPrefs.pushNotificationsEnabled &&
            notificationStatus == com.qbrowse.android.data.QSyncNotificationWorker.NotificationStatus.MISSING_RUNTIME_PERMISSION &&
            !askedNotifPermThisSession
        ) {
            askedNotifPermThisSession = true
            notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
        }
    }

    val avatarPickerLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.OpenDocument(),
    ) { uri ->
        if (uri != null) viewModel.importQSyncAvatarUri(uri)
    }

    val torrentFilePickerLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.OpenDocument(),
    ) { uri ->
        if (uri != null) viewModel.openTorrentFileSetup(uri)
    }

    var inspectingTorrentId by remember { mutableStateOf<Int?>(null) }
    var deletingTorrent by remember { mutableStateOf<com.qbrowse.android.model.TorrentUiItem?>(null) }

    DisposableEffect(lifecycleOwner) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME) {
                notificationStatus = com.qbrowse.android.data.QSyncNotificationWorker.getNotificationStatus(context)
                val now = System.currentTimeMillis()
                if (state.qSyncAccount.isSignedIn && state.qSyncPrefs.autoSyncOnLaunch && (now - lastResumeSyncMs) >= 30_000L) {
                    lastResumeSyncMs = now
                    viewModel.syncQSyncNow(silent = true)
                }
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }

    LaunchedEffect(state.isTabSwitcherOpen) {
        if (!state.isTabSwitcherOpen) openTabSwitcherDesktopTabs = false
    }

    LaunchedEffect(state.hideStatusBar) {
        val window = (context as? Activity)?.window ?: return@LaunchedEffect
        val controller = WindowCompat.getInsetsController(window, rootView)
        controller.systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        if (state.hideStatusBar) {
            controller.hide(WindowInsetsCompat.Type.statusBars())
        } else {
            controller.show(WindowInsetsCompat.Type.statusBars())
        }
    }

    fun shareUrl(url: String, title: String = "QBrowse") {
        if (url.isBlank()) {
            viewModel.showToast("Open a page to share")
            return
        }
        val intent = Intent(Intent.ACTION_SEND).apply {
            type = "text/plain"
            putExtra(Intent.EXTRA_SUBJECT, title)
            putExtra(Intent.EXTRA_TITLE, title)
            putExtra(Intent.EXTRA_TEXT, url)
        }
        context.startActivity(Intent.createChooser(intent, "Share via"))
    }

    fun shareCurrentPage() {
        val url = state.activeTab?.url.orEmpty()
        shareUrl(url, state.activeTab?.title ?: "QBrowse")
    }

    fun openDownloadedFile(downloadId: Long, fileName: String? = null) {
        val opened = com.qbrowse.android.data.DownloadNotificationHelper.openDownloadedFile(context, downloadId, fileName)
        if (!opened) {
            viewModel.showToast("No app found to open this file")
        }
    }

    QBrowseTheme(
        space = state.activeSpace,
        torEnabledInGhost = state.torEnabledInGhost,
        surfaceMode = state.surfaceMode,
        userAccentHex = state.userAccentHex,
        glassBlurDp = state.glassBlurDp,
        glassTintOpacity = state.glassTintOpacity,
        spaceCustomizations = state.spaceCustomizations,
        activeCustomSpace = state.activeCustomSpace,
    ) {
        val activeTab = state.activeTab
        val isNewTab = activeTab == null || activeTab.isNewTab
        val isGhostGamePage = activeTab?.isGhostGamePage == true
        val isInternalComposePage = isNewTab || isGhostGamePage
        val hasAnyWebTab = remember(state.tabs) { state.tabs.any { !it.isNewTab && !it.isGhostGamePage } }
        val allOpenTabIds = remember(state.tabs) { state.tabs.map { it.id }.toSet() }
        val hibernatedTabIds = remember(state.tabs) { state.tabs.filter { it.isHibernated }.map { it.id }.toSet() }
        val webBackdropState = remember { mutableStateOf<BackdropSnapshot?>(null) }
        val activeWebScrollYState = remember(activeTab?.id, activeTab?.url) { mutableIntStateOf(0) }
        val pullRefreshProgress = remember { mutableFloatStateOf(0f) }
        var pullRefreshTriggered by remember { mutableStateOf(false) }
        LaunchedEffect(activeTab?.isLoading, pullRefreshTriggered) {
            if (pullRefreshTriggered) {
                if (activeTab?.isLoading == true) {
                    delay(4_500L)
                } else {
                    delay(650L)
                }
                pullRefreshTriggered = false
            }
        }
        val forwardEdgeProgress = remember { Animatable(0f) }
        val coroutineScope = rememberCoroutineScope()
        val haptics = rememberQBrowseHaptics()
        var pendingPasskeyPrompt by remember { mutableStateOf<PasskeyPromptRequest?>(null) }
        var pendingInstallPwaManifest by remember { mutableStateOf<WebAppManifestInfo?>(null) }
        val pendingSitePermissions = remember { mutableStateListOf<WebPermissionPromptRequest>() }
        val activeSitePermissionPrompt = pendingSitePermissions.firstOrNull()
        var isPillHiddenByGesture by remember { mutableStateOf(false) }
        LaunchedEffect(isInternalComposePage, activeTab?.id) {
            if (isInternalComposePage) {
                webBackdropState.value = null
                isPillHiddenByGesture = false
            }
        }
        LaunchedEffect(state.isTabSwitcherOpen, state.isOmniboxOpen, state.activeSheet) {
            if (state.isTabSwitcherOpen || state.isOmniboxOpen || state.activeSheet != ActiveSheet.NONE) {
                isPillHiddenByGesture = false
            }
        }
        val isOverlayOverWeb = !isInternalComposePage && (
            state.activeSheet != ActiveSheet.NONE ||
                state.isOmniboxOpen ||
                state.webContextMenu != null ||
                state.pendingSaveCredential != null ||
                state.pendingDownload != null ||
                state.pendingTorrentSetup != null ||
                inspectingTorrentId != null ||
                deletingTorrent != null ||
                (state.appUpdateState.showModal && state.appUpdateState.availableUpdate != null) ||
                activeWebPrompt != null ||
                activeExtensionPopup != null ||
                pendingPasskeyPrompt != null ||
                pendingInstallPwaManifest != null ||
                activeSitePermissionPrompt != null
            )
        val activePageError = activeTab?.id?.let { state.pageErrorsByTabId[it] }
        val qColorsPre = LocalQBrowseColors.current
        var liveGlGlassReady by remember(nativeGeckoHost) {
            mutableStateOf(nativeGeckoHost?.geckoView?.isLiveGlGlassActive() == true)
        }
        DisposableEffect(nativeGeckoHost) {
            val host = nativeGeckoHost?.geckoView
            host?.setOnLiveGlStateChanged { ready -> liveGlGlassReady = ready }
            onDispose { host?.setOnLiveGlStateChanged(null) }
        }
        LaunchedEffect(nativeGeckoHost, qColorsPre.isLiquidGlass, qColorsPre.glassBlurDp, qColorsPre.glassTintOpacity) {
            nativeGeckoHost?.updateLiveGlass(
                enabled = qColorsPre.isLiquidGlass,
                blurRadiusDp = qColorsPre.glassBlurDp,
                tintOpacity = qColorsPre.glassTintOpacity,
            )
        }
        val isLiveGlGlassActive = qColorsPre.isLiquidGlass &&
            !isInternalComposePage &&
            !state.isTabSwitcherOpen &&
            !state.isReaderOpen &&
            activePageError == null &&
            !state.isQrScannerOpen &&
            liveGlGlassReady
        // Avoid TextureView + Haze re-blurring on every frame (eliminates flicker & power drain)
        val useLiveWebHaze = false
        val resolvedHighlightHex = if (state.textHighlightHex.equals("accent", ignoreCase = true)) {
            state.userAccentHex
        } else {
            state.textHighlightHex
        }
        val isVideoWallpaper = state.wallpaper.source != com.qbrowse.android.model.WallpaperSource.PRESET &&
            !state.wallpaper.customUri.isNullOrBlank() &&
            (state.wallpaper.isVideo || com.qbrowse.android.model.WallpaperConfig.isVideoUri(state.wallpaper.customUri))
        CompositionLocalProvider(
            LocalHazeState provides hazeState,
            LocalBackdropBlurAvailable provides (isInternalComposePage && !isVideoWallpaper),
            LocalWebBackdropState provides webBackdropState,
            LocalLiveGlassRegistry provides nativeGeckoHost?.liveGlassRegistry,
            LocalLiveGlGlassActive provides isLiveGlGlassActive,
            LocalWebViewBlurred provides isOverlayOverWeb,
            LocalHapticsEnabled provides state.hapticsEnabled,
            LocalHideStatusBar provides state.hideStatusBar,
            LocalWebScrollYState provides activeWebScrollYState,
            LocalQStrings provides remember(state.appLanguage) { qStringsFor(state.appLanguage) },
        ) {
            val qColors = LocalQBrowseColors.current
            val strings = com.qbrowse.android.i18n.LocalQStrings.current
            val activeHost = remember(activeTab?.url) { activeTab?.url?.let { extractHost(it) }.orEmpty() }
            val effectivePausedDomains = remember(state.pausedShieldDomains, state.tempPausedShieldDomains) {
                state.effectivePausedShieldDomains()
            }
            val isSiteShieldActive = state.shieldEnabled && !effectivePausedDomains.any { it.equals(activeHost, ignoreCase = true) }
            val bookmarksInSpace = state.bookmarksInActiveSpace
            val historyInSpace = state.historyInActiveSpace
            val recentSearchesInSpace = state.recentSearchesInActiveSpace
            val pinnedSitesInSpace = state.pinnedSitesInActiveSpace
            val activeRemoteTabs = state.activeRemoteTabs
            val hasStaleDevices = state.syncedDesktopTabs.size > activeRemoteTabs.size
            val isTopAddressBar = state.addressBarPosition == AddressBarPosition.TOP
            val isCurrentBookmarked = remember(activeTab?.url, bookmarksInSpace) {
                activeTab != null && !activeTab.isNewTab && bookmarksInSpace.any { it.url == activeTab.url }
            }

            val canHandleBack = isWebFullScreen ||
                activeSitePermissionPrompt != null ||
                state.webContextMenu != null ||
                state.activeSheet != ActiveSheet.NONE ||
                state.isOmniboxOpen ||
                state.isFindInPageOpen ||
                state.isReaderOpen ||
                state.isTabSwitcherOpen ||
                (activeTab?.canGoBack == true) ||
                (activeTab?.isNewTab == false)

            val predictiveProgress = remember { Animatable(0f) }
            var predictiveEdge by remember { mutableIntStateOf(BackEventCompat.EDGE_LEFT) }

            PredictiveBackHandler(enabled = canHandleBack) { progressFlow ->
                try {
                    progressFlow.collect { event ->
                        predictiveEdge = event.swipeEdge
                        predictiveProgress.snapTo(event.progress)
                    }
                    predictiveProgress.snapTo(0f)
                    when {
                        activeSitePermissionPrompt != null -> {
                            activeSitePermissionPrompt.onResolve(false, false, null, null)
                            pendingSitePermissions.remove(activeSitePermissionPrompt)
                        }
                        isWebFullScreen -> isWebFullScreen = false
                        state.webContextMenu != null -> viewModel.dismissWebContextMenu()
                        state.activeSheet != ActiveSheet.NONE -> viewModel.closeSheet()
                        state.isOmniboxOpen -> viewModel.closeOmnibox()
                        state.isFindInPageOpen -> viewModel.closeFindInPage()
                        state.isReaderOpen -> viewModel.closeReader()
                        state.isTabSwitcherOpen -> viewModel.closeTabSwitcher()
                        else -> viewModel.navigateBackOrCloseActiveTab()
                    }
                } catch (_: CancellationException) {
                    predictiveProgress.animateTo(0f, spring(dampingRatio = 0.86f, stiffness = 460f))
                }
            }

            LaunchedEffect(state.statusBanner) {
                if (!state.statusBanner.isNullOrBlank()) {
                    delay(3_200L)
                    viewModel.clearStatusBanner()
                    viewModel.clearLastScreenshotUri()
                }
            }

            val showOpaqueComposeBackground = isInternalComposePage ||
                state.isTabSwitcherOpen ||
                state.isReaderOpen ||
                activePageError != null ||
                state.isQrScannerOpen
            LaunchedEffect(nativeGeckoHost, state.hideStatusBar, isInternalComposePage) {
                nativeGeckoHost?.updateInsets(
                    hideStatusBar = state.hideStatusBar,
                    applyStatusTopInset = !isInternalComposePage,
                )
            }
            LaunchedEffect(nativeGeckoHost, state.hapticsEnabled) {
                nativeGeckoHost?.geckoView?.hapticsEnabled = state.hapticsEnabled
            }
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .then(
                        if (showOpaqueComposeBackground) {
                            Modifier.background(if (qColors.isAmoled) Color.Black else Color(0xFF080B10))
                        } else {
                            Modifier
                        },
                    ),
            ) {
                val density = LocalDensity.current
                val isImeVisible = WindowInsets.ime.getBottom(density) > 0
                val statusTopDp = WindowInsets.statusBars.asPaddingValues().calculateTopPadding()
                val statusTopPx = with(density) { statusTopDp.toPx() }
                var measuredBottomPillPx by remember { mutableIntStateOf(0) }
                var minimalBottomPillPx by remember { mutableIntStateOf(0) }
                var currentPillStateForToolbar by remember { mutableStateOf(PillState.MINIMAL) }
                var measuredTopModeBottomNavPx by remember { mutableIntStateOf(0) }
                var isTopNavShowing by remember { mutableStateOf(false) }
                val isBottomBarShowingOnWeb = !isInternalComposePage &&
                    !isInPipMode &&
                    !isWebFullScreen &&
                    !state.isTabSwitcherOpen &&
                    !state.isReaderOpen &&
                    !isPillHiddenByGesture &&
                    !isImeVisible &&
                    activePageError == null
                val fallbackMaxPillPx = with(density) { 104.dp.roundToPx() }
                val steadyMaxToolbarPx = if (isTopAddressBar) {
                    measuredTopModeBottomNavPx
                } else {
                    minimalBottomPillPx.takeIf { it > 0 }
                        ?: measuredBottomPillPx.coerceAtMost(fallbackMaxPillPx)
                }
                val visibleBottomPx = when {
                    !isBottomBarShowingOnWeb -> 0
                    isTopAddressBar -> if (isTopNavShowing) steadyMaxToolbarPx else 0
                    currentPillStateForToolbar == PillState.COLLAPSED ->
                        measuredBottomPillPx.coerceIn(0, steadyMaxToolbarPx)
                    else -> steadyMaxToolbarPx
                }
                val bottomToolbarHiddenPx = (steadyMaxToolbarPx - visibleBottomPx).coerceIn(0, steadyMaxToolbarPx)
                // Layer 1: New Tab Wallpaper (hazeSource for GPU Liquid Glass blur) + Persistent WebViewPane (BFCache preserved)
                if (isInternalComposePage) {
                    if (isVideoWallpaper) {
                        WallpaperBackdrop(wallpaper = state.wallpaper)
                    } else {
                        Box(
                            modifier = Modifier
                                .fillMaxSize()
                                .hazeSource(state = hazeState),
                        ) {
                            WallpaperBackdrop(wallpaper = state.wallpaper)
                        }
                    }
                }
                if (hasAnyWebTab || !isInternalComposePage) {
                    val qvaultPasskeyRps = remember(state.vaultItems, state.activeSpace, state.isTorActive) {
                        if (state.activeSpace == SpaceType.GHOST || state.isTorActive) {
                            emptyList()
                        } else {
                            state.vaultItems
                                .filter { it.itemType == "passkey" && !it.passkeyCredentialId.isNullOrBlank() && !it.passkeyPrivateKeyJson.isNullOrBlank() }
                                .mapNotNull { (it.passkeyRpId ?: extractHost(it.domain)).trim().lowercase().trimEnd('.').takeIf { rp -> rp.isNotBlank() } }
                                .distinct()
                        }
                    }
                    WebViewPane(
                        activeTab = if (!isInternalComposePage) activeTab else null,
                        allOpenTabIds = allOpenTabIds,
                        hibernatedTabIds = hibernatedTabIds,
                        isVisible = !isInternalComposePage && !state.isTabSwitcherOpen && activePageError == null,
                        shieldSettings = state.shieldSettings,
                        pausedShieldDomains = effectivePausedDomains,
                        smartDarkSettings = state.smartDarkSettings,
                        pageZoomPercent = state.pageZoomPercent,
                        blurBackdrop = isOverlayOverWeb,
                        blurRadiusDp = state.glassBlurDp,
                        captureBackdropEnabled = qColors.isLiquidGlass,
                        useTextureViewBackend = false,
                        nativeGeckoHost = nativeGeckoHost,
                        dynamicToolbarMaxHeightPx = if (!isImeVisible && (isBottomBarShowingOnWeb || steadyMaxToolbarPx > 0)) steadyMaxToolbarPx else 0,
                        bottomToolbarHiddenPx = if (isImeVisible) 0 else bottomToolbarHiddenPx,
                        onThreeFingerTap = {
                            if (
                                !isNewTab &&
                                !state.isTabSwitcherOpen &&
                                !state.isOmniboxOpen &&
                                state.activeSheet == ActiveSheet.NONE
                            ) {
                                isPillHiddenByGesture = !isPillHiddenByGesture
                                viewModel.showToast(
                                    if (isPillHiddenByGesture) "URL bar hidden • 3-finger tap to restore"
                                    else "URL bar restored",
                                )
                            }
                        },
                        textHighlightHex = resolvedHighlightHex,
                        javaScriptEnabled = state.shieldSettings.javaScriptEnabled,
                        backdropRefreshKey = Unit,
                        erasedSelectors = state.erasedSelectorsByHost[activeHost.lowercase()].orEmpty(),
                        qvaultPasskeyRps = qvaultPasskeyRps,
                        isElementEraserActive = state.isElementEraserActive && !isNewTab,
                        onElementErased = { h, sel -> viewModel.addErasedSelector(h, sel) },
                        onScreenshotCaptured = { uri -> viewModel.onScreenshotCaptured(uri) },
                        onWebBackdropCaptured = { webBackdropState.value = it },
                        commands = viewModel.webCommands,
                        onScrollDelta = { dy, scrollY ->
                            val clampedY = scrollY.coerceIn(0, (statusTopPx * 2f).toInt().coerceAtLeast(160))
                            if (activeWebScrollYState.intValue != clampedY) {
                                activeWebScrollYState.intValue = clampedY
                            }
                            viewModel.onWebScrollDelta(dy, scrollY)
                        },
                        onNavigationChanged = { id, url, title, loading, prog, back, fwd ->
                            viewModel.updateTabNavigationState(id, url, title, loading, prog, back, fwd)
                        },
                        onAdBlocked = { viewModel.incrementBlockedCount(it) },
                        onTlsInfoReady = { viewModel.updateActiveTlsInfo(it) },
                        onLongPressContext = {
                            haptics.longPress()
                            viewModel.showWebContextMenu(it)
                        },
                        onMagnetLink = { magnet ->
                            viewModel.addMagnetTorrent(magnet)
                            viewModel.openSheet(ActiveSheet.DOWNLOADS, DownloadsTab.TORRENTS)
                        },
                        onDownloadRequested = { name, url, ua, mime ->
                            viewModel.requestStandardDownload(name, url, ua, mime)
                        },
                        onReaderHtmlReady = { html, baseUrl ->
                            viewModel.onHtmlExtractedForReader(html, baseUrl)
                        },
                        onAiHtmlReady = { html, baseUrl ->
                            viewModel.onHtmlExtractedForAi(html, baseUrl)
                        },
                        onFindResult = { ord, count ->
                            viewModel.updateFindResult(ord, count)
                        },
                        onWebPrompt = { prompt ->
                            activeWebPrompt = prompt
                        },
                        onOpenNewTabFromWeb = { url ->
                            viewModel.newTab(space = state.activeSpace, url = url, spaceId = state.activeSpaceId)
                        },
                        onShowFileChooser = { allowMultiple, mimeTypes, callback ->
                            pendingFileCallback?.invoke(emptyArray())
                            pendingFileCallback = callback
                            val normalizedMimes = mimeTypes.mapNotNull { raw ->
                                val t = raw.trim().lowercase()
                                when {
                                    t.isEmpty() -> null
                                    t.startsWith(".") -> MimeTypeMap.getSingleton().getMimeTypeFromExtension(t.removePrefix("."))
                                    t.contains("/") -> t
                                    else -> null
                                }
                            }.distinct().toTypedArray()
                            val pickIntent = Intent(Intent.ACTION_GET_CONTENT).apply {
                                addCategory(Intent.CATEGORY_OPENABLE)
                                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                                if (normalizedMimes.size == 1) {
                                    type = normalizedMimes[0]
                                } else {
                                    type = "*/*"
                                    if (normalizedMimes.size > 1) {
                                        putExtra(Intent.EXTRA_MIME_TYPES, normalizedMimes)
                                    }
                                }
                                if (allowMultiple) {
                                    putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
                                }
                            }
                            runCatching {
                                fileChooserLauncher.launch(Intent.createChooser(pickIntent, "Choose file"))
                            }.onFailure {
                                pendingFileCallback?.invoke(emptyArray())
                                pendingFileCallback = null
                                viewModel.showToast("No file picker available")
                            }
                        },
                        onFullScreenChanged = { fs -> isWebFullScreen = fs },
                        onRenderProcessCrash = {
                            viewModel.showToast("Page renderer recovered cleanly")
                        },
                        onPageLoadError = { id, err ->
                            viewModel.setTabPageError(id, err)
                        },
                        onLoginFormFocus = { host, focused ->
                            viewModel.onLoginFormFocusChanged(host, focused)
                        },
                        onLoginFormSubmitted = { host, url, title, username, password ->
                            viewModel.onLoginFormSubmitted(host, url, title, username, password)
                        },
                        onPullToRefreshProgress = { prog, triggered ->
                            pullRefreshProgress.floatValue = prog
                            if (triggered) {
                                haptics.pillSnap()
                                pullRefreshTriggered = true
                                viewModel.refreshOrStopActiveTab()
                            }
                        },
                        onSiteDataInspected = { host, cookies, lsCount, ssCount ->
                            viewModel.onSiteDataInspected(host, cookies, lsCount, ssCount)
                        },
                        onPasskeyGetRequest = { reqId, rpId, allowCredIds, reply ->
                            val matches = viewModel.findMatchingQVaultPasskeys(rpId, allowCredIds)
                            if (matches.isEmpty()) {
                                reply(JSONObject().put("fallbackToSystem", true))
                            } else {
                                pendingPasskeyPrompt = PasskeyPromptRequest(
                                    requestId = reqId,
                                    mode = "get",
                                    rpId = rpId,
                                    matchingPasskeys = matches,
                                    selectedPasskeyId = matches.first().id,
                                    onResolve = { decision ->
                                        pendingPasskeyPrompt = null
                                        when (decision) {
                                            is PasskeyPromptDecision.UseQVaultPasskey -> {
                                                val item = decision.item
                                                val privObj = runCatching {
                                                    JSONObject(item.passkeyPrivateKeyJson.orEmpty())
                                                }.getOrNull()
                                                if (privObj == null || item.passkeyCredentialId.isNullOrBlank()) {
                                                    reply(JSONObject().put("fallbackToSystem", true))
                                                } else {
                                                    reply(
                                                        JSONObject()
                                                            .put("useQVault", true)
                                                            .put("credIdHex", item.passkeyCredentialId)
                                                            .put("privateKeyJwk", privObj)
                                                            .put("userHandleHex", item.passkeyUserHandle.orEmpty())
                                                            .put("backupEligible", item.passkeyBackupEligible),
                                                    )
                                                }
                                            }
                                            PasskeyPromptDecision.FallbackToSystem -> {
                                                reply(JSONObject().put("fallbackToSystem", true))
                                            }
                                            else -> {
                                                reply(JSONObject().put("denied", true))
                                            }
                                        }
                                    },
                                )
                            }
                        },
                        onPasskeyCreateRequest = { reqId, rpId, rpName, username, displayName, reply ->
                            if (state.activeSpace == SpaceType.GHOST || state.isTorActive) {
                                reply(JSONObject().put("fallbackToSystem", true))
                            } else {
                                pendingPasskeyPrompt = PasskeyPromptRequest(
                                    requestId = reqId,
                                    mode = "create",
                                    rpId = rpId,
                                    rpName = rpName,
                                    username = username,
                                    displayName = displayName,
                                    onResolve = { decision ->
                                        pendingPasskeyPrompt = null
                                        when (decision) {
                                            PasskeyPromptDecision.CreateInQVault -> {
                                                reply(JSONObject().put("useQVault", true))
                                            }
                                            PasskeyPromptDecision.FallbackToSystem -> {
                                                reply(JSONObject().put("fallbackToSystem", true))
                                            }
                                            else -> {
                                                reply(JSONObject().put("denied", true))
                                            }
                                        }
                                    },
                                )
                            }
                        },
                        onPasskeySaved = { rpId, rpName, username, displayName, credIdHex, userHandleHex, pubJwkJson, privJwkJson, backupEligible ->
                            viewModel.saveCreatedQVaultPasskey(
                                rpId = rpId,
                                rpName = rpName,
                                username = username,
                                displayName = displayName,
                                credentialIdHex = credIdHex,
                                userHandleHex = userHandleHex,
                                publicKeyJson = pubJwkJson,
                                privateKeyJson = privJwkJson,
                                backupEligible = backupEligible,
                            )
                        },
                        onPasskeySystemBlocked = { rpId, _ ->
                            viewModel.showToast("System passkey blocked on $rpId — Google Password Manager restricts 3rd-party browsers; use QVault Passkeys or password sign-in")
                        },
                        sitePermissions = state.sitePermissions,
                        onRequestAndroidPermissions = { perms, cb -> requestAndroidPermissions(perms, cb) },
                        onRequestSitePermission = { req -> pendingSitePermissions.add(req) },
                        onRememberSitePermissions = { host, keys, allowed ->
                            viewModel.setSitePermissionsForHost(host, keys, allowed)
                        },
                        onPwaManifestDetected = { id, info ->
                            viewModel.onPwaManifestDetected(id, info)
                        },
                        modifier = Modifier
                            .fillMaxSize()
                            .then(
                                if (!state.hideStatusBar && !isInternalComposePage) Modifier.qStatusBarsPadding()
                                else Modifier,
                            )
                            .imePadding(),
                    )
                }

                // Layer 2 (above hazeSource): New Tab Page OR Native WebErrorOverlay + Ghost Hop
                if (activeTab == null || activeTab.isNewTab) {
                    NewTabPage(
                        space = state.activeSpace,
                        torActive = state.isTorActive,
                        wallpaper = state.wallpaper,
                        pinnedSites = state.pinnedSites,
                        shieldEnabled = state.shieldEnabled,
                        totalBlockedCount = state.totalBlockedCount,
                        httpsOnly = state.shieldSettings.httpsOnly,
                        use24HourClock = state.use24HourClock,
                        addressBarPosition = state.addressBarPosition,
                        qSyncAccount = state.qSyncAccount,
                        qSyncProfile = state.qSyncProfile,
                        spaceCustomizations = state.spaceCustomizations,
                        customSpaces = state.customSpaces,
                        activeSpaceId = state.activeSpaceId,
                        onOpenUrl = { viewModel.navigateActiveTab(it) },
                        onOpenTabSwitcher = { viewModel.openTabSwitcher() },
                        onSwitchSpace = { viewModel.switchSpace(it) },
                        onSwitchSpaceId = { viewModel.switchSpaceById(it) },
                        onOpenQSyncAuth = { viewModel.openSheet(ActiveSheet.QSYNC_AUTH) },
                        onToggleClockFormat = { viewModel.setUse24HourClock(!state.use24HourClock) },
                        onToggleShield = { viewModel.setShieldEnabled(!state.shieldEnabled) },
                        onOpenShieldSettings = {
                            initialSettingsTab = SettingsTab.SHIELD
                            viewModel.openSheet(ActiveSheet.SETTINGS)
                        },
                        onOpenQuickMenu = { viewModel.openSheet(ActiveSheet.QUICK_MENU) },
                        onAddPinnedSite = { t, u -> viewModel.addPinnedSite(t, u) },
                        onUpdatePinnedSite = { id, t, u -> viewModel.updatePinnedSite(id, t, u) },
                        onRemovePinnedSite = { viewModel.removePinnedSite(it) },
                        onMovePinnedSite = { id, d -> viewModel.movePinnedSite(id, d) },
                    )
                } else if (isGhostGamePage && !state.isTabSwitcherOpen) {
                    GhostHopArcadePage(
                        onNavigateHome = { viewModel.navigateHome() },
                    )
                } else if (activePageError != null && !state.isTabSwitcherOpen) {
                    WebErrorOverlay(
                        error = activePageError,
                        wallpaper = state.wallpaper,
                        onRetry = { viewModel.retryActiveTabError() },
                        onSearchWeb = { query -> viewModel.navigateActiveTab(query) },
                        onNavigateHome = { viewModel.navigateHome() },
                    )
                }

                // Crisp dimmed scrim over live GeckoView (softer when GL Dual-Kawase glass is active)
                AnimatedVisibility(
                    visible = isOverlayOverWeb && !isInternalComposePage && activePageError == null,
                    enter = fadeIn(tween(180)),
                    exit = fadeOut(tween(140)),
                    modifier = Modifier.fillMaxSize(),
                ) {
                    Box(
                        modifier = Modifier
                            .fillMaxSize()
                            .background(
                                Color(0xFF06080E).copy(
                                    alpha = when {
                                        qColors.isAmoled -> 0.72f
                                        isLiveGlGlassActive -> 0.24f
                                        qColors.isLiquidGlass -> 0.42f
                                        else -> 0.60f
                                    },
                                ),
                            ),
                    )
                }

                // iOS-style Progressive Status Bar Blur when "Hide Status Bar" is OFF (isolated from root recomposition)
                ProgressiveStatusBarBlur(
                    visible = !isInPipMode && !state.hideStatusBar && !isInternalComposePage && !state.isTabSwitcherOpen && !state.isReaderOpen && !isWebFullScreen && statusTopDp > 0.dp,
                    statusTopDp = statusTopDp,
                    statusTopPx = statusTopPx,
                    scrollYState = activeWebScrollYState,
                    webBackdrop = null,
                    modifier = Modifier.align(Alignment.TopCenter),
                )

                // Flagship Desktop-Parity Find in Page Floating Bar
                AnimatedVisibility(
                    visible = state.isFindInPageOpen,
                    enter = slideInVertically(initialOffsetY = { -it }, animationSpec = QBrowseMotion.SheetEnterSpring) + fadeIn(),
                    exit = slideOutVertically(targetOffsetY = { -it }) + fadeOut(),
                    modifier = Modifier
                        .align(Alignment.TopCenter)
                        .qStatusBarsPadding()
                        .padding(top = if (isTopAddressBar) 62.dp else 10.dp, start = 14.dp, end = 14.dp),
                ) {
                    val findFocus = remember { FocusRequester() }
                    LaunchedEffect(state.isFindInPageOpen) {
                        if (state.isFindInPageOpen) {
                            runCatching { findFocus.requestFocus() }
                        }
                    }
                    val findStyle = TextStyle(
                        color = qColors.textPrimary,
                        fontSize = 13.5.sp,
                        lineHeight = 18.sp,
                        fontWeight = FontWeight.Medium,
                        platformStyle = PlatformTextStyle(includeFontPadding = false),
                    )
                    val hasQuery = state.findQuery.isNotBlank()
                    val hasMatches = state.findMatchCount > 0
                    WebBackdropGlassContainer(
                        shape = RoundedCornerShape(999.dp),
                        webBackdrop = null,
                        modifier = Modifier.fillMaxWidth().height(46.dp),
                    ) {
                        Row(
                            modifier = Modifier
                                .fillMaxSize()
                                .padding(horizontal = 10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                        Box(
                            modifier = Modifier
                                .size(26.dp)
                                .glassCard(shape = CircleShape, backgroundColor = Color.White.copy(alpha = 0.05f)),
                            contentAlignment = Alignment.Center,
                        ) {
                            Icon(QBrowseIcons.Search, contentDescription = null, tint = qColors.spaceAccent, modifier = Modifier.size(13.dp))
                        }
                        BasicTextField(
                            value = state.findQuery,
                            onValueChange = { viewModel.updateFindQuery(it) },
                            singleLine = true,
                            textStyle = findStyle,
                            cursorBrush = SolidColor(qColors.spaceAccent),
                            keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
                            keyboardActions = KeyboardActions(onSearch = { viewModel.findNext(true) }),
                            modifier = Modifier
                                .weight(1f)
                                .focusRequester(findFocus),
                            decorationBox = { inner ->
                                Box(contentAlignment = Alignment.CenterStart) {
                                    if (state.findQuery.isEmpty()) {
                                        Text(
                                            text = "Find in page…",
                                            style = findStyle.copy(color = qColors.textSecondary),
                                        )
                                    }
                                    inner()
                                }
                            },
                        )
                        if (hasQuery) {
                            Box(
                                modifier = Modifier
                                    .glassCard(
                                        shape = RoundedCornerShape(999.dp),
                                        backgroundColor = if (hasMatches) Color.White.copy(alpha = 0.08f) else qColors.dangerRed.copy(alpha = 0.14f),
                                        borderColor = if (hasMatches) qColors.uniformBorder else qColors.dangerRed.copy(alpha = 0.35f),
                                    )
                                    .padding(horizontal = 8.dp, vertical = 3.dp),
                            ) {
                                Text(
                                    text = if (hasMatches) "${state.findActiveOrdinal + 1} of ${state.findMatchCount}" else "0 of 0",
                                    color = if (hasMatches) qColors.textPrimary else qColors.dangerRed,
                                    fontSize = 10.5.sp,
                                    fontWeight = FontWeight.Bold,
                                )
                            }
                        }
                        Box(
                            modifier = Modifier
                                .size(width = 1.dp, height = 16.dp)
                                .background(Color.White.copy(alpha = 0.10f)),
                        )
                        IconButton(onClick = { viewModel.findNext(false) }, enabled = hasQuery && hasMatches, modifier = Modifier.size(28.dp)) {
                            Icon(Icons.Rounded.KeyboardArrowUp, contentDescription = "Previous", tint = if (hasQuery && hasMatches) qColors.textPrimary else qColors.textSecondary.copy(alpha = 0.35f), modifier = Modifier.size(18.dp))
                        }
                        IconButton(onClick = { viewModel.findNext(true) }, enabled = hasQuery && hasMatches, modifier = Modifier.size(28.dp)) {
                            Icon(Icons.Rounded.KeyboardArrowDown, contentDescription = "Next", tint = if (hasQuery && hasMatches) qColors.textPrimary else qColors.textSecondary.copy(alpha = 0.35f), modifier = Modifier.size(18.dp))
                        }
                        IconButton(onClick = { viewModel.closeFindInPage() }, modifier = Modifier.size(28.dp)) {
                            Icon(Icons.Rounded.Close, contentDescription = "Close", tint = qColors.textSecondary, modifier = Modifier.size(16.dp))
                        }
                        }
                    }
                }

                // 3-State Morphing Floating Pill (Bottom or Top — isolated from root recomposition)
                FloatingPillOverlay(
                    pillStateFlow = viewModel.pillState,
                    visible = !isInPipMode && !isPillHiddenByGesture && (isTopAddressBar || !isImeVisible) && !state.isTabSwitcherOpen && !state.isOmniboxOpen && !state.isReaderOpen && !isWebFullScreen && state.activeSheet == ActiveSheet.NONE,
                    isTopAddressBar = isTopAddressBar,
                    tab = activeTab,
                    activeSpace = state.activeSpace,
                    torActive = state.isTorActive,
                    shieldEnabled = isSiteShieldActive,
                    dockActions = state.dockActions,
                    spaceTabs = state.activeTabsInSpace,
                    swipeTabsEnabled = state.swipePillTabs,
                    addressBarPosition = state.addressBarPosition,
                    onPillStateChange = { viewModel.setPillState(it) },
                    onOpenOmnibox = { viewModel.openOmnibox() },
                    onOpenSiteInfo = { viewModel.openSheet(ActiveSheet.SITE_INFO) },
                    onGoHome = { viewModel.navigateHome() },
                    onRefreshOrStop = { viewModel.refreshOrStopActiveTab() },
                    onOpenQuickMenu = { viewModel.openSheet(ActiveSheet.QUICK_MENU) },
                    onOpenTorPanel = { viewModel.openSheet(ActiveSheet.TOR_PANEL) },
                    onOpenTabSwitcher = { viewModel.openTabSwitcher() },
                    onNewTab = { viewModel.newTab() },
                    onSwipeTab = { delta -> viewModel.swipeTabRelative(delta) },
                    onDockAction = { action ->
                        if (action == DockAction.SHARE) shareCurrentPage() else viewModel.onDockAction(action)
                    },
                    onPillMetricsChanged = { pillState, h ->
                        if (!isTopAddressBar) {
                            currentPillStateForToolbar = pillState
                            if (h > 0) {
                                measuredBottomPillPx = h
                                if (pillState == PillState.MINIMAL) {
                                    minimalBottomPillPx = h
                                }
                            }
                        }
                    },
                    modifier = Modifier.align(if (isTopAddressBar) Alignment.TopCenter else Alignment.BottomCenter),
                )

                // Dedicated Slim Bottom Nav Bar when Address Bar is at Top (isolated from root recomposition)
                TopModeBottomNavOverlay(
                    pillStateFlow = viewModel.pillState,
                    baseVisible = !isInPipMode && !isPillHiddenByGesture && !isImeVisible && isTopAddressBar && !state.isTabSwitcherOpen && !state.isOmniboxOpen && !state.isReaderOpen && !isWebFullScreen && state.activeSheet == ActiveSheet.NONE,
                    tab = activeTab,
                    tabCountInSpace = state.activeTabsInSpace.size,
                    onBack = { viewModel.onDockAction(DockAction.BACK) },
                    onForward = { viewModel.onDockAction(DockAction.FORWARD) },
                    onOpenTabs = { viewModel.openTabSwitcher() },
                    onNewTab = { viewModel.newTab() },
                    onOpenAi = { viewModel.onDockAction(DockAction.AI) },
                    onOpenQuickMenu = { viewModel.openSheet(ActiveSheet.QUICK_MENU) },
                    onNavVisibilityChanged = { showing, h ->
                        isTopNavShowing = showing
                        if (h > 0) measuredTopModeBottomNavPx = h
                    },
                    modifier = Modifier.align(Alignment.BottomCenter),
                )

                // Element Eraser HUD Pill (Desktop ElementEraserHUD parity + Liquid Glass Done)
                AnimatedVisibility(
                    visible = state.isElementEraserActive && !isNewTab && !state.isTabSwitcherOpen && !state.isOmniboxOpen,
                    enter = slideInVertically(initialOffsetY = { -it }, animationSpec = QBrowseMotion.SheetEnterSpring) + fadeIn(),
                    exit = slideOutVertically(targetOffsetY = { -it }) + fadeOut(),
                    modifier = Modifier
                        .align(Alignment.TopCenter)
                        .qStatusBarsPadding()
                        .padding(top = if (isTopAddressBar) 62.dp else 12.dp, start = 14.dp, end = 14.dp),
                ) {
                    val erasedCount = state.erasedSelectorsByHost[activeHost.lowercase()].orEmpty().size
                    WebBackdropGlassContainer(
                        shape = RoundedCornerShape(999.dp),
                        webBackdrop = null,
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                        Box(
                            modifier = Modifier
                                .size(24.dp)
                                .glassCard(shape = CircleShape, backgroundColor = Color.White.copy(alpha = 0.06f)),
                            contentAlignment = Alignment.Center,
                        ) {
                            Icon(Icons.Rounded.VisibilityOff, contentDescription = null, tint = qColors.spaceAccent, modifier = Modifier.size(13.dp))
                        }
                        Text(
                            text = if (erasedCount > 0) "Hide Items ($erasedCount)" else "Tap to hide",
                            color = qColors.textPrimary,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold,
                        )
                        if (erasedCount > 0) {
                            Text(
                                text = "Undo",
                                color = qColors.spaceAccent,
                                fontSize = 12.sp,
                                fontWeight = FontWeight.Bold,
                                modifier = Modifier.bounceClick { viewModel.undoLastErasedSelector(activeHost) },
                            )
                            Text(
                                text = "Show All",
                                color = qColors.dangerRed,
                                fontSize = 12.sp,
                                fontWeight = FontWeight.SemiBold,
                                modifier = Modifier.bounceClick { viewModel.clearErasedSelectors(activeHost) },
                            )
                        }
                        Row(
                            modifier = Modifier
                                .glassCard(
                                    shape = RoundedCornerShape(999.dp),
                                    backgroundColor = qColors.spaceAccent.copy(alpha = 0.20f),
                                    borderColor = qColors.spaceAccent.copy(alpha = 0.52f),
                                )
                                .bounceClick { viewModel.setElementEraserActive(false) }
                                .padding(horizontal = 11.dp, vertical = 5.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Icon(Icons.Rounded.Check, contentDescription = null, tint = qColors.spaceAccent, modifier = Modifier.size(13.dp))
                            Spacer(Modifier.width(4.dp))
                            Text("Done", color = qColors.spaceAccent, fontSize = 11.5.sp, fontWeight = FontWeight.Bold)
                        }
                        }
                    }
                }

                // Desktop-Parity Expanded Screenshot Bar (Snip Area | Visible | Full Page | Close)
                AnimatedVisibility(
                    visible = state.isScreenshotBarOpen && !isNewTab && !state.isTabSwitcherOpen && !state.isOmniboxOpen,
                    enter = slideInVertically(initialOffsetY = { -it }, animationSpec = QBrowseMotion.SheetEnterSpring) + fadeIn(),
                    exit = slideOutVertically(targetOffsetY = { -it }) + fadeOut(),
                    modifier = Modifier
                        .align(Alignment.TopCenter)
                        .qStatusBarsPadding()
                        .padding(top = if (isTopAddressBar) 62.dp else 12.dp, start = 12.dp, end = 12.dp),
                ) {
                    WebBackdropGlassContainer(
                        shape = RoundedCornerShape(999.dp),
                        webBackdrop = null,
                    ) {
                        Row(
                            modifier = Modifier
                                .horizontalScroll(rememberScrollState())
                                .padding(horizontal = 10.dp, vertical = 6.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                        Box(
                            modifier = Modifier
                                .size(26.dp)
                                .glassCard(shape = CircleShape, backgroundColor = qColors.spaceAccent.copy(alpha = 0.16f)),
                            contentAlignment = Alignment.Center,
                        ) {
                            Icon(QBrowseIcons.Camera, contentDescription = null, tint = qColors.spaceAccent, modifier = Modifier.size(13.dp))
                        }
                        Row(
                            modifier = Modifier
                                .glassCard(shape = RoundedCornerShape(999.dp), backgroundColor = qColors.surfaceCard)
                                .bounceClick { viewModel.setSnippingMode(true) }
                                .padding(horizontal = 10.dp, vertical = 6.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Icon(Icons.Rounded.Crop, contentDescription = null, tint = Color(0xFFFBBF24), modifier = Modifier.size(13.dp))
                            Spacer(Modifier.width(4.dp))
                            Text("Snip Area", color = qColors.textPrimary, fontSize = 11.5.sp, fontWeight = FontWeight.SemiBold)
                        }
                        Row(
                            modifier = Modifier
                                .glassCard(shape = RoundedCornerShape(999.dp), backgroundColor = qColors.surfaceCard)
                                .bounceClick { viewModel.captureActivePageScreenshot() }
                                .padding(horizontal = 10.dp, vertical = 6.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Icon(Icons.Rounded.Monitor, contentDescription = null, tint = Color(0xFF38BDF8), modifier = Modifier.size(13.dp))
                            Spacer(Modifier.width(4.dp))
                            Text("Visible", color = qColors.textPrimary, fontSize = 11.5.sp, fontWeight = FontWeight.SemiBold)
                        }
                        Row(
                            modifier = Modifier
                                .glassCard(shape = RoundedCornerShape(999.dp), backgroundColor = qColors.surfaceCard)
                                .bounceClick { viewModel.captureFullPageScreenshot() }
                                .padding(horizontal = 10.dp, vertical = 6.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Icon(Icons.Rounded.Article, contentDescription = null, tint = qColors.shieldGreen, modifier = Modifier.size(13.dp))
                            Spacer(Modifier.width(4.dp))
                            Text("Full Page", color = qColors.textPrimary, fontSize = 11.5.sp, fontWeight = FontWeight.SemiBold)
                        }
                        IconButton(onClick = { viewModel.closeScreenshotBar() }, modifier = Modifier.size(28.dp)) {
                            Icon(Icons.Rounded.Close, contentDescription = "Close", tint = qColors.textSecondary, modifier = Modifier.size(16.dp))
                        }
                        }
                    }
                }

                // Interactive Region Snipping Overlay
                if (state.isSnippingMode && !isNewTab) {
                    SnippingOverlay(
                        accentColor = qColors.spaceAccent,
                        onCaptureRegion = { l, t, r, b -> viewModel.captureRegionScreenshot(l, t, r, b) },
                        onCancel = { viewModel.setSnippingMode(false) },
                    )
                }

                // Floating Liquid Glass Translate Bar
                AnimatedVisibility(
                    visible = state.isTranslateBarOpen && !isNewTab && !state.isTabSwitcherOpen && !state.isOmniboxOpen,
                    enter = slideInVertically(initialOffsetY = { -it }, animationSpec = QBrowseMotion.SheetEnterSpring) + fadeIn(),
                    exit = slideOutVertically(targetOffsetY = { -it }) + fadeOut(),
                    modifier = Modifier
                        .align(Alignment.TopCenter)
                        .qStatusBarsPadding()
                        .padding(top = if (isTopAddressBar) 62.dp else 12.dp, start = 12.dp, end = 12.dp),
                ) {
                    val langs = listOf(
                        "en" to "EN",
                        "pl" to "PL",
                        "de" to "DE",
                        "es" to "ES",
                        "fr" to "FR",
                        "it" to "IT",
                        "ja" to "JA",
                        "ko" to "KO",
                        "uk" to "UK",
                    )
                    val isTranslatedTab = activeTab != null && state.translatedOriginalUrls.containsKey(activeTab.id)
                    WebBackdropGlassContainer(
                        shape = RoundedCornerShape(22.dp),
                        webBackdrop = null,
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = 12.dp, vertical = 10.dp),
                            verticalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                Icon(QBrowseIcons.Languages, contentDescription = null, tint = qColors.spaceAccent, modifier = Modifier.size(16.dp))
                                Text("Translate Page", color = qColors.textPrimary, fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold)
                            }
                            Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                                if (isTranslatedTab) {
                                    Box(
                                        modifier = Modifier
                                            .glassCard(shape = RoundedCornerShape(999.dp), backgroundColor = qColors.surfaceCard)
                                            .bounceClick { viewModel.restoreOriginalFromTranslate() }
                                            .padding(horizontal = 10.dp, vertical = 5.dp),
                                    ) {
                                        Text("Original", color = qColors.textPrimary, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
                                    }
                                }
                                Box(
                                    modifier = Modifier
                                        .glassCard(
                                            shape = RoundedCornerShape(999.dp),
                                            backgroundColor = qColors.spaceAccent.copy(alpha = 0.20f),
                                            borderColor = qColors.spaceAccent.copy(alpha = 0.52f),
                                        )
                                        .bounceClick { viewModel.translateActivePage(state.translateTargetLang) }
                                        .padding(horizontal = 11.dp, vertical = 5.dp),
                                ) {
                                    Text("Translate", color = qColors.spaceAccent, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                                }
                                IconButton(onClick = { viewModel.closeTranslateBar() }, modifier = Modifier.size(24.dp)) {
                                    Icon(Icons.Rounded.Close, contentDescription = "Close", tint = qColors.textSecondary, modifier = Modifier.size(15.dp))
                                }
                            }
                        }
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .horizontalScroll(rememberScrollState()),
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            langs.forEach { (code, label) ->
                                val selected = state.translateTargetLang.equals(code, ignoreCase = true)
                                Box(
                                    modifier = Modifier
                                        .glassCard(
                                            shape = RoundedCornerShape(999.dp),
                                            backgroundColor = if (selected) qColors.spaceAccent.copy(alpha = 0.20f) else qColors.surfaceCard,
                                            borderColor = if (selected) qColors.spaceAccent.copy(alpha = 0.52f) else qColors.uniformBorder,
                                        )
                                        .bounceClick { viewModel.setTranslateTargetLang(code) }
                                        .padding(horizontal = 10.dp, vertical = 5.dp),
                                ) {
                                    Text(
                                        text = label,
                                        color = if (selected) qColors.spaceAccent else qColors.textSecondary,
                                        fontSize = 11.sp,
                                        fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
                                    )
                                }
                            }
                        }
                        }
                    }
                }

                // Transient Status Toast Pill (real live webpage/wallpaper backdrop blur + spring slide-down)
                AnimatedVisibility(
                    visible = !state.statusBanner.isNullOrBlank() && !state.isFindInPageOpen,
                    enter = slideInVertically(initialOffsetY = { -it }, animationSpec = spring(dampingRatio = 0.78f, stiffness = Spring.StiffnessMedium)) + fadeIn(),
                    exit = slideOutVertically(targetOffsetY = { -it }) + fadeOut(),
                    modifier = Modifier
                        .align(Alignment.TopCenter)
                        .qStatusBarsPadding()
                        .padding(top = if (isTopAddressBar) 68.dp else 12.dp, start = 20.dp, end = 20.dp),
                ) {
                    val shotUri = state.lastScreenshotUri
                    WebBackdropGlassContainer(
                        shape = RoundedCornerShape(999.dp),
                        webBackdrop = null,
                        borderColor = qColors.spaceAccent.copy(alpha = 0.55f),
                    ) {
                        Row(
                            modifier = Modifier
                                .clickable {
                                    if (!shotUri.isNullOrBlank()) {
                                        runCatching {
                                            val shareIntent = Intent(Intent.ACTION_SEND).apply {
                                                type = "image/png"
                                                putExtra(Intent.EXTRA_STREAM, Uri.parse(shotUri))
                                                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                                            }
                                            context.startActivity(Intent.createChooser(shareIntent, "Share screenshot"))
                                        }
                                        viewModel.clearLastScreenshotUri()
                                    }
                                    viewModel.clearStatusBanner()
                                }
                                .padding(horizontal = 14.dp, vertical = 8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Text(text = state.statusBanner.orEmpty(), color = qColors.textPrimary, fontSize = 12.sp)
                            if (!shotUri.isNullOrBlank()) {
                                Text("Share", color = qColors.spaceAccent, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                            }
                        }
                    }
                }

                // Tab Switcher Screen (Silky Spring Scale + Zoom-Out Close)
                AnimatedVisibility(
                    visible = state.isTabSwitcherOpen,
                    enter = scaleIn(
                        initialScale = 0.92f,
                        animationSpec = spring(dampingRatio = 0.88f, stiffness = 420f),
                    ) + fadeIn(tween(220, easing = QBrowseMotion.EaseOutExpo)),
                    exit = scaleOut(
                        targetScale = 1.06f,
                        animationSpec = tween(230, easing = QBrowseMotion.EaseOutExpo),
                    ) + fadeOut(tween(200)),
                    modifier = Modifier.graphicsLayer {
                        val p = predictiveProgress.value
                        if (p > 0f && state.isTabSwitcherOpen) {
                            val s = 1f - p * 0.08f
                            scaleX = s
                            scaleY = s
                            alpha = 1f - p * 0.15f
                        }
                    },
                ) {
                    TabSwitcherScreen(
                        activeSpace = state.activeSpace,
                        activeSpaceId = state.activeSpaceId,
                        customSpaces = state.customSpaces,
                        torEnabledInGhost = state.torEnabledInGhost,
                        torState = state.torState,
                        initialShowDesktopTabs = openTabSwitcherDesktopTabs,
                        wallpaper = state.wallpaper,
                        layout = state.tabSwitcherLayout,
                        tabs = state.activeTabsInSpace,
                        activeTabId = activeTab?.id,
                        desktopTabs = activeRemoteTabs,
                        hasStaleDevices = hasStaleDevices,
                        qSyncAccount = state.qSyncAccount,
                        hasRecentlyClosed = state.recentlyClosedTabs.isNotEmpty(),
                        spaceCustomizations = state.spaceCustomizations,
                        tabFolders = state.foldersInActiveSpace,
                        onSwitchSpace = { viewModel.switchSpace(it) },
                        onSwitchSpaceId = { viewModel.switchSpaceById(it) },
                        onMoveTabToSpace = { id, space -> viewModel.moveTabToSpace(id, space) },
                        onMoveTabToSpaceId = { id, spaceId -> viewModel.moveTabToSpaceId(id, spaceId) },
                        onAddCustomSpace = { name, icon, hex -> viewModel.addCustomSpace(name, icon, hex) },
                        onCreateFolder = { name, hex -> viewModel.createTabFolder(name, hex) },
                        onToggleFolder = { viewModel.toggleTabFolder(it) },
                        onDeleteFolder = { viewModel.deleteTabFolder(it) },
                        onAssignTabToFolder = { id, fid -> viewModel.assignTabToFolder(id, fid) },
                        onTogglePinTab = { viewModel.togglePinTab(it) },
                        onHibernateTab = { viewModel.hibernateTab(it) },
                        onHibernateIdleTabs = { viewModel.hibernateIdleTabs() },
                        onToggleGhost = { viewModel.toggleGhostSpace() },
                        onToggleTorInGhost = { viewModel.toggleTorInGhost() },
                        onRequestNewTorIdentity = { viewModel.requestNewTorIdentity() },
                        onSetTorExitCountry = { viewModel.setTorExitCountry(it) },
                        onOpenTorPanel = {
                            viewModel.closeTabSwitcher()
                            viewModel.openSheet(ActiveSheet.TOR_PANEL)
                        },
                        onSetLayout = { viewModel.setTabSwitcherLayout(it) },
                        onSelectTab = { viewModel.selectTab(it) },
                        onCloseTab = { viewModel.closeTab(it) },
                        onReopenClosedTab = { viewModel.reopenLastClosedTab() },
                        onCloseAllTabs = { viewModel.closeAllTabsInActiveSpace() },
                        onNewTab = { viewModel.newTab() },
                        onOpenDesktopTab = { viewModel.openDesktopSyncedTab(it) },
                        onDismissDevice = { viewModel.dismissRemoteDevice(it) },
                        onClearInactiveDevices = { viewModel.clearInactiveRemoteDevices() },
                        onOpenQSyncAuth = {
                            viewModel.closeTabSwitcher()
                            viewModel.openSheet(ActiveSheet.QSYNC_AUTH)
                        },
                        onCloseSwitcher = { viewModel.closeTabSwitcher() },
                    )
                }

                // Reader Overlay
                AnimatedVisibility(
                    visible = state.isReaderOpen && state.readerContent != null,
                    enter = slideInVertically(initialOffsetY = { it / 6 }, animationSpec = spring(stiffness = Spring.StiffnessMediumLow)) + fadeIn(),
                    exit = slideOutVertically(targetOffsetY = { it / 6 }) + fadeOut(),
                ) {
                    state.readerContent?.let { content ->
                        ReaderOverlay(
                            content = content,
                            isSavingOffline = state.isSavingOfflineArticle,
                            onSaveOffline = { viewModel.saveCurrentReaderOffline() },
                            onSummarizeWithAi = {
                                viewModel.closeReader()
                                viewModel.onDockAction(DockAction.AI)
                            },
                            onClose = { viewModel.closeReader() },
                        )
                    }
                }

                // Omnibox Overlay
                AnimatedVisibility(
                    visible = state.isOmniboxOpen,
                    enter = slideInVertically(
                        initialOffsetY = { it / 8 },
                        animationSpec = QBrowseMotion.SheetEnterSpring,
                    ) + fadeIn(tween(QBrowseMotion.FastMs, easing = QBrowseMotion.EaseOutExpo)),
                    exit = slideOutVertically(
                        targetOffsetY = { it / 8 },
                        animationSpec = tween(170, easing = QBrowseMotion.EaseOutExpo),
                    ) + fadeOut(tween(150)),
                ) {
                    OmniboxOverlay(
                        initialQuery = activeTab?.url.orEmpty(),
                        searchEngine = state.searchEngine,
                        liveSuggestions = state.liveSuggestions,
                        openTabs = state.activeTabsInSpace,
                        bookmarks = bookmarksInSpace,
                        history = historyInSpace,
                        recentSearches = recentSearchesInSpace,
                        recentSearchesEnabled = state.recentSearchesEnabled,
                        clipboardLinkSuggestionsEnabled = state.clipboardLinkSuggestions,
                        addressBarPosition = state.addressBarPosition,
                        onQueryChanged = { viewModel.onOmniboxQueryChanged(it) },
                        onSelectTab = { viewModel.selectTab(it) },
                        onDeleteRecentSearch = { viewModel.deleteRecentSearch(it) },
                        onClearRecentSearches = { viewModel.clearRecentSearches(state.activeSpace) },
                        onOpenQrScanner = { viewModel.openQrScanner() },
                        onSubmit = { viewModel.navigateActiveTab(it) },
                        onDismiss = { viewModel.closeOmnibox() },
                    )
                }

                // Built-in Omnibox QR & Barcode Scanner Overlay
                AnimatedVisibility(
                    visible = state.isQrScannerOpen,
                    enter = fadeIn(tween(180)),
                    exit = fadeOut(tween(150)),
                ) {
                    QrScannerOverlay(
                        onNavigateOrSearch = { viewModel.openExternalUrlOrSearch(it) },
                        onCopiedNotice = { viewModel.showToast(it) },
                        onDismiss = { viewModel.closeQrScanner() },
                    )
                }

                val sheetModalHazeState = rememberHazeState()
                val activeModalHaze = if (state.activeSheet != ActiveSheet.NONE) sheetModalHazeState else null

                Box(modifier = Modifier.fillMaxSize().hazeSource(state = sheetModalHazeState)) {
                // Fixed full-screen dimmed backdrop scrim (fades independently of sheet slide)
                AnimatedVisibility(
                    visible = state.activeSheet != ActiveSheet.NONE,
                    enter = fadeIn(tween(150)),
                    exit = fadeOut(tween(120)),
                ) {
                    Box(
                        modifier = Modifier
                            .fillMaxSize()
                            .background(
                                if (isLiveGlGlassActive) Color.Transparent else Color.Black.copy(alpha = 0.26f),
                            )
                            .clickable(
                                interactionSource = remember { MutableInteractionSource() },
                                indication = null,
                                onClick = { viewModel.closeSheet() },
                            ),
                    )
                }

                // Spring-Animated Modal Sheets
                AnimatedContent(
                    targetState = state.activeSheet,
                    transitionSpec = {
                        when {
                            targetState == ActiveSheet.NONE -> {
                                fadeIn(tween(100)) togetherWith (
                                    slideOutVertically(
                                        targetOffsetY = { it },
                                        animationSpec = tween(210, easing = QBrowseMotion.EaseOutExpo),
                                    ) + fadeOut(tween(160))
                                )
                            }
                            initialState == ActiveSheet.NONE -> {
                                (
                                    slideInVertically(
                                        initialOffsetY = { it },
                                        animationSpec = QBrowseMotion.SheetEnterSpring,
                                    ) + fadeIn(tween(QBrowseMotion.FastMs, easing = QBrowseMotion.EaseOutExpo))
                                ) togetherWith fadeOut(tween(110))
                            }
                            else -> {
                                (
                                    slideInVertically(
                                        initialOffsetY = { it / 10 },
                                        animationSpec = QBrowseMotion.SheetEnterSpring,
                                    ) + fadeIn(tween(QBrowseMotion.FastMs, easing = QBrowseMotion.EaseOutExpo))
                                ) togetherWith fadeOut(tween(110))
                            }
                        }
                    },
                    label = "sheetTransition",
                ) { sheet ->
                    when (sheet) {
                        ActiveSheet.QUICK_MENU -> QuickMenuSheet(
                            shieldEnabled = state.shieldEnabled,
                            smartDarkEnabled = state.smartDarkEnabled,
                            isDesktopMode = activeTab?.isDesktopMode == true,
                            isGhostActive = state.activeSpace == com.qbrowse.android.model.SpaceType.GHOST,
                            isQSyncSignedIn = state.qSyncAccount.isSignedIn,
                            activeTabTitle = activeTab?.title ?: "New Tab",
                            activeTabUrl = activeTab?.url.orEmpty(),
                            blockedCount = activeTab?.blockedCount ?: 0,
                            pageZoomPercent = state.pageZoomPercent,
                            isBookmarked = isCurrentBookmarked,
                            pwaManifest = activeTab?.id?.let { state.pwaManifestByTabId[it] },
                            installedExtensions = installedAddons,
                            onOpenExtension = { addon ->
                                com.qbrowse.android.engine.GeckoEngine.openExtension(
                                    context = context,
                                    addon = addon,
                                    onOpenUrl = { url ->
                                        viewModel.closeSheet()
                                        viewModel.newTab(url = url)
                                    },
                                    onStatusMessage = { msg -> viewModel.showToast(msg) },
                                )
                            },
                            onInstallPwa = {
                                val tab = activeTab ?: return@QuickMenuSheet
                                pendingInstallPwaManifest = state.pwaManifestByTabId[tab.id]
                                    ?: viewModel.buildFallbackPwaManifest(tab)
                            },
                            onNewTab = { viewModel.newTab() },
                            onToggleShield = { viewModel.setShieldEnabled(!state.shieldEnabled) },
                            onToggleSmartDark = { viewModel.setSmartDarkEnabled(!state.smartDarkEnabled) },
                            onOpenReader = { viewModel.onDockAction(DockAction.READER) },
                            onOpenFindInPage = { viewModel.openFindInPage() },
                            onToggleDesktopUa = { viewModel.toggleDesktopUserAgent() },
                            onToggleGhost = {
                                viewModel.toggleGhostSpace()
                                viewModel.closeSheet()
                            },
                            onToggleBookmark = { viewModel.toggleBookmarkForCurrentTab() },
                            onSaveOffline = { viewModel.saveActivePageOffline() },
                            onChangeZoom = { viewModel.setPageZoomPercent(it) },
                            onCopiedNotice = { viewModel.showToast(it) },
                            onToggleElementEraser = { viewModel.toggleElementEraser() },
                            onCaptureScreenshot = { viewModel.openScreenshotBar() },
                            onTranslatePage = { viewModel.openTranslateBar() },
                            onSendToDevice = { viewModel.sendCurrentTabToDevices() },
                            onOpenShieldHub = {
                                if (activeTab != null && !activeTab.isNewTab) {
                                    viewModel.openSheet(ActiveSheet.SITE_INFO)
                                } else {
                                    initialSettingsTab = SettingsTab.SHIELD
                                    viewModel.openSheet(ActiveSheet.SETTINGS)
                                }
                            },
                            onOpenSmartDarkHub = {
                                initialSettingsTab = SettingsTab.SMART_DARK
                                viewModel.openSheet(ActiveSheet.SETTINGS)
                            },
                            onOpenSheet = {
                                if (it == ActiveSheet.SETTINGS) initialSettingsTab = SettingsTab.GENERAL
                                viewModel.openSheet(it)
                            },
                            onShare = { shareCurrentPage() },
                            onEnterPip = onEnterPip,
                            onDismiss = { viewModel.closeSheet() },
                        )
                        ActiveSheet.DOWNLOADS -> DownloadsSheet(
                            selectedTab = state.downloadsTab,
                            downloads = state.downloads,
                            torrents = state.torrents,
                            torrentError = state.torrentError,
                            isTorActive = state.isTorActive,
                            wifiOnlyTorrents = state.wifiOnlyTorrents,
                            stopSeedingOnComplete = state.stopSeedingOnComplete,
                            torrentSearchEngine = state.torrentSearchEngine,
                            onSelectTab = { viewModel.selectDownloadsTab(it) },
                            onSearchTorrent = { q ->
                                viewModel.closeSheet()
                                viewModel.navigateActiveTab("!t $q")
                            },
                            onAddMagnet = { viewModel.addMagnetTorrent(it) },
                            onPickTorrentFile = {
                                torrentFilePickerLauncher.launch(arrayOf("application/x-bittorrent", "application/octet-stream", "*/*"))
                            },
                            onInspectTorrent = { inspectingTorrentId = it.id },
                            onPauseTorrent = { viewModel.pauseTorrent(it) },
                            onResumeTorrent = { viewModel.resumeTorrent(it) },
                            onDeleteTorrent = { deletingTorrent = it },
                            onOpenDownloadedFile = { item -> openDownloadedFile(item.id, item.fileName) },
                            onCancelDownload = { viewModel.cancelStandardDownload(it) },
                            onRetryDownload = { viewModel.retryStandardDownload(it) },
                            onDeleteDownload = { viewModel.deleteStandardDownload(it) },
                            onDismiss = { viewModel.closeSheet() },
                        )
                        ActiveSheet.SETTINGS -> SettingsSheet(
                            qSyncAccount = state.qSyncAccount,
                            qSyncProfile = state.qSyncProfile,
                            installedPwas = state.installedPwas,
                            updateChannel = state.updateChannel,
                            appUpdateState = state.appUpdateState,
                            onSetUpdateChannel = { viewModel.setUpdateChannel(it) },
                            onCheckForUpdate = { viewModel.openAppUpdateModal() },
                            isDefaultBrowser = isDefaultBrowser,
                            onRequestDefaultBrowser = { requestDefaultBrowser() },
                            onLaunchPwa = { viewModel.launchInstalledPwa(it) },
                            onRemovePwa = { viewModel.removeInstalledPwa(it) },
                            searchEngine = state.searchEngine,
                            torrentSearchEngine = state.torrentSearchEngine,
                            tabSwitcherLayout = state.tabSwitcherLayout,
                            preset = state.preset,
                            surfaceMode = state.surfaceMode,
                            wallpaper = state.wallpaper,
                            userAccentHex = state.userAccentHex,
                            textHighlightHex = state.textHighlightHex,
                            glassBlurDp = state.glassBlurDp,
                            glassTintOpacity = state.glassTintOpacity,
                            collapsePillOnScroll = state.collapsePillOnScroll,
                            defaultDesktopMode = state.defaultDesktopMode,
                            use24HourClock = state.use24HourClock,
                            restoreTabsOnStartup = state.restoreTabsOnStartup,
                            swipePillTabs = state.swipePillTabs,
                            clipboardLinkSuggestions = state.clipboardLinkSuggestions,
                            hideStatusBar = state.hideStatusBar,
                            addressBarPosition = state.addressBarPosition,
                            appIconStyle = state.appIconStyle,
                            recentSearchesEnabled = state.recentSearchesEnabled,
                            initialTab = initialSettingsTab,
                            dockActions = state.dockActions,
                            shieldSettings = state.shieldSettings,
                            pausedShieldDomains = state.pausedShieldDomains,
                            smartDarkSettings = state.smartDarkSettings,
                            wifiOnlyTorrents = state.wifiOnlyTorrents,
                            stopSeedingOnComplete = state.stopSeedingOnComplete,
                            hapticsEnabled = state.hapticsEnabled,
                            localAiTier = state.localAiTier,
                            onOpenQSyncAuth = { viewModel.openSheet(ActiveSheet.QSYNC_AUTH) },
                            onSetSearchEngine = { viewModel.setSearchEngine(it) },
                            onSetTorrentSearchEngine = { viewModel.setTorrentSearchEngine(it) },
                            onSetTabLayout = { viewModel.setTabSwitcherLayout(it) },
                            onApplyPreset = { viewModel.applyPreset(it) },
                            onSetSurfaceMode = { viewModel.setSurfaceMode(it) },
                            onSetUserAccentHex = { viewModel.setUserAccentHex(it) },
                            onSetTextHighlightHex = { viewModel.setTextHighlightHex(it) },
                            onSetGlassBlurDp = { viewModel.setGlassBlurDp(it) },
                            onSetGlassTintOpacity = { viewModel.setGlassTintOpacity(it) },
                            onSetCollapsePillOnScroll = { viewModel.setCollapsePillOnScroll(it) },
                            onSetDefaultDesktopMode = { viewModel.setDefaultDesktopMode(it) },
                            onSetUse24HourClock = { viewModel.setUse24HourClock(it) },
                            onSetRestoreTabsOnStartup = { viewModel.setRestoreTabsOnStartup(it) },
                            onSetSwipePillTabs = { viewModel.setSwipePillTabs(it) },
                            onSetClipboardLinkSuggestions = { viewModel.setClipboardLinkSuggestions(it) },
                            onSetHideStatusBar = { viewModel.setHideStatusBar(it) },
                            onSetAddressBarPosition = { viewModel.setAddressBarPosition(it) },
                            onSetAppIconStyle = { viewModel.setAppIconStyle(it) },
                            onSetRecentSearchesEnabled = { viewModel.setRecentSearchesEnabled(it) },
                            onClearRecentSearches = { viewModel.clearRecentSearches() },
                            onSetWallpaperPreset = { viewModel.setWallpaperPreset(it) },
                            onSetCustomWallpaperUrl = { viewModel.setCustomWallpaperUrl(it) },
                            onPickLocalWallpaper = { wallpaperPickerLauncher.launch(arrayOf("image/*", "video/*")) },
                            onSetWallpaperDimming = { viewModel.setWallpaperDimming(it) },
                            onSetWallpaperBlur = { en, rad -> viewModel.setWallpaperBlur(en, rad) },
                            onUpdateShieldSettings = { viewModel.updateShieldSettings(it) },
                            onSetShieldLevel = { viewModel.setShieldLevel(it) },
                            onAddPausedShieldDomain = { viewModel.addPausedShieldDomain(it) },
                            onRemovePausedShieldDomain = { viewModel.removePausedShieldDomain(it) },
                            onAddCustomBlockedDomain = { viewModel.addCustomBlockedDomain(it) },
                            onRemoveCustomBlockedDomain = { viewModel.removeCustomBlockedDomain(it) },
                            onUpdateSmartDarkSettings = { viewModel.updateSmartDarkSettings(it) },
                            onAddSmartDarkExclusion = { viewModel.addSmartDarkExclusion(it) },
                            onRemoveSmartDarkExclusion = { viewModel.removeSmartDarkExclusion(it) },
                            onToggleDockAction = { viewModel.toggleDockAction(it) },
                            onMoveDockAction = { a, d -> viewModel.moveDockAction(a, d) },
                            onReorderDockAction = { from, to -> viewModel.reorderDockAction(from, to) },
                            onSetWifiOnlyTorrents = { viewModel.setWifiOnlyTorrents(it) },
                            onSetStopSeeding = { viewModel.setStopSeedingOnComplete(it) },
                            onSetHapticsEnabled = { viewModel.setHapticsEnabled(it) },
                            onClearCache = { viewModel.clearWebCache() },
                            onClearCookies = { viewModel.clearCookies() },
                            onClearAllData = { viewModel.clearAllBrowsingData() },
                            onSetLocalAiTier = { viewModel.setLocalAiTier(it) },
                            spaceCustomizations = state.spaceCustomizations,
                            onUpdateSpaceCustomization = { sp, custom -> viewModel.updateSpaceCustomization(sp, custom) },
                            onResetSpaceCustomization = { viewModel.resetSpaceCustomization(it) },
                            customSpaces = state.customSpaces,
                            onAddCustomSpace = { name, icon, hex -> viewModel.addCustomSpace(name, icon, hex) },
                            onUpdateCustomSpace = { id, name, icon, hex -> viewModel.updateCustomSpace(id, name, icon, hex) },
                            onRemoveCustomSpace = { viewModel.removeCustomSpace(it) },
                            onReorderCustomSpace = { id, delta -> viewModel.reorderCustomSpace(id, delta) },
                            appLanguage = state.appLanguage,
                            onSetAppLanguage = { viewModel.setAppLanguage(it) },
                            onOpenPresetStudio = { viewModel.openSheet(ActiveSheet.PRESET_STUDIO) },
                            onDismiss = { viewModel.closeSheet() },
                        )
                        ActiveSheet.LOCAL_AI -> LocalAiSheet(
                            tier = state.localAiTier,
                            pageTitle = activeTab?.title ?: "New Tab",
                            isGenerating = state.isAiGenerating,
                            responseText = state.aiResponseText,
                            engineStatusLabel = state.aiEngineStatusLabel,
                            geminiNanoAvailability = state.geminiNanoAvailability,
                            gemmaModelLoaded = state.gemmaModelLoaded,
                            isDownloadingModel = state.isAiDownloading,
                            downloadProgress = state.aiDownloadProgress,
                            downloadDetail = state.aiDownloadDetail,
                            onSelectTier = { viewModel.setLocalAiTier(it) },
                            onDownloadModel = { viewModel.downloadLocalAiModel() },
                            onImportModel = { gemmaPickerLauncher.launch(arrayOf("*/*")) },
                            onCancelDownload = { viewModel.cancelLocalAiDownload() },
                            onDeleteModel = { viewModel.deleteLocalAiModel() },
                            onClearResponse = { viewModel.clearAiResponse() },
                            onAskAi = { viewModel.askLocalAi(it) },
                            onDismiss = { viewModel.closeSheet() },
                        )
                        ActiveSheet.QVAULT -> QVaultSheet(
                            unlocked = state.vaultUnlocked,
                            items = state.vaultItems,
                            canAutofillPage = activeTab != null && !activeTab.isNewTab,
                            currentTabUrl = activeTab?.url,
                            bioUnlockEnabled = state.vaultBiometricEnabled,
                            hasPinSet = state.vaultHasPin,
                            hasMasterPassphrase = state.qSyncAccount.hasPassphrase,
                            autoLockMinutes = state.vaultAutoLockMinutes,
                            onSetBioUnlockEnabled = { viewModel.setVaultBiometricEnabled(it) },
                            onSetAutoLockMinutes = { viewModel.setVaultAutoLockMinutes(it) },
                            onSetVaultPin = { viewModel.setVaultPin(it) },
                            onVerifyPasscode = { viewModel.verifyVaultPasscode(it) },
                            onUnlock = { viewModel.unlockVault() },
                            onLock = { viewModel.lockVault() },
                            onAddCredential = { t, d, u, p, totp, type, cNum, cExp, cCvv, cBrand ->
                                viewModel.addLocalVaultCredential(t, d, u, p, totp, type, cNum, cExp, cCvv, cBrand)
                            },
                            onDeleteCredential = { viewModel.deleteVaultCredential(it) },
                            onAutofillCredential = { u, p -> viewModel.autofillInActiveTab(u, p) },
                            onCopiedNotice = { viewModel.showToast(it) },
                            onDismiss = { viewModel.closeSheet() },
                        )
                        ActiveSheet.QSYNC_AUTH -> QSyncAuthSheet(
                            account = state.qSyncAccount,
                            syncPrefs = state.qSyncPrefs,
                            profile = state.qSyncProfile,
                            currentDeviceName = state.qSyncDeviceName,
                            syncedDevices = state.syncedDevices,
                            onSetCurrentDeviceName = { viewModel.setLocalDeviceName(it) },
                            onRenameRemoteDevice = { id, name -> viewModel.renameRemoteDevice(id, name) },
                            onRemoveRemoteDevice = { viewModel.removeRemoteDevice(it) },
                            onSendCurrentTabToDevice = { viewModel.sendCurrentTabToDevices(it) },
                            onUpdateSyncPrefs = { viewModel.updateQSyncPrefs(it) },
                            onSaveProfile = { viewModel.saveAndPushQSyncProfile(it) },
                            onPickAvatarImage = { avatarPickerLauncher.launch(arrayOf("image/*")) },
                            onPushPinnedSites = { viewModel.pushPinnedSitesToQSync() },
                            onSignIn = { e, p, pass, signUp -> viewModel.signInQSync(e, p, pass, signUp) },
                            onSyncNow = { viewModel.syncQSyncNow(silent = false) },
                            onSignOut = { viewModel.signOutQSync() },
                            onOpenDesktopTabs = {
                                openTabSwitcherDesktopTabs = true
                                viewModel.closeSheet()
                                viewModel.openTabSwitcher()
                            },
                            onOpenPinnedApps = {
                                viewModel.closeSheet()
                                viewModel.navigateHome()
                            },
                            onOpenQVault = { viewModel.openSheet(ActiveSheet.QVAULT) },
                            onOpenHistory = { viewModel.openSheet(ActiveSheet.HISTORY) },
                            onTogglePushNotifications = { enabled ->
                                viewModel.updateQSyncPrefs { it.copy(pushNotificationsEnabled = enabled) }
                                if (enabled) {
                                    val status = com.qbrowse.android.data.QSyncNotificationWorker.getNotificationStatus(context)
                                    notificationStatus = status
                                    val activity = context as? Activity
                                    val canAskRuntime = status == com.qbrowse.android.data.QSyncNotificationWorker.NotificationStatus.MISSING_RUNTIME_PERMISSION &&
                                        Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
                                        (!askedNotifPermThisSession || (activity != null && ActivityCompat.shouldShowRequestPermissionRationale(activity, Manifest.permission.POST_NOTIFICATIONS)))
                                    if (canAskRuntime) {
                                        askedNotifPermThisSession = true
                                        notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
                                    } else if (status != com.qbrowse.android.data.QSyncNotificationWorker.NotificationStatus.READY) {
                                        com.qbrowse.android.data.QSyncNotificationWorker.openNotificationSettings(context)
                                    }
                                }
                            },
                            hasNotificationPermission = hasNotificationPermission,
                            notificationBlockMessage = notificationBlockMessage,
                            onRequestNotificationPermission = {
                                val status = com.qbrowse.android.data.QSyncNotificationWorker.getNotificationStatus(context)
                                notificationStatus = status
                                val activity = context as? Activity
                                val canAskRuntime = status == com.qbrowse.android.data.QSyncNotificationWorker.NotificationStatus.MISSING_RUNTIME_PERMISSION &&
                                    Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
                                    (!askedNotifPermThisSession || (activity != null && ActivityCompat.shouldShowRequestPermissionRationale(activity, Manifest.permission.POST_NOTIFICATIONS)))
                                if (canAskRuntime) {
                                    askedNotifPermThisSession = true
                                    notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
                                } else {
                                    com.qbrowse.android.data.QSyncNotificationWorker.openNotificationSettings(context)
                                }
                            },
                            onSendTestNotification = { viewModel.sendTestPushNotification() },
                            onDismiss = { viewModel.closeSheet() },
                        )
                        ActiveSheet.HISTORY -> HistorySheet(
                            history = historyInSpace,
                            onOpenUrl = { viewModel.navigateActiveTab(it) },
                            onDeleteEntry = { viewModel.deleteHistoryEntry(it) },
                            onClearAll = { viewModel.clearHistory() },
                            onDismiss = { viewModel.closeSheet() },
                        )
                        ActiveSheet.BOOKMARKS -> BookmarksSheet(
                            bookmarks = bookmarksInSpace,
                            canBookmarkCurrent = activeTab != null && !activeTab.isNewTab,
                            isCurrentBookmarked = isCurrentBookmarked,
                            onToggleCurrentBookmark = { viewModel.toggleBookmarkForCurrentTab() },
                            onOpenUrl = { viewModel.navigateActiveTab(it) },
                            onDeleteBookmark = { viewModel.deleteBookmark(it) },
                            onDismiss = { viewModel.closeSheet() },
                        )
                        ActiveSheet.SITE_INFO -> SiteInfoSheet(
                            tab = activeTab,
                            shieldEnabled = state.shieldEnabled,
                            pausedDomains = state.pausedShieldDomains,
                            tempPausedShieldDomains = state.tempPausedShieldDomains,
                            smartDarkSettings = state.smartDarkSettings,
                            tlsInfo = state.activeTlsInfo,
                            pageZoomPercent = state.pageZoomPercent,
                            isBookmarked = isCurrentBookmarked,
                            isTorActive = state.isTorActive,
                            torState = state.torState,
                            pwaManifest = activeTab?.id?.let { state.pwaManifestByTabId[it] },
                            onInstallPwa = {
                                val tab = activeTab ?: return@SiteInfoSheet
                                pendingInstallPwaManifest = state.pwaManifestByTabId[tab.id]
                                    ?: viewModel.buildFallbackPwaManifest(tab)
                            },
                            onTogglePauseSite = { host -> viewModel.togglePauseShieldForHost(host) },
                            onPauseSiteTemporarily = { host, mins -> viewModel.pauseShieldTemporarily(host, mins) },
                            onResumeShieldForSite = { host -> viewModel.resumeShieldForHost(host) },
                            onRequestNewTorIdentity = { viewModel.requestNewTorIdentity() },
                            onToggleSmartDarkExclusion = { host -> viewModel.toggleSmartDarkExclusion(host) },
                            onSetSmartDarkSiteMode = { host, mode -> viewModel.setSmartDarkSiteMode(host, mode) },
                            onSetPageZoom = { viewModel.setPageZoomPercent(it) },
                            onCopyUrl = { url ->
                                val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as? android.content.ClipboardManager
                                cm?.setPrimaryClip(android.content.ClipData.newPlainText("URL", url))
                                viewModel.showToast("URL copied")
                            },
                            onShareUrl = { url -> shareUrl(url, activeTab?.title ?: "QBrowse") },
                            onSendToDevice = { viewModel.sendCurrentTabToDevices() },
                            onToggleBookmark = { viewModel.toggleBookmarkForCurrentTab() },
                            onOpenFindInPage = { viewModel.openFindInPage() },
                            onClearSiteCookies = { viewModel.clearCookies() },
                            onOpenCookiesManager = { viewModel.openSheet(ActiveSheet.SITE_DATA) },
                            onBurnSite = { host -> viewModel.burnSite(host) },
                            sitePermissions = state.sitePermissions[activeHost.lowercase()].orEmpty(),
                            onToggleSitePermission = { host, key, allowed -> viewModel.setSitePermission(host, key, allowed) },
                            onClearSitePermissions = { host -> viewModel.clearSitePermissions(host) },
                            onDismiss = { viewModel.closeSheet() },
                        )
                        ActiveSheet.NOTES -> NotesSheet(
                            activeHost = activeHost,
                            activeUrl = activeTab?.url.orEmpty(),
                            siteNote = state.siteNotes[activeHost.lowercase()].orEmpty(),
                            globalScratchpad = state.globalScratchpad,
                            onUpdateSiteNote = { viewModel.updateSiteNote(activeHost, it) },
                            onUpdateGlobalScratchpad = { viewModel.updateGlobalScratchpad(it) },
                            onCopiedNotice = { viewModel.showToast(it) },
                            onDismiss = { viewModel.closeSheet() },
                        )
                        ActiveSheet.TOR_PANEL -> TorControlSheet(
                            torEnabled = state.torEnabledInGhost,
                            torState = state.torState,
                            onToggleTor = { viewModel.toggleTorInGhost() },
                            onRequestNewIdentity = { viewModel.requestNewTorIdentity() },
                            onSetExitCountry = { viewModel.setTorExitCountry(it) },
                            onDismiss = { viewModel.closeSheet() },
                        )
                        ActiveSheet.EXTENSIONS -> ExtensionsSheet(
                            onOpenUrl = { url ->
                                viewModel.closeSheet()
                                viewModel.newTab(url = url)
                            },
                            onToast = { viewModel.showToast(it) },
                            onDismiss = { viewModel.closeSheet() },
                        )
                        ActiveSheet.PRESET_STUDIO -> PresetStudioSheet(
                            surfaceMode = state.surfaceMode,
                            userAccentHex = state.userAccentHex,
                            glassBlurDp = state.glassBlurDp,
                            glassTintOpacity = state.glassTintOpacity,
                            addressBarPosition = state.addressBarPosition,
                            tabSwitcherLayout = state.tabSwitcherLayout,
                            onSetSurfaceMode = { viewModel.setSurfaceMode(it) },
                            onSetUserAccentHex = { viewModel.setUserAccentHex(it) },
                            onSetGlassBlurDp = { viewModel.setGlassBlurDp(it) },
                            onSetGlassTintOpacity = { viewModel.setGlassTintOpacity(it) },
                            onSetAddressBarPosition = { viewModel.setAddressBarPosition(it) },
                            onSetTabLayout = { viewModel.setTabSwitcherLayout(it) },
                            onSelectWallpaperPreset = { viewModel.setWallpaperPreset(it) },
                            onToast = { viewModel.showToast(it) },
                            onDismiss = { viewModel.closeSheet() },
                        )
                        ActiveSheet.SITE_DATA -> CookiesSheet(
                            host = activeHost,
                            siteData = state.activeSiteData,
                            onRefreshInspect = { viewModel.inspectActiveSiteData() },
                            onClearCookiesAndStorage = { viewModel.clearCookiesForHost(it) },
                            onBurnSite = { viewModel.burnSite(it) },
                            onDismiss = { viewModel.closeSheet() },
                        )
                        ActiveSheet.READING_LIST -> ReadingListSheet(
                            articles = state.offlineArticles,
                            canSaveActivePage = activeTab != null && !activeTab.isNewTab,
                            isSaving = state.isSavingOfflineArticle,
                            onSaveActivePage = { viewModel.saveActivePageOffline() },
                            onOpenOfflineArticle = { viewModel.openOfflineArticle(it) },
                            onOpenLiveUrl = { url -> viewModel.navigateActiveTab(url) },
                            onDeleteArticle = { viewModel.deleteOfflineArticle(it) },
                            onDismiss = { viewModel.closeSheet() },
                        )
                        ActiveSheet.NONE -> Unit
                    }
                }
                }

                // GeckoView Web Prompts (<select>, alert, confirm, prompt, date/time, HTTP Basic Auth)
                activeWebPrompt?.let { prompt ->
                    val qColors = LocalQBrowseColors.current
            val strings = com.qbrowse.android.i18n.LocalQStrings.current
                    when (prompt) {
                        is com.qbrowse.android.model.WebPromptRequest.Alert -> {
                            com.qbrowse.android.ui.sheets.GlassModalDialog(
                                title = prompt.title,
                                confirmLabel = "OK",
                                dismissLabel = "Close",
                                onDismiss = {
                                    activeWebPrompt = null
                                    prompt.onDismiss()
                                },
                                onConfirm = {
                                    activeWebPrompt = null
                                    prompt.onDismiss()
                                },
                            ) {
                                Text(prompt.message, color = qColors.textSecondary, fontSize = 13.sp, lineHeight = 18.sp)
                            }
                        }
                        is com.qbrowse.android.model.WebPromptRequest.Confirm -> {
                            com.qbrowse.android.ui.sheets.GlassModalDialog(
                                title = prompt.title,
                                confirmLabel = prompt.positiveLabel,
                                dismissLabel = prompt.negativeLabel,
                                onDismiss = {
                                    activeWebPrompt = null
                                    prompt.onResult(false)
                                },
                                onConfirm = {
                                    activeWebPrompt = null
                                    prompt.onResult(true)
                                },
                            ) {
                                Text(prompt.message, color = qColors.textSecondary, fontSize = 13.sp, lineHeight = 18.sp)
                            }
                        }
                        is com.qbrowse.android.model.WebPromptRequest.TextInput -> {
                            var input by remember(prompt) { mutableStateOf(prompt.defaultValue) }
                            com.qbrowse.android.ui.sheets.GlassModalDialog(
                                title = prompt.title,
                                confirmLabel = "OK",
                                onDismiss = {
                                    activeWebPrompt = null
                                    prompt.onResult(null)
                                },
                                onConfirm = {
                                    activeWebPrompt = null
                                    prompt.onResult(input)
                                },
                            ) {
                                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                    if (prompt.message.isNotBlank()) {
                                        Text(prompt.message, color = qColors.textSecondary, fontSize = 13.sp, lineHeight = 18.sp)
                                    }
                                    BasicTextField(
                                        value = input,
                                        onValueChange = { input = it },
                                        singleLine = true,
                                        textStyle = androidx.compose.ui.text.TextStyle(color = qColors.textPrimary, fontSize = 13.5.sp),
                                        cursorBrush = androidx.compose.ui.graphics.SolidColor(qColors.spaceAccent),
                                        keyboardOptions = KeyboardOptions(imeAction = ImeAction.Done),
                                        keyboardActions = KeyboardActions(onDone = {
                                            activeWebPrompt = null
                                            prompt.onResult(input)
                                        }),
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .glassCard(shape = RoundedCornerShape(12.dp), backgroundColor = qColors.surfaceCard)
                                            .padding(horizontal = 12.dp, vertical = 10.dp),
                                    )
                                }
                            }
                        }
                        is com.qbrowse.android.model.WebPromptRequest.DateTime -> {
                            var input by remember(prompt) { mutableStateOf(prompt.defaultValue) }
                            com.qbrowse.android.ui.sheets.GlassModalDialog(
                                title = prompt.title,
                                confirmLabel = "Set",
                                onDismiss = {
                                    activeWebPrompt = null
                                    prompt.onResult(null)
                                },
                                onConfirm = {
                                    activeWebPrompt = null
                                    prompt.onResult(input)
                                },
                            ) {
                                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                    Text("Format: ${prompt.typeHint}", color = qColors.textSecondary, fontSize = 11.5.sp)
                                    BasicTextField(
                                        value = input,
                                        onValueChange = { input = it },
                                        singleLine = true,
                                        textStyle = androidx.compose.ui.text.TextStyle(color = qColors.textPrimary, fontSize = 14.sp),
                                        cursorBrush = androidx.compose.ui.graphics.SolidColor(qColors.spaceAccent),
                                        keyboardOptions = KeyboardOptions(imeAction = ImeAction.Done),
                                        keyboardActions = KeyboardActions(onDone = {
                                            activeWebPrompt = null
                                            prompt.onResult(input)
                                        }),
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .glassCard(shape = RoundedCornerShape(12.dp), backgroundColor = qColors.surfaceCard)
                                            .padding(horizontal = 12.dp, vertical = 10.dp),
                                    )
                                }
                            }
                        }
                        is com.qbrowse.android.model.WebPromptRequest.Auth -> {
                            var user by remember(prompt) { mutableStateOf(prompt.defaultUsername) }
                            var pass by remember(prompt) { mutableStateOf("") }
                            com.qbrowse.android.ui.sheets.GlassModalDialog(
                                title = prompt.title,
                                confirmLabel = "Sign In",
                                onDismiss = {
                                    activeWebPrompt = null
                                    prompt.onResult(null, null)
                                },
                                onConfirm = {
                                    activeWebPrompt = null
                                    prompt.onResult(user, pass)
                                },
                            ) {
                                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                    if (prompt.message.isNotBlank()) {
                                        Text(prompt.message, color = qColors.textSecondary, fontSize = 12.5.sp)
                                    }
                                    if (!prompt.onlyPassword) {
                                        BasicTextField(
                                            value = user,
                                            onValueChange = { user = it },
                                            singleLine = true,
                                            textStyle = androidx.compose.ui.text.TextStyle(color = qColors.textPrimary, fontSize = 13.5.sp),
                                            cursorBrush = androidx.compose.ui.graphics.SolidColor(qColors.spaceAccent),
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .glassCard(shape = RoundedCornerShape(12.dp), backgroundColor = qColors.surfaceCard)
                                                .padding(horizontal = 12.dp, vertical = 10.dp),
                                            decorationBox = { inner ->
                                                if (user.isEmpty()) Text("Username", color = qColors.textSecondary, fontSize = 13.sp)
                                                inner()
                                            },
                                        )
                                    }
                                    BasicTextField(
                                        value = pass,
                                        onValueChange = { pass = it },
                                        singleLine = true,
                                        visualTransformation = androidx.compose.ui.text.input.PasswordVisualTransformation(),
                                        textStyle = androidx.compose.ui.text.TextStyle(color = qColors.textPrimary, fontSize = 13.5.sp),
                                        cursorBrush = androidx.compose.ui.graphics.SolidColor(qColors.spaceAccent),
                                        keyboardOptions = KeyboardOptions(imeAction = ImeAction.Done),
                                        keyboardActions = KeyboardActions(onDone = {
                                            activeWebPrompt = null
                                            prompt.onResult(user, pass)
                                        }),
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .glassCard(shape = RoundedCornerShape(12.dp), backgroundColor = qColors.surfaceCard)
                                            .padding(horizontal = 12.dp, vertical = 10.dp),
                                        decorationBox = { inner ->
                                            if (pass.isEmpty()) Text("Password", color = qColors.textSecondary, fontSize = 13.sp)
                                            inner()
                                        },
                                    )
                                }
                            }
                        }
                        is com.qbrowse.android.model.WebPromptRequest.Choice -> {
                            val selectedIds = remember(prompt) {
                                androidx.compose.runtime.mutableStateListOf<String>().apply {
                                    addAll(prompt.items.filter { it.selected && !it.disabled }.map { it.id })
                                }
                            }
                            com.qbrowse.android.ui.sheets.GlassModalDialog(
                                title = prompt.title,
                                confirmLabel = "Done",
                                showConfirmButton = prompt.isMultiple,
                                onDismiss = {
                                    activeWebPrompt = null
                                    prompt.onDismiss()
                                },
                                onConfirm = {
                                    activeWebPrompt = null
                                    prompt.onConfirm(selectedIds.toList())
                                },
                            ) {
                                Column(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .heightIn(max = 320.dp)
                                        .verticalScroll(rememberScrollState()),
                                    verticalArrangement = Arrangement.spacedBy(6.dp),
                                ) {
                                    if (prompt.message.isNotBlank()) {
                                        Text(prompt.message, color = qColors.textSecondary, fontSize = 12.sp)
                                    }
                                    prompt.items.forEach { item ->
                                        if (item.isSeparator) {
                                            Spacer(Modifier.height(4.dp))
                                        } else {
                                            val isSelected = selectedIds.contains(item.id)
                                            Row(
                                                modifier = Modifier
                                                    .fillMaxWidth()
                                                    .glassCard(
                                                        shape = RoundedCornerShape(12.dp),
                                                        backgroundColor = if (isSelected) qColors.spaceAccent.copy(alpha = 0.20f) else qColors.surfaceCard,
                                                        borderColor = if (isSelected) qColors.spaceAccent else qColors.uniformBorder,
                                                    )
                                                    .bounceClick(enabled = !item.disabled) {
                                                        if (prompt.isMultiple) {
                                                            if (isSelected) selectedIds.remove(item.id) else selectedIds.add(item.id)
                                                        } else {
                                                            activeWebPrompt = null
                                                            prompt.onConfirm(listOf(item.id))
                                                        }
                                                    }
                                                    .padding(horizontal = 12.dp, vertical = 10.dp),
                                                verticalAlignment = Alignment.CenterVertically,
                                                horizontalArrangement = Arrangement.SpaceBetween,
                                            ) {
                                                Text(
                                                    text = item.label,
                                                    color = when {
                                                        item.disabled -> qColors.textSecondary.copy(alpha = 0.55f)
                                                        isSelected -> qColors.spaceAccent
                                                        else -> qColors.textPrimary
                                                    },
                                                    fontSize = 13.sp,
                                                    fontWeight = if (isSelected) FontWeight.SemiBold else FontWeight.Normal,
                                                    modifier = Modifier.weight(1f),
                                                )
                                                if (isSelected) {
                                                    Icon(
                                                        imageVector = Icons.Rounded.Check,
                                                        contentDescription = null,
                                                        tint = qColors.spaceAccent,
                                                        modifier = Modifier.size(16.dp),
                                                    )
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }

                // In-App Auto-Updater Modal (GitHub Releases + SHA-256 verification)
                val updState = state.appUpdateState
                val updInfo = updState.availableUpdate
                if (updState.showModal && updInfo != null) {
                    val qColors = LocalQBrowseColors.current
            val strings = com.qbrowse.android.i18n.LocalQStrings.current
                    val ctaLabel = when {
                        updState.needsInstallPermission -> "Allow & Install"
                        updState.downloadedApkPath != null -> "Install Now"
                        else -> "Download & Install"
                    }
                    com.qbrowse.android.ui.sheets.GlassModalDialog(
                        title = "Update Available — v${updInfo.versionName}",
                        confirmLabel = ctaLabel,
                        showConfirmButton = !updState.isDownloading,
                        dismissLabel = if (updState.isDownloading) "Cancel" else "Later",
                        hazeState = activeModalHaze,
                        onDismiss = {
                            if (updState.isDownloading) {
                                viewModel.cancelAppUpdateDownload()
                            } else {
                                viewModel.dismissAppUpdateModal()
                            }
                        },
                        onConfirm = {
                            if (updState.downloadedApkPath != null) {
                                viewModel.installDownloadedAppUpdate()
                            } else {
                                viewModel.startAppUpdateDownload()
                            }
                        },
                    ) {
                        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                            Text(
                                text = buildString {
                                    append(updInfo.channel.label)
                                    append(" channel")
                                    val sz = com.qbrowse.android.data.AppUpdater.formatBytes(updInfo.apkSizeBytes)
                                    if (sz.isNotBlank()) {
                                        append(" • ")
                                        append(sz)
                                    }
                                    if (updInfo.expectedSha256 != null) append(" • SHA-256 verified")
                                },
                                color = qColors.textSecondary,
                                fontSize = 11.5.sp,
                                fontWeight = FontWeight.Medium,
                            )
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .heightIn(max = 160.dp)
                                    .glassCard(
                                        shape = RoundedCornerShape(14.dp),
                                        backgroundColor = qColors.surfaceCard,
                                    )
                                    .verticalScroll(rememberScrollState())
                                    .padding(12.dp),
                            ) {
                                Text(
                                    text = updInfo.releaseNotes,
                                    color = qColors.textSecondary,
                                    fontSize = 12.sp,
                                    lineHeight = 17.sp,
                                    maxLines = 10,
                                    overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis,
                                )
                            }

                            if (updState.isDownloading) {
                                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                    Box(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .height(7.dp)
                                            .clip(RoundedCornerShape(999.dp))
                                            .background(qColors.surfaceCard),
                                    ) {
                                        Box(
                                            modifier = Modifier
                                                .fillMaxWidth(updState.downloadProgress.coerceIn(0.03f, 1f))
                                                .height(7.dp)
                                                .clip(RoundedCornerShape(999.dp))
                                                .background(qColors.spaceAccent),
                                        )
                                    }
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                    ) {
                                        Text(
                                            text = "${(updState.downloadProgress * 100).toInt()}% downloaded",
                                            color = qColors.textPrimary,
                                            fontSize = 11.5.sp,
                                            fontWeight = FontWeight.SemiBold,
                                        )
                                        Text(
                                            text = "${com.qbrowse.android.data.AppUpdater.formatBytes(updState.downloadedBytes)} / ${com.qbrowse.android.data.AppUpdater.formatBytes(updState.totalBytes)}",
                                            color = qColors.textSecondary,
                                            fontSize = 11.sp,
                                        )
                                    }
                                }
                            } else if (!updState.errorMessage.isNullOrBlank()) {
                                Text(
                                    text = updState.errorMessage,
                                    color = qColors.dangerRed,
                                    fontSize = 11.5.sp,
                                )
                            } else if (!updState.statusMessage.isNullOrBlank()) {
                                Text(
                                    text = updState.statusMessage,
                                    color = qColors.shieldGreen,
                                    fontSize = 11.5.sp,
                                    fontWeight = FontWeight.SemiBold,
                                )
                            }
                        }
                    }
                }

                // Extension Popup Sheet (for uBlock Origin, Bitwarden, SponsorBlock, etc.)
                activeExtensionPopup?.let { (extTitle, extSession) ->
                    GlassSheetContainer(
                        title = extTitle,
                        onDismiss = {
                            runCatching { if (extSession.isOpen) extSession.close() }
                            activeExtensionPopupUrl = ""
                            activeExtensionPopup = null
                        },
                        leadingIcon = {
                            Icon(
                                imageVector = Icons.Rounded.Extension,
                                contentDescription = null,
                                tint = LocalQBrowseColors.current.spaceAccent,
                                modifier = Modifier.size(19.dp),
                            )
                        },
                        headerActions = {
                            if (activeExtensionPopupUrl.isNotBlank()) {
                                IconButton(
                                    onClick = {
                                        val urlToOpen = activeExtensionPopupUrl
                                        runCatching { if (extSession.isOpen) extSession.close() }
                                        activeExtensionPopupUrl = ""
                                        activeExtensionPopup = null
                                        viewModel.newTab(url = urlToOpen)
                                    },
                                    modifier = Modifier.size(30.dp),
                                ) {
                                    Icon(
                                        imageVector = Icons.AutoMirrored.Rounded.OpenInNew,
                                        contentDescription = "Open in Tab",
                                        tint = LocalQBrowseColors.current.spaceAccent,
                                        modifier = Modifier.size(17.dp),
                                    )
                                }
                            }
                        },
                    ) {
                        androidx.compose.ui.viewinterop.AndroidView(
                            factory = { ctx ->
                                org.mozilla.geckoview.GeckoView(ctx).apply {
                                    setViewBackend(org.mozilla.geckoview.GeckoView.BACKEND_TEXTURE_VIEW)
                                    extSession.setActive(true)
                                    extSession.setFocused(true)
                                    setSession(extSession)
                                }
                            },
                            update = { gv ->
                                extSession.setActive(true)
                                extSession.setFocused(true)
                                if (gv.session !== extSession) {
                                    gv.setSession(extSession)
                                }
                            },
                            onRelease = { gv ->
                                runCatching { gv.releaseSession() }
                            },
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(460.dp)
                                .clip(RoundedCornerShape(16.dp)),
                        )
                    }
                }

                // WebView Long-Press Link / Image Context Menu (animated scrim + spring sheet + preview card + staggered rows)
                var displayedContextMenu by remember { mutableStateOf<WebContextMenuRequest?>(null) }
                LaunchedEffect(state.webContextMenu) {
                    if (state.webContextMenu != null) displayedContextMenu = state.webContextMenu
                }
                AnimatedVisibility(
                    visible = state.webContextMenu != null,
                    enter = fadeIn(tween(160)),
                    exit = fadeOut(tween(140)),
                ) {
                    Box(
                        modifier = Modifier
                            .fillMaxSize()
                            .background(Color.Black.copy(alpha = 0.34f))
                            .clickable(
                                interactionSource = remember { MutableInteractionSource() },
                                indication = null,
                                onClick = { viewModel.dismissWebContextMenu() },
                            ),
                    )
                }
                AnimatedVisibility(
                    visible = state.webContextMenu != null,
                    enter = slideInVertically(
                        initialOffsetY = { it / 2 },
                        animationSpec = QBrowseMotion.SheetEnterSpring,
                    ) + fadeIn(tween(180)),
                    exit = slideOutVertically(
                        targetOffsetY = { it / 2 },
                        animationSpec = tween(180, easing = QBrowseMotion.EaseOutExpo),
                    ) + fadeOut(tween(140)),
                ) {
                    displayedContextMenu?.let { req ->
                        val imageLoader = rememberGifImageLoader()
                        val previewHost = remember(req.url) { extractHost(req.url).ifBlank { "Web Link" } }
                        GlassSheetContainer(
                            title = if (req.isImage) "Image Options" else "Link Options",
                            onDismiss = { viewModel.dismissWebContextMenu() },
                        ) {
                            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                // Preview Header Card
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .glassCard(
                                            shape = RoundedCornerShape(16.dp),
                                            backgroundColor = qColors.surfaceCard,
                                            borderColor = qColors.uniformBorder,
                                        )
                                        .padding(10.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    if (req.isImage && !req.imageUrl.isNullOrBlank()) {
                                        AsyncImage(
                                            model = ImageRequest.Builder(context)
                                                .data(req.imageUrl)
                                                .setHeader(
                                                    "User-Agent",
                                                    "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
                                                )
                                                .setHeader("Accept", "image/*,*/*;q=0.8")
                                                .size(160)
                                                .crossfade(true)
                                                .build(),
                                            imageLoader = imageLoader,
                                            contentDescription = null,
                                            contentScale = ContentScale.Crop,
                                            modifier = Modifier
                                                .size(56.dp)
                                                .clip(RoundedCornerShape(12.dp))
                                                .background(Color.White.copy(alpha = 0.06f)),
                                        )
                                    } else {
                                        FaviconImage(
                                            url = req.url,
                                            title = previewHost,
                                            size = 34.dp,
                                            cornerRadius = 10.dp,
                                        )
                                    }
                                    Spacer(Modifier.width(12.dp))
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(
                                            text = previewHost,
                                            color = qColors.textPrimary,
                                            fontSize = 13.sp,
                                            fontWeight = FontWeight.SemiBold,
                                            maxLines = 1,
                                        )
                                        Spacer(Modifier.height(2.dp))
                                        Text(
                                            text = req.url,
                                            color = qColors.textSecondary,
                                            fontSize = 11.sp,
                                            maxLines = 2,
                                        )
                                    }
                                }

                                var rowIdx = 0
                                ContextActionRow("Open in New Tab", Icons.AutoMirrored.Rounded.OpenInNew, index = rowIdx++) {
                                    haptics.tap()
                                    viewModel.newTab(space = state.activeSpace, url = req.url)
                                    viewModel.dismissWebContextMenu()
                                }
                                if (req.isImage && !req.imageUrl.isNullOrBlank() && req.imageUrl != req.url) {
                                    ContextActionRow("Open Image in New Tab", Icons.Rounded.Image, index = rowIdx++) {
                                        haptics.tap()
                                        viewModel.newTab(space = state.activeSpace, url = req.imageUrl)
                                        viewModel.dismissWebContextMenu()
                                    }
                                }
                                ContextActionRow("Open in Ghost Space", QBrowseIcons.Ghost, iconTint = qColors.torPurple, index = rowIdx++) {
                                    haptics.tap()
                                    viewModel.newTab(space = SpaceType.GHOST, url = req.url)
                                    viewModel.dismissWebContextMenu()
                                }
                                ContextActionRow("Copy Link Address", Icons.Rounded.Link, index = rowIdx++) {
                                    haptics.confirm()
                                    val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as? android.content.ClipboardManager
                                    cm?.setPrimaryClip(android.content.ClipData.newPlainText("Link", req.url))
                                    viewModel.showToast("Link copied")
                                    viewModel.dismissWebContextMenu()
                                }
                                if (req.isImage && !req.imageUrl.isNullOrBlank() && req.imageUrl != req.url) {
                                    ContextActionRow("Copy Image Address", Icons.Rounded.ContentCopy, index = rowIdx++) {
                                        haptics.confirm()
                                        val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as? android.content.ClipboardManager
                                        cm?.setPrimaryClip(android.content.ClipData.newPlainText("Image URL", req.imageUrl))
                                        viewModel.showToast("Image URL copied")
                                        viewModel.dismissWebContextMenu()
                                    }
                                }
                                ContextActionRow(
                                    label = if (req.isImage) "Share Image" else "Share Link",
                                    icon = QBrowseIcons.Share2,
                                    index = rowIdx++,
                                ) {
                                    haptics.tap()
                                    shareUrl(req.imageUrl?.takeIf { req.isImage } ?: req.url, if (req.isImage) "Image" else "Link")
                                    viewModel.dismissWebContextMenu()
                                }
                                if (req.isImage && !req.imageUrl.isNullOrBlank()) {
                                    ContextActionRow("Download Image", QBrowseIcons.Download, iconTint = qColors.shieldGreen, index = rowIdx) {
                                        haptics.confirm()
                                        val fname = Uri.parse(req.imageUrl).lastPathSegment?.takeIf { it.isNotBlank() } ?: "image.jpg"
                                        viewModel.requestStandardDownload(fname, req.imageUrl, "", "image/*")
                                        viewModel.dismissWebContextMenu()
                                    }
                                }
                            }
                        }
                    }
                }

                state.pendingDownload?.let { req ->
                    var fileNameInput by remember(req.url, req.fileName) { mutableStateOf(req.fileName) }
                    val host = remember(req.url) { extractHost(req.url).ifBlank { req.url } }
                    val inputStyle = TextStyle(
                        color = qColors.textPrimary,
                        fontSize = 13.5.sp,
                        lineHeight = 18.sp,
                        platformStyle = PlatformTextStyle(includeFontPadding = false),
                    )
                    GlassModalDialog(
                        title = strings.downloadConfirmTitle,
                        hazeState = activeModalHaze,
                        onDismiss = { viewModel.dismissPendingDownload() },
                        confirmLabel = strings.downloadAction,
                        dismissLabel = strings.cancel,
                        confirmEnabled = fileNameInput.isNotBlank(),
                        onConfirm = { viewModel.confirmPendingDownload(fileNameInput) },
                    ) {
                        Column(
                            modifier = Modifier.fillMaxWidth().imePadding(),
                            verticalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(
                                    text = host,
                                    color = qColors.textSecondary,
                                    fontSize = 11.5.sp,
                                    maxLines = 1,
                                    overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis,
                                    modifier = Modifier.weight(1f),
                                )
                                if (req.mimeType.isNotBlank() && req.mimeType != "*/*") {
                                    Box(
                                        modifier = Modifier
                                            .glassCard(
                                                shape = RoundedCornerShape(999.dp),
                                                backgroundColor = qColors.spaceAccent.copy(alpha = 0.14f),
                                                borderColor = qColors.spaceAccent.copy(alpha = 0.36f),
                                            )
                                            .padding(horizontal = 8.dp, vertical = 2.dp),
                                    ) {
                                        Text(
                                            text = req.mimeType.substringAfter('/').uppercase().take(12),
                                            color = qColors.spaceAccent,
                                            fontSize = 9.5.sp,
                                            fontWeight = FontWeight.Bold,
                                        )
                                    }
                                }
                            }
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
                                            viewModel.confirmPendingDownload(fileNameInput)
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
                                        if (fileNameInput.isEmpty()) {
                                            Text(
                                                text = strings.fileNamePlaceholder,
                                                style = inputStyle.copy(color = qColors.textSecondary.copy(alpha = 0.7f)),
                                            )
                                        }
                                        inner()
                                    }
                                },
                            )
                        }
                    }
                }

                // Torrent Setup / File Selection Dialog
                state.pendingTorrentSetup?.let { setup ->
                    com.qbrowse.android.ui.sheets.TorrentSetupDialog(
                        setup = setup,
                        hazeState = activeModalHaze,
                        onToggleFile = { viewModel.togglePendingTorrentFile(it) },
                        onSetSelectedFiles = { viewModel.setPendingTorrentSelectedFiles(it) },
                        onSubFolderChanged = { viewModel.setPendingTorrentSubFolder(it) },
                        onToggleStartPaused = { viewModel.setPendingTorrentStartPaused(it) },
                        onConfirm = { fallback -> viewModel.confirmPendingTorrentSetup(downloadAllFallback = fallback) },
                        onDismiss = { viewModel.dismissPendingTorrentSetup() },
                    )
                }

                // Torrent Files Inspector & Mid-Download File Selector
                inspectingTorrentId?.let { tid ->
                    val torrent = state.torrents.firstOrNull { it.id == tid }
                    if (torrent == null) {
                        inspectingTorrentId = null
                    } else {
                        com.qbrowse.android.ui.sheets.TorrentFilesDialog(
                            torrent = torrent,
                            hazeState = activeModalHaze,
                            onSaveOnlyFiles = { indices -> viewModel.updateTorrentOnlyFiles(torrent.id, indices) },
                            onOpenFile = { tf ->
                                val ok = com.qbrowse.android.data.TorrentForegroundController.openTorrentFile(
                                    context,
                                    torrent.outputFolder,
                                    tf.name,
                                )
                                if (!ok) viewModel.showToast("Could not open file")
                            },
                            onExportToDownloads = { viewModel.exportTorrentToPublicDownloads(torrent) },
                            onDismiss = { inspectingTorrentId = null },
                        )
                    }
                }

                // Torrent Delete Confirmation Dialog (Keep Files vs Delete Files)
                deletingTorrent?.let { torrent ->
                    com.qbrowse.android.ui.sheets.TorrentDeleteDialog(
                        torrent = torrent,
                        hazeState = activeModalHaze,
                        onRemoveOnly = { viewModel.deleteTorrent(torrent.id, deleteFiles = false) },
                        onDeleteWithFiles = { viewModel.deleteTorrent(torrent.id, deleteFiles = true) },
                        onDismiss = { deletingTorrent = null },
                    )
                }

                // Burn Site Animated Ember Wipe Overlay
                state.burningSiteHost?.let {
                    BurnSiteOverlay()
                }

                if (state.showOnboarding) {
                    com.qbrowse.android.ui.components.OnboardingOverlay(
                        wallpaper = state.wallpaper,
                        currentPreset = state.preset,
                        addressBarPosition = state.addressBarPosition,
                        isDefaultBrowser = isDefaultBrowser,
                        onSelectPreset = { viewModel.applyPreset(it) },
                        onSelectAddressBarPosition = { viewModel.setAddressBarPosition(it) },
                        onRequestDefaultBrowser = { requestDefaultBrowser() },
                        onOpenQSync = {
                            viewModel.completeOnboarding()
                            viewModel.openSheet(ActiveSheet.QSYNC_AUTH)
                        },
                        onComplete = { viewModel.completeOnboarding() },
                    )
                }

                // Floating Liquid Glass Predictive Back Edge Indicator (isolated from root recomposition)
                PredictiveBackEdgePill(
                    predictiveProgress = predictiveProgress,
                    predictiveEdge = predictiveEdge,
                    enabled = state.activeSheet == ActiveSheet.NONE &&
                        !state.isOmniboxOpen &&
                        !state.isTabSwitcherOpen &&
                        !state.isReaderOpen &&
                        pendingPasskeyPrompt == null &&
                        activeSitePermissionPrompt == null,
                    canGoBack = activeTab?.canGoBack == true,
                )

                // Pull-to-Refresh Pill (isolated draw/progress state)
                PullToRefreshPill(
                    progressState = pullRefreshProgress,
                    isRefreshing = pullRefreshTriggered && !isInternalComposePage && !isInPipMode,
                    webBackdrop = null,
                    modifier = Modifier
                        .align(Alignment.TopCenter)
                        .qStatusBarsPadding()
                        .padding(top = if (isTopAddressBar) 66.dp else 14.dp),
                )

                // Right-Edge Forward Swipe Strip & Pill
                val canSwipeForward = !isInPipMode &&
                    !isInternalComposePage &&
                    activeTab?.canGoForward == true &&
                    state.activeSheet == ActiveSheet.NONE &&
                    !state.isOmniboxOpen &&
                    !state.isTabSwitcherOpen &&
                    !state.isReaderOpen &&
                    pendingPasskeyPrompt == null &&
                    activeSitePermissionPrompt == null
                if (canSwipeForward) {
                    var edgeDragPx by remember { mutableFloatStateOf(0f) }
                    Box(
                        modifier = Modifier
                            .align(Alignment.CenterEnd)
                            .width(18.dp)
                            .fillMaxHeight(0.55f)
                            .pointerInput(activeTab?.id) {
                                detectDragGestures(
                                    onDragStart = { edgeDragPx = 0f },
                                    onDragCancel = {
                                        edgeDragPx = 0f
                                        coroutineScope.launch {
                                            forwardEdgeProgress.animateTo(0f, spring(dampingRatio = 0.84f, stiffness = 480f))
                                        }
                                    },
                                    onDragEnd = {
                                        val triggered = forwardEdgeProgress.value >= 0.38f
                                        edgeDragPx = 0f
                                        coroutineScope.launch {
                                            forwardEdgeProgress.animateTo(0f, spring(dampingRatio = 0.84f, stiffness = 480f))
                                        }
                                        if (triggered) {
                                            haptics.pillSnap()
                                            viewModel.onDockAction(DockAction.FORWARD)
                                        }
                                    },
                                    onDrag = { change, dragAmount ->
                                        if (dragAmount.x < 0f || edgeDragPx < 0f) {
                                            change.consume()
                                            edgeDragPx = (edgeDragPx + dragAmount.x).coerceAtMost(0f)
                                            val prog = (-edgeDragPx / 180f).coerceIn(0f, 1f)
                                            coroutineScope.launch { forwardEdgeProgress.snapTo(prog) }
                                        }
                                    },
                                )
                            },
                    )
                    ForwardEdgePill(forwardProgress = forwardEdgeProgress)
                }

                // QVault Inline Autofill Bar (above keyboard when login form focused)
                val matchingLogins = remember(state.isLoginFormFocused, state.loginFormHost, state.vaultItems, state.activeSpace) {
                    if (state.isLoginFormFocused && state.loginFormHost.isNotBlank()) {
                        viewModel.matchingLoginCredentialsForHost(state.loginFormHost)
                    } else {
                        emptyList()
                    }
                }
                AnimatedVisibility(
                    visible = !isInPipMode && state.isLoginFormFocused && matchingLogins.isNotEmpty() && state.activeSheet == ActiveSheet.NONE && !state.isOmniboxOpen,
                    enter = slideInVertically(initialOffsetY = { -it }) + fadeIn(),
                    exit = slideOutVertically(targetOffsetY = { -it }) + fadeOut(),
                    modifier = Modifier
                        .align(Alignment.TopCenter)
                        .qStatusBarsPadding()
                        .padding(top = if (isTopAddressBar) 66.dp else 12.dp, start = 16.dp, end = 16.dp),
                ) {
                    WebBackdropGlassContainer(
                        shape = RoundedCornerShape(999.dp),
                        webBackdrop = null,
                        borderColor = qColors.spaceAccent.copy(alpha = 0.55f),
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(26.dp)
                                    .glassCard(
                                        shape = CircleShape,
                                        backgroundColor = qColors.spaceAccent.copy(alpha = 0.16f),
                                        borderColor = qColors.spaceAccent.copy(alpha = 0.35f),
                                    ),
                                contentAlignment = Alignment.Center,
                            ) {
                                Icon(
                                    imageVector = Icons.Rounded.Key,
                                    contentDescription = null,
                                    tint = qColors.spaceAccent,
                                    modifier = Modifier.size(14.dp),
                                )
                            }
                            Row(
                                modifier = Modifier
                                    .weight(1f, fill = false)
                                    .horizontalScroll(rememberScrollState()),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                            ) {
                                matchingLogins.take(4).forEach { cred ->
                                    Box(
                                        modifier = Modifier
                                            .glassCard(
                                                shape = RoundedCornerShape(999.dp),
                                                backgroundColor = qColors.spaceAccent.copy(alpha = 0.16f),
                                                borderColor = qColors.spaceAccent.copy(alpha = 0.42f),
                                            )
                                            .bounceClick {
                                                if (state.vaultUnlocked) {
                                                    haptics.confirm()
                                                    viewModel.autofillInActiveTab(cred.username, cred.password)
                                                } else if (state.vaultBiometricEnabled && context is FragmentActivity) {
                                                    val authenticators = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                                                        BiometricManager.Authenticators.BIOMETRIC_STRONG or BiometricManager.Authenticators.DEVICE_CREDENTIAL
                                                    } else {
                                                        BiometricManager.Authenticators.BIOMETRIC_WEAK or BiometricManager.Authenticators.DEVICE_CREDENTIAL
                                                    }
                                                    val prompt = BiometricPrompt(
                                                        context,
                                                        ContextCompat.getMainExecutor(context),
                                                        object : BiometricPrompt.AuthenticationCallback() {
                                                            override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
                                                                haptics.confirm()
                                                                viewModel.unlockVault()
                                                                viewModel.autofillInActiveTab(cred.username, cred.password)
                                                            }
                                                        },
                                                    )
                                                    val info = BiometricPrompt.PromptInfo.Builder()
                                                        .setTitle("Autofill from QVault")
                                                        .setSubtitle("Fill ${cred.username.ifBlank { cred.domain }}")
                                                        .setAllowedAuthenticators(authenticators)
                                                        .build()
                                                    runCatching { prompt.authenticate(info) }
                                                        .onFailure { viewModel.openSheet(ActiveSheet.QVAULT) }
                                                } else {
                                                    viewModel.openSheet(ActiveSheet.QVAULT)
                                                }
                                            }
                                            .padding(horizontal = 11.dp, vertical = 5.dp),
                                    ) {
                                        Text(
                                            text = "Fill ${cred.username.ifBlank { cred.domain }}",
                                            color = qColors.textPrimary,
                                            fontSize = 11.5.sp,
                                            fontWeight = FontWeight.SemiBold,
                                            maxLines = 1,
                                        )
                                    }
                                }
                            }
                            Box(
                                modifier = Modifier
                                    .size(24.dp)
                                    .glassCard(shape = CircleShape, backgroundColor = qColors.surfaceCard)
                                    .bounceClick { viewModel.onLoginFormFocusChanged("", false) },
                                contentAlignment = Alignment.Center,
                            ) {
                                Icon(
                                    imageVector = Icons.Rounded.Close,
                                    contentDescription = "Dismiss autofill",
                                    tint = qColors.textSecondary,
                                    modifier = Modifier.size(13.dp),
                                )
                            }
                        }
                    }
                }

                // QVault Save Login Modal
                state.pendingSaveCredential?.let { pending ->
                    GlassModalDialog(
                        title = "Save to QVault?",
                        onDismiss = { viewModel.dismissPendingSaveCredential() },
                        confirmLabel = "Save",
                        onConfirm = {
                            haptics.confirm()
                            viewModel.confirmSavePendingCredential()
                        },
                        dismissLabel = "Not Now",
                    ) {
                        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                            Text(
                                text = "Store this login securely in QVault (${pending.host})?",
                                color = qColors.textSecondary,
                                fontSize = 12.sp,
                            )
                            Column(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .glassCard(shape = RoundedCornerShape(14.dp), backgroundColor = qColors.surfaceCard)
                                    .padding(horizontal = 12.dp, vertical = 10.dp),
                                verticalArrangement = Arrangement.spacedBy(4.dp),
                            ) {
                                Text(
                                    text = pending.username.ifBlank { "(no username)" },
                                    color = qColors.textPrimary,
                                    fontSize = 13.sp,
                                    fontWeight = FontWeight.SemiBold,
                                )
                                Text(
                                    text = "••••••••",
                                    color = qColors.textSecondary,
                                    fontSize = 12.sp,
                                )
                            }
                        }
                    }
                }

                // QVault Passkey Verification / Creation Modal with Automatic System Fallback
                pendingPasskeyPrompt?.let { req ->
                    PasskeyVerificationDialog(
                        request = req,
                        vaultUnlocked = state.vaultUnlocked,
                        biometricEnabled = state.vaultBiometricEnabled,
                        onVerifyPasscode = { viewModel.verifyVaultPasscode(it) },
                        onBiometricUnlock = { viewModel.unlockVault() },
                        onDismiss = { req.onResolve(PasskeyPromptDecision.Cancel) },
                    )
                }

                // Liquid Glass Website Permission Prompt (Camera, Mic, Notifications, Location, etc.)
                activeSitePermissionPrompt?.let { req ->
                    SitePermissionPromptDialog(
                        request = req,
                        onDone = { pendingSitePermissions.remove(req) },
                    )
                }

                // Liquid Glass Install PWA / Add to Home Screen Modal
                pendingInstallPwaManifest?.let { manifest ->
                    InstallPwaDialog(
                        manifest = manifest,
                        hazeState = activeModalHaze,
                        onInstall = { chosenName ->
                            viewModel.installPwa(manifest, chosenName)
                            pendingInstallPwaManifest = null
                        },
                        onDismiss = { pendingInstallPwaManifest = null },
                    )
                }
            }
        }
    }
}

@Composable
private fun InstallPwaDialog(
    manifest: WebAppManifestInfo,
    hazeState: dev.chrisbanes.haze.HazeState? = null,
    onInstall: (String) -> Unit,
    onDismiss: () -> Unit,
) {
    val qColors = LocalQBrowseColors.current
    val initialName = remember(manifest.startUrl) {
        manifest.shortName.ifBlank { manifest.name }.ifBlank { extractHost(manifest.startUrl) }.take(28)
    }
    var appName by remember(manifest.startUrl) { mutableStateOf(initialName) }
    val modeLabel = when {
        !manifest.isInstallablePwa -> "Web Shortcut"
        manifest.display.equals("fullscreen", true) -> "Fullscreen App"
        manifest.display.equals("minimal-ui", true) -> "Minimal UI App"
        else -> "Standalone App"
    }

    GlassModalDialog(
        title = if (manifest.isInstallablePwa) "Install App" else "Add to Home Screen",
        hazeState = hazeState,
        onDismiss = onDismiss,
        confirmLabel = if (manifest.isInstallablePwa) "Install" else "Add",
        confirmEnabled = appName.isNotBlank(),
        onConfirm = { onInstall(appName.trim()) },
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .glassCard(
                        shape = RoundedCornerShape(16.dp),
                        backgroundColor = qColors.surfaceCard,
                        borderColor = qColors.uniformBorder,
                    )
                    .padding(12.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                if (manifest.iconUrl.isNotBlank()) {
                    AsyncImage(
                        model = ImageRequest.Builder(LocalContext.current)
                            .data(manifest.iconUrl)
                            .size(128)
                            .crossfade(true)
                            .build(),
                        contentDescription = null,
                        contentScale = ContentScale.Crop,
                        modifier = Modifier
                            .size(46.dp)
                            .clip(RoundedCornerShape(12.dp))
                            .background(Color.White.copy(alpha = 0.06f)),
                    )
                } else {
                    FaviconImage(
                        url = manifest.startUrl,
                        title = appName,
                        size = 46.dp,
                        cornerRadius = 12.dp,
                    )
                }
                Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                    Text(
                        text = extractHost(manifest.startUrl),
                        color = qColors.textPrimary,
                        fontSize = 13.5.sp,
                        fontWeight = FontWeight.SemiBold,
                        maxLines = 1,
                    )
                    Box(
                        modifier = Modifier
                            .glassCard(
                                shape = RoundedCornerShape(999.dp),
                                backgroundColor = qColors.spaceAccent.copy(alpha = 0.14f),
                                borderColor = qColors.spaceAccent.copy(alpha = 0.38f),
                            )
                            .padding(horizontal = 8.dp, vertical = 2.dp),
                    ) {
                        Text(
                            text = modeLabel,
                            color = qColors.spaceAccent,
                            fontSize = 10.sp,
                            fontWeight = FontWeight.Bold,
                        )
                    }
                }
            }

            BasicTextField(
                value = appName,
                onValueChange = { appName = it.take(32) },
                singleLine = true,
                keyboardOptions = KeyboardOptions(imeAction = ImeAction.Done),
                keyboardActions = KeyboardActions(
                    onDone = {
                        if (appName.isNotBlank()) onInstall(appName.trim())
                    },
                ),
                textStyle = TextStyle(
                    color = qColors.textPrimary,
                    fontSize = 14.sp,
                    lineHeight = 19.sp,
                    fontWeight = FontWeight.Medium,
                    platformStyle = PlatformTextStyle(includeFontPadding = false),
                ),
                cursorBrush = SolidColor(qColors.spaceAccent),
                modifier = Modifier
                    .fillMaxWidth()
                    .glassCard(
                        shape = RoundedCornerShape(14.dp),
                        backgroundColor = qColors.surfaceCard,
                        borderColor = qColors.uniformBorder,
                    )
                    .padding(horizontal = 13.dp, vertical = 11.dp),
                decorationBox = { inner ->
                    Box(contentAlignment = Alignment.CenterStart) {
                        if (appName.isEmpty()) {
                            Text(
                                text = "App name",
                                color = qColors.textSecondary.copy(alpha = 0.65f),
                                fontSize = 14.sp,
                            )
                        }
                        inner()
                    }
                },
            )
            Text(
                text = "Runs in its own standalone QBrowse window using your signed-in session and Shield protection.",
                color = qColors.textSecondary,
                fontSize = 11.5.sp,
                lineHeight = 16.sp,
            )
        }
    }
}

@Composable
private fun SitePermissionPromptDialog(
    request: WebPermissionPromptRequest,
    onDone: () -> Unit,
) {
    val qColors = LocalQBrowseColors.current
    val canRemember = !request.isPrivate && !request.permissions.contains(SitePermissionType.SCREEN_CAPTURE)
    var rememberChoice by remember(request) { mutableStateOf(canRemember) }
    var selectedVideoId by remember(request) { mutableStateOf(request.videoSources.firstOrNull()?.first) }
    val selectedAudioId = remember(request) { request.audioSources.firstOrNull()?.first }
    var resolved by remember(request) { mutableStateOf(false) }

    fun resolve(allowed: Boolean) {
        if (resolved) return
        resolved = true
        request.onResolve(allowed, rememberChoice && canRemember, selectedVideoId, selectedAudioId)
        onDone()
    }

    val permSummary = remember(request.permissions) {
        when (request.permissions.size) {
            0 -> "access"
            1 -> request.permissions.first().label
            2 -> "${request.permissions[0].label} and ${request.permissions[1].label}"
            else -> request.permissions.dropLast(1).joinToString(", ") { it.label } + " and " + request.permissions.last().label
        }
    }

    GlassModalDialog(
        title = "${request.host} requests access",
        onDismiss = { resolve(false) },
        confirmLabel = "Allow",
        dismissLabel = "Block",
        onConfirm = { resolve(true) },
    ) {
        Row(
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            request.permissions.forEach { perm ->
                val icon = when (perm) {
                    SitePermissionType.CAMERA -> Icons.Rounded.Videocam
                    SitePermissionType.MICROPHONE -> Icons.Rounded.Mic
                    SitePermissionType.SCREEN_CAPTURE -> Icons.Rounded.ScreenShare
                    SitePermissionType.NOTIFICATIONS -> Icons.Rounded.Notifications
                    SitePermissionType.LOCATION -> Icons.Rounded.LocationOn
                    SitePermissionType.STORAGE_ACCESS -> Icons.Rounded.Cookie
                    SitePermissionType.LOCAL_NETWORK -> Icons.Rounded.Devices
                    SitePermissionType.XR -> Icons.Rounded.ViewInAr
                }
                Box(
                    modifier = Modifier
                        .size(34.dp)
                        .glassCard(
                            shape = RoundedCornerShape(10.dp),
                            backgroundColor = qColors.spaceAccent.copy(alpha = 0.16f),
                            borderColor = qColors.spaceAccent.copy(alpha = 0.42f),
                        ),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(icon, contentDescription = perm.label, tint = qColors.spaceAccent, modifier = Modifier.size(18.dp))
                }
            }
            Text(
                text = "Allow ${request.host} to use your $permSummary?",
                color = qColors.textPrimary,
                fontSize = 13.5.sp,
                lineHeight = 19.sp,
                modifier = Modifier.weight(1f),
            )
        }

        if (request.videoSources.size > 1) {
            Spacer(Modifier.height(12.dp))
            Row(
                modifier = Modifier.horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                request.videoSources.forEach { (id, label) ->
                    val selected = id == selectedVideoId
                    Box(
                        modifier = Modifier
                            .glassCard(
                                shape = RoundedCornerShape(999.dp),
                                backgroundColor = if (selected) qColors.spaceAccent.copy(alpha = 0.20f) else qColors.surfaceCard,
                                borderColor = if (selected) qColors.spaceAccent.copy(alpha = 0.52f) else qColors.uniformBorder,
                            )
                            .bounceClick { selectedVideoId = id }
                            .padding(horizontal = 12.dp, vertical = 7.dp),
                    ) {
                        Text(
                            text = label,
                            color = if (selected) qColors.spaceAccent else qColors.textSecondary,
                            fontSize = 11.5.sp,
                            fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
                        )
                    }
                }
            }
        }

        if (canRemember) {
            Spacer(Modifier.height(12.dp))
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .glassCard(
                        shape = RoundedCornerShape(14.dp),
                        backgroundColor = qColors.surfaceCard,
                        borderColor = qColors.uniformBorder,
                    )
                    .padding(horizontal = 12.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Text(
                    text = "Remember for this site",
                    color = qColors.textPrimary,
                    fontSize = 12.5.sp,
                    fontWeight = FontWeight.Medium,
                )
                QBrowseSwitch(
                    checked = rememberChoice,
                    onCheckedChange = { rememberChoice = it },
                    accentColor = qColors.spaceAccent,
                )
            }
        } else if (request.isPrivate) {
            Spacer(Modifier.height(10.dp))
            Text(
                text = "Ghost Space won't remember this decision after closing.",
                color = qColors.textSecondary,
                fontSize = 11.sp,
            )
        }
    }
}

@Composable
private fun ContextActionRow(
    label: String,
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    iconTint: Color? = null,
    index: Int = 0,
    onClick: () -> Unit,
) {
    val qColors = LocalQBrowseColors.current
    val resolvedTint = iconTint ?: qColors.spaceAccent
    var appeared by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) {
        if (index > 0) delay(index * 22L)
        appeared = true
    }
    val rowAlpha by animateFloatAsState(
        targetValue = if (appeared) 1f else 0f,
        animationSpec = tween(160, easing = QBrowseMotion.EaseOutExpo),
        label = "ctxRowAlpha",
    )
    val rowOffsetY by animateFloatAsState(
        targetValue = if (appeared) 0f else 12f,
        animationSpec = spring(dampingRatio = Spring.DampingRatioNoBouncy, stiffness = 560f),
        label = "ctxRowOffset",
    )
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .graphicsLayer {
                alpha = rowAlpha
                translationY = rowOffsetY
            }
            .glassCard(shape = RoundedCornerShape(14.dp), backgroundColor = qColors.surfaceCard)
            .bounceClick { onClick() }
            .padding(horizontal = 12.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(
            modifier = Modifier
                .size(32.dp)
                .glassCard(
                    shape = RoundedCornerShape(10.dp),
                    backgroundColor = resolvedTint.copy(alpha = 0.12f),
                    borderColor = resolvedTint.copy(alpha = 0.26f),
                ),
            contentAlignment = Alignment.Center,
        ) {
            Icon(icon, contentDescription = null, tint = resolvedTint, modifier = Modifier.size(17.dp))
        }
        Spacer(Modifier.width(12.dp))
        Text(
            text = label,
            color = qColors.textPrimary,
            fontSize = 13.sp,
            fontWeight = FontWeight.Medium,
            modifier = Modifier.weight(1f),
        )
        Icon(
            imageVector = Icons.Rounded.ChevronRight,
            contentDescription = null,
            tint = qColors.textSecondary.copy(alpha = 0.5f),
            modifier = Modifier.size(18.dp),
        )
    }
}

@Composable
private fun SnippingOverlay(
    accentColor: Color,
    onCaptureRegion: (leftFrac: Float, topFrac: Float, rightFrac: Float, bottomFrac: Float) -> Unit,
    onCancel: () -> Unit,
) {
    val qColors = LocalQBrowseColors.current
    var boxSize by remember { mutableStateOf(IntSize.Zero) }
    var startPt by remember { mutableStateOf(Offset.Zero) }
    var endPt by remember { mutableStateOf(Offset.Zero) }
    var hasSelection by remember { mutableStateOf(false) }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .onSizeChanged { boxSize = it }
            .background(Color.Black.copy(alpha = 0.45f))
            .pointerInput(Unit) {
                detectDragGestures(
                    onDragStart = { offset ->
                        startPt = offset
                        endPt = offset
                        hasSelection = true
                    },
                    onDrag = { change, _ ->
                        change.consume()
                        endPt = change.position
                    },
                )
            },
    ) {
        if (hasSelection) {
            val left = minOf(startPt.x, endPt.x)
            val top = minOf(startPt.y, endPt.y)
            val right = maxOf(startPt.x, endPt.x)
            val bottom = maxOf(startPt.y, endPt.y)
            Canvas(modifier = Modifier.fillMaxSize()) {
                drawRect(
                    color = accentColor.copy(alpha = 0.14f),
                    topLeft = Offset(left, top),
                    size = Size((right - left).coerceAtLeast(1f), (bottom - top).coerceAtLeast(1f)),
                )
                drawRect(
                    color = accentColor,
                    topLeft = Offset(left, top),
                    size = Size((right - left).coerceAtLeast(1f), (bottom - top).coerceAtLeast(1f)),
                    style = Stroke(width = 4f),
                )
            }
        }

        Row(
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .navigationBarsPadding()
                .padding(bottom = 26.dp, start = 20.dp, end = 20.dp)
                .liquidGlassSurface(
                    shape = RoundedCornerShape(999.dp),
                    backgroundColor = qColors.surfaceElevated,
                    borderColor = qColors.uniformBorder,
                    blurRadius = 24.dp,
                )
                .padding(horizontal = 14.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Text(
                text = if (hasSelection) "Region selected" else "Drag to select crop area",
                color = qColors.textSecondary,
                fontSize = 12.sp,
            )
            Text(
                text = "Cancel",
                color = qColors.textPrimary,
                fontSize = 12.sp,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier.bounceClick { onCancel() },
            )
            if (hasSelection && boxSize.width > 0 && boxSize.height > 0) {
                Box(
                    modifier = Modifier
                        .glassCard(
                            shape = RoundedCornerShape(999.dp),
                            backgroundColor = accentColor.copy(alpha = 0.20f),
                            borderColor = accentColor.copy(alpha = 0.52f),
                        )
                        .bounceClick {
                            val l = (minOf(startPt.x, endPt.x) / boxSize.width.toFloat()).coerceIn(0f, 1f)
                            val t = (minOf(startPt.y, endPt.y) / boxSize.height.toFloat()).coerceIn(0f, 1f)
                            val r = (maxOf(startPt.x, endPt.x) / boxSize.width.toFloat()).coerceIn(0f, 1f)
                            val b = (maxOf(startPt.y, endPt.y) / boxSize.height.toFloat()).coerceIn(0f, 1f)
                            if ((r - l) > 0.03f && (b - t) > 0.03f) {
                                onCaptureRegion(l, t, r, b)
                            }
                        }
                        .padding(horizontal = 12.dp, vertical = 6.dp),
                ) {
                    Text("Capture", color = accentColor, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                }
            }
        }
    }
}

@Composable
private fun PasskeyVerificationDialog(
    request: PasskeyPromptRequest,
    vaultUnlocked: Boolean,
    biometricEnabled: Boolean,
    onVerifyPasscode: (String) -> Boolean,
    onBiometricUnlock: () -> Unit,
    onDismiss: () -> Unit,
) {
    val qColors = LocalQBrowseColors.current
    val isCreate = request.mode == "create"
    var selectedId by remember(request.requestId) {
        mutableStateOf(request.selectedPasskeyId ?: request.matchingPasskeys.firstOrNull()?.id)
    }
    var passcode by remember(request.requestId) { mutableStateOf("") }
    var unlockError by remember(request.requestId) { mutableStateOf<String?>(null) }

    val selectedItem = remember(selectedId, request.matchingPasskeys) {
        request.matchingPasskeys.firstOrNull { it.id == selectedId } ?: request.matchingPasskeys.firstOrNull()
    }

    val ctx = LocalContext.current
    fun triggerFingerprint() {
        var c: Context? = ctx
        var activity: androidx.fragment.app.FragmentActivity? = null
        while (c != null) {
            if (c is androidx.fragment.app.FragmentActivity) { activity = c; break }
            c = (c as? android.content.ContextWrapper)?.baseContext
        }
        if (activity == null) {
            unlockError = "Biometric prompt unavailable"
            return
        }
        val auth = androidx.biometric.BiometricManager.Authenticators.BIOMETRIC_STRONG or
            androidx.biometric.BiometricManager.Authenticators.BIOMETRIC_WEAK
        if (androidx.biometric.BiometricManager.from(activity).canAuthenticate(auth) !=
            androidx.biometric.BiometricManager.BIOMETRIC_SUCCESS
        ) {
            unlockError = "No fingerprint enrolled — use PIN or passphrase"
            return
        }
        val prompt = androidx.biometric.BiometricPrompt(
            activity,
            ContextCompat.getMainExecutor(activity),
            object : androidx.biometric.BiometricPrompt.AuthenticationCallback() {
                override fun onAuthenticationSucceeded(result: androidx.biometric.BiometricPrompt.AuthenticationResult) {
                    unlockError = null
                    onBiometricUnlock()
                    if (!isCreate && selectedItem != null) {
                        request.onResolve(PasskeyPromptDecision.UseQVaultPasskey(selectedItem))
                    }
                }

                override fun onAuthenticationFailed() {
                    unlockError = "Fingerprint not recognized — try again"
                }

                override fun onAuthenticationError(errorCode: Int, errString: CharSequence) {
                    if (errorCode != androidx.biometric.BiometricPrompt.ERROR_USER_CANCELED &&
                        errorCode != androidx.biometric.BiometricPrompt.ERROR_NEGATIVE_BUTTON
                    ) {
                        unlockError = errString.toString()
                    }
                }
            },
        )
        runCatching {
            prompt.authenticate(
                androidx.biometric.BiometricPrompt.PromptInfo.Builder()
                    .setTitle(if (isCreate) "Save QVault Passkey" else "Use QVault Passkey")
                    .setSubtitle(request.rpName.ifBlank { request.rpId })
                    .setAllowedAuthenticators(auth)
                    .setConfirmationRequired(false)
                    .setNegativeButtonText("Use PIN")
                    .build(),
            )
        }.onFailure { unlockError = it.localizedMessage ?: "Biometric prompt failed" }
    }

    LaunchedEffect(request.requestId) {
        if (biometricEnabled) {
            delay(220L)
            triggerFingerprint()
        }
    }

    GlassModalDialog(
        title = if (isCreate) "Create QVault Passkey" else "Sign in with QVault Passkey",
        onDismiss = onDismiss,
        confirmLabel = if (isCreate) "Save to QVault" else "Use Passkey",
        confirmEnabled = vaultUnlocked && (isCreate || selectedItem != null),
        onConfirm = {
            if (isCreate) {
                request.onResolve(PasskeyPromptDecision.CreateInQVault)
            } else if (selectedItem != null) {
                request.onResolve(PasskeyPromptDecision.UseQVaultPasskey(selectedItem))
            }
        },
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .glassCard(
                        shape = RoundedCornerShape(14.dp),
                        backgroundColor = qColors.surfaceCard,
                        borderColor = qColors.uniformBorder,
                    )
                    .padding(horizontal = 12.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Icon(
                    imageVector = QBrowseIcons.Key,
                    contentDescription = null,
                    tint = qColors.spaceAccent,
                    modifier = Modifier.size(18.dp),
                )
                Spacer(Modifier.width(10.dp))
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = request.rpName.ifBlank { request.rpId },
                        color = qColors.textPrimary,
                        fontSize = 13.5.sp,
                        fontWeight = FontWeight.SemiBold,
                    )
                    Text(
                        text = if (isCreate) {
                            "${request.username.ifBlank { request.displayName }} • ${request.rpId}"
                        } else {
                            request.rpId
                        },
                        color = qColors.textSecondary,
                        fontSize = 11.sp,
                    )
                }
            }

            if (!isCreate && request.matchingPasskeys.isNotEmpty()) {
                request.matchingPasskeys.forEach { item ->
                    val isSelected = item.id == selectedItem?.id
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .glassCard(
                                shape = RoundedCornerShape(14.dp),
                                backgroundColor = if (isSelected) qColors.spaceAccent.copy(alpha = 0.14f) else qColors.surfaceCard,
                                borderColor = if (isSelected) qColors.spaceAccent.copy(alpha = 0.50f) else qColors.uniformBorder,
                            )
                            .bounceClick { selectedId = item.id }
                            .padding(horizontal = 12.dp, vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = item.username.ifBlank { item.title },
                                color = qColors.textPrimary,
                                fontSize = 13.sp,
                                fontWeight = FontWeight.Medium,
                            )
                            Text(
                                text = "Synced QVault Passkey",
                                color = qColors.textSecondary,
                                fontSize = 10.5.sp,
                            )
                        }
                        if (isSelected) {
                            Icon(
                                imageVector = Icons.Rounded.Check,
                                contentDescription = null,
                                tint = qColors.spaceAccent,
                                modifier = Modifier.size(16.dp),
                            )
                        }
                    }
                }
            }

            if (!vaultUnlocked) {
                Text(
                    text = "Unlock QVault with your PIN or Master Passphrase",
                    color = qColors.textSecondary,
                    fontSize = 11.5.sp,
                )
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    BasicTextField(
                        value = passcode,
                        onValueChange = {
                            passcode = it
                            unlockError = null
                        },
                        singleLine = true,
                        visualTransformation = PasswordVisualTransformation(),
                        keyboardOptions = KeyboardOptions(
                            keyboardType = KeyboardType.Password,
                            imeAction = ImeAction.Done,
                        ),
                        keyboardActions = KeyboardActions(
                            onDone = {
                                if (!onVerifyPasscode(passcode)) {
                                    unlockError = "Incorrect PIN or passphrase"
                                }
                            },
                        ),
                        textStyle = TextStyle(
                            color = qColors.textPrimary,
                            fontSize = 13.sp,
                            lineHeight = 18.sp,
                            platformStyle = PlatformTextStyle(includeFontPadding = false),
                        ),
                        cursorBrush = SolidColor(qColors.spaceAccent),
                        modifier = Modifier
                            .weight(1f)
                            .glassCard(
                                shape = RoundedCornerShape(12.dp),
                                backgroundColor = qColors.surfaceCard,
                                borderColor = qColors.uniformBorder,
                            )
                            .padding(horizontal = 12.dp, vertical = 10.dp),
                        decorationBox = { inner ->
                            Box(contentAlignment = Alignment.CenterStart) {
                                if (passcode.isEmpty()) {
                                    Text(
                                        text = "PIN / Passphrase",
                                        color = qColors.textSecondary.copy(alpha = 0.65f),
                                        fontSize = 13.sp,
                                    )
                                }
                                inner()
                            }
                        },
                    )
                    Box(
                        modifier = Modifier
                            .size(40.dp)
                            .glassCard(
                                shape = RoundedCornerShape(12.dp),
                                backgroundColor = qColors.surfaceCard,
                                borderColor = qColors.uniformBorder,
                            )
                            .bounceClick { triggerFingerprint() },
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Fingerprint,
                            contentDescription = "Unlock with fingerprint",
                            tint = qColors.spaceAccent,
                            modifier = Modifier.size(22.dp),
                        )
                    }
                    Box(
                        modifier = Modifier
                            .glassCard(
                                shape = RoundedCornerShape(12.dp),
                                backgroundColor = qColors.spaceAccent.copy(alpha = 0.18f),
                                borderColor = qColors.spaceAccent.copy(alpha = 0.45f),
                            )
                            .bounceClick {
                                if (!onVerifyPasscode(passcode)) {
                                    unlockError = "Incorrect PIN or passphrase"
                                }
                            }
                            .padding(horizontal = 14.dp, vertical = 10.dp),
                    ) {
                        Text("Unlock", color = qColors.spaceAccent, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                    }
                }
                if (!unlockError.isNullOrBlank()) {
                    Text(unlockError.orEmpty(), color = qColors.dangerRed, fontSize = 11.sp)
                }
            }

            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .glassCard(
                        shape = RoundedCornerShape(14.dp),
                        backgroundColor = qColors.surfaceCard,
                        borderColor = qColors.uniformBorder,
                    )
                    .bounceClick {
                        request.onResolve(PasskeyPromptDecision.FallbackToSystem)
                    }
                    .padding(horizontal = 12.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.Center,
            ) {
                Text(
                    text = "Use System Passkey / Hardware Security Key",
                    color = qColors.textSecondary,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.SemiBold,
                )
            }
        }
    }
}

@Composable
private fun FloatingPillOverlay(
    pillStateFlow: kotlinx.coroutines.flow.StateFlow<PillState>,
    visible: Boolean,
    isTopAddressBar: Boolean,
    tab: com.qbrowse.android.model.BrowserTab?,
    activeSpace: SpaceType,
    torActive: Boolean,
    shieldEnabled: Boolean,
    dockActions: List<DockAction>,
    spaceTabs: List<com.qbrowse.android.model.BrowserTab>,
    swipeTabsEnabled: Boolean,
    addressBarPosition: AddressBarPosition,
    onPillStateChange: (PillState) -> Unit,
    onOpenOmnibox: () -> Unit,
    onOpenSiteInfo: () -> Unit,
    onGoHome: () -> Unit,
    onRefreshOrStop: () -> Unit,
    onOpenQuickMenu: () -> Unit,
    onOpenTorPanel: () -> Unit,
    onOpenTabSwitcher: () -> Unit,
    onNewTab: () -> Unit,
    onSwipeTab: (Int) -> Unit,
    onDockAction: (DockAction) -> Unit,
    onPillMetricsChanged: (PillState, Int) -> Unit,
    modifier: Modifier = Modifier,
) {
    val pillState by pillStateFlow.collectAsState()
    var lastMeasuredPx by remember { mutableIntStateOf(0) }
    LaunchedEffect(pillState, lastMeasuredPx) {
        if (lastMeasuredPx > 0) {
            delay(180L)
            onPillMetricsChanged(pillState, lastMeasuredPx)
        }
    }
    AnimatedVisibility(
        visible = visible,
        enter = slideInVertically(
            initialOffsetY = { if (isTopAddressBar) -it / 2 else it / 2 },
            animationSpec = QBrowseMotion.SheetEnterSpring,
        ) + fadeIn(tween(QBrowseMotion.FastMs, easing = QBrowseMotion.EaseOutExpo)),
        exit = slideOutVertically(
            targetOffsetY = { if (isTopAddressBar) -it / 2 else it / 2 },
            animationSpec = tween(160, easing = QBrowseMotion.EaseOutExpo),
        ) + fadeOut(tween(140)),
        modifier = modifier,
    ) {
        val activeIdx = spaceTabs.indexOfFirst { it.id == tab?.id }
        val prevTab = if (spaceTabs.size > 1 && activeIdx > 0) {
            spaceTabs.getOrNull(activeIdx - 1)
        } else null
        val nextTab = if (spaceTabs.size > 1 && activeIdx in 0 until spaceTabs.lastIndex) {
            spaceTabs.getOrNull(activeIdx + 1)
        } else null
        MorphingBottomPill(
            tab = tab,
            activeSpace = activeSpace,
            torActive = torActive,
            shieldEnabled = shieldEnabled,
            pillState = pillState,
            dockActions = dockActions,
            tabCountInSpace = spaceTabs.size,
            webBackdrop = null,
            swipeTabsEnabled = swipeTabsEnabled,
            addressBarPosition = addressBarPosition,
            prevTabPreview = prevTab,
            nextTabPreview = nextTab,
            onPillStateChange = onPillStateChange,
            onOpenOmnibox = onOpenOmnibox,
            onOpenSiteInfo = onOpenSiteInfo,
            onGoHome = onGoHome,
            onRefreshOrStop = onRefreshOrStop,
            onOpenQuickMenu = onOpenQuickMenu,
            onOpenTorPanel = onOpenTorPanel,
            onOpenTabSwitcher = onOpenTabSwitcher,
            onNewTab = onNewTab,
            onSwipeTab = onSwipeTab,
            onDockAction = onDockAction,
            onGesturePulse = {},
            modifier = Modifier.onSizeChanged { lastMeasuredPx = it.height },
        )
    }
}

@Composable
private fun TopModeBottomNavOverlay(
    pillStateFlow: kotlinx.coroutines.flow.StateFlow<PillState>,
    baseVisible: Boolean,
    tab: com.qbrowse.android.model.BrowserTab?,
    tabCountInSpace: Int,
    onBack: () -> Unit,
    onForward: () -> Unit,
    onOpenTabs: () -> Unit,
    onNewTab: () -> Unit,
    onOpenAi: () -> Unit,
    onOpenQuickMenu: () -> Unit,
    onNavVisibilityChanged: (Boolean, Int) -> Unit,
    modifier: Modifier = Modifier,
) {
    val pillState by pillStateFlow.collectAsState()
    val isTopNavVisible = baseVisible && pillState != PillState.COLLAPSED
    var lastMeasuredPx by remember { mutableIntStateOf(0) }
    LaunchedEffect(isTopNavVisible, lastMeasuredPx) {
        if (!isTopNavVisible) {
            onNavVisibilityChanged(false, lastMeasuredPx)
        } else if (lastMeasuredPx > 0) {
            delay(180L)
            onNavVisibilityChanged(true, lastMeasuredPx)
        }
    }
    AnimatedVisibility(
        visible = isTopNavVisible,
        enter = slideInVertically(initialOffsetY = { it / 2 }, animationSpec = QBrowseMotion.SheetEnterSpring) + fadeIn(),
        exit = slideOutVertically(targetOffsetY = { it / 2 }) + fadeOut(),
        modifier = modifier,
    ) {
        TopModeBottomNavBar(
            tab = tab,
            tabCountInSpace = tabCountInSpace,
            webBackdrop = null,
            onBack = onBack,
            onForward = onForward,
            onOpenTabs = onOpenTabs,
            onNewTab = onNewTab,
            onOpenAi = onOpenAi,
            onOpenQuickMenu = onOpenQuickMenu,
            modifier = Modifier.onSizeChanged { lastMeasuredPx = it.height },
        )
    }
}

@Composable
private fun ProgressiveStatusBarBlur(
    visible: Boolean,
    statusTopDp: androidx.compose.ui.unit.Dp,
    statusTopPx: Float,
    scrollYState: androidx.compose.runtime.IntState,
    webBackdrop: BackdropSnapshot?,
    modifier: Modifier = Modifier,
) {
    if (!visible) return
    val targetAlpha by remember(statusTopPx) {
        androidx.compose.runtime.derivedStateOf {
            if (statusTopPx > 0f) ((scrollYState.intValue.toFloat() - 4f) / (statusTopPx * 1.15f)).coerceIn(0f, 1f) else 0f
        }
    }
    val statusScrimAlpha by animateFloatAsState(
        targetValue = targetAlpha,
        animationSpec = tween(220),
        label = "statusBarScrollScrimAlpha",
    )
    if (statusScrimAlpha <= 0.01f) return
    Box(
        modifier = modifier
            .fillMaxWidth()
            .height(statusTopDp + 10.dp)
            .graphicsLayer { alpha = statusScrimAlpha }
            .background(
                Brush.verticalGradient(
                    0.00f to Color(0xCC080B10),
                    0.35f to Color(0x99080B10),
                    0.65f to Color(0x52080B10),
                    0.85f to Color(0x1E080B10),
                    1.00f to Color.Transparent,
                ),
            ),
    )
}

@Composable
private fun androidx.compose.foundation.layout.BoxScope.PredictiveBackEdgePill(
    predictiveProgress: androidx.compose.animation.core.Animatable<Float, androidx.compose.animation.core.AnimationVector1D>,
    predictiveEdge: Int,
    enabled: Boolean,
    canGoBack: Boolean,
) {
    if (!enabled) return
    val show by remember {
        androidx.compose.runtime.derivedStateOf { predictiveProgress.value > 0.02f }
    }
    if (!show) return
    val qColors = LocalQBrowseColors.current
    val isRightEdge = predictiveEdge == BackEventCompat.EDGE_RIGHT
    val backDir = if (isRightEdge) -1f else 1f
    Box(
        modifier = Modifier
            .align(if (isRightEdge) Alignment.CenterEnd else Alignment.CenterStart)
            .padding(horizontal = 12.dp)
            .graphicsLayer {
                val p = predictiveProgress.value
                translationX = backDir * (-28f + p * 44f)
                val s = 0.76f + p * 0.24f
                scaleX = s
                scaleY = s
                alpha = (p * 2.4f).coerceIn(0f, 1f)
            }
            .size(46.dp)
            .glassCard(
                shape = CircleShape,
                backgroundColor = qColors.surfaceElevated,
                borderColor = qColors.spaceAccent.copy(alpha = 0.48f),
            ),
        contentAlignment = Alignment.Center,
    ) {
        Icon(
            imageVector = if (canGoBack) QBrowseIcons.ArrowLeft else QBrowseIcons.Home,
            contentDescription = null,
            tint = qColors.spaceAccent,
            modifier = Modifier.size(19.dp),
        )
    }
}

@Composable
private fun androidx.compose.foundation.layout.BoxScope.ForwardEdgePill(
    forwardProgress: androidx.compose.animation.core.Animatable<Float, androidx.compose.animation.core.AnimationVector1D>,
) {
    val show by remember {
        androidx.compose.runtime.derivedStateOf { forwardProgress.value > 0.02f }
    }
    if (!show) return
    val qColors = LocalQBrowseColors.current
    Box(
        modifier = Modifier
            .align(Alignment.CenterEnd)
            .padding(horizontal = 12.dp)
            .graphicsLayer {
                val p = forwardProgress.value
                translationX = 28f - p * 44f
                val s = 0.76f + p * 0.24f
                scaleX = s
                scaleY = s
                alpha = (p * 2.4f).coerceIn(0f, 1f)
            }
            .size(46.dp)
            .glassCard(
                shape = CircleShape,
                backgroundColor = qColors.surfaceElevated,
                borderColor = qColors.spaceAccent.copy(alpha = 0.48f),
            ),
        contentAlignment = Alignment.Center,
    ) {
        Icon(
            imageVector = QBrowseIcons.ArrowRight,
            contentDescription = null,
            tint = qColors.spaceAccent,
            modifier = Modifier.size(19.dp),
        )
    }
}

@Composable
private fun PullToRefreshPill(
    progressState: androidx.compose.runtime.FloatState,
    isRefreshing: Boolean,
    webBackdrop: BackdropSnapshot?,
    modifier: Modifier = Modifier,
) {
    val rawProgress by remember { androidx.compose.runtime.derivedStateOf { progressState.floatValue } }
    if (rawProgress <= 0.04f && !isRefreshing) return
    val qColors = LocalQBrowseColors.current
    val armed = rawProgress >= 1.0f
    val animProgress by animateFloatAsState(
        targetValue = if (isRefreshing) 1f else rawProgress.coerceIn(0f, 1.15f),
        animationSpec = spring(dampingRatio = 0.72f, stiffness = 420f),
        label = "ptrSpringProgress",
    )
    val armedScale by animateFloatAsState(
        targetValue = if (armed || isRefreshing) 1.04f else 0.94f + animProgress * 0.06f,
        animationSpec = spring(dampingRatio = 0.64f, stiffness = 480f),
        label = "ptrArmedScale",
    )
    val spinTransition = rememberInfiniteTransition(label = "ptrSpin")
    val spinAngle by spinTransition.animateFloat(
        initialValue = 0f,
        targetValue = 360f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 820, easing = LinearEasing),
            repeatMode = RepeatMode.Restart,
        ),
        label = "ptrSpinAngle",
    )
    val pulseAlpha by spinTransition.animateFloat(
        initialValue = 0.28f,
        targetValue = 0.72f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 650),
            repeatMode = RepeatMode.Reverse,
        ),
        label = "ptrPulseAlpha",
    )

    val accent = qColors.spaceAccent
    Box(
        modifier = modifier
            .graphicsLayer {
                translationY = if (isRefreshing) 4f else (animProgress - 0.25f) * 34f
                scaleX = armedScale
                scaleY = armedScale
                alpha = if (isRefreshing) 1f else (animProgress * 1.5f).coerceIn(0f, 1f)
            },
    ) {
        WebBackdropGlassContainer(
            shape = CircleShape,
            webBackdrop = webBackdrop,
            borderColor = if (armed || isRefreshing) accent.copy(alpha = if (isRefreshing) pulseAlpha else 0.78f) else null,
        ) {
            Box(
                modifier = Modifier.size(44.dp),
                contentAlignment = Alignment.Center,
            ) {
                Canvas(modifier = Modifier.size(22.dp)) {
                    val strokeW = 2.4.dp.toPx()
                    drawCircle(
                        color = Color.White.copy(alpha = 0.14f),
                        style = Stroke(width = strokeW),
                    )
                    if (isRefreshing) {
                        drawCircle(
                            color = accent.copy(alpha = pulseAlpha * 0.24f),
                            radius = size.minDimension * 0.66f,
                        )
                        drawArc(
                            color = accent,
                            startAngle = spinAngle,
                            sweepAngle = 260f,
                            useCenter = false,
                            style = Stroke(width = strokeW, cap = StrokeCap.Round),
                        )
                    } else {
                        val sweep = (animProgress.coerceIn(0f, 1f) * 300f).coerceAtLeast(20f)
                        drawArc(
                            color = if (armed) accent else Color.White.copy(alpha = 0.90f),
                            startAngle = -90f + animProgress * 180f,
                            sweepAngle = sweep,
                            useCenter = false,
                            style = Stroke(width = strokeW, cap = StrokeCap.Round),
                        )
                    }
                }
                Icon(
                    imageVector = Icons.Rounded.Refresh,
                    contentDescription = "Refresh",
                    tint = if (armed || isRefreshing) accent else Color.White.copy(alpha = 0.86f),
                    modifier = Modifier
                        .size(11.dp)
                        .graphicsLayer {
                            rotationZ = if (isRefreshing) spinAngle else animProgress * 180f
                        },
                )
            }
        }
    }
}

@Composable
private fun BurnSiteOverlay() {
    val burnProgress = remember { Animatable(0f) }
    LaunchedEffect(Unit) {
        burnProgress.animateTo(1f, tween(durationMillis = 880, easing = QBrowseMotion.EaseOutExpo))
    }
    Canvas(modifier = Modifier.fillMaxSize()) {
        val p = burnProgress.value
        val sweepY = size.height * (1f - p)
        drawRect(
            brush = Brush.verticalGradient(
                0f to Color.Transparent,
                0.55f to Color(0x55F97316).copy(alpha = (1f - p) * 0.48f),
                1f to Color(0x99EF4444).copy(alpha = (1f - p) * 0.72f),
            ),
            topLeft = androidx.compose.ui.geometry.Offset(0f, sweepY * 0.35f),
            size = androidx.compose.ui.geometry.Size(size.width, size.height),
        )
        for (i in 0 until 26) {
            val fx = ((i * 137 + 29) % 100) / 100f * size.width
            val rise = (p * size.height * (0.45f + (i % 5) * 0.14f))
            val fy = size.height - rise - (i % 7) * 40f
            val r = (3.5f + (i % 4) * 2.2f) * (1f - p * 0.65f)
            if (r > 0.5f) {
                drawCircle(
                    color = if (i % 2 == 0) Color(0xFFF97316) else Color(0xFFFBBF24),
                    radius = r,
                    center = androidx.compose.ui.geometry.Offset(fx, fy),
                    alpha = (1f - p).coerceIn(0f, 1f),
                )
            }
        }
    }
}
