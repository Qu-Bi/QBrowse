package com.qbrowse.android.viewmodel

import android.app.Application
import android.app.DownloadManager
import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.Uri
import android.os.Environment
import android.provider.Settings
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.qbrowse.android.data.AppIconManager
import com.qbrowse.android.engine.GeckoEngine
import com.qbrowse.android.data.LiveSuggestClient
import com.qbrowse.android.data.LocalAiEngine
import com.qbrowse.android.data.OfflineReadingStore
import com.qbrowse.android.data.PreferencesRepository
import com.qbrowse.android.data.resolveRestoredSpaceId
import com.qbrowse.android.data.PwaManager
import com.qbrowse.android.data.QSyncClient
import com.qbrowse.android.data.FcmTokenRegistrar
import com.qbrowse.android.data.QSyncNotificationWorker
import com.qbrowse.android.data.QSyncSession
import com.qbrowse.android.data.TorManager
import com.qbrowse.android.data.TorrentForegroundController
import com.qbrowse.android.data.VaultPinHelper
import com.qbrowse.android.model.ActiveSheet
import com.qbrowse.android.model.AddressBarPosition
import com.qbrowse.android.model.AppIconStyle
import com.qbrowse.android.model.BookmarkEntry
import com.qbrowse.android.model.BrowserTab
import com.qbrowse.android.model.BrowserUiState
import com.qbrowse.android.model.CustomSpace
import com.qbrowse.android.model.DesktopSyncedTab
import com.qbrowse.android.model.OfflineArticle
import com.qbrowse.android.model.spaceTypeFromId
import com.qbrowse.android.model.toSpaceId
import com.qbrowse.android.model.DockAction
import com.qbrowse.android.model.DownloadFileItem
import com.qbrowse.android.model.DownloadsTab
import com.qbrowse.android.model.ExperiencePreset
import com.qbrowse.android.model.HistoryEntry
import com.qbrowse.android.model.InstalledPwa
import com.qbrowse.android.model.LocalAiTier
import com.qbrowse.android.model.PendingSaveCredential
import com.qbrowse.android.model.PendingTorrentSetup
import com.qbrowse.android.model.PillState
import com.qbrowse.android.model.PinnedSite
import com.qbrowse.android.model.PushedTabItem
import com.qbrowse.android.model.QSyncAccountState
import com.qbrowse.android.model.QSyncPreferences
import com.qbrowse.android.model.QSyncProfile
import com.qbrowse.android.model.ReaderContent
import com.qbrowse.android.model.SiteCookieItem
import com.qbrowse.android.model.SiteDataSnapshot
import com.qbrowse.android.model.SmartDarkSiteMode
import com.qbrowse.android.model.SyncedDeviceInfo
import com.qbrowse.android.model.TabFolder
import com.qbrowse.android.model.filterActiveRemoteTabs
import com.qbrowse.android.model.RecentSearchEntry
import com.qbrowse.android.model.SearchEngine
import com.qbrowse.android.model.ShieldLevel
import com.qbrowse.android.model.ShieldSettings
import com.qbrowse.android.model.SiteTlsInfo
import com.qbrowse.android.model.SmartDarkSettings
import com.qbrowse.android.model.SpaceCustomization
import com.qbrowse.android.model.SpaceType
import com.qbrowse.android.model.displayLabel
import com.qbrowse.android.model.SurfaceMode
import com.qbrowse.android.model.TabSwitcherLayout
import com.qbrowse.android.model.TorConnectionState
import com.qbrowse.android.model.TorExitCountry
import com.qbrowse.android.model.TorrentFileUiItem
import com.qbrowse.android.model.TorrentSearchEngine
import com.qbrowse.android.model.TorrentUiItem
import com.qbrowse.android.model.VaultCredentialItem
import com.qbrowse.android.model.WallpaperConfig
import com.qbrowse.android.model.WallpaperPreset
import com.qbrowse.android.model.WallpaperSource
import com.qbrowse.android.model.WebAppManifestInfo
import com.qbrowse.android.model.WebContextMenuRequest
import com.qbrowse.android.model.WebPageError
import com.qbrowse.android.model.extractHost
import com.qbrowse.android.nativecore.QBrowseNativeBridge
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import java.io.File
import java.net.URLEncoder
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.UUID

sealed interface WebViewCommand {
    data class LoadUrl(val tabId: Long, val url: String) : WebViewCommand
    data class GoBack(val tabId: Long) : WebViewCommand
    data class GoForward(val tabId: Long) : WebViewCommand
    data class Reload(val tabId: Long) : WebViewCommand
    data class StopLoading(val tabId: Long) : WebViewCommand
    data class ExtractReader(val tabId: Long) : WebViewCommand
    data class SummarizeWithAi(val tabId: Long) : WebViewCommand
    data class FindInPage(val tabId: Long, val query: String) : WebViewCommand
    data class FindNext(val tabId: Long, val forward: Boolean) : WebViewCommand
    data class ClearFind(val tabId: Long) : WebViewCommand
    data class AutofillCredentials(val tabId: Long, val username: String, val password: String) : WebViewCommand
    data class CaptureScreenshot(val tabId: Long) : WebViewCommand
    data class CaptureFullPageScreenshot(val tabId: Long) : WebViewCommand
    data class CaptureRegionScreenshot(
        val tabId: Long,
        val leftFrac: Float,
        val topFrac: Float,
        val rightFrac: Float,
        val bottomFrac: Float,
    ) : WebViewCommand
    data class CaptureThumbnail(val tabId: Long) : WebViewCommand
    data class ScrollToFraction(val tabId: Long, val fraction: Float) : WebViewCommand
    data class InspectSiteData(val tabId: Long) : WebViewCommand
    data class ClearSiteStorage(val tabId: Long) : WebViewCommand
    data object ClearCache : WebViewCommand
}

class BrowserViewModel(application: Application) : AndroidViewModel(application) {
    private val prefsRepo = PreferencesRepository(application.applicationContext)
    private val torManager = TorManager(application.applicationContext, viewModelScope)
    private val localAiEngine = LocalAiEngine(application.applicationContext, viewModelScope)
    private val offlineReadingStore = OfflineReadingStore(application.applicationContext)

    private var nextTabId = 100L
    private var restoredTabsOnce = false
    private var userChangedSpaceBeforeRestore = false
    private var saveExtractedHtmlOffline = false
    private var mobileSettingsPushJob: Job? = null
    @Volatile
    private var localMobileSettingsUpdatedMs: Long = 0L

    private val _uiState = MutableStateFlow(
        BrowserUiState(
            tabs = listOf(
                BrowserTab(id = 1L, space = SpaceType.PERSONAL),
                BrowserTab(id = 2L, space = SpaceType.WORK),
                BrowserTab(id = 3L, space = SpaceType.GHOST),
            ),
            activeTabIdBySpace = mapOf(
                SpaceType.PERSONAL to 1L,
                SpaceType.WORK to 2L,
                SpaceType.GHOST to 3L,
            ),
        ),
    )
    val uiState: StateFlow<BrowserUiState> = _uiState.asStateFlow()

    private val _pillState = MutableStateFlow(PillState.DOCK_EXPANDED)
    val pillState: StateFlow<PillState> = _pillState.asStateFlow()

    private val _webCommands = MutableSharedFlow<WebViewCommand>(extraBufferCapacity = 32)
    val webCommands: SharedFlow<WebViewCommand> = _webCommands.asSharedFlow()

    @Volatile
    private var torrentEngineInitialized = false
    private val torrentInitMutex = Mutex()
    private val notifiedCompletedTorrents = mutableSetOf<String>()
    private val exportedTorrents = mutableSetOf<String>()
    private var torrentPollJob: Job? = null
    private var downloadPollJob: Job? = null
    private var suggestJob: Job? = null
    private var blockedPersistJob: Job? = null
    private var blockedFlushJob: Job? = null
    private var pendingBlockedDelta = 0L
    private var aiDownloadJob: Job? = null
    private var appUpdateJob: Job? = null
    private var activeUpdateCall: okhttp3.Call? = null
    private var scrollAccumY = 0
    private var lastScrollEventMs = 0L
    private val torrentSpeedHistory = mutableMapOf<Int, MutableList<Long>>()
    private val downloadSpeedHistory = mutableMapOf<Long, MutableList<Long>>()
    private val downloadLastBytes = mutableMapOf<Long, Long>()
    private var qSyncSession = QSyncSession()
    private var cachedIdToken: String = ""
    private var cachedIdTokenAtMs: Long = 0L
    private var foregroundSyncJob: Job? = null
    private var lastFullSyncAtMs: Long = 0L
    private var seenPushedTabIds: MutableList<String> = mutableListOf()
    private var isAppInForeground: Boolean = false
    private var vaultPinSalt: String = ""
    private var vaultPinHash: String = ""
    private var vaultUnlockedAtMs: Long = 0L
    private var pendingAiPrompt: String = ""
    private var pendingNotificationTab: Pair<String, String?>? = null
    private var pendingExternalLink: String? = null
    private var pendingExternalSearch: String? = null
    private var pendingWidgetAction: String? = null
    private val localVaultDeletedIds = mutableSetOf<String>()

    init {
        viewModelScope.launch {
            prefsRepo.preferencesFlow.collect { stored ->
                val wasFirstRestore = !restoredTabsOnce
                val tabsToUse = if (!restoredTabsOnce && stored.restoreTabsOnStartup && stored.savedTabs.isNotEmpty()) {
                    restoredTabsOnce = true
                    val maxId = stored.savedTabs.maxOfOrNull { it.id } ?: 100L
                    nextTabId = maxOf(nextTabId, maxId + 1L)
                    val nonGhost = stored.savedTabs.filter { it.space != SpaceType.GHOST }
                    val personal = nonGhost.filter { it.space == SpaceType.PERSONAL }
                        .ifEmpty { listOf(BrowserTab(id = nextTabId++, space = SpaceType.PERSONAL)) }
                    val work = nonGhost.filter { it.space == SpaceType.WORK }
                        .ifEmpty { listOf(BrowserTab(id = nextTabId++, space = SpaceType.WORK)) }
                    val ghost = listOf(BrowserTab(id = nextTabId++, space = SpaceType.GHOST))
                    personal + work + ghost
                } else {
                    restoredTabsOnce = true
                    _uiState.value.tabs
                }

                qSyncSession = stored.qSyncSession
                localVaultDeletedIds.addAll(stored.vaultDeletedIds)
                vaultPinSalt = stored.vaultPinSalt
                vaultPinHash = stored.vaultPinHash
                viewModelScope.launch(Dispatchers.IO) {
                    QBrowseNativeBridge.setPausedDomains(
                        (_uiState.value.tempPausedShieldDomains.keys + stored.pausedShieldDomains).distinct(),
                    )
                }

                _uiState.update { state ->
                    val loadedSpaces = stored.customSpaces.ifEmpty { CustomSpace.DEFAULT_SPACES }
                    val validNormalSpaceIds = loadedSpaces.map { it.id }
                    val validSpaceIds = validNormalSpaceIds + CustomSpace.GHOST_ID
                    val seededTabs = tabsToUse.toMutableList()
                    validSpaceIds.forEach { spId ->
                        if (seededTabs.none { it.effectiveSpaceId == spId }) {
                            seededTabs.add(BrowserTab(id = nextTabId++, space = spaceTypeFromId(spId), spaceId = spId))
                        }
                    }
                    val activeIdMap = validSpaceIds.associateWith { spId ->
                        val restoredId = if (wasFirstRestore && stored.restoreTabsOnStartup && stored.savedTabs.isNotEmpty()) {
                            stored.lastActiveTabIdBySpaceId[spId]
                                ?.takeIf { id -> seededTabs.any { it.id == id && it.effectiveSpaceId == spId } }
                        } else {
                            null
                        }
                        restoredId
                            ?: state.activeTabIdBySpaceId[spId]
                                ?.takeIf { id -> seededTabs.any { it.id == id && it.effectiveSpaceId == spId } }
                            ?: seededTabs.first { it.effectiveSpaceId == spId }.id
                    }
                    val activeMap = mapOf(
                        SpaceType.PERSONAL to (activeIdMap[CustomSpace.PERSONAL_ID] ?: seededTabs.first().id),
                        SpaceType.WORK to (activeIdMap[CustomSpace.WORK_ID] ?: seededTabs.first().id),
                        SpaceType.GHOST to (activeIdMap[CustomSpace.GHOST_ID] ?: seededTabs.first().id),
                    )
                    val safeActiveSpaceId = if (wasFirstRestore && !userChangedSpaceBeforeRestore) {
                        resolveRestoredSpaceId(stored.lastActiveSpaceId, validNormalSpaceIds)
                    } else if (state.activeSpaceId in validSpaceIds) {
                        state.activeSpaceId
                    } else {
                        CustomSpace.PERSONAL_ID
                    }
                    val safeLastNormalSpaceId = if (wasFirstRestore && !userChangedSpaceBeforeRestore) {
                        safeActiveSpaceId
                    } else if (state.lastNormalSpaceId in validNormalSpaceIds) {
                        state.lastNormalSpaceId
                    } else {
                        CustomSpace.PERSONAL_ID
                    }
                    state.copy(
                        showOnboarding = if (wasFirstRestore) !stored.hasCompletedOnboarding else state.showOnboarding,
                        tabs = seededTabs,
                        customSpaces = loadedSpaces,
                        tabFolders = stored.tabFolders,
                        activeSpaceId = safeActiveSpaceId,
                        activeSpace = spaceTypeFromId(safeActiveSpaceId),
                        lastNormalSpaceId = safeLastNormalSpaceId,
                        lastNormalSpace = spaceTypeFromId(safeLastNormalSpaceId),
                        activeTabIdBySpace = activeMap,
                        activeTabIdBySpaceId = activeIdMap,
                        preset = stored.preset,
                        surfaceMode = stored.surfaceMode,
                        tabSwitcherLayout = stored.tabSwitcherLayout,
                        wallpaper = stored.wallpaperConfig,
                        userAccentHex = stored.userAccentHex,
                        textHighlightHex = stored.textHighlightHex,
                        glassBlurDp = stored.glassBlurDp,
                        glassTintOpacity = stored.glassTintOpacity,
                        collapsePillOnScroll = stored.collapsePillOnScroll,
                        floatBottomPillOverPages = stored.floatBottomPillOverPages,
                        defaultDesktopMode = stored.defaultDesktopMode,
                        use24HourClock = stored.use24HourClock,
                        restoreTabsOnStartup = stored.restoreTabsOnStartup,
                        swipePillTabs = stored.swipePillTabs,
                        clipboardLinkSuggestions = stored.clipboardLinkSuggestions,
                        hideStatusBar = stored.hideStatusBar,
                        appIconStyle = stored.appIconStyle,
                        recentSearchesEnabled = stored.recentSearchesEnabled,
                        recentSearches = stored.recentSearches,
                        totalBlockedCount = maxOf(state.totalBlockedCount, stored.totalBlockedCount),
                        vaultBiometricEnabled = stored.vaultBiometricEnabled,
                        vaultHasPin = stored.vaultPinHash.isNotBlank(),
                        vaultAutoLockMinutes = stored.vaultAutoLockMinutes,
                        searchEngine = stored.searchEngine,
                        torrentSearchEngine = stored.torrentSearchEngine,
                        dockActions = stored.dockActions,
                        shieldSettings = stored.shieldSettings,
                        pausedShieldDomains = stored.pausedShieldDomains,
                        smartDarkSettings = stored.smartDarkSettings,
                        wifiOnlyTorrents = stored.wifiOnlyTorrents,
                        stopSeedingOnComplete = stored.stopSeedingOnComplete,
                        hapticsEnabled = stored.hapticsEnabled,
                        pageZoomPercent = stored.pageZoomPercent,
                        localAiTier = stored.localAiTier,
                        pinnedSites = stored.pinnedSites,
                        bookmarks = stored.bookmarks,
                        history = stored.history,
                        downloads = if (wasFirstRestore && stored.savedDownloads.isNotEmpty()) stored.savedDownloads else state.downloads,
                        vaultItems = (stored.localVaultItems + state.vaultItems)
                            .filterNot { it.id in localVaultDeletedIds }
                            .distinctBy { "${it.itemType}|${it.passkeyCredentialId ?: ""}|${it.domain.lowercase()}|${it.username.lowercase()}" },
                        qSyncAccount = state.qSyncAccount.copy(
                            isSignedIn = stored.qSyncSession.uid.isNotBlank(),
                            uid = stored.qSyncSession.uid,
                            email = stored.qSyncSession.email,
                            hasPassphrase = stored.qSyncSession.passphrase.isNotBlank(),
                            lastSyncLabel = stored.qSyncSession.lastSyncLabel,
                        ),
                        qSyncPrefs = stored.qSyncPrefs,
                        qSyncProfile = stored.qSyncProfile,
                        qSyncDeviceName = stored.qSyncDeviceName,
                        addressBarPosition = stored.addressBarPosition,
                        erasedSelectorsByHost = stored.erasedSelectorsByHost,
                        dismissedRemoteDeviceIds = stored.dismissedRemoteDeviceIds,
                        globalScratchpad = stored.globalScratchpad,
                        siteNotes = stored.siteNotes,
                        sitePermissions = stored.sitePermissions,
                        installedPwas = stored.installedPwas,
                        spaceCustomizations = stored.spaceCustomizations,
                        appLanguage = stored.appLanguage,
                        updateChannel = stored.updateChannel,
                    )
                }
                if (wasFirstRestore) {
                    if (stored.savedDownloads.any { it.status == "downloading" || it.status == "pending" || it.status == "paused" }) {
                        startDownloadPollingIfNeeded()
                    }
                    pendingNotificationTab?.let { (pendingUrl, pendingSpace) ->
                        pendingNotificationTab = null
                        openPushedTabFromNotification(pendingUrl, pendingSpace)
                    }
                    pendingExternalLink?.let { url ->
                        pendingExternalLink = null
                        openExternalLink(url)
                    }
                    pendingExternalSearch?.let { text ->
                        pendingExternalSearch = null
                        openExternalUrlOrSearch(text)
                    }
                    pendingWidgetAction?.let { action ->
                        pendingWidgetAction = null
                        handleWidgetOrShortcutAction(action)
                    }
                }
            }
        }

        viewModelScope.launch {
            val loadedOffline = offlineReadingStore.loadArticles()
            _uiState.update { it.copy(offlineArticles = loadedOffline) }
        }

        viewModelScope.launch {
            torManager.state.collect { tState ->
                _uiState.update { it.copy(torState = tState) }
            }
        }

        // Auto-sync QSync once on launch if already signed in
        viewModelScope.launch {
            val stored = prefsRepo.preferencesFlow.first()
            seenPushedTabIds = stored.seenPushedTabIds.toMutableList()
            val hasGemma = withContext(Dispatchers.IO) { localAiEngine.findGemmaModelFile() != null }
            _uiState.update { it.copy(gemmaModelLoaded = hasGemma) }
            val signedIn = stored.qSyncSession.uid.isNotBlank() && stored.qSyncSession.refreshToken.isNotBlank()
            QSyncNotificationWorker.schedule(
                getApplication<Application>().applicationContext,
                signedIn && stored.qSyncPrefs.pushNotificationsEnabled,
            )
            if (stored.qSyncPrefs.autoSyncOnLaunch && signedIn) {
                syncQSyncNow(silent = true)
            }
            if (!stored.clearedLegacyPermsV1) {
                viewModelScope.launch {
                    delay(500L)
                    GeckoEngine.clearAllPermissions(getApplication<Application>().applicationContext)
                    prefsRepo.markLegacyPermsCleared()
                }
            }
            com.qbrowse.android.data.AppUpdater.cleanupCachedUpdates(getApplication<Application>().applicationContext)
            val nowMs = System.currentTimeMillis()
            if (nowMs - stored.lastUpdateCheckMs >= 12L * 60L * 60L * 1000L) {
                delay(2500L)
                checkForAppUpdate(manual = false)
            }
        }
    }

    // --- Spaces & Tor ---

    fun switchSpace(space: SpaceType) {
        switchSpaceById(space.toSpaceId())
    }

    fun switchSpaceById(spaceId: String) {
        val cleanId = spaceId.trim().ifBlank { CustomSpace.PERSONAL_ID }
        val targetSpace = spaceTypeFromId(cleanId)
        val leavingGhostWithTor = _uiState.value.activeSpace == SpaceType.GHOST &&
            targetSpace != SpaceType.GHOST &&
            _uiState.value.torEnabledInGhost
        if (leavingGhostWithTor) {
            torManager.stopTor()
        }
        _uiState.update { state ->
            val hasTab = state.tabs.any { it.effectiveSpaceId == cleanId }
            val updatedTabs = if (hasTab) state.tabs else state.tabs + BrowserTab(id = nextTabId++, space = targetSpace, spaceId = cleanId)
            val targetTabId = state.activeTabIdBySpaceId[cleanId]
                ?.takeIf { id -> updatedTabs.any { it.id == id && it.effectiveSpaceId == cleanId } }
                ?: updatedTabs.first { it.effectiveSpaceId == cleanId }.id
            val targetTab = updatedTabs.firstOrNull { it.id == targetTabId }
            val nextNormalId = if (targetSpace != SpaceType.GHOST) cleanId else state.lastNormalSpaceId
            val nextNormal = if (targetSpace != SpaceType.GHOST) targetSpace else state.lastNormalSpace
            _pillState.value = if (targetTab?.isNewTab != false) PillState.DOCK_EXPANDED else PillState.MINIMAL
            state.copy(
                activeSpace = targetSpace,
                lastNormalSpace = nextNormal,
                activeSpaceId = cleanId,
                lastNormalSpaceId = nextNormalId,
                torEnabledInGhost = if (targetSpace != SpaceType.GHOST) false else state.torEnabledInGhost,
                torState = if (targetSpace != SpaceType.GHOST) TorConnectionState() else state.torState,
                tabs = updatedTabs,
                activeTabIdBySpace = state.activeTabIdBySpace + (targetSpace to targetTabId),
                activeTabIdBySpaceId = state.activeTabIdBySpaceId + (cleanId to targetTabId),
                statusBanner = null,
            )
        }
        if (!restoredTabsOnce) userChangedSpaceBeforeRestore = true
        if (targetSpace != SpaceType.GHOST) {
            persistLastActiveSpaceAsync(cleanId)
            persistActiveTabIdsAsync()
        }
    }

    fun toggleGhostSpace() {
        val current = _uiState.value
        val targetId = if (current.activeSpace == SpaceType.GHOST) current.lastNormalSpaceId else CustomSpace.GHOST_ID
        switchSpaceById(targetId)
    }

    fun toggleTorInGhost() {
        val nextTor = !_uiState.value.torEnabledInGhost
        if (nextTor) {
            torManager.startTor(_uiState.value.torState.exitCountry)
        } else {
            torManager.stopTor()
        }
        _uiState.update { state ->
            state.copy(
                torEnabledInGhost = nextTor,
                torState = if (!nextTor) TorConnectionState() else state.torState,
                statusBanner = if (nextTor) "Tor Onion Route starting in Ghost Space" else "Tor Onion Route stopped",
            )
        }
    }

    fun requestNewTorIdentity() {
        if (!_uiState.value.torEnabledInGhost) return
        torManager.requestNewIdentity { ok ->
            _uiState.update {
                it.copy(statusBanner = if (ok) "New Tor Identity requested (NEWNYM)" else "Tor circuit not ready yet")
            }
        }
    }

    fun setTorExitCountry(country: TorExitCountry) {
        torManager.setExitCountry(country) { ok ->
            _uiState.update {
                it.copy(
                    statusBanner = if (ok) "Tor exit node set to ${country.label}" else "Exit preference saved: ${country.label}",
                )
            }
        }
    }

    override fun onCleared() {
        torManager.stopTor()
        localAiEngine.unloadGemma()
        super.onCleared()
    }

    // --- Morphing Pill & Navigation ---

    fun setPillState(pillState: PillState) {
        _pillState.value = pillState
    }

    fun onWebScrollDelta(dy: Int, scrollY: Int = 0) {
        val current = _uiState.value
        if (!current.collapsePillOnScroll) return
        if (current.isOmniboxOpen || current.isTabSwitcherOpen || current.activeSheet != ActiveSheet.NONE) return
        val now = System.currentTimeMillis()
        if ((now - lastScrollEventMs) > 450L || (scrollAccumY > 0 && dy < 0) || (scrollAccumY < 0 && dy > 0)) {
            scrollAccumY = 0
        }
        lastScrollEventMs = now
        scrollAccumY += dy

        val curPill = _pillState.value
        if (curPill != PillState.COLLAPSED && scrollAccumY >= 72 && scrollY > 40) {
            scrollAccumY = 0
            _pillState.value = PillState.COLLAPSED
        } else if (curPill == PillState.COLLAPSED && (scrollAccumY <= -220 || scrollY <= 16)) {
            scrollAccumY = 0
            _pillState.value = PillState.MINIMAL
        }
    }

    fun swipeTabRelative(delta: Int) {
        val state = _uiState.value
        val spaceTabs = state.activeTabsInSpace
        if (spaceTabs.size <= 1) return
        val currentIdx = spaceTabs.indexOfFirst { it.id == state.activeTab?.id }.coerceAtLeast(0)
        val nextIdx = (currentIdx + delta).coerceIn(0, spaceTabs.lastIndex)
        if (nextIdx != currentIdx) {
            selectTab(spaceTabs[nextIdx].id)
        }
    }

    fun navigateBackOrCloseActiveTab(): Boolean {
        val state = _uiState.value
        val tab = state.activeTab ?: return false
        if (tab.canGoBack) {
            _webCommands.tryEmit(WebViewCommand.GoBack(tab.id))
            return true
        }
        if (!tab.isNewTab) {
            if (state.activeTabsInSpace.size > 1) {
                closeTab(tab.id)
            } else {
                openTabSwitcher()
            }
            return true
        }
        return false
    }

    fun openTabSwitcher() {
        _uiState.update { it.copy(isTabSwitcherOpen = true, activeSheet = ActiveSheet.NONE, isOmniboxOpen = false) }
    }

    fun closeTabSwitcher() {
        _uiState.update { it.copy(isTabSwitcherOpen = false) }
    }

    fun openOmnibox() {
        _uiState.update { it.copy(isOmniboxOpen = true, activeSheet = ActiveSheet.NONE, liveSuggestions = emptyList()) }
        viewModelScope.launch {
            LiveSuggestClient.prewarm(_uiState.value.searchEngine)
        }
    }

    fun closeOmnibox() {
        suggestJob?.cancel()
        _uiState.update { it.copy(isOmniboxOpen = false, liveSuggestions = emptyList()) }
    }

    fun onOmniboxQueryChanged(query: String) {
        suggestJob?.cancel()
        if (query.trim().length < 2 || query.startsWith("http://") || query.startsWith("https://")) {
            _uiState.update { it.copy(liveSuggestions = emptyList()) }
            return
        }
        val engine = _uiState.value.searchEngine
        suggestJob = viewModelScope.launch {
            delay(35L)
            val results = LiveSuggestClient.fetchSuggestions(query, engine)
            _uiState.update { it.copy(liveSuggestions = results) }
        }
    }

    fun openSheet(sheet: ActiveSheet, downloadsTab: DownloadsTab? = null) {
        _uiState.update { state ->
            val isHome = state.activeTab?.isNewTab != false
            val shouldAutoLockVault = sheet == ActiveSheet.QVAULT &&
                state.vaultUnlocked &&
                state.vaultAutoLockMinutes > 0 &&
                (System.currentTimeMillis() - vaultUnlockedAtMs) > state.vaultAutoLockMinutes * 60_000L
            if (!isHome && _pillState.value == PillState.DOCK_EXPANDED) {
                _pillState.value = PillState.MINIMAL
            }
            state.copy(
                activeSheet = sheet,
                downloadsTab = downloadsTab ?: state.downloadsTab,
                isOmniboxOpen = false,
                vaultUnlocked = if (shouldAutoLockVault) false else state.vaultUnlocked,
            )
        }
        if (sheet == ActiveSheet.DOWNLOADS && (downloadsTab == DownloadsTab.TORRENTS || _uiState.value.downloadsTab == DownloadsTab.TORRENTS)) {
            ensureTorrentEngineStarted()
        }
        if (sheet == ActiveSheet.LOCAL_AI) {
            _uiState.update { it.copy(gemmaModelLoaded = localAiEngine.findGemmaModelFile() != null) }
            refreshGeminiNanoStatus()
        }
    }

    fun closeSheet() {
        _uiState.update { state ->
            val lockOnClose = state.activeSheet == ActiveSheet.QVAULT && state.vaultAutoLockMinutes == 0
            state.copy(
                activeSheet = ActiveSheet.NONE,
                vaultUnlocked = if (lockOnClose) false else state.vaultUnlocked,
            )
        }
    }

    fun selectDownloadsTab(tab: DownloadsTab) {
        _uiState.update { it.copy(downloadsTab = tab) }
        if (tab == DownloadsTab.TORRENTS) {
            ensureTorrentEngineStarted()
        }
    }

    fun updateSpaceCustomization(space: SpaceType, custom: SpaceCustomization) {
        val current = _uiState.value.spaceCustomizations.toMutableMap()
        if (custom.customLabel.isBlank() && custom.accentHex.isBlank() && custom.iconId.isBlank()) {
            current.remove(space)
        } else {
            current[space] = custom
        }
        _uiState.update { it.copy(spaceCustomizations = current) }
        viewModelScope.launch { prefsRepo.setSpaceCustomizations(current) }
    }

    fun resetSpaceCustomization(space: SpaceType) {
        val current = _uiState.value.spaceCustomizations.toMutableMap()
        current.remove(space)
        _uiState.update { it.copy(spaceCustomizations = current, statusBanner = "Reset ${space.label} customization") }
        viewModelScope.launch { prefsRepo.setSpaceCustomizations(current) }
    }

    fun addCustomSpace(name: String, icon: String = "Layers", accentHex: String = "") {
        val current = _uiState.value.customSpaces
        if (current.size >= CustomSpace.MAX_SPACES) {
            _uiState.update { it.copy(statusBanner = "Maximum of ${CustomSpace.MAX_SPACES} workspaces allowed") }
            return
        }
        val cleanName = name.trim().ifBlank { "New Space" }.take(24)
        val newSpace = CustomSpace(
            id = "space_${System.currentTimeMillis()}",
            name = cleanName,
            icon = icon.ifBlank { "Layers" },
            showGitHub = false,
            isBuiltIn = false,
            accentHex = accentHex.trim(),
        )
        val updatedSpaces = current + newSpace
        val freshTab = BrowserTab(id = nextTabId++, space = SpaceType.PERSONAL, spaceId = newSpace.id)
        _uiState.update { state ->
            state.copy(
                customSpaces = updatedSpaces,
                tabs = state.tabs + freshTab,
                activeTabIdBySpaceId = state.activeTabIdBySpaceId + (newSpace.id to freshTab.id),
                statusBanner = "Workspace \"$cleanName\" created",
            )
        }
        persistCustomSpacesAndSync(updatedSpaces)
        persistTabsAsync()
    }

    fun updateCustomSpace(spaceId: String, name: String, icon: String, accentHex: String) {
        val cleanName = name.trim().take(24)
        val updatedSpaces = _uiState.value.customSpaces.map { sp ->
            if (sp.id == spaceId) {
                sp.copy(
                    name = cleanName.ifBlank { sp.name },
                    icon = icon.ifBlank { sp.icon },
                    accentHex = accentHex.trim(),
                )
            } else {
                sp
            }
        }
        _uiState.update { it.copy(customSpaces = updatedSpaces) }
        persistCustomSpacesAndSync(updatedSpaces)
    }

    fun removeCustomSpace(spaceId: String) {
        if (spaceId == CustomSpace.PERSONAL_ID) return
        val state = _uiState.value
        val updatedSpaces = state.customSpaces.filterNot { it.id == spaceId }
        if (updatedSpaces.size == state.customSpaces.size) return
        val migratedTabs = state.tabs.map { tab ->
            if (tab.effectiveSpaceId == spaceId) {
                tab.copy(space = SpaceType.PERSONAL, spaceId = CustomSpace.PERSONAL_ID)
            } else {
                tab
            }
        }
        val personalTabs = migratedTabs.filter { it.effectiveSpaceId == CustomSpace.PERSONAL_ID }
        val nextActiveId = if (state.activeSpaceId == spaceId) CustomSpace.PERSONAL_ID else state.activeSpaceId
        val nextLastNormalId = if (state.lastNormalSpaceId == spaceId) CustomSpace.PERSONAL_ID else state.lastNormalSpaceId
        val nextTabMap = state.activeTabIdBySpaceId.toMutableMap().apply {
            remove(spaceId)
            if (get(CustomSpace.PERSONAL_ID) == null && personalTabs.isNotEmpty()) {
                put(CustomSpace.PERSONAL_ID, personalTabs.first().id)
            }
        }
        _uiState.update { cur ->
            cur.copy(
                customSpaces = updatedSpaces,
                tabs = migratedTabs,
                activeSpaceId = nextActiveId,
                lastNormalSpaceId = nextLastNormalId,
                activeSpace = spaceTypeFromId(nextActiveId),
                activeTabIdBySpaceId = nextTabMap,
                statusBanner = "Workspace removed • Open tabs moved to Personal",
            )
        }
        persistCustomSpacesAndSync(updatedSpaces)
        persistTabsAsync()
        if (state.activeSpaceId == spaceId || state.lastNormalSpaceId == spaceId) {
            persistLastActiveSpaceAsync(CustomSpace.PERSONAL_ID)
        }
    }

    fun reorderCustomSpace(spaceId: String, delta: Int) {
        val list = _uiState.value.customSpaces.toMutableList()
        val idx = list.indexOfFirst { it.id == spaceId }
        if (idx < 0) return
        val target = (idx + delta).coerceIn(0, list.lastIndex)
        if (target == idx) return
        val item = list.removeAt(idx)
        list.add(target, item)
        _uiState.update { it.copy(customSpaces = list) }
        persistCustomSpacesAndSync(list)
    }

    private fun persistCustomSpacesAndSync(spaces: List<CustomSpace>) {
        viewModelScope.launch {
            prefsRepo.setCustomSpaces(spaces)
            val session = qSyncSession
            if (session.uid.isNotBlank() && session.refreshToken.isNotBlank() && session.passphrase.isNotBlank()) {
                val tok = QSyncClient.refreshIdToken(session.refreshToken)
                if (tok.ok) {
                    QSyncClient.pushCustomSpacesToSettings(session.uid, tok.idToken, session.passphrase, spaces)
                    val devId = getAndroidSyncDeviceId()
                    QSyncClient.pushAndroidTabs(session.uid, tok.idToken, session.passphrase, devId, _uiState.value.tabs, spaces)
                }
            }
        }
    }

    fun moveTabToSpace(tabId: Long, targetSpace: SpaceType) {
        moveTabToSpaceId(tabId, targetSpace.toSpaceId())
    }

    fun moveTabToSpaceId(tabId: Long, targetSpaceId: String) {
        val state = _uiState.value
        val tab = state.tabs.firstOrNull { it.id == tabId } ?: return
        val sourceSpaceId = tab.effectiveSpaceId
        if (sourceSpaceId == targetSpaceId) return
        val targetSpace = spaceTypeFromId(targetSpaceId)
        val movedTab = tab.copy(space = targetSpace, spaceId = targetSpaceId)
        val remaining = state.tabs.map { if (it.id == tabId) movedTab else it }.toMutableList()
        var sourceReplacementId: Long? = null
        if (remaining.none { it.effectiveSpaceId == sourceSpaceId }) {
            val fresh = BrowserTab(id = nextTabId++, space = tab.space, spaceId = sourceSpaceId)
            remaining.add(fresh)
            sourceReplacementId = fresh.id
        }
        val nextActiveSource = if (state.activeTabIdBySpaceId[sourceSpaceId] == tabId) {
            sourceReplacementId ?: remaining.firstOrNull { it.effectiveSpaceId == sourceSpaceId }?.id
        } else {
            state.activeTabIdBySpaceId[sourceSpaceId]
        }
        val nextActiveIdMap = state.activeTabIdBySpaceId.toMutableMap().apply {
            if (nextActiveSource != null) put(sourceSpaceId, nextActiveSource)
            put(targetSpaceId, tabId)
        }
        val targetLabel = if (targetSpace == SpaceType.GHOST) {
            SpaceType.GHOST.displayLabel(state.spaceCustomizations)
        } else {
            state.customSpaces.firstOrNull { it.id == targetSpaceId }?.name ?: targetSpace.displayLabel(state.spaceCustomizations)
        }
        _uiState.update {
            it.copy(
                tabs = remaining,
                activeTabIdBySpace = it.activeTabIdBySpace + (targetSpace to tabId),
                activeTabIdBySpaceId = nextActiveIdMap,
                statusBanner = "Moved tab to $targetLabel",
            )
        }
        persistTabsAsync()
    }

    // --- Tabs Management ---

    fun newTab(space: SpaceType = _uiState.value.activeSpace, url: String = "", spaceId: String = _uiState.value.activeSpaceId) {
        val effectiveSpaceId = if (space == SpaceType.GHOST) CustomSpace.GHOST_ID else spaceId.ifBlank { space.toSpaceId() }
        val resolvedSpace = spaceTypeFromId(effectiveSpaceId)
        val newId = nextTabId++
        val normalized = if (url.isBlank()) "" else normalizeInputToUrl(url)
        val isGhostGame = normalized.equals("qbrowse://ghost", ignoreCase = true)
        val tab = BrowserTab(
            id = newId,
            space = resolvedSpace,
            spaceId = effectiveSpaceId,
            url = normalized,
            title = when {
                normalized.isBlank() -> "New Tab"
                isGhostGame -> "Ghost Hop"
                else -> extractHost(normalized).ifBlank { normalized }
            },
            isDesktopMode = _uiState.value.defaultDesktopMode,
        )
        _uiState.update { state ->
            _pillState.value = if (normalized.isBlank()) PillState.DOCK_EXPANDED else PillState.MINIMAL
            state.copy(
                activeSpace = resolvedSpace,
                activeSpaceId = effectiveSpaceId,
                lastNormalSpace = if (resolvedSpace != SpaceType.GHOST) resolvedSpace else state.lastNormalSpace,
                lastNormalSpaceId = if (resolvedSpace != SpaceType.GHOST) effectiveSpaceId else state.lastNormalSpaceId,
                tabs = state.tabs + tab,
                activeTabIdBySpace = state.activeTabIdBySpace + (resolvedSpace to newId),
                activeTabIdBySpaceId = state.activeTabIdBySpaceId + (effectiveSpaceId to newId),
                activeSheet = ActiveSheet.NONE,
                isTabSwitcherOpen = false,
                isOmniboxOpen = false,
                isReaderOpen = false,
                isFindInPageOpen = false,
                isQrScannerOpen = false,
                webContextMenu = null,
            )
        }
        persistTabsAsync()
        if (!restoredTabsOnce) userChangedSpaceBeforeRestore = true
        if (resolvedSpace != SpaceType.GHOST) {
            persistLastActiveSpaceAsync(effectiveSpaceId)
        }
        if (normalized.isNotBlank() && !isGhostGame) {
            _webCommands.tryEmit(WebViewCommand.LoadUrl(newId, normalized))
        }
    }

    fun selectTab(tabId: Long) {
        val tab = _uiState.value.tabs.firstOrNull { it.id == tabId } ?: return
        val spId = tab.effectiveSpaceId
        _uiState.update { state ->
            val now = System.currentTimeMillis()
            _pillState.value = if (tab.isNewTab) PillState.DOCK_EXPANDED else PillState.MINIMAL
            state.copy(
                tabs = state.tabs.map { t ->
                    if (t.id == tabId) t.copy(isHibernated = false, lastActiveAt = now) else t
                },
                activeSpace = tab.space,
                activeSpaceId = spId,
                lastNormalSpace = if (tab.space != SpaceType.GHOST) tab.space else state.lastNormalSpace,
                lastNormalSpaceId = if (tab.space != SpaceType.GHOST) spId else state.lastNormalSpaceId,
                activeTabIdBySpace = state.activeTabIdBySpace + (tab.space to tabId),
                activeTabIdBySpaceId = state.activeTabIdBySpaceId + (spId to tabId),
                isTabSwitcherOpen = false,
                isOmniboxOpen = false,
            )
        }
        if (!restoredTabsOnce) userChangedSpaceBeforeRestore = true
        if (tab.space != SpaceType.GHOST) {
            persistLastActiveSpaceAsync(spId)
        }
        persistActiveTabIdsAsync()
    }

    fun closeTab(tabId: Long) {
        val prev = _uiState.value
        val targetTab = prev.tabs.firstOrNull { it.id == tabId }
        val targetSpaceId = targetTab?.effectiveSpaceId ?: CustomSpace.PERSONAL_ID
        val remainingInTarget = if (targetTab != null) prev.tabs.filter { it.id != tabId && it.effectiveSpaceId == targetSpaceId } else emptyList()
        val stoppingGhostTor = targetTab?.space == SpaceType.GHOST && remainingInTarget.isEmpty() && prev.torEnabledInGhost
        if (stoppingGhostTor) {
            torManager.stopTor()
        }
        _uiState.update { state ->
            val target = state.tabs.firstOrNull { it.id == tabId } ?: return@update state
            val spId = target.effectiveSpaceId
            val remaining = state.tabs.filterNot { it.id == tabId }
            val spaceTabs = remaining.filter { it.effectiveSpaceId == spId }
            val finalTabs = if (spaceTabs.isEmpty()) {
                remaining + BrowserTab(id = nextTabId++, space = target.space, spaceId = spId)
            } else {
                remaining
            }
            val nextActive = finalTabs.lastOrNull { it.effectiveSpaceId == spId }?.id ?: finalTabs.first().id
            val nextTab = finalTabs.firstOrNull { it.id == nextActive }
            val nextClosed = if (target.space != SpaceType.GHOST && !target.isNewTab) {
                (listOf(target) + state.recentlyClosedTabs).take(10)
            } else {
                state.recentlyClosedTabs
            }
            if (nextTab?.isNewTab != false) _pillState.value = PillState.DOCK_EXPANDED
            state.copy(
                tabs = finalTabs,
                activeTabIdBySpace = state.activeTabIdBySpace + (target.space to nextActive),
                activeTabIdBySpaceId = state.activeTabIdBySpaceId + (spId to nextActive),
                recentlyClosedTabs = nextClosed,
                pageErrorsByTabId = state.pageErrorsByTabId - tabId,
                pwaManifestByTabId = state.pwaManifestByTabId - tabId,
                torEnabledInGhost = if (stoppingGhostTor) false else state.torEnabledInGhost,
                torState = if (stoppingGhostTor) TorConnectionState() else state.torState,
            )
        }
        persistTabsAsync()
    }

    fun reopenLastClosedTab() {
        val closed = _uiState.value.recentlyClosedTabs.firstOrNull() ?: return
        _uiState.update { it.copy(recentlyClosedTabs = it.recentlyClosedTabs.drop(1)) }
        newTab(space = closed.space, url = closed.url, spaceId = closed.effectiveSpaceId)
    }

    fun closeAllTabsInActiveSpace() {
        val space = _uiState.value.activeSpace
        val spaceId = _uiState.value.activeSpaceId
        val spaceLabel = _uiState.value.activeSpaceDisplayName
        if (space == SpaceType.GHOST && _uiState.value.torEnabledInGhost) {
            torManager.stopTor()
        }
        val newId = nextTabId++
        _uiState.update { state ->
            val toClose = state.tabs.filter { it.effectiveSpaceId == spaceId && it.space != SpaceType.GHOST && !it.isNewTab }
            val remaining = state.tabs.filterNot { it.effectiveSpaceId == spaceId }
            val fresh = BrowserTab(id = newId, space = space, spaceId = spaceId)
            _pillState.value = PillState.DOCK_EXPANDED
            state.copy(
                tabs = remaining + fresh,
                activeTabIdBySpace = state.activeTabIdBySpace + (space to newId),
                activeTabIdBySpaceId = state.activeTabIdBySpaceId + (spaceId to newId),
                recentlyClosedTabs = (toClose.reversed() + state.recentlyClosedTabs).take(10),
                torEnabledInGhost = if (space == SpaceType.GHOST) false else state.torEnabledInGhost,
                torState = if (space == SpaceType.GHOST) TorConnectionState() else state.torState,
                statusBanner = "Closed all tabs in $spaceLabel",
            )
        }
        persistTabsAsync()
    }

    fun openDesktopSyncedTab(synced: DesktopSyncedTab) {
        newTab(space = synced.space, url = synced.url, spaceId = synced.effectiveSpaceId)
    }

    fun navigateActiveTab(rawInput: String) {
        val trimmed = rawInput.trim()
        if (trimmed.isEmpty()) return
        if (trimmed.startsWith("magnet:?", ignoreCase = true)) {
            _uiState.update { it.copy(isOmniboxOpen = false) }
            addMagnetTorrent(trimmed)
            openSheet(ActiveSheet.DOWNLOADS, DownloadsTab.TORRENTS)
            return
        }
        val tab = _uiState.value.activeTab ?: return
        if (tab.space != SpaceType.GHOST && _uiState.value.recentSearchesEnabled && isSearchQueryInput(trimmed)) {
            recordRecentSearch(trimmed, tab.space, tab.effectiveSpaceId)
        }
        val resolvedUrl = normalizeInputToUrl(trimmed)
        val isGhostGame = resolvedUrl.equals("qbrowse://ghost", ignoreCase = true)
        _pillState.value = PillState.MINIMAL
        _uiState.update { state ->
            state.copy(
                isOmniboxOpen = false,
                liveSuggestions = emptyList(),
                pageErrorsByTabId = state.pageErrorsByTabId - tab.id,
                tabs = state.tabs.map {
                    if (it.id == tab.id) {
                        it.copy(
                            url = resolvedUrl,
                            title = if (isGhostGame) "Ghost Hop" else it.title,
                            isLoading = !isGhostGame,
                            progress = if (isGhostGame) 1f else 0.1f,
                        )
                    } else {
                        it
                    }
                },
            )
        }
        if (!isGhostGame) {
            QBrowseNativeBridge.setTabContext(tab.id, resolvedUrl, tab.space == SpaceType.GHOST)
            _webCommands.tryEmit(WebViewCommand.LoadUrl(tab.id, resolvedUrl))
        }
        persistTabsAsync()
    }

    fun onDockAction(action: DockAction) {
        val tab = _uiState.value.activeTab
        when (action) {
            DockAction.BACK -> if (tab != null) _webCommands.tryEmit(WebViewCommand.GoBack(tab.id))
            DockAction.FORWARD -> if (tab != null) _webCommands.tryEmit(WebViewCommand.GoForward(tab.id))
            DockAction.TABS -> openTabSwitcher()
            DockAction.AI -> {
                openSheet(ActiveSheet.LOCAL_AI)
                if (tab != null && !tab.isNewTab) {
                    _webCommands.tryEmit(WebViewCommand.SummarizeWithAi(tab.id))
                }
            }
            DockAction.DOWNLOADS -> openSheet(ActiveSheet.DOWNLOADS)
            DockAction.READER -> if (tab != null && !tab.isNewTab) {
                _webCommands.tryEmit(WebViewCommand.ExtractReader(tab.id))
            }
            DockAction.VAULT -> openSheet(ActiveSheet.QVAULT)
            DockAction.SHARE -> { /* Handled by Activity chooser */ }
            DockAction.MENU -> openSheet(ActiveSheet.QUICK_MENU)
        }
    }

    fun refreshOrStopActiveTab() {
        val tab = _uiState.value.activeTab ?: return
        if (tab.isNewTab) return
        val err = _uiState.value.pageErrorsByTabId[tab.id]
        if (err != null) {
            retryActiveTabError()
            return
        }
        if (tab.isLoading) {
            _webCommands.tryEmit(WebViewCommand.StopLoading(tab.id))
        } else {
            _webCommands.tryEmit(WebViewCommand.Reload(tab.id))
        }
    }

    fun setTabPageError(tabId: Long, error: WebPageError?) {
        _uiState.update { state ->
            val next = if (error == null) {
                state.pageErrorsByTabId - tabId
            } else {
                state.pageErrorsByTabId + (tabId to error)
            }
            state.copy(
                pageErrorsByTabId = next,
                tabs = if (error != null) {
                    state.tabs.map {
                        if (it.id == tabId) it.copy(isLoading = false, progress = 1f) else it
                    }
                } else {
                    state.tabs
                },
            )
        }
    }

    fun retryActiveTabError() {
        val tab = _uiState.value.activeTab ?: return
        val err = _uiState.value.pageErrorsByTabId[tab.id]
        val target = err?.url?.takeIf { it.isNotBlank() } ?: tab.url
        setTabPageError(tab.id, null)
        if (target.isNotBlank()) {
            _webCommands.tryEmit(WebViewCommand.LoadUrl(tab.id, target))
        }
    }

    fun navigateHome() {
        val tab = _uiState.value.activeTab ?: return
        _pillState.value = PillState.DOCK_EXPANDED
        if (tab.isNewTab) return
        _uiState.update { state ->
            state.copy(
                isFindInPageOpen = false,
                pageErrorsByTabId = state.pageErrorsByTabId - tab.id,
                tabs = state.tabs.map {
                    if (it.id == tab.id) {
                        it.copy(url = "", title = "New Tab", isLoading = false, progress = 0f)
                    } else {
                        it
                    }
                },
            )
        }
        persistTabsAsync()
    }

    fun toggleDesktopUserAgent() {
        val tab = _uiState.value.activeTab ?: return
        _uiState.update { state ->
            state.copy(
                tabs = state.tabs.map {
                    if (it.id == tab.id) it.copy(isDesktopMode = !it.isDesktopMode) else it
                },
                activeSheet = ActiveSheet.NONE,
            )
        }
        if (!tab.isNewTab) {
            _webCommands.tryEmit(WebViewCommand.Reload(tab.id))
        }
    }

    fun updateTabNavigationState(
        tabId: Long,
        url: String,
        title: String,
        isLoading: Boolean,
        progress: Float,
        canGoBack: Boolean,
        canGoForward: Boolean,
    ) {
        val targetTab = _uiState.value.tabs.firstOrNull { it.id == tabId }
        val cleanTitle = title.ifBlank { extractHost(url).ifBlank { "Page" } }
        val urlChanged = targetTab == null || targetTab.url != url
        val titleChanged = targetTab == null || targetTab.title != cleanTitle
        val finishedLoading = targetTab != null && targetTab.isLoading && !isLoading
        val progressTinyStep = targetTab != null &&
            targetTab.url == url &&
            targetTab.title == cleanTitle &&
            targetTab.isLoading == isLoading &&
            targetTab.canGoBack == canGoBack &&
            targetTab.canGoForward == canGoForward &&
            kotlin.math.abs(progress - targetTab.progress) < 0.08f &&
            progress > 0.14f && progress < 0.99f
        if (progressTinyStep) return

        val now = System.currentTimeMillis()
        _uiState.update { state ->
            val oldTab = state.tabs.firstOrNull { it.id == tabId }
            val oldHost = oldTab?.url?.let { extractHost(it).lowercase() }.orEmpty()
            val newHost = extractHost(url).lowercase()
            val hostChanged = oldHost.isNotBlank() && newHost.isNotBlank() && oldHost != newHost
            state.copy(
                pwaManifestByTabId = if (hostChanged) state.pwaManifestByTabId - tabId else state.pwaManifestByTabId,
                tabs = state.tabs.map { tab ->
                    if (tab.id == tabId) {
                        tab.copy(
                            url = url,
                            title = cleanTitle,
                            isLoading = isLoading,
                            progress = progress,
                            canGoBack = canGoBack,
                            canGoForward = canGoForward,
                            lastVisitedMs = if (tab.url != url) now else tab.lastVisitedMs,
                        )
                    } else tab
                },
            )
        }
        if (!isLoading && url.startsWith("http") && targetTab != null && targetTab.space != SpaceType.GHOST &&
            (finishedLoading || urlChanged || titleChanged)
        ) {
            recordHistoryEntry(url, cleanTitle, targetTab.space, targetTab.effectiveSpaceId)
            persistTabsAsync()
        }
    }

    fun incrementBlockedCount(count: Long) {
        pendingBlockedDelta += count.coerceAtLeast(1L)
        if (blockedFlushJob?.isActive == true) return
        blockedFlushJob = viewModelScope.launch {
            delay(400L)
            val delta = pendingBlockedDelta
            pendingBlockedDelta = 0L
            if (delta <= 0L) return@launch
            var newTotal = 0L
            _uiState.update { state ->
                val activeId = state.activeTab?.id
                newTotal = state.totalBlockedCount + delta
                state.copy(
                    totalBlockedCount = newTotal,
                    tabs = if (activeId != null) {
                        state.tabs.map { tab ->
                            if (tab.id == activeId) tab.copy(blockedCount = tab.blockedCount + delta.toInt()) else tab
                        }
                    } else {
                        state.tabs
                    },
                )
            }
            blockedPersistJob?.cancel()
            blockedPersistJob = viewModelScope.launch {
                delay(1_200L)
                prefsRepo.setTotalBlockedCount(newTotal)
            }
        }
    }

    // --- Find in Page ---

    fun openFindInPage() {
        _uiState.update { it.copy(isFindInPageOpen = true, activeSheet = ActiveSheet.NONE, findQuery = "", findMatchCount = 0, findActiveOrdinal = 0) }
    }

    fun closeFindInPage() {
        val tabId = _uiState.value.activeTab?.id
        if (tabId != null) _webCommands.tryEmit(WebViewCommand.ClearFind(tabId))
        _uiState.update { it.copy(isFindInPageOpen = false, findQuery = "", findMatchCount = 0, findActiveOrdinal = 0) }
    }

    fun updateFindQuery(q: String) {
        _uiState.update { it.copy(findQuery = q) }
        val tabId = _uiState.value.activeTab?.id ?: return
        if (q.isEmpty()) {
            _webCommands.tryEmit(WebViewCommand.ClearFind(tabId))
            _uiState.update { it.copy(findMatchCount = 0, findActiveOrdinal = 0) }
        } else {
            _webCommands.tryEmit(WebViewCommand.FindInPage(tabId, q))
        }
    }

    fun findNext(forward: Boolean) {
        val tabId = _uiState.value.activeTab?.id ?: return
        _webCommands.tryEmit(WebViewCommand.FindNext(tabId, forward))
    }

    fun updateFindResult(activeOrdinal: Int, numberOfMatches: Int) {
        _uiState.update { it.copy(findActiveOrdinal = activeOrdinal, findMatchCount = numberOfMatches) }
    }

    // --- Customizable Pinned Shortcuts ---

    private fun syncPinnedSitesInBackground(sites: List<PinnedSite>) {
        val session = qSyncSession
        if (session.uid.isBlank() || session.refreshToken.isBlank() || session.passphrase.isBlank()) return
        if (!_uiState.value.qSyncPrefs.syncPinnedApps) return
        viewModelScope.launch {
            val tok = QSyncClient.refreshIdToken(session.refreshToken)
            if (tok.ok && tok.idToken.isNotBlank()) {
                QSyncClient.pushPinnedSites(session.uid, tok.idToken, session.passphrase, sites)
            }
        }
    }

    fun addPinnedSite(title: String, url: String) {
        val resolved = normalizeInputToUrl(url)
        val cleanTitle = title.trim().ifBlank { extractHost(resolved).ifBlank { "Shortcut" } }
        val activeSpId = if (_uiState.value.activeSpace == SpaceType.GHOST) CustomSpace.PERSONAL_ID else _uiState.value.activeSpaceId
        val item = PinnedSite(
            id = "pin_${UUID.randomUUID().toString().take(8)}",
            title = cleanTitle,
            url = resolved,
            space = spaceTypeFromId(activeSpId),
            spaceId = activeSpId,
        )
        val updated = _uiState.value.pinnedSites + item
        _uiState.update { it.copy(pinnedSites = updated) }
        viewModelScope.launch { prefsRepo.setPinnedSites(updated) }
        syncPinnedSitesInBackground(updated)
    }

    fun updatePinnedSite(id: String, title: String, url: String) {
        val resolved = normalizeInputToUrl(url)
        val cleanTitle = title.trim().ifBlank { extractHost(resolved).ifBlank { "Shortcut" } }
        val updated = _uiState.value.pinnedSites.map {
            if (it.id == id) it.copy(title = cleanTitle, url = resolved, spaceId = it.effectiveSpaceId) else it
        }
        _uiState.update { it.copy(pinnedSites = updated) }
        viewModelScope.launch { prefsRepo.setPinnedSites(updated) }
        syncPinnedSitesInBackground(updated)
    }

    fun removePinnedSite(id: String) {
        val updated = _uiState.value.pinnedSites.filterNot { it.id == id }
        _uiState.update { it.copy(pinnedSites = updated) }
        viewModelScope.launch { prefsRepo.setPinnedSites(updated) }
        syncPinnedSitesInBackground(updated)
    }

    fun movePinnedSite(id: String, delta: Int) {
        val allPins = _uiState.value.pinnedSites.toMutableList()
        val item = allPins.firstOrNull { it.id == id } ?: return
        val spId = item.effectiveSpaceId
        val spaceIndices = allPins.indices.filter { allPins[it].effectiveSpaceId == spId }
        val localIdx = spaceIndices.indexOfFirst { allPins[it].id == id }
        if (localIdx < 0) return
        val localTarget = (localIdx + delta).coerceIn(0, spaceIndices.lastIndex)
        if (localTarget == localIdx) return
        val spaceItems = spaceIndices.map { allPins[it] }.toMutableList()
        val moved = spaceItems.removeAt(localIdx)
        spaceItems.add(localTarget, moved)
        spaceIndices.forEachIndexed { i, origIdx -> allPins[origIdx] = spaceItems[i] }
        _uiState.update { it.copy(pinnedSites = allPins) }
        viewModelScope.launch { prefsRepo.setPinnedSites(allPins) }
        syncPinnedSitesInBackground(allPins)
    }

    // --- History & Bookmarks (Workspace-Scoped) ---

    private fun recordHistoryEntry(
        url: String,
        title: String,
        space: SpaceType = _uiState.value.activeSpace,
        spaceId: String = _uiState.value.activeSpaceId,
    ) {
        if (space == SpaceType.GHOST) return
        val current = _uiState.value.history
        val latest = current.firstOrNull()
        if (latest != null && latest.url == url && (System.currentTimeMillis() - latest.visitedAtMs) < 10_000L) {
            return
        }
        val entry = HistoryEntry(
            id = "h_${System.currentTimeMillis()}",
            url = url,
            title = title,
            visitedAtMs = System.currentTimeMillis(),
            space = space,
            spaceId = spaceId,
        )
        val updated = (listOf(entry) + current.filterNot {
            it.url == url && (System.currentTimeMillis() - it.visitedAtMs) < 300_000L
        }).take(500)
        _uiState.update { it.copy(history = updated) }
        viewModelScope.launch { prefsRepo.setHistory(updated) }
    }

    fun deleteHistoryEntry(id: String) {
        val updated = _uiState.value.history.filterNot { it.id == id }
        _uiState.update { it.copy(history = updated) }
        viewModelScope.launch { prefsRepo.setHistory(updated) }
    }

    fun clearHistory(space: SpaceType? = null) {
        val updated = emptyList<HistoryEntry>()
        _uiState.update { it.copy(history = updated, statusBanner = "History cleared") }
        viewModelScope.launch { prefsRepo.setHistory(updated) }
    }

    fun toggleBookmarkForCurrentTab() {
        val tab = _uiState.value.activeTab ?: return
        if (tab.isNewTab || tab.space == SpaceType.GHOST) return
        val spId = tab.effectiveSpaceId
        val existing = _uiState.value.bookmarks.firstOrNull { it.url == tab.url }
        val updated = if (existing != null) {
            _uiState.value.bookmarks.filterNot { it.id == existing.id }
        } else {
            listOf(
                BookmarkEntry(
                    id = "bm_${UUID.randomUUID().toString().take(8)}",
                    url = tab.url,
                    title = tab.title.ifBlank { tab.displayHost },
                    createdAtMs = System.currentTimeMillis(),
                    space = tab.space,
                    spaceId = spId,
                ),
            ) + _uiState.value.bookmarks
        }
        _uiState.update {
            it.copy(
                bookmarks = updated,
                statusBanner = if (existing != null) "Bookmark removed" else "Bookmarked",
            )
        }
        viewModelScope.launch { prefsRepo.setBookmarks(updated) }
    }

    fun deleteBookmark(id: String) {
        val updated = _uiState.value.bookmarks.filterNot { it.id == id }
        _uiState.update { it.copy(bookmarks = updated) }
        viewModelScope.launch { prefsRepo.setBookmarks(updated) }
    }

    // --- Per-site Shield Pause (Permanent + Temporary) ---

    fun togglePauseShieldForHost(host: String) {
        val normalized = host.lowercase().trim()
        if (normalized.isBlank()) return
        val current = _uiState.value.pausedShieldDomains
        val isTempPaused = _uiState.value.tempPausedShieldDomains.containsKey(normalized)
        if (isTempPaused && !current.contains(normalized)) {
            resumeShieldForHost(normalized)
            return
        }
        val updated = if (current.contains(normalized)) current - normalized else current + normalized
        val nextTemp = _uiState.value.tempPausedShieldDomains - normalized
        val effective = (_uiState.value.copy(pausedShieldDomains = updated, tempPausedShieldDomains = nextTemp))
            .effectivePausedShieldDomains()
        QBrowseNativeBridge.setPausedDomains(effective)
        _uiState.update { it.copy(pausedShieldDomains = updated, tempPausedShieldDomains = nextTemp) }
        viewModelScope.launch { prefsRepo.setPausedShieldDomains(updated) }
        _uiState.value.activeTab?.let { _webCommands.tryEmit(WebViewCommand.Reload(it.id)) }
    }

    fun pauseShieldTemporarily(host: String, durationMinutes: Int?) {
        val normalized = host.lowercase().trim()
        if (normalized.isBlank()) return
        val expiresAt = if (durationMinutes == null || durationMinutes <= 0) 0L
        else System.currentTimeMillis() + durationMinutes * 60_000L
        val nextTemp = _uiState.value.tempPausedShieldDomains + (normalized to expiresAt)
        val effective = _uiState.value.copy(tempPausedShieldDomains = nextTemp).effectivePausedShieldDomains()
        QBrowseNativeBridge.setPausedDomains(effective)
        val label = if (durationMinutes == null || durationMinutes <= 0) "this session" else "${durationMinutes}m"
        _uiState.update {
            it.copy(
                tempPausedShieldDomains = nextTemp,
                statusBanner = "Shield paused on $normalized for $label",
            )
        }
        _uiState.value.activeTab?.let { _webCommands.tryEmit(WebViewCommand.Reload(it.id)) }
    }

    fun resumeShieldForHost(host: String) {
        val normalized = host.lowercase().trim()
        if (normalized.isBlank()) return
        val updatedPerm = _uiState.value.pausedShieldDomains.filterNot { it == normalized }
        val nextTemp = _uiState.value.tempPausedShieldDomains - normalized
        val effective = _uiState.value.copy(pausedShieldDomains = updatedPerm, tempPausedShieldDomains = nextTemp)
            .effectivePausedShieldDomains()
        QBrowseNativeBridge.setPausedDomains(effective)
        _uiState.update {
            it.copy(
                pausedShieldDomains = updatedPerm,
                tempPausedShieldDomains = nextTemp,
                statusBanner = "Shield resumed on $normalized",
            )
        }
        viewModelScope.launch { prefsRepo.setPausedShieldDomains(updatedPerm) }
        _uiState.value.activeTab?.let { _webCommands.tryEmit(WebViewCommand.Reload(it.id)) }
    }

    // --- Reader & Local AI ---

    fun onHtmlExtractedForReader(html: String, baseUrl: String) {
        val shouldSaveOffline = saveExtractedHtmlOffline
        saveExtractedHtmlOffline = false
        viewModelScope.launch {
            val extracted = withContext(Dispatchers.Default) {
                QBrowseNativeBridge.extractReaderArticle(html, baseUrl)
            }
            val alreadySaved = _uiState.value.offlineArticles.firstOrNull { it.url == baseUrl }
            val content = if (extracted != null && extracted.ttsBlocks.isNotEmpty()) {
                val paragraphs = extracted.ttsBlocks.map { it.text }.filter { it.isNotBlank() }
                val (leadUrl, inlineImgs) = OfflineReadingStore.extractImagesFromHtml(
                    contentHtml = extracted.contentHtml,
                    baseUrl = baseUrl,
                    paragraphCount = paragraphs.size,
                    leadImageUrl = extracted.leadImage,
                )
                ReaderContent(
                    title = extracted.title.ifBlank { "Reader View" },
                    byline = extracted.byline,
                    siteName = extracted.siteName,
                    readingTimeMinutes = extracted.readingTimeMinutes.coerceAtLeast(1),
                    wordCount = extracted.wordCount,
                    paragraphs = paragraphs,
                    url = baseUrl,
                    leadImageUrl = leadUrl,
                    leadImageLocalPath = alreadySaved?.leadImageLocalPath.orEmpty(),
                    images = alreadySaved?.images?.takeIf { it.isNotEmpty() } ?: inlineImgs,
                    isSavedOffline = alreadySaved != null,
                )
            } else {
                ReaderContent(
                    title = "Reader View",
                    byline = "",
                    siteName = extractHost(baseUrl),
                    readingTimeMinutes = 1,
                    wordCount = 0,
                    paragraphs = listOf("No main article body detected on this page."),
                    url = baseUrl,
                )
            }
            if (shouldSaveOffline) {
                _uiState.update { it.copy(readerContent = content, isSavingOfflineArticle = true) }
                val (saved, all) = offlineReadingStore.saveArticleWithImages(content)
                _uiState.update {
                    it.copy(
                        offlineArticles = all,
                        isSavingOfflineArticle = false,
                        readerContent = content.copy(
                            leadImageLocalPath = saved.leadImageLocalPath,
                            images = saved.images,
                            isSavedOffline = true,
                        ),
                    )
                }
                showToast("Saved for offline reading (${saved.images.size + if (saved.leadImageUrl.isNotBlank()) 1 else 0} images)")
            } else {
                _uiState.update { it.copy(readerContent = content, isReaderOpen = true, activeSheet = ActiveSheet.NONE) }
            }
        }
    }

    fun saveCurrentReaderOffline() {
        val current = _uiState.value.readerContent ?: return
        if (_uiState.value.isSavingOfflineArticle) return
        viewModelScope.launch {
            _uiState.update { it.copy(isSavingOfflineArticle = true) }
            val (saved, all) = offlineReadingStore.saveArticleWithImages(current)
            _uiState.update {
                it.copy(
                    offlineArticles = all,
                    isSavingOfflineArticle = false,
                    readerContent = current.copy(
                        leadImageLocalPath = saved.leadImageLocalPath,
                        images = saved.images,
                        isSavedOffline = true,
                    ),
                )
            }
            showToast("Saved offline")
        }
    }

    fun saveActivePageOffline() {
        val tab = _uiState.value.activeTab ?: return
        if (tab.isNewTab) return
        saveExtractedHtmlOffline = true
        _webCommands.tryEmit(WebViewCommand.ExtractReader(tab.id))
    }

    fun openOfflineArticle(article: OfflineArticle) {
        val content = ReaderContent(
            title = article.title,
            byline = article.byline,
            siteName = article.siteName,
            readingTimeMinutes = article.readingTimeMinutes,
            wordCount = article.wordCount,
            paragraphs = article.paragraphs,
            url = article.url,
            leadImageUrl = article.leadImageUrl,
            leadImageLocalPath = article.leadImageLocalPath,
            images = article.images,
            isSavedOffline = true,
        )
        _uiState.update { it.copy(readerContent = content, isReaderOpen = true, activeSheet = ActiveSheet.NONE) }
    }

    fun deleteOfflineArticle(id: String) {
        viewModelScope.launch {
            val next = offlineReadingStore.deleteArticle(id)
            _uiState.update { state ->
                val activeUrl = state.readerContent?.url
                val updatedReader = if (activeUrl != null && next.none { it.url == activeUrl }) {
                    state.readerContent.copy(isSavedOffline = false)
                } else {
                    state.readerContent
                }
                state.copy(offlineArticles = next, readerContent = updatedReader)
            }
        }
    }

    fun setAppLanguage(code: String) {
        _uiState.update { it.copy(appLanguage = code) }
        viewModelScope.launch { prefsRepo.setAppLanguage(code) }
    }

    fun openQrScanner() {
        _uiState.update { it.copy(isOmniboxOpen = false, isQrScannerOpen = true, activeSheet = ActiveSheet.NONE) }
    }

    fun closeQrScanner() {
        _uiState.update { it.copy(isQrScannerOpen = false) }
    }

    fun openNewGhostTab() {
        _uiState.update { it.copy(isTabSwitcherOpen = false, isOmniboxOpen = false, activeSheet = ActiveSheet.NONE) }
        newTab(space = SpaceType.GHOST, url = "qbrowse://newtab")
        openOmnibox()
    }

    fun openNewTorTab() {
        _uiState.update {
            it.copy(
                torEnabledInGhost = true,
                isTabSwitcherOpen = false,
                isOmniboxOpen = false,
                activeSheet = ActiveSheet.NONE,
            )
        }
        torManager.startTor()
        newTab(space = SpaceType.GHOST, url = "qbrowse://newtab")
        openOmnibox()
    }

    fun openExternalLink(url: String) {
        val clean = url.trim()
        if (clean.isBlank()) return
        if (!restoredTabsOnce) {
            pendingExternalLink = clean
            return
        }
        val targetSpaceId = _uiState.value.lastNormalSpaceId.ifBlank { CustomSpace.PERSONAL_ID }
        newTab(space = spaceTypeFromId(targetSpaceId), url = clean, spaceId = targetSpaceId)
    }

    fun handleWidgetOrShortcutAction(action: String) {
        if (!restoredTabsOnce) {
            pendingWidgetAction = action
            return
        }
        when (action) {
            com.qbrowse.android.widget.QBrowseSearchWidgetProvider.ACTION_OPEN_OMNIBOX -> openOmnibox()
            com.qbrowse.android.widget.QBrowseSearchWidgetProvider.ACTION_NEW_TAB -> newTab()
            com.qbrowse.android.widget.QBrowseSearchWidgetProvider.ACTION_NEW_GHOST_TAB -> openNewGhostTab()
            com.qbrowse.android.widget.QBrowseSearchWidgetProvider.ACTION_NEW_TOR_TAB -> openNewTorTab()
            com.qbrowse.android.widget.QBrowseSearchWidgetProvider.ACTION_SCAN_QR -> openQrScanner()
        }
    }

    fun openExternalUrlOrSearch(rawText: String) {
        val trimmed = rawText.trim()
        if (trimmed.isBlank()) return
        if (!restoredTabsOnce) {
            pendingExternalSearch = trimmed
            return
        }
        val extracted = Regex("(https?://[^\\s]+|magnet:\\?[^\\s]+)", RegexOption.IGNORE_CASE)
            .find(trimmed)?.value ?: trimmed
        val targetSpaceId = _uiState.value.lastNormalSpaceId.ifBlank { CustomSpace.PERSONAL_ID }
        newTab(space = spaceTypeFromId(targetSpaceId), url = "", spaceId = targetSpaceId)
        navigateActiveTab(extracted)
    }

    fun closeReader() {
        _uiState.update { it.copy(isReaderOpen = false) }
    }

    fun onHtmlExtractedForAi(html: String, baseUrl: String) {
        val prompt = pendingAiPrompt
        pendingAiPrompt = ""
        viewModelScope.launch {
            _uiState.update { it.copy(isAiGenerating = true, aiResponseText = "") }
            val extracted = withContext(Dispatchers.Default) {
                QBrowseNativeBridge.extractReaderArticle(html, baseUrl)
            }
            val blocks = extracted?.ttsBlocks?.map { it.text }?.filter { it.isNotBlank() }.orEmpty()
            val title = extracted?.title?.ifBlank { extractHost(baseUrl) } ?: extractHost(baseUrl)
            val result = localAiEngine.generate(
                tier = _uiState.value.localAiTier,
                userPrompt = prompt,
                pageTitle = title,
                pageBlocks = blocks,
                onStatusUpdate = { status ->
                    _uiState.update { it.copy(aiEngineStatusLabel = status) }
                },
            )
            _uiState.update {
                it.copy(
                    isAiGenerating = false,
                    aiResponseText = result.text,
                    aiEngineStatusLabel = result.engineLabel,
                )
            }
        }
    }

    fun askLocalAi(prompt: String) {
        val cleanPrompt = prompt.trim()
        pendingAiPrompt = cleanPrompt
        val tab = _uiState.value.activeTab
        if (tab != null && !tab.isNewTab) {
            _webCommands.tryEmit(WebViewCommand.SummarizeWithAi(tab.id))
        } else {
            viewModelScope.launch {
                _uiState.update { it.copy(isAiGenerating = true, aiResponseText = "") }
                val result = runCatching {
                    localAiEngine.generate(
                        tier = _uiState.value.localAiTier,
                        userPrompt = cleanPrompt,
                        pageTitle = "New Tab",
                        pageBlocks = emptyList(),
                        onStatusUpdate = { status ->
                            _uiState.update { it.copy(aiEngineStatusLabel = status) }
                        },
                    )
                }.getOrElse { err ->
                    com.qbrowse.android.data.LocalAiResult(
                        text = "Unable to run local model (${err.message ?: "error"}).",
                        engineLabel = "Fallback",
                    )
                }
                _uiState.update {
                    it.copy(
                        isAiGenerating = false,
                        aiResponseText = result.text,
                        aiEngineStatusLabel = result.engineLabel,
                    )
                }
            }
        }
    }

    fun clearAiResponse() {
        _uiState.update { it.copy(aiResponseText = "", aiEngineStatusLabel = "") }
    }

    fun importGemmaModelUri(uri: Uri) {
        viewModelScope.launch {
            _uiState.update { it.copy(statusBanner = "Importing local model…") }
            val res = localAiEngine.importGemmaModel(uri)
            if (res.isSuccess) {
                _uiState.update {
                    it.copy(
                        gemmaModelLoaded = true,
                        localAiTier = LocalAiTier.GEMMA_3_1B,
                        statusBanner = "Compact LLM ready (auto-unloads after 45s)",
                    )
                }
                prefsRepo.setLocalAiTier(LocalAiTier.GEMMA_3_1B)
            } else {
                _uiState.update {
                    it.copy(statusBanner = "Model import failed: ${res.exceptionOrNull()?.message}")
                }
            }
        }
    }

    fun downloadLocalAiModel() {
        if (aiDownloadJob?.isActive == true) return
        aiDownloadJob = viewModelScope.launch {
            _uiState.update {
                it.copy(
                    isAiDownloading = true,
                    aiDownloadProgress = 0.02f,
                    aiDownloadDetail = "Connecting…",
                )
            }
            val res = localAiEngine.downloadLocalModel { downloaded, total ->
                val pct = if (total > 0L) (downloaded.toFloat() / total.toFloat()).coerceIn(0.01f, 1f) else 0.1f
                val mbDone = downloaded / (1024L * 1024L)
                val mbTotal = if (total > 0L) total / (1024L * 1024L) else 500L
                _uiState.update {
                    it.copy(
                        aiDownloadProgress = pct,
                        aiDownloadDetail = "Downloading $mbDone MB / $mbTotal MB",
                    )
                }
            }
            if (res.isSuccess) {
                _uiState.update {
                    it.copy(
                        isAiDownloading = false,
                        aiDownloadProgress = 1f,
                        aiDownloadDetail = "",
                        gemmaModelLoaded = true,
                        localAiTier = LocalAiTier.GEMMA_3_1B,
                        statusBanner = "Compact LLM downloaded & ready",
                    )
                }
                prefsRepo.setLocalAiTier(LocalAiTier.GEMMA_3_1B)
            } else {
                _uiState.update {
                    it.copy(
                        isAiDownloading = false,
                        aiDownloadProgress = 0f,
                        aiDownloadDetail = "",
                        statusBanner = "Download failed: ${res.exceptionOrNull()?.message ?: "Network error"}",
                    )
                }
            }
        }
    }

    fun cancelLocalAiDownload() {
        localAiEngine.cancelModelDownload()
        aiDownloadJob?.cancel()
        aiDownloadJob = null
        _uiState.update {
            it.copy(
                isAiDownloading = false,
                aiDownloadProgress = 0f,
                aiDownloadDetail = "",
                statusBanner = "Model download cancelled",
            )
        }
    }

    fun deleteLocalAiModel() {
        localAiEngine.deleteLocalModel()
        _uiState.update {
            it.copy(
                gemmaModelLoaded = false,
                statusBanner = "Local LLM model removed",
            )
        }
    }

    fun setPasskeyChallengeUrl(url: String?) {
        _uiState.update { it.copy(passkeyChallengeUrl = url) }
    }

    // --- Real Android DownloadManager + Rust Torrents ---

    fun completeOnboarding() {
        _uiState.update { it.copy(showOnboarding = false) }
        viewModelScope.launch { prefsRepo.setOnboardingCompleted(true) }
    }

    fun requestStandardDownload(fileName: String, url: String, userAgent: String, mimeType: String) {
        val safeName = fileName.trim().ifBlank { "download.bin" }
        val cleanMime = mimeType.trim().lowercase()
        val isTorrentFile = safeName.endsWith(".torrent", ignoreCase = true) ||
            cleanMime.contains("bittorrent") ||
            url.substringBefore('?').endsWith(".torrent", ignoreCase = true)
        if (isTorrentFile) {
            openTorrentUrlSetup(url, safeName, userAgent)
            return
        }
        _uiState.update {
            it.copy(
                pendingDownload = com.qbrowse.android.model.PendingDownloadRequest(
                    fileName = safeName,
                    url = url,
                    userAgent = userAgent,
                    mimeType = mimeType.ifBlank { "*/*" },
                ),
            )
        }
    }

    fun dismissPendingDownload() {
        _uiState.update { it.copy(pendingDownload = null) }
    }

    fun confirmPendingDownload(editedFileName: String) {
        val req = _uiState.value.pendingDownload ?: return
        _uiState.update { it.copy(pendingDownload = null) }
        val cleanName = editedFileName.trim().replace(Regex("[\\\\/:*?\"<>|]"), "_").ifBlank { req.fileName }
        enqueueStandardDownload(cleanName, req.url, req.userAgent, req.mimeType)
    }

    fun enqueueStandardDownload(fileName: String, url: String, userAgent: String, mimeType: String) {
        val ctx = getApplication<Application>().applicationContext
        val dm = ctx.getSystemService(Context.DOWNLOAD_SERVICE) as? DownloadManager ?: return
        val safeName = fileName.replace(Regex("[\\\\/:*?\"<>|]"), "_").ifBlank { "download.bin" }
        val resolvedMime = com.qbrowse.android.data.DownloadNotificationHelper.resolveDownloadMimeType(safeName, mimeType)
        val req = DownloadManager.Request(Uri.parse(url))
            .setTitle(safeName)
            .setDescription("Downloading with QBrowse")
            .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE)
            .setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, safeName)
            .apply {
                if (userAgent.isNotBlank()) addRequestHeader("User-Agent", userAgent)
                if (resolvedMime.isNotBlank()) setMimeType(resolvedMime)
            }
        val downloadId = runCatching { dm.enqueue(req) }.getOrElse {
            _uiState.update { s -> s.copy(statusBanner = "Download failed: ${it.message}") }
            return
        }
        val item = DownloadFileItem(
            id = downloadId,
            fileName = safeName,
            url = url,
            totalBytes = 0L,
            downloadedBytes = 0L,
            speedBps = 0L,
            status = "downloading",
        )
        _uiState.update { state ->
            state.copy(
                downloads = listOf(item) + state.downloads,
                statusBanner = "Downloading $safeName",
            )
        }
        persistDownloadsAsync()
        startDownloadPollingIfNeeded()
    }

    fun cancelStandardDownload(id: Long) {
        runCatching {
            val dm = getApplication<Application>().getSystemService(Context.DOWNLOAD_SERVICE) as? DownloadManager
            dm?.remove(id)
        }
        downloadSpeedHistory.remove(id)
        downloadLastBytes.remove(id)
        _uiState.update { state ->
            state.copy(
                downloads = state.downloads.map { if (it.id == id) it.copy(status = "failed", speedBps = 0L) else it },
                statusBanner = "Download cancelled",
            )
        }
        persistDownloadsAsync()
    }

    fun retryStandardDownload(item: DownloadFileItem) {
        deleteStandardDownload(item.id)
        enqueueStandardDownload(item.fileName, item.url, "", "")
    }

    fun deleteStandardDownload(id: Long) {
        runCatching {
            val dm = getApplication<Application>().getSystemService(Context.DOWNLOAD_SERVICE) as? DownloadManager
            dm?.remove(id)
        }
        downloadSpeedHistory.remove(id)
        downloadLastBytes.remove(id)
        _uiState.update { state ->
            state.copy(downloads = state.downloads.filterNot { it.id == id })
        }
        persistDownloadsAsync()
    }

    private fun persistDownloadsAsync() {
        val snapshot = _uiState.value.downloads
        viewModelScope.launch { prefsRepo.setSavedDownloads(snapshot) }
    }

    private fun startDownloadPollingIfNeeded() {
        if (downloadPollJob?.isActive == true) return
        downloadPollJob = viewModelScope.launch(Dispatchers.IO) {
            val dm = getApplication<Application>().getSystemService(Context.DOWNLOAD_SERVICE) as? DownloadManager
                ?: return@launch
            while (true) {
                val activeIds = _uiState.value.downloads
                    .filter { it.status == "downloading" || it.status == "pending" }
                    .map { it.id }
                    .toLongArray()
                if (activeIds.isEmpty()) break

                val query = DownloadManager.Query().setFilterById(*activeIds)
                val updatedMap = mutableMapOf<Long, DownloadFileItem>()
                dm.query(query)?.use { c ->
                    val idIdx = c.getColumnIndex(DownloadManager.COLUMN_ID)
                    val statusIdx = c.getColumnIndex(DownloadManager.COLUMN_STATUS)
                    val soFarIdx = c.getColumnIndex(DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR)
                    val totalIdx = c.getColumnIndex(DownloadManager.COLUMN_TOTAL_SIZE_BYTES)
                    val uriIdx = c.getColumnIndex(DownloadManager.COLUMN_LOCAL_URI)
                    while (c.moveToNext()) {
                        val id = c.getLong(idIdx)
                        val stCode = c.getInt(statusIdx)
                        val soFar = c.getLong(soFarIdx).coerceAtLeast(0L)
                        val total = c.getLong(totalIdx).coerceAtLeast(0L)
                        val localUri = if (uriIdx >= 0) c.getString(uriIdx) else null
                        val prevBytes = downloadLastBytes[id] ?: soFar
                        val deltaBps = (soFar - prevBytes).coerceAtLeast(0L) // 1000ms tick -> B/s
                        downloadLastBytes[id] = soFar
                        val hist = downloadSpeedHistory.getOrPut(id) { mutableListOf() }
                        hist.add(deltaBps)
                        if (hist.size > 40) hist.removeAt(0)
                        val statusLabel = when (stCode) {
                            DownloadManager.STATUS_SUCCESSFUL -> "completed"
                            DownloadManager.STATUS_FAILED -> "failed"
                            DownloadManager.STATUS_PAUSED -> "paused"
                            DownloadManager.STATUS_PENDING -> "pending"
                            else -> "downloading"
                        }
                        val existing = _uiState.value.downloads.firstOrNull { it.id == id } ?: continue
                        if (statusLabel == "completed" && existing.status != "completed") {
                            com.qbrowse.android.data.DownloadNotificationHelper.postDownloadCompleteNotification(
                                getApplication<Application>().applicationContext,
                                id,
                                existing.fileName,
                            )
                        }
                        updatedMap[id] = existing.copy(
                            totalBytes = total,
                            downloadedBytes = soFar,
                            speedBps = if (statusLabel == "downloading") deltaBps else 0L,
                            status = statusLabel,
                            localUri = localUri,
                            speedHistory = hist.toList(),
                        )
                    }
                }
                if (updatedMap.isNotEmpty()) {
                    val hadTerminalTransition = updatedMap.values.any { u ->
                        val prev = _uiState.value.downloads.firstOrNull { it.id == u.id }
                        prev != null && prev.status != u.status && (u.status == "completed" || u.status == "failed")
                    }
                    _uiState.update { state ->
                        state.copy(downloads = state.downloads.map { updatedMap[it.id] ?: it })
                    }
                    if (hadTerminalTransition) {
                        persistDownloadsAsync()
                    }
                }
                delay(1000L)
            }
        }
    }

    private suspend fun ensureTorrentEngineReady(): Boolean {
        if (torrentEngineInitialized) return true
        return torrentInitMutex.withLock {
            if (torrentEngineInitialized) return@withLock true
            val ctx = getApplication<Application>().applicationContext
            val outDir = File(
                ctx.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS) ?: ctx.filesDir,
                "Torrents",
            ).apply { mkdirs() }
            val persistDir = File(ctx.filesDir, "torrent_state").apply { mkdirs() }
            val ok = QBrowseNativeBridge.initTorrentEngine(outDir.absolutePath, persistDir.absolutePath)
            torrentEngineInitialized = ok
            ok
        }
    }

    fun ensureTorrentEngineStarted() {
        if (torrentEngineInitialized) {
            startTorrentPollingIfNeeded()
            return
        }
        viewModelScope.launch(Dispatchers.IO) {
            if (ensureTorrentEngineReady()) {
                refreshTorrentsOnce()
                startTorrentPollingIfNeeded()
            }
        }
    }

    private fun validateCanStartTorrent(): String? {
        val state = _uiState.value
        if (state.isTorActive) {
            return "Torrents are blocked while Tor Onion Route is active to protect your IP."
        }
        if (state.wifiOnlyTorrents && !isOnWifiOrUnmetered()) {
            return "Wi-Fi Only mode is enabled for Torrents (change in Settings to allow cellular)."
        }
        return null
    }

    fun addMagnetTorrent(magnetUri: String) {
        openMagnetTorrentSetup(magnetUri)
    }

    fun openMagnetTorrentSetup(magnetUri: String) {
        val trimmed = magnetUri.trim()
        if (!trimmed.startsWith("magnet:", ignoreCase = true)) {
            _uiState.update { it.copy(torrentError = "Invalid magnet link.") }
            return
        }
        validateCanStartTorrent()?.let { err ->
            _uiState.update { it.copy(torrentError = err) }
            showToast(err)
            return
        }
        val displayName = runCatching {
            val dn = Uri.parse(trimmed).getQueryParameter("dn")
            if (!dn.isNullOrBlank()) dn else trimmed.take(64)
        }.getOrDefault(trimmed.take(64))

        _uiState.update {
            it.copy(
                torrentError = null,
                pendingTorrentSetup = PendingTorrentSetup(
                    magnetUri = trimmed,
                    displaySource = trimmed,
                    isLoadingMetadata = true,
                    torrentName = displayName,
                ),
            )
        }

        viewModelScope.launch(Dispatchers.IO) {
            if (!ensureTorrentEngineReady()) {
                _uiState.update { s ->
                    val cur = s.pendingTorrentSetup
                    if (cur?.magnetUri == trimmed) {
                        s.copy(pendingTorrentSetup = cur.copy(isLoadingMetadata = false, error = "Failed to start Rust torrent engine."))
                    } else s
                }
                return@launch
            }
            val resp = QBrowseNativeBridge.inspectMagnet(trimmed)
            _uiState.update { s ->
                val cur = s.pendingTorrentSetup ?: return@update s
                if (cur.magnetUri != trimmed) return@update s
                if (!resp.ok || resp.item == null) {
                    s.copy(
                        pendingTorrentSetup = cur.copy(
                            isLoadingMetadata = false,
                            error = resp.error ?: "Could not fetch torrent metadata. You can still start downloading all files.",
                        ),
                    )
                } else {
                    val native = resp.item
                    val files = native.files.map { f ->
                        TorrentFileUiItem(
                            index = f.index,
                            name = f.name,
                            length = f.length,
                            progressBytes = f.progress_bytes,
                            included = true,
                        )
                    }
                    val tName = native.name.ifBlank { displayName }
                    s.copy(
                        pendingTorrentSetup = cur.copy(
                            isLoadingMetadata = false,
                            torrentName = tName,
                            infoHash = native.info_hash,
                            files = files,
                            selectedIndices = files.map { it.index }.toSet(),
                            subFolder = TorrentForegroundController.sanitizeFolderName(tName),
                            error = null,
                        ),
                    )
                }
            }
        }
    }

    fun openTorrentFileSetup(uri: Uri) {
        validateCanStartTorrent()?.let { err ->
            _uiState.update { it.copy(torrentError = err) }
            showToast(err)
            return
        }
        val ctx = getApplication<Application>().applicationContext
        _uiState.update {
            it.copy(
                torrentError = null,
                pendingTorrentSetup = PendingTorrentSetup(
                    displaySource = uri.lastPathSegment ?: "Local .torrent",
                    isLoadingMetadata = true,
                    torrentName = "Reading .torrent file…",
                ),
            )
        }
        viewModelScope.launch(Dispatchers.IO) {
            val tmpFile = runCatching {
                val dir = File(ctx.cacheDir, "torrents").apply { mkdirs() }
                val dest = File(dir, "import_${System.currentTimeMillis()}.torrent")
                ctx.contentResolver.openInputStream(uri)?.use { input ->
                    dest.outputStream().use { out -> input.copyTo(out) }
                } ?: throw IllegalStateException("Cannot open selected .torrent file")
                dest
            }.getOrElse { err ->
                _uiState.update { s ->
                    s.copy(
                        pendingTorrentSetup = s.pendingTorrentSetup?.copy(
                            isLoadingMetadata = false,
                            error = err.message ?: "Failed to read .torrent file",
                        ),
                    )
                }
                return@launch
            }
            inspectLocalTorrentFile(tmpFile)
        }
    }

    fun openTorrentUrlSetup(url: String, fileName: String, userAgent: String) {
        validateCanStartTorrent()?.let { err ->
            _uiState.update { it.copy(torrentError = err) }
            showToast(err)
            return
        }
        val ctx = getApplication<Application>().applicationContext
        _uiState.update {
            it.copy(
                torrentError = null,
                pendingTorrentSetup = PendingTorrentSetup(
                    displaySource = fileName.ifBlank { url },
                    isLoadingMetadata = true,
                    torrentName = fileName.removeSuffix(".torrent").ifBlank { "Fetching .torrent…" },
                ),
            )
        }
        viewModelScope.launch(Dispatchers.IO) {
            val tmpFile = runCatching {
                val dir = File(ctx.cacheDir, "torrents").apply { mkdirs() }
                val dest = File(dir, "web_${System.currentTimeMillis()}.torrent")
                val conn = (java.net.URL(url).openConnection() as java.net.HttpURLConnection).apply {
                    connectTimeout = 15_000
                    readTimeout = 20_000
                    instanceFollowRedirects = true
                    if (userAgent.isNotBlank()) setRequestProperty("User-Agent", userAgent)
                }
                try {
                    val code = conn.responseCode
                    if (code !in 200..299) throw IllegalStateException("HTTP $code downloading .torrent")
                    val maxBytes = 10L * 1024L * 1024L
                    conn.inputStream.use { input ->
                        dest.outputStream().use { out ->
                            val buf = ByteArray(8192)
                            var total = 0L
                            while (true) {
                                val r = input.read(buf)
                                if (r <= 0) break
                                total += r
                                if (total > maxBytes) throw IllegalStateException(".torrent file exceeds 10 MB limit")
                                out.write(buf, 0, r)
                            }
                        }
                    }
                } finally {
                    conn.disconnect()
                }
                dest
            }.getOrElse { err ->
                _uiState.update { s ->
                    s.copy(
                        pendingTorrentSetup = s.pendingTorrentSetup?.copy(
                            isLoadingMetadata = false,
                            error = err.message ?: "Failed to fetch .torrent metadata",
                        ),
                    )
                }
                return@launch
            }
            inspectLocalTorrentFile(tmpFile)
        }
    }

    private suspend fun inspectLocalTorrentFile(file: File) {
        if (!ensureTorrentEngineReady()) {
            _uiState.update { s ->
                s.copy(
                    pendingTorrentSetup = s.pendingTorrentSetup?.copy(
                        torrentFilePath = file.absolutePath,
                        isLoadingMetadata = false,
                        error = "Failed to start Rust torrent engine.",
                    ),
                )
            }
            return
        }
        val resp = QBrowseNativeBridge.inspectTorrentFile(file.absolutePath)
        _uiState.update { s ->
            val cur = s.pendingTorrentSetup ?: return@update s
            if (!resp.ok || resp.item == null) {
                s.copy(
                    pendingTorrentSetup = cur.copy(
                        torrentFilePath = file.absolutePath,
                        isLoadingMetadata = false,
                        error = resp.error ?: "Invalid .torrent file.",
                    ),
                )
            } else {
                val native = resp.item
                val files = native.files.map { f ->
                    TorrentFileUiItem(
                        index = f.index,
                        name = f.name,
                        length = f.length,
                        progressBytes = f.progress_bytes,
                        included = true,
                    )
                }
                val tName = native.name.ifBlank { file.nameWithoutExtension }
                s.copy(
                    pendingTorrentSetup = cur.copy(
                        torrentFilePath = file.absolutePath,
                        isLoadingMetadata = false,
                        torrentName = tName,
                        infoHash = native.info_hash,
                        files = files,
                        selectedIndices = files.map { it.index }.toSet(),
                        subFolder = TorrentForegroundController.sanitizeFolderName(tName),
                        error = null,
                    ),
                )
            }
        }
    }

    fun dismissPendingTorrentSetup() {
        _uiState.update { it.copy(pendingTorrentSetup = null) }
    }

    fun togglePendingTorrentFile(index: Int) {
        _uiState.update { s ->
            val cur = s.pendingTorrentSetup ?: return@update s
            val next = cur.selectedIndices.toMutableSet()
            if (!next.add(index)) next.remove(index)
            s.copy(pendingTorrentSetup = cur.copy(selectedIndices = next))
        }
    }

    fun setPendingTorrentSelectedFiles(indices: Set<Int>) {
        _uiState.update { s ->
            val cur = s.pendingTorrentSetup ?: return@update s
            s.copy(pendingTorrentSetup = cur.copy(selectedIndices = indices))
        }
    }

    fun setPendingTorrentSubFolder(subFolder: String) {
        _uiState.update { s ->
            val cur = s.pendingTorrentSetup ?: return@update s
            s.copy(pendingTorrentSetup = cur.copy(subFolder = subFolder))
        }
    }

    fun setPendingTorrentStartPaused(paused: Boolean) {
        _uiState.update { s ->
            val cur = s.pendingTorrentSetup ?: return@update s
            s.copy(pendingTorrentSetup = cur.copy(startPaused = paused))
        }
    }

    fun confirmPendingTorrentSetup(downloadAllFallback: Boolean = false) {
        val setup = _uiState.value.pendingTorrentSetup ?: return
        val onlyFiles: List<Int>? = if (downloadAllFallback || setup.files.isEmpty()) {
            null
        } else if (setup.selectedIndices.size == setup.files.size) {
            null
        } else if (setup.selectedIndices.isEmpty()) {
            showToast("Select at least one file to download")
            return
        } else {
            setup.selectedIndices.sorted()
        }
        val cleanSub = setup.subFolder.trim().takeIf { it.isNotBlank() }?.let {
            TorrentForegroundController.sanitizeFolderName(it)
        }.orEmpty()
        _uiState.update { it.copy(pendingTorrentSetup = null, torrentError = null) }

        viewModelScope.launch(Dispatchers.IO) {
            if (!ensureTorrentEngineReady()) {
                _uiState.update { it.copy(torrentError = "Failed to start Rust torrent engine.") }
                return@launch
            }
            val resp = when {
                !setup.torrentFilePath.isNullOrBlank() -> QBrowseNativeBridge.addTorrentFileWithOptions(
                    filePath = setup.torrentFilePath,
                    outputDir = "",
                    subFolder = cleanSub,
                    onlyFiles = onlyFiles,
                    paused = setup.startPaused,
                )
                !setup.magnetUri.isNullOrBlank() -> QBrowseNativeBridge.addMagnetWithOptions(
                    magnet = setup.magnetUri,
                    outputDir = "",
                    subFolder = cleanSub,
                    onlyFiles = onlyFiles,
                    paused = setup.startPaused,
                )
                else -> return@launch
            }
            if (!resp.ok) {
                _uiState.update { it.copy(torrentError = resp.error ?: "Failed to add torrent") }
            } else {
                _uiState.update {
                    it.copy(
                        torrentError = null,
                        activeSheet = ActiveSheet.DOWNLOADS,
                        downloadsTab = DownloadsTab.TORRENTS,
                    )
                }
                refreshTorrentsOnce()
                startTorrentPollingIfNeeded()
            }
        }
    }

    fun updateTorrentOnlyFiles(id: Int, selectedIndices: Set<Int>) {
        if (selectedIndices.isEmpty()) {
            showToast("Select at least one file")
            return
        }
        viewModelScope.launch(Dispatchers.IO) {
            val ok = QBrowseNativeBridge.updateTorrentOnlyFiles(id, selectedIndices.sorted())
            if (ok) {
                showToast("Updated selected files")
                refreshTorrentsOnce()
                startTorrentPollingIfNeeded()
            } else {
                showToast("Failed to update torrent file selection")
            }
        }
    }

    fun exportTorrentToPublicDownloads(torrent: TorrentUiItem) {
        viewModelScope.launch(Dispatchers.IO) {
            val ctx = getApplication<Application>().applicationContext
            val count = TorrentForegroundController.exportTorrentFilesToPublicDownloads(ctx, torrent)
            if (count > 0) {
                showToast("Exported $count file${if (count == 1) "" else "s"} to Downloads/QBrowse")
            } else {
                showToast("No completed files ready to export")
            }
        }
    }

    fun pauseTorrent(id: Int) {
        viewModelScope.launch(Dispatchers.IO) {
            QBrowseNativeBridge.pauseTorrent(id)
            refreshTorrentsOnce()
        }
    }

    fun pauseAllTorrents() {
        viewModelScope.launch(Dispatchers.IO) {
            _uiState.value.torrents.filter { !it.paused }.forEach { t ->
                QBrowseNativeBridge.pauseTorrent(t.id)
            }
            refreshTorrentsOnce()
        }
    }

    fun resumeTorrent(id: Int) {
        viewModelScope.launch(Dispatchers.IO) {
            QBrowseNativeBridge.resumeTorrent(id)
            refreshTorrentsOnce()
            startTorrentPollingIfNeeded()
        }
    }

    fun deleteTorrent(id: Int, deleteFiles: Boolean = false) {
        viewModelScope.launch(Dispatchers.IO) {
            val existing = _uiState.value.torrents.firstOrNull { it.id == id }
            QBrowseNativeBridge.deleteTorrent(id, deleteFiles)
            torrentSpeedHistory.remove(id)
            existing?.infoHash?.takeIf { it.isNotBlank() }?.let {
                notifiedCompletedTorrents.remove(it)
                exportedTorrents.remove(it)
            }
            refreshTorrentsOnce()
        }
    }

    private fun startTorrentPollingIfNeeded() {
        if (torrentPollJob?.isActive == true) return
        torrentPollJob = viewModelScope.launch(Dispatchers.IO) {
            while (true) {
                val items = refreshTorrentsOnce()
                val hasActive = items.any { !it.paused && (it.state == "downloading" || it.state == "initializing" || it.state == "seeding") }
                if (!hasActive) break
                delay(1000L)
            }
        }
    }

    private fun refreshTorrentsOnce(): List<TorrentUiItem> {
        val ctx = getApplication<Application>().applicationContext
        val nativeItems = QBrowseNativeBridge.listTorrents()
        val stopSeeding = _uiState.value.stopSeedingOnComplete
        val newlyCompleted = mutableListOf<TorrentUiItem>()
        val mapped = nativeItems.map { item ->
            var isPaused = item.paused
            var itemState = item.state
            if (stopSeeding && item.finished && !item.paused) {
                QBrowseNativeBridge.pauseTorrent(item.id)
                isPaused = true
                itemState = "completed"
            } else if (item.finished && isPaused) {
                itemState = "completed"
            }
            val hist = torrentSpeedHistory.getOrPut(item.id) { mutableListOf() }
            hist.add(if (isPaused) 0L else item.download_speed_bps)
            if (hist.size > 40) hist.removeAt(0)

            val uiFiles = item.files.map { f ->
                TorrentFileUiItem(
                    index = f.index,
                    name = f.name,
                    length = f.length,
                    progressBytes = f.progress_bytes,
                    included = f.included,
                )
            }
            val uiItem = TorrentUiItem(
                id = item.id,
                infoHash = item.info_hash,
                name = item.name.ifBlank { "Fetching metadata…" },
                state = itemState,
                paused = isPaused,
                finished = item.finished,
                progressBytes = item.progress_bytes,
                totalBytes = item.total_bytes,
                downloadSpeedBps = if (isPaused) 0L else item.download_speed_bps,
                uploadSpeedBps = if (isPaused) 0L else item.upload_speed_bps,
                etaSeconds = if (isPaused || item.finished) null else item.eta_seconds,
                peersLive = item.peers_live,
                fileCount = uiFiles.size,
                speedHistory = hist.toList(),
                outputFolder = item.output_folder,
                uploadedBytes = item.uploaded_bytes,
                peersSeen = item.peers_seen,
                totalPieces = item.total_pieces,
                downloadedPieces = item.downloaded_pieces,
                error = item.error,
                files = uiFiles,
                includedFileCount = uiFiles.count { it.included },
            )
            if (item.finished && item.total_bytes > 0L && item.info_hash.isNotBlank() && notifiedCompletedTorrents.add(item.info_hash)) {
                newlyCompleted.add(uiItem)
            }
            uiItem
        }
        _uiState.update { it.copy(torrents = mapped) }
        TorrentForegroundController.updateState(ctx, mapped)

        if (newlyCompleted.isNotEmpty()) {
            viewModelScope.launch(Dispatchers.IO) {
                for (done in newlyCompleted) {
                    val exportedCount = if (exportedTorrents.add(done.infoHash)) {
                        TorrentForegroundController.exportTorrentFilesToPublicDownloads(ctx, done)
                    } else 0
                    TorrentForegroundController.postTorrentCompleteNotification(
                        context = ctx,
                        torrentId = done.id,
                        title = done.name,
                        exportedCount = exportedCount,
                    )
                }
            }
        }
        return mapped
    }

    // --- QSync Real Firebase Auth & E2EE Sync ---

    fun signInQSync(email: String, password: String, customPassphrase: String, isSignUp: Boolean) {
        viewModelScope.launch {
            _uiState.update {
                it.copy(qSyncAccount = it.qSyncAccount.copy(isSyncing = true, error = null))
            }
            val authRes = if (isSignUp) QSyncClient.signUp(email, password) else QSyncClient.signIn(email, password)
            if (!authRes.ok) {
                _uiState.update {
                    it.copy(qSyncAccount = it.qSyncAccount.copy(isSyncing = false, error = authRes.error))
                }
                return@launch
            }
            val passphrase = customPassphrase.trim().ifBlank { password }
            val session = QSyncSession(
                uid = authRes.uid,
                email = authRes.email,
                refreshToken = authRes.refreshToken,
                passphrase = passphrase,
                lastSyncLabel = "",
            )
            qSyncSession = session
            prefsRepo.saveQSyncSession(session)
            performQSyncPullAndPush(authRes.uid, authRes.idToken, passphrase, silent = false)
        }
    }

    fun syncQSyncNow(silent: Boolean = false) {
        viewModelScope.launch {
            val session = qSyncSession
            if (session.uid.isBlank() || session.refreshToken.isBlank()) return@launch
            _uiState.update {
                it.copy(qSyncAccount = it.qSyncAccount.copy(isSyncing = true, error = null))
            }
            val refreshed = QSyncClient.refreshIdToken(session.refreshToken)
            if (!refreshed.ok) {
                _uiState.update {
                    it.copy(qSyncAccount = it.qSyncAccount.copy(isSyncing = false, error = if (silent) null else refreshed.error))
                }
                return@launch
            }
            val updatedSession = session.copy(refreshToken = refreshed.refreshToken)
            qSyncSession = updatedSession
            prefsRepo.saveQSyncSession(updatedSession)
            performQSyncPullAndPush(session.uid, refreshed.idToken, session.passphrase, silent = silent)
        }
    }

    fun setTextHighlightHex(hex: String) {
        _uiState.update { it.copy(textHighlightHex = hex) }
        viewModelScope.launch { prefsRepo.setTextHighlightHex(hex) }
    }

    fun setGlassBlurDp(dp: Float) {
        _uiState.update { it.copy(glassBlurDp = dp) }
        viewModelScope.launch { prefsRepo.setGlassBlurDp(dp) }
    }

    fun setGlassTintOpacity(opacity: Float) {
        _uiState.update { it.copy(glassTintOpacity = opacity) }
        viewModelScope.launch { prefsRepo.setGlassTintOpacity(opacity) }
    }

    fun setCollapsePillOnScroll(enabled: Boolean) {
        viewModelScope.launch { prefsRepo.setCollapsePillOnScroll(enabled) }
        scheduleMobileSettingsPush()
    }

    fun setFloatBottomPillOverPages(enabled: Boolean) {
        _uiState.update { it.copy(floatBottomPillOverPages = enabled) }
        viewModelScope.launch { prefsRepo.setFloatBottomPillOverPages(enabled) }
        scheduleMobileSettingsPush()
    }

    fun scrollActiveTabToFraction(fraction: Float) {
        val tab = _uiState.value.activeTab ?: return
        if (tab.isNewTab) return
        _webCommands.tryEmit(WebViewCommand.ScrollToFraction(tab.id, fraction.coerceIn(0f, 1f)))
    }

    private fun buildCurrentMobileSettings(updatedAtMs: Long): com.qbrowse.android.data.SyncedMobileSettings {
        val s = _uiState.value
        return com.qbrowse.android.data.SyncedMobileSettings(
            dockActions = s.dockActions.map { it.name },
            addressBarPosition = s.addressBarPosition.name,
            collapsePillOnScroll = s.collapsePillOnScroll,
            floatBottomPillOverPages = s.floatBottomPillOverPages,
            swipePillTabs = s.swipePillTabs,
            surfaceMode = s.surfaceMode.name,
            preset = s.preset.name,
            hapticsEnabled = s.hapticsEnabled,
            hideStatusBar = s.hideStatusBar,
            tabSwitcherLayout = s.tabSwitcherLayout.name,
            use24HourClock = s.use24HourClock,
            restoreTabsOnStartup = s.restoreTabsOnStartup,
            defaultDesktopMode = s.defaultDesktopMode,
            pageZoomPercent = s.pageZoomPercent,
            clipboardLinkSuggestions = s.clipboardLinkSuggestions,
            recentSearchesEnabled = s.recentSearchesEnabled,
            wifiOnlyTorrents = s.wifiOnlyTorrents,
            stopSeedingOnComplete = s.stopSeedingOnComplete,
            updatedAtMs = updatedAtMs,
        )
    }

    private fun scheduleMobileSettingsPush() {
        val nowMs = System.currentTimeMillis()
        localMobileSettingsUpdatedMs = nowMs
        viewModelScope.launch { prefsRepo.setMobileSettingsUpdatedMs(nowMs) }
        val session = qSyncSession
        if (session.uid.isBlank() || session.refreshToken.isBlank() || session.passphrase.isBlank()) return
        mobileSettingsPushJob?.cancel()
        mobileSettingsPushJob = viewModelScope.launch {
            delay(1_200L)
            val tok = QSyncClient.refreshIdToken(session.refreshToken)
            if (tok.ok && tok.idToken.isNotBlank()) {
                QSyncClient.pushMobileSettings(
                    uid = session.uid,
                    idToken = tok.idToken,
                    passphrase = session.passphrase,
                    settings = buildCurrentMobileSettings(nowMs),
                )
            }
        }
    }

    fun setDefaultDesktopMode(enabled: Boolean) {
        viewModelScope.launch { prefsRepo.setDefaultDesktopMode(enabled) }
        scheduleMobileSettingsPush()
    }

    fun setUse24HourClock(enabled: Boolean) {
        viewModelScope.launch { prefsRepo.setUse24HourClock(enabled) }
        scheduleMobileSettingsPush()
    }

    fun setRestoreTabsOnStartup(enabled: Boolean) {
        viewModelScope.launch { prefsRepo.setRestoreTabsOnStartup(enabled) }
        scheduleMobileSettingsPush()
    }

    fun setSwipePillTabs(enabled: Boolean) {
        viewModelScope.launch { prefsRepo.setSwipePillTabs(enabled) }
        scheduleMobileSettingsPush()
    }

    fun setClipboardLinkSuggestions(enabled: Boolean) {
        viewModelScope.launch { prefsRepo.setClipboardLinkSuggestions(enabled) }
        scheduleMobileSettingsPush()
    }

    fun setHideStatusBar(hidden: Boolean) {
        viewModelScope.launch { prefsRepo.setHideStatusBar(hidden) }
        scheduleMobileSettingsPush()
    }

    fun setAppIconStyle(style: AppIconStyle) {
        AppIconManager.scheduleIconChange(style)
        viewModelScope.launch { prefsRepo.setAppIconStyle(style) }
        _uiState.update {
            it.copy(
                appIconStyle = style,
                statusBanner = "App icon will switch to ${style.label} when you leave QBrowse",
            )
        }
    }

    fun setRecentSearchesEnabled(enabled: Boolean) {
        viewModelScope.launch { prefsRepo.setRecentSearchesEnabled(enabled) }
        scheduleMobileSettingsPush()
    }

    private fun isSearchQueryInput(input: String): Boolean {
        val s = input.trim()
        if (s.isEmpty()) return false
        if (s.startsWith("http://", ignoreCase = true) || s.startsWith("https://", ignoreCase = true) || s.startsWith("qbrowse://", ignoreCase = true)) return false
        if (s.contains(".") && !s.contains(" ")) return false
        return true
    }

    private fun recordRecentSearch(rawQuery: String, space: SpaceType, spaceId: String = _uiState.value.activeSpaceId) {
        val clean = rawQuery.trim()
        if (clean.isBlank() || space == SpaceType.GHOST) return
        val entry = RecentSearchEntry(
            id = "rs_${System.currentTimeMillis()}_${clean.hashCode()}",
            query = clean,
            space = space,
            spaceId = spaceId,
            timestampMs = System.currentTimeMillis(),
        )
        val existing = _uiState.value.recentSearches
        val dedupedSameSpace = existing.filter {
            it.effectiveSpaceId == spaceId && !it.query.equals(clean, ignoreCase = true)
        }
        val otherSpaces = existing.filter { it.effectiveSpaceId != spaceId }
        val updated = ((listOf(entry) + dedupedSameSpace).take(30) + otherSpaces).take(60)
        _uiState.update { it.copy(recentSearches = updated) }
        viewModelScope.launch { prefsRepo.setRecentSearches(updated) }
    }

    fun deleteRecentSearch(id: String) {
        val updated = _uiState.value.recentSearches.filterNot { it.id == id }
        _uiState.update { it.copy(recentSearches = updated) }
        viewModelScope.launch { prefsRepo.setRecentSearches(updated) }
    }

    fun clearRecentSearches(space: SpaceType? = null) {
        val updated = if (space == null) {
            emptyList()
        } else {
            _uiState.value.recentSearches.filterNot { it.space == space }
        }
        _uiState.update { it.copy(recentSearches = updated, statusBanner = "Recent searches cleared") }
        viewModelScope.launch { prefsRepo.setRecentSearches(updated) }
    }

    fun updateQSyncPrefs(transform: (QSyncPreferences) -> QSyncPreferences) {
        val next = transform(_uiState.value.qSyncPrefs)
        _uiState.update { it.copy(qSyncPrefs = next) }
        viewModelScope.launch { prefsRepo.setQSyncPrefs(next) }
        val signedIn = qSyncSession.uid.isNotBlank() && qSyncSession.refreshToken.isNotBlank()
        val appCtx = getApplication<Application>().applicationContext
        QSyncNotificationWorker.schedule(
            appCtx,
            signedIn && next.pushNotificationsEnabled,
        )
        if (signedIn) {
            viewModelScope.launch {
                val token = getFreshIdToken(qSyncSession.refreshToken) ?: return@launch
                FcmTokenRegistrar.syncTokenToFirestore(
                    context = appCtx,
                    uid = qSyncSession.uid,
                    idToken = token,
                    deviceId = getAndroidSyncDeviceId(),
                    enabled = next.pushNotificationsEnabled,
                )
            }
        }
    }

    fun updateGlobalScratchpad(text: String) {
        _uiState.update { it.copy(globalScratchpad = text) }
        viewModelScope.launch { prefsRepo.setGlobalScratchpad(text) }
    }

    fun updateSiteNote(host: String, text: String) {
        val cleanHost = host.trim().lowercase()
        if (cleanHost.isBlank()) return
        val next = _uiState.value.siteNotes.toMutableMap().apply {
            if (text.isBlank()) remove(cleanHost) else put(cleanHost, text)
        }
        _uiState.update { it.copy(siteNotes = next) }
        viewModelScope.launch { prefsRepo.setSiteNotes(next) }
    }

    fun pushPinnedSitesToQSync() {
        val session = qSyncSession
        if (session.uid.isBlank() || session.refreshToken.isBlank()) {
            _uiState.update { it.copy(statusBanner = "Sign in to QSync first") }
            return
        }
        viewModelScope.launch {
            _uiState.update { it.copy(qSyncAccount = it.qSyncAccount.copy(isSyncing = true)) }
            val tok = QSyncClient.refreshIdToken(session.refreshToken)
            val pass = session.passphrase
            val ok = if (tok.ok && tok.idToken.isNotBlank() && pass.isNotBlank()) {
                QSyncClient.pushPinnedSites(session.uid, tok.idToken, pass, _uiState.value.pinnedSites)
            } else {
                false
            }
            _uiState.update {
                it.copy(
                    qSyncAccount = it.qSyncAccount.copy(isSyncing = false),
                    statusBanner = if (ok) "Pinned apps pushed to QSync" else "Failed to push pinned apps",
                )
            }
        }
    }

    private fun getAndroidSyncDeviceId(): String = runCatching {
        Settings.Secure.getString(getApplication<Application>().contentResolver, Settings.Secure.ANDROID_ID)
    }.getOrNull()?.take(10) ?: "pixel"

    private fun getResolvedAndroidDeviceName(): String =
        _uiState.value.qSyncDeviceName.trim().ifBlank { QSyncClient.defaultAndroidDeviceName() }

    private suspend fun getFreshIdToken(refreshToken: String): String? {
        val now = System.currentTimeMillis()
        if (cachedIdToken.isNotBlank() && now - cachedIdTokenAtMs < 45 * 60 * 1000L) {
            return cachedIdToken
        }
        val refreshed = QSyncClient.refreshIdToken(refreshToken)
        if (!refreshed.ok) return null
        cachedIdToken = refreshed.idToken
        cachedIdTokenAtMs = now
        val updatedSession = qSyncSession.copy(refreshToken = refreshed.refreshToken)
        qSyncSession = updatedSession
        prefsRepo.saveQSyncSession(updatedSession)
        return refreshed.idToken
    }

    private suspend fun handleIncomingPushedTabs(items: List<PushedTabItem>) {
        val unseen = QSyncNotificationWorker.claimUnseenPushedTabs(prefsRepo, items)
        if (unseen.isEmpty()) return
        seenPushedTabIds = (seenPushedTabIds + unseen.map { it.id }).distinct().takeLast(50).toMutableList()
        val appCtx = getApplication<Application>().applicationContext
        val first = unseen.first()
        if (_uiState.value.qSyncPrefs.pushNotificationsEnabled && QSyncNotificationWorker.hasNotificationPermission(appCtx)) {
            QSyncNotificationWorker.postNewTabsNotification(
                context = appCtx,
                title = first.title,
                url = first.url,
                count = unseen.size,
                sourceName = first.fromDeviceName,
                notificationId = first.id.hashCode(),
                spaceId = first.spaceId,
            )
        }
        if (!isAppInForeground) {
            return
        }
        withContext(Dispatchers.Main) {
            unseen.forEach { item ->
                openPushedTabFromNotification(url = item.url, spaceId = item.spaceId)
            }
            _uiState.update {
                it.copy(
                    statusBanner = if (unseen.size == 1) {
                        "Opened tab from ${first.fromDeviceName}: ${first.title}"
                    } else {
                        "Opened ${unseen.size} tabs from ${first.fromDeviceName}"
                    },
                )
            }
        }
    }

    fun openPushedTabFromNotification(url: String, spaceId: String? = null) {
        val cleanUrl = url.trim()
        if (cleanUrl.isBlank()) return
        if (!restoredTabsOnce) {
            pendingNotificationTab = cleanUrl to spaceId
            return
        }
        val state = _uiState.value
        val existing = state.tabs.firstOrNull {
            it.space != SpaceType.GHOST && it.url.trim().equals(cleanUrl, ignoreCase = true)
        }
        if (existing != null) {
            val targetSpaceId = existing.effectiveSpaceId
            val targetSpace = existing.space
            _uiState.update { cur ->
                val now = System.currentTimeMillis()
                _pillState.value = PillState.MINIMAL
                cur.copy(
                    tabs = cur.tabs.map { t ->
                        if (t.id == existing.id) t.copy(isHibernated = false, lastActiveAt = now) else t
                    },
                    activeSpace = targetSpace,
                    activeSpaceId = targetSpaceId,
                    lastNormalSpace = if (targetSpace != SpaceType.GHOST) targetSpace else cur.lastNormalSpace,
                    lastNormalSpaceId = if (targetSpace != SpaceType.GHOST) targetSpaceId else cur.lastNormalSpaceId,
                    activeTabIdBySpace = cur.activeTabIdBySpace + (targetSpace to existing.id),
                    activeTabIdBySpaceId = cur.activeTabIdBySpaceId + (targetSpaceId to existing.id),
                    activeSheet = ActiveSheet.NONE,
                    isTabSwitcherOpen = false,
                    isOmniboxOpen = false,
                    isReaderOpen = false,
                    isFindInPageOpen = false,
                    isQrScannerOpen = false,
                    webContextMenu = null,
                )
            }
            if (targetSpace != SpaceType.GHOST) {
                persistLastActiveSpaceAsync(targetSpaceId)
                persistActiveTabIdsAsync()
            }
            return
        }
        val validNormalSpaceIds = state.customSpaces.map { it.id }
        val requestedSpaceId = spaceId?.trim()?.takeIf {
            it.isNotBlank() && it != CustomSpace.GHOST_ID && it in validNormalSpaceIds
        }
        val resolvedSpaceId = requestedSpaceId
            ?: if (state.activeSpace != SpaceType.GHOST) state.activeSpaceId
            else state.lastNormalSpaceId.ifBlank { CustomSpace.PERSONAL_ID }
        val resolvedSpace = spaceTypeFromId(resolvedSpaceId)
        newTab(space = resolvedSpace, url = cleanUrl, spaceId = resolvedSpaceId)
    }

    fun sendTestPushNotification() {
        val ctx = getApplication<Application>().applicationContext
        val msg = when (QSyncNotificationWorker.getNotificationStatus(ctx)) {
            QSyncNotificationWorker.NotificationStatus.MISSING_RUNTIME_PERMISSION ->
                "Notification permission denied — tap Allow"
            QSyncNotificationWorker.NotificationStatus.APP_NOTIFICATIONS_DISABLED ->
                "Notifications disabled in Android Settings — tap Allow"
            QSyncNotificationWorker.NotificationStatus.CHANNEL_BLOCKED ->
                "QSync alert channel muted — tap Allow to enable"
            QSyncNotificationWorker.NotificationStatus.READY -> {
                val ok = QSyncNotificationWorker.postTestNotification(ctx)
                if (ok) "Test notification sent — check your notification shade" else "Failed to post notification"
            }
        }
        _uiState.update { it.copy(statusBanner = msg) }
    }

    fun onAppForegrounded() {
        isAppInForeground = true
        foregroundSyncJob?.cancel()
        foregroundSyncJob = viewModelScope.launch {
            delay(600L)
            val appCtx = getApplication<Application>().applicationContext
            val fcmActive = FcmTokenRegistrar.isFcmConfigured(appCtx)
            var isFirstCheck = true
            while (isActive && isAppInForeground) {
                val session = qSyncSession
                if (session.uid.isNotBlank() && session.refreshToken.isNotBlank() && session.passphrase.isNotBlank()) {
                    val now = System.currentTimeMillis()
                    if (now - lastFullSyncAtMs > 60_000L && _uiState.value.qSyncPrefs.autoSyncOnLaunch) {
                        syncQSyncNow(silent = true)
                    } else if (isFirstCheck || !fcmActive) {
                        val token = getFreshIdToken(session.refreshToken)
                        if (token != null) {
                            val pushed = QSyncClient.pullPushedTabsOnly(
                                uid = session.uid,
                                idToken = token,
                                passphrase = session.passphrase,
                                currentAndroidDeviceId = getAndroidSyncDeviceId(),
                            )
                            handleIncomingPushedTabs(pushed)
                        }
                    }
                }
                isFirstCheck = false
                delay(if (fcmActive) 300_000L else 45_000L)
            }
        }
    }

    fun onAppBackgrounded() {
        isAppInForeground = false
        foregroundSyncJob?.cancel()
        foregroundSyncJob = null
        val session = qSyncSession
        val pushEnabled = _uiState.value.qSyncPrefs.pushNotificationsEnabled
        if (session.uid.isBlank() || session.refreshToken.isBlank() || session.passphrase.isBlank() || !pushEnabled) {
            return
        }
        val appCtx = getApplication<Application>().applicationContext
        if (!FcmTokenRegistrar.isFcmConfigured(appCtx)) {
            QSyncNotificationWorker.scheduleBurstChecks(appCtx, step = 0)
        }
    }

    private suspend fun performQSyncPullAndPush(uid: String, idToken: String, passphrase: String, silent: Boolean) {
        val syncPrefs = _uiState.value.qSyncPrefs
        val devId = getAndroidSyncDeviceId()
        val ownDevKey = "android_$devId"
        cachedIdToken = idToken
        cachedIdTokenAtMs = System.currentTimeMillis()
        lastFullSyncAtMs = System.currentTimeMillis()
        val pull = QSyncClient.pullAndDecryptUserDoc(uid, idToken, passphrase, currentAndroidDeviceId = devId)
        if (!pull.ok) {
            _uiState.update {
                it.copy(qSyncAccount = it.qSyncAccount.copy(isSyncing = false, error = if (silent) null else pull.error))
            }
            return
        }
        val ownRemoteAlias = pull.deviceAliases[ownDevKey]?.trim().orEmpty()
        val resolvedDevName = if (ownRemoteAlias.isNotBlank()) {
            prefsRepo.setQSyncDeviceName(ownRemoteAlias)
            ownRemoteAlias
        } else {
            getResolvedAndroidDeviceName()
        }
        if (syncPrefs.syncTabs && syncPrefs.pushMobileTabs) {
            QSyncClient.pushAndroidTabs(uid, idToken, passphrase, devId, _uiState.value.tabs, _uiState.value.customSpaces, deviceName = resolvedDevName)
        }
        handleIncomingPushedTabs(pull.pushedTabs)

        val nowLabel = SimpleDateFormat("HH:mm", Locale.getDefault()).format(Date())
        val updatedSession = qSyncSession.copy(lastSyncLabel = nowLabel)
        qSyncSession = updatedSession
        prefsRepo.saveQSyncSession(updatedSession)

        val mergedHistory = if (syncPrefs.syncHistory) {
            (pull.historyEntries + _uiState.value.history)
                .distinctBy { it.url }
                .sortedByDescending { it.visitedAtMs }
                .take(500)
        } else {
            _uiState.value.history
        }
        val mergedVault = if (syncPrefs.syncVault) {
            val allDeleted = (pull.vaultDeletedIds + localVaultDeletedIds).toSet()
            localVaultDeletedIds.addAll(allDeleted)
            prefsRepo.setVaultDeletedIds(localVaultDeletedIds)
            (pull.vaultItems + _uiState.value.vaultItems)
                .filterNot { it.id in allDeleted }
                .distinctBy { "${it.itemType}|${it.passkeyCredentialId ?: ""}|${it.domain.lowercase()}|${it.username.lowercase()}" }
                .also { prefsRepo.setLocalVaultItems(it) }
        } else {
            _uiState.value.vaultItems
        }

        val mergedBookmarks = (pull.bookmarks + _uiState.value.bookmarks)
            .distinctBy { "${it.effectiveSpaceId}|${it.url.lowercase()}" }
        if (pull.bookmarks.isNotEmpty() || _uiState.value.bookmarks.isNotEmpty()) {
            prefsRepo.setBookmarks(mergedBookmarks)
        }

        val mergedSiteNotes = _uiState.value.siteNotes.toMutableMap().apply {
            pull.siteNotes.forEach { (host, note) ->
                if (!containsKey(host) && note.isNotBlank()) put(host, note)
            }
        }
        if (pull.siteNotes.isNotEmpty()) {
            prefsRepo.setSiteNotes(mergedSiteNotes)
        }

        val appliedPinned = if (syncPrefs.syncPinnedApps) pull.pinnedSites else null
        appliedPinned?.let { prefsRepo.setPinnedSites(it) }
        if (syncPrefs.syncHistory && mergedHistory.isNotEmpty()) {
            prefsRepo.setHistory(mergedHistory)
            QSyncClient.pushHistory(uid, idToken, passphrase, mergedHistory)
        }
        if (mergedBookmarks.isNotEmpty()) {
            QSyncClient.pushBookmarks(uid, idToken, passphrase, mergedBookmarks)
        }

        var syncedAccentApplied = false
        var appliedWallpaper: WallpaperConfig? = null
        val synced = pull.syncedSettings
        if (synced != null) {
            if (syncPrefs.syncAppearance) {
            synced.accentColorHex?.takeIf { it.startsWith("#") && (it.length == 4 || it.length == 7) }?.let { hex ->
                prefsRepo.setUserAccentHex(hex)
                syncedAccentApplied = true
            }
            synced.glassBlurDp?.let { prefsRepo.setGlassBlurDp(it) }
            synced.glassTintOpacity?.let { prefsRepo.setGlassTintOpacity(it) }
            synced.textHighlightHex?.let { prefsRepo.setTextHighlightHex(it) }
            synced.spaceCustomizations?.let { remoteSpaces ->
                val mergedSpaces = _uiState.value.spaceCustomizations.toMutableMap()
                remoteSpaces.forEach { (sp, sc) ->
                    if (!mergedSpaces.containsKey(sp)) mergedSpaces[sp] = sc
                }
                prefsRepo.setSpaceCustomizations(mergedSpaces)
            }

            val currentWp = _uiState.value.wallpaper
            val wpSrc = synced.customWallpaperSource?.trim()?.lowercase()
            val remoteUrl = synced.customWallpaperUrl?.trim()?.takeIf {
                it.startsWith("http://", ignoreCase = true) || it.startsWith("https://", ignoreCase = true)
            }
            val nextWp = when {
                remoteUrl != null -> currentWp.copy(
                    source = WallpaperSource.QSYNC_URL,
                    customUri = remoteUrl,
                    isVideo = WallpaperConfig.isVideoUri(remoteUrl),
                    dimming = synced.wallpaperDimming ?: currentWp.dimming,
                    blurEnabled = synced.blurWallpaper ?: currentWp.blurEnabled,
                    blurRadiusDp = synced.wallpaperBlur ?: currentWp.blurRadiusDp,
                    pcUsesLocalFileWallpaper = false,
                )
                wpSrc == "file" -> currentWp.copy(
                    dimming = synced.wallpaperDimming ?: currentWp.dimming,
                    blurEnabled = synced.blurWallpaper ?: currentWp.blurEnabled,
                    blurRadiusDp = synced.wallpaperBlur ?: currentWp.blurRadiusDp,
                    pcUsesLocalFileWallpaper = true,
                )
                wpSrc == "default" && currentWp.source == WallpaperSource.QSYNC_URL -> currentWp.copy(
                    source = WallpaperSource.PRESET,
                    customUri = null,
                    isVideo = false,
                    dimming = synced.wallpaperDimming ?: currentWp.dimming,
                    blurEnabled = synced.blurWallpaper ?: currentWp.blurEnabled,
                    blurRadiusDp = synced.wallpaperBlur ?: currentWp.blurRadiusDp,
                    pcUsesLocalFileWallpaper = false,
                )
                else -> currentWp.copy(
                    dimming = synced.wallpaperDimming ?: currentWp.dimming,
                    blurEnabled = synced.blurWallpaper ?: currentWp.blurEnabled,
                    blurRadiusDp = synced.wallpaperBlur ?: currentWp.blurRadiusDp,
                    pcUsesLocalFileWallpaper = false,
                )
            }
            appliedWallpaper = nextWp
            prefsRepo.setWallpaperConfig(nextWp)
            }

            if (syncPrefs.syncShieldAndDark) {
                val curShield = _uiState.value.shieldSettings
            val mappedLevel = when (synced.adblockLevel?.lowercase()) {
                "strict" -> ShieldLevel.STRICT
                "custom" -> ShieldLevel.CUSTOM
                "standard" -> ShieldLevel.STANDARD
                else -> curShield.level
            }
            val nextShield = curShield.copy(
                enabled = synced.isAdblockEnabled ?: curShield.enabled,
                level = mappedLevel,
                cosmeticHiding = synced.cosmetic ?: curShield.cosmeticHiding,
                blockAnnoyances = synced.adblockAnnoyances ?: curShield.blockAnnoyances,
                blockTelemetry = synced.adblockTelemetry ?: curShield.blockTelemetry,
                blockMalware = synced.adblockMalware ?: curShield.blockMalware,
                blockYoutubeAds = synced.adblockYoutubeAds ?: curShield.blockYoutubeAds,
                httpsOnly = synced.httpsOnly ?: curShield.httpsOnly,
                blockThirdPartyCookies = synced.block3rdParty ?: curShield.blockThirdPartyCookies,
                sendDnt = synced.dnt ?: curShield.sendDnt,
                sendGpc = synced.gpc ?: curShield.sendGpc,
                blockPopups = synced.blockPopups ?: curShield.blockPopups,
                customBlockedDomains = synced.adblockCustomBlockedDomains ?: curShield.customBlockedDomains,
            )
            prefsRepo.setShieldSettings(nextShield)

            synced.adblockAllowlist?.let { allowlist ->
                val mergedPaused = (_uiState.value.pausedShieldDomains + allowlist.map { it.lowercase() }).distinct()
                QBrowseNativeBridge.setPausedDomains(mergedPaused)
                prefsRepo.setPausedShieldDomains(mergedPaused)
            }

            val curDark = _uiState.value.smartDarkSettings
            val nextDark = curDark.copy(
                enabled = if (syncPrefs.syncSmartDark && !silent) (synced.isForceDark ?: curDark.enabled) else curDark.enabled,
                excludeMedia = synced.darkExcludeMedia ?: curDark.excludeMedia,
                excludedDomains = synced.darkExclusions ?: curDark.excludedDomains,
            )
                prefsRepo.setSmartDarkSettings(nextDark)
            }

            if (syncPrefs.syncSearchEngine) {
                synced.searchEngine?.lowercase()?.let { eng ->
                val mappedEngine = when {
                    eng.contains("duck") -> SearchEngine.DUCKDUCKGO
                    eng.contains("brave") -> SearchEngine.BRAVE
                    eng.contains("bing") -> SearchEngine.BING
                    eng.contains("startpage") -> SearchEngine.STARTPAGE
                    eng.contains("perplexity") -> SearchEngine.PERPLEXITY
                    eng.contains("google") -> SearchEngine.GOOGLE
                    else -> null
                }
                    if (mappedEngine != null) prefsRepo.setSearchEngine(mappedEngine)
                }
            }
        }

        prefsRepo.setLastNotifiedDesktopTabUrls(pull.desktopTabs.map { it.url }.toSet())
        val appCtx = getApplication<Application>().applicationContext
        QSyncNotificationWorker.schedule(
            appCtx,
            syncPrefs.pushNotificationsEnabled,
        )
        FcmTokenRegistrar.syncTokenToFirestore(
            context = appCtx,
            uid = uid,
            idToken = idToken,
            deviceId = devId,
            enabled = syncPrefs.pushNotificationsEnabled,
        )

        val filteredRemoteTabs = filterActiveRemoteTabs(
            tabs = pull.desktopTabs,
            staleHours = syncPrefs.staleDeviceTabsHours,
            dismissedDeviceIds = _uiState.value.dismissedRemoteDeviceIds,
        )
        val remoteProf = pull.syncedProfile
        val localProf = _uiState.value.qSyncProfile
        var resolvedProfile = localProf
        if (remoteProf != null && (remoteProf.username.isNotBlank() || remoteProf.customAvatarUrl.isNotBlank())) {
            val remoteTs = runCatching { java.time.Instant.parse(remoteProf.updatedAt).toEpochMilli() }.getOrDefault(0L)
            val localTs = runCatching { java.time.Instant.parse(localProf.updatedAt).toEpochMilli() }.getOrDefault(0L)
            val localIsGeneric = localProf.username.isBlank() || localProf.username == "Personal"
            val remoteIsGeneric = remoteProf.username.isBlank() || remoteProf.username == "Personal"
            val shouldAcceptRemote = (!remoteIsGeneric && (localIsGeneric || remoteTs >= localTs)) ||
                (localIsGeneric && remoteProf.customAvatarUrl.isNotBlank())
            if (shouldAcceptRemote) {
                resolvedProfile = remoteProf
                prefsRepo.setQSyncProfile(remoteProf)
            } else if (!localIsGeneric || localProf.customAvatarUrl.isNotBlank()) {
                QSyncClient.pushProfile(uid, idToken, passphrase, localProf)
            }
        } else {
            if (localProf.username.isNotBlank() || localProf.customAvatarUrl.isNotBlank()) {
                QSyncClient.pushProfile(uid, idToken, passphrase, localProf)
            }
        }

        val resolvedCustomSpaces = pull.customSpaces?.let { remoteSpaces ->
            val localById = _uiState.value.customSpaces.associateBy { it.id }
            val merged = remoteSpaces.map { sp ->
                val localAccent = localById[sp.id]?.accentHex.orEmpty()
                if (sp.accentHex.isBlank() && localAccent.isNotBlank()) sp.copy(accentHex = localAccent) else sp
            }
            prefsRepo.setCustomSpaces(merged)
            merged
        } ?: _uiState.value.customSpaces

        // Bidirectional sync for mobile-specific settings (dock, pill mode, haptics, layout, etc.)
        val localMobileTs = maxOf(
            localMobileSettingsUpdatedMs,
            runCatching { prefsRepo.preferencesFlow.first().mobileSettingsUpdatedMs }.getOrDefault(0L),
        )
        val remoteMobile = pull.syncedMobileSettings
        if (remoteMobile != null && remoteMobile.updatedAtMs > localMobileTs) {
            localMobileSettingsUpdatedMs = remoteMobile.updatedAtMs
            prefsRepo.setMobileSettingsUpdatedMs(remoteMobile.updatedAtMs)
            remoteMobile.dockActions?.mapNotNull { runCatching { DockAction.valueOf(it) }.getOrNull() }
                ?.distinct()?.take(7)?.takeIf { it.size >= 3 }
                ?.let { prefsRepo.setDockActions(it) }
            remoteMobile.addressBarPosition?.let { runCatching { AddressBarPosition.valueOf(it) }.getOrNull() }
                ?.let { prefsRepo.setAddressBarPosition(it) }
            remoteMobile.collapsePillOnScroll?.let { prefsRepo.setCollapsePillOnScroll(it) }
            remoteMobile.floatBottomPillOverPages?.let { prefsRepo.setFloatBottomPillOverPages(it) }
            remoteMobile.swipePillTabs?.let { prefsRepo.setSwipePillTabs(it) }
            remoteMobile.surfaceMode?.let { runCatching { SurfaceMode.valueOf(it) }.getOrNull() }
                ?.let { prefsRepo.setSurfaceMode(it) }
            remoteMobile.preset?.let { runCatching { ExperiencePreset.valueOf(it) }.getOrNull() }
                ?.let { prefsRepo.setPreset(it) }
            remoteMobile.hapticsEnabled?.let { prefsRepo.setHapticsEnabled(it) }
            remoteMobile.hideStatusBar?.let { prefsRepo.setHideStatusBar(it) }
            remoteMobile.tabSwitcherLayout?.let { runCatching { TabSwitcherLayout.valueOf(it) }.getOrNull() }
                ?.let { prefsRepo.setTabLayout(it) }
            remoteMobile.use24HourClock?.let { prefsRepo.setUse24HourClock(it) }
            remoteMobile.restoreTabsOnStartup?.let { prefsRepo.setRestoreTabsOnStartup(it) }
            remoteMobile.defaultDesktopMode?.let { prefsRepo.setDefaultDesktopMode(it) }
            remoteMobile.pageZoomPercent?.let { prefsRepo.setPageZoomPercent(it.coerceIn(50, 200)) }
            remoteMobile.clipboardLinkSuggestions?.let { prefsRepo.setClipboardLinkSuggestions(it) }
            remoteMobile.recentSearchesEnabled?.let { prefsRepo.setRecentSearchesEnabled(it) }
            remoteMobile.wifiOnlyTorrents?.let { prefsRepo.setWifiOnlyTorrents(it) }
            remoteMobile.stopSeedingOnComplete?.let { prefsRepo.setStopSeedingOnComplete(it) }
        } else {
            val pushTs = if (localMobileTs > 0L) localMobileTs else System.currentTimeMillis()
            localMobileSettingsUpdatedMs = pushTs
            prefsRepo.setMobileSettingsUpdatedMs(pushTs)
            QSyncClient.pushMobileSettings(uid, idToken, passphrase, buildCurrentMobileSettings(pushTs))
        }

        var clampedActiveSpaceToPersonal = false
        _uiState.update { state ->
            val validSpaceIds = resolvedCustomSpaces.map { it.id } + CustomSpace.GHOST_ID
            val safeActiveSpaceId = if (state.activeSpaceId in validSpaceIds) state.activeSpaceId else CustomSpace.PERSONAL_ID
            if (safeActiveSpaceId != state.activeSpaceId) clampedActiveSpaceToPersonal = true
            val safeLastNormalId = if (state.lastNormalSpaceId in validSpaceIds && state.lastNormalSpaceId != CustomSpace.GHOST_ID) {
                state.lastNormalSpaceId
            } else {
                CustomSpace.PERSONAL_ID
            }
            state.copy(
                customSpaces = resolvedCustomSpaces,
                activeSpaceId = safeActiveSpaceId,
                lastNormalSpaceId = safeLastNormalId,
                activeSpace = spaceTypeFromId(safeActiveSpaceId),
                lastNormalSpace = spaceTypeFromId(safeLastNormalId),
                syncedDesktopTabs = if (syncPrefs.syncTabs) pull.desktopTabs else state.syncedDesktopTabs,
                syncedDevices = pull.remoteDevices.filterNot { it.deviceId in state.dismissedRemoteDeviceIds },
                qSyncDeviceName = if (ownRemoteAlias.isNotBlank()) ownRemoteAlias else state.qSyncDeviceName,
                pinnedSites = appliedPinned ?: state.pinnedSites,
                history = mergedHistory,
                bookmarks = mergedBookmarks,
                siteNotes = mergedSiteNotes,
                vaultItems = mergedVault,
                wallpaper = appliedWallpaper ?: state.wallpaper,
                qSyncProfile = resolvedProfile,
                qSyncAccount = QSyncAccountState(
                    isSignedIn = true,
                    uid = uid,
                    email = qSyncSession.email,
                    hasPassphrase = passphrase.isNotBlank(),
                    isSyncing = false,
                    lastSyncLabel = nowLabel,
                    error = null,
                    syncedDesktopTabCount = if (syncPrefs.syncTabs) filteredRemoteTabs.size else state.qSyncAccount.syncedDesktopTabCount,
                    syncedPinnedCount = appliedPinned?.size ?: state.qSyncAccount.syncedPinnedCount,
                    syncedVaultCount = if (syncPrefs.syncVault) pull.vaultItems.size else state.qSyncAccount.syncedVaultCount,
                    syncedHistoryCount = if (syncPrefs.syncHistory) pull.historyEntries.size else state.qSyncAccount.syncedHistoryCount,
                    syncedAccentFromPc = syncedAccentApplied || state.qSyncAccount.syncedAccentFromPc,
                ),
                statusBanner = if (silent) null else "QSync complete • ${filteredRemoteTabs.size} tabs • ${appliedPinned?.size ?: 0} pinned",
            )
        }
        if (clampedActiveSpaceToPersonal) {
            persistLastActiveSpaceAsync(CustomSpace.PERSONAL_ID)
        }
    }

    fun signOutQSync() {
        val prevSession = qSyncSession
        val prevToken = cachedIdToken
        val ownDevKey = "android_${getAndroidSyncDeviceId()}"
        foregroundSyncJob?.cancel()
        foregroundSyncJob = null
        qSyncSession = QSyncSession()
        cachedIdToken = ""
        cachedIdTokenAtMs = 0L
        viewModelScope.launch {
            if (prevSession.uid.isNotBlank()) {
                runCatching {
                    val token = prevToken.ifBlank {
                        if (prevSession.refreshToken.isNotBlank()) {
                            QSyncClient.refreshIdToken(prevSession.refreshToken).takeIf { it.ok }?.idToken.orEmpty()
                        } else {
                            ""
                        }
                    }
                    if (token.isNotBlank()) {
                        QSyncClient.removeRemoteDevice(prevSession.uid, token, ownDevKey)
                    }
                }
            }
            prefsRepo.clearQSyncSession()
        }
        QSyncNotificationWorker.schedule(getApplication<Application>().applicationContext, false)
        _uiState.update {
            it.copy(
                syncedDesktopTabs = emptyList(),
                syncedDevices = emptyList(),
                qSyncAccount = QSyncAccountState(),
                statusBanner = "Signed out of QSync",
            )
        }
    }

    fun setLocalDeviceName(rawName: String) {
        val cleaned = rawName.trim().take(60)
        val effective = cleaned.ifBlank { QSyncClient.defaultAndroidDeviceName() }
        _uiState.update {
            it.copy(
                qSyncDeviceName = cleaned,
                statusBanner = "Device name set to \"$effective\"",
            )
        }
        viewModelScope.launch {
            prefsRepo.setQSyncDeviceName(cleaned)
            val session = qSyncSession
            if (session.uid.isNotBlank() && session.refreshToken.isNotBlank() && session.passphrase.isNotBlank()) {
                val token = getFreshIdToken(session.refreshToken) ?: return@launch
                val devId = getAndroidSyncDeviceId()
                QSyncClient.saveDeviceAlias(session.uid, token, "android_$devId", cleaned)
                QSyncClient.pushAndroidTabs(session.uid, token, session.passphrase, devId, _uiState.value.tabs, _uiState.value.customSpaces, deviceName = effective)
            }
        }
    }

    fun renameRemoteDevice(targetDeviceId: String, rawName: String) {
        val cleaned = rawName.trim().take(60)
        _uiState.update { state ->
            state.copy(
                syncedDevices = state.syncedDevices.map {
                    if (it.deviceId == targetDeviceId && cleaned.isNotBlank()) it.copy(deviceName = cleaned) else it
                },
                statusBanner = if (cleaned.isNotBlank()) "Renamed device to \"$cleaned\"" else "Reset device name",
            )
        }
        viewModelScope.launch {
            val session = qSyncSession
            if (session.uid.isNotBlank() && session.refreshToken.isNotBlank()) {
                val token = getFreshIdToken(session.refreshToken) ?: return@launch
                QSyncClient.saveDeviceAlias(session.uid, token, targetDeviceId, cleaned)
            }
        }
    }

    fun removeRemoteDevice(targetDeviceId: String) {
        _uiState.update { state ->
            state.copy(
                syncedDevices = state.syncedDevices.filterNot { it.deviceId == targetDeviceId },
                syncedDesktopTabs = state.syncedDesktopTabs.filterNot { it.deviceId == targetDeviceId },
                statusBanner = "Removed device from QSync",
            )
        }
        viewModelScope.launch {
            val session = qSyncSession
            if (session.uid.isNotBlank() && session.refreshToken.isNotBlank()) {
                val token = getFreshIdToken(session.refreshToken) ?: return@launch
                QSyncClient.removeRemoteDevice(session.uid, token, targetDeviceId)
            }
        }
    }

    // --- QVault ---

    fun unlockVault() {
        vaultUnlockedAtMs = System.currentTimeMillis()
        _uiState.update { it.copy(vaultUnlocked = true) }
    }

    fun lockVault() {
        vaultUnlockedAtMs = 0L
        _uiState.update { it.copy(vaultUnlocked = false) }
    }

    fun setVaultBiometricEnabled(enabled: Boolean) {
        if (!enabled && vaultPinHash.isBlank() && qSyncSession.passphrase.isBlank()) {
            _uiState.update { it.copy(statusBanner = "Set a QVault PIN before disabling biometrics") }
            return
        }
        viewModelScope.launch { prefsRepo.setVaultBiometricEnabled(enabled) }
    }

    fun setVaultPin(pin: String) {
        val clean = pin.trim()
        if (clean.length < 4) return
        val salt = VaultPinHelper.generateSaltHex()
        val hash = VaultPinHelper.hashPin(clean, salt)
        vaultPinSalt = salt
        vaultPinHash = hash
        viewModelScope.launch { prefsRepo.setVaultPinCredentials(salt, hash) }
        _uiState.update { it.copy(vaultHasPin = true, statusBanner = "QVault PIN updated") }
    }

    fun verifyVaultPasscode(input: String): Boolean {
        val clean = input.trim()
        if (clean.isEmpty()) return false
        val matchesPin = vaultPinHash.isNotBlank() && VaultPinHelper.verifyPin(clean, vaultPinSalt, vaultPinHash)
        val matchesMaster = qSyncSession.passphrase.isNotBlank() && clean == qSyncSession.passphrase
        if (matchesPin || matchesMaster) {
            unlockVault()
            return true
        }
        return false
    }

    fun setVaultAutoLockMinutes(minutes: Int) {
        viewModelScope.launch { prefsRepo.setVaultAutoLockMinutes(minutes) }
    }

    fun addLocalVaultCredential(
        title: String,
        domain: String,
        username: String,
        password: String,
        totpSecret: String?,
        itemType: String = "login",
        cardNumber: String? = null,
        cardExpiry: String? = null,
        cardCvv: String? = null,
        cardBrand: String? = null,
    ) {
        val item = VaultCredentialItem(
            id = "lv_${UUID.randomUUID().toString().take(8)}",
            title = title.trim().ifBlank { domain.trim() },
            username = username.trim(),
            password = password,
            domain = domain.trim(),
            totpSecret = totpSecret?.trim()?.takeIf { it.isNotBlank() },
            itemType = itemType,
            cardholderName = if (itemType == "card") username.trim().takeIf { it.isNotBlank() } else null,
            cardNumber = cardNumber?.trim()?.takeIf { it.isNotBlank() },
            cardExpiry = cardExpiry?.trim()?.takeIf { it.isNotBlank() },
            cardCvv = cardCvv?.trim()?.takeIf { it.isNotBlank() },
            cardBrand = cardBrand?.trim()?.takeIf { it.isNotBlank() },
        )
        val updated = listOf(item) + _uiState.value.vaultItems
        _uiState.update { it.copy(vaultItems = updated) }
        viewModelScope.launch { prefsRepo.setLocalVaultItems(updated) }
        pushVaultToQSyncAsync()
    }

    fun deleteVaultCredential(id: String) {
        localVaultDeletedIds.add(id)
        val updated = _uiState.value.vaultItems.filterNot { it.id == id }
        _uiState.update { it.copy(vaultItems = updated) }
        val deletedSnapshot = localVaultDeletedIds.toSet()
        viewModelScope.launch {
            prefsRepo.setLocalVaultItems(updated)
            prefsRepo.setVaultDeletedIds(deletedSnapshot)
        }
        pushVaultToQSyncAsync()
    }

    private fun pushVaultToQSyncAsync() {
        val session = qSyncSession
        if (session.uid.isBlank() || session.refreshToken.isBlank() || session.passphrase.isBlank()) return
        if (!_uiState.value.qSyncPrefs.syncVault) return
        val itemsSnapshot = _uiState.value.vaultItems
        val deletedSnapshot = localVaultDeletedIds.toSet()
        viewModelScope.launch {
            val tok = QSyncClient.refreshIdToken(session.refreshToken)
            if (tok.ok && tok.idToken.isNotBlank()) {
                QSyncClient.pushVault(session.uid, tok.idToken, session.passphrase, itemsSnapshot)
                if (deletedSnapshot.isNotEmpty()) {
                    QSyncClient.pushVaultDeletedIds(session.uid, tok.idToken, session.passphrase, deletedSnapshot)
                }
            }
        }
    }

    fun autofillInActiveTab(username: String, password: String) {
        val tab = _uiState.value.activeTab ?: return
        _uiState.update { it.copy(activeSheet = ActiveSheet.NONE, isLoginFormFocused = false) }
        _webCommands.tryEmit(WebViewCommand.AutofillCredentials(tab.id, username, password))
    }

    fun matchingLoginCredentialsForHost(host: String): List<VaultCredentialItem> {
        val state = _uiState.value
        if (state.activeSpace == SpaceType.GHOST) return emptyList()
        val clean = extractHost(host).lowercase().removePrefix("www.")
        if (clean.isBlank()) return emptyList()
        return state.vaultItems.filter { item ->
            if (item.password.isBlank()) return@filter false
            val itemHost = extractHost(item.domain).lowercase().removePrefix("www.")
            itemHost.isNotBlank() && (clean == itemHost || clean.endsWith(".$itemHost") || itemHost.endsWith(".$clean"))
        }
    }

    fun onLoginFormFocusChanged(host: String, focused: Boolean) {
        val state = _uiState.value
        if (state.activeSpace == SpaceType.GHOST) {
            if (state.isLoginFormFocused) {
                _uiState.update { it.copy(isLoginFormFocused = false, loginFormHost = "") }
            }
            return
        }
        val clean = extractHost(host).lowercase().removePrefix("www.")
        _uiState.update {
            it.copy(
                isLoginFormFocused = focused && clean.isNotBlank(),
                loginFormHost = if (focused) clean else it.loginFormHost,
            )
        }
    }

    fun onLoginFormSubmitted(host: String, url: String, title: String, username: String, password: String) {
        val state = _uiState.value
        if (state.activeSpace == SpaceType.GHOST || password.isBlank()) return
        val cleanHost = extractHost(host).lowercase().removePrefix("www.")
        if (cleanHost.isBlank()) return
        val alreadySaved = state.vaultItems.any { item ->
            val itemHost = extractHost(item.domain).lowercase().removePrefix("www.")
            (itemHost == cleanHost || cleanHost.endsWith(".$itemHost")) &&
                item.username.equals(username, ignoreCase = true) &&
                item.password == password
        }
        if (alreadySaved) return
        _uiState.update {
            it.copy(
                isLoginFormFocused = false,
                pendingSaveCredential = PendingSaveCredential(
                    host = cleanHost,
                    url = url,
                    title = title.ifBlank { cleanHost },
                    username = username,
                    password = password,
                ),
            )
        }
    }

    fun confirmSavePendingCredential() {
        val pending = _uiState.value.pendingSaveCredential ?: return
        addLocalVaultCredential(
            title = pending.title,
            domain = pending.host,
            username = pending.username,
            password = pending.password,
            totpSecret = null,
        )
        _uiState.update { it.copy(pendingSaveCredential = null) }
        showToast("Saved login for ${pending.host} to QVault")
        if (_uiState.value.qSyncAccount.isSignedIn) {
            syncQSyncNow(silent = true)
        }
    }

    fun dismissPendingSaveCredential() {
        _uiState.update { it.copy(pendingSaveCredential = null) }
    }

    fun createTabFolder(name: String, colorHex: String = "#D4BC94") {
        val clean = name.trim().ifBlank { "New Folder" }.take(28)
        val spId = _uiState.value.activeSpaceId
        if (_uiState.value.activeSpace == SpaceType.GHOST) return
        val folder = TabFolder(
            id = "fld_${System.currentTimeMillis()}",
            name = clean,
            spaceId = spId,
            colorHex = colorHex,
            isOpen = true,
        )
        val next = _uiState.value.tabFolders + folder
        _uiState.update { it.copy(tabFolders = next) }
        viewModelScope.launch { prefsRepo.setTabFolders(next) }
    }

    fun toggleTabFolder(folderId: String) {
        val next = _uiState.value.tabFolders.map {
            if (it.id == folderId) it.copy(isOpen = !it.isOpen) else it
        }
        _uiState.update { it.copy(tabFolders = next) }
        viewModelScope.launch { prefsRepo.setTabFolders(next) }
    }

    fun deleteTabFolder(folderId: String) {
        val nextFolders = _uiState.value.tabFolders.filterNot { it.id == folderId }
        val nextTabs = _uiState.value.tabs.map {
            if (it.folderId == folderId) it.copy(folderId = null) else it
        }
        _uiState.update { it.copy(tabFolders = nextFolders, tabs = nextTabs) }
        viewModelScope.launch {
            prefsRepo.setTabFolders(nextFolders)
        }
        persistTabsAsync()
    }

    fun assignTabToFolder(tabId: Long, folderId: String?) {
        val nextTabs = _uiState.value.tabs.map {
            if (it.id == tabId) it.copy(folderId = folderId) else it
        }
        _uiState.update { it.copy(tabs = nextTabs) }
        persistTabsAsync()
    }

    fun togglePinTab(tabId: Long) {
        val nextTabs = _uiState.value.tabs.map {
            if (it.id == tabId) it.copy(isPinned = !it.isPinned) else it
        }
        _uiState.update { it.copy(tabs = nextTabs) }
        persistTabsAsync()
    }

    fun hibernateTab(tabId: Long) {
        val activeId = _uiState.value.activeTab?.id
        if (tabId == activeId) {
            showToast("Switch to another tab before hibernating this one")
            return
        }
        val nextTabs = _uiState.value.tabs.map {
            if (it.id == tabId) it.copy(isHibernated = !it.isHibernated) else it
        }
        _uiState.update { it.copy(tabs = nextTabs) }
        persistTabsAsync()
    }

    fun hibernateIdleTabs() {
        val state = _uiState.value
        val activeId = state.activeTab?.id
        var count = 0
        val nextTabs = state.tabs.map { t ->
            if (t.effectiveSpaceId == state.activeSpaceId && t.id != activeId && !t.isPinned && !t.isNewTab && !t.isHibernated) {
                count++
                t.copy(isHibernated = true)
            } else {
                t
            }
        }
        _uiState.update { it.copy(tabs = nextTabs) }
        persistTabsAsync()
        showToast(if (count > 0) "Hibernated $count idle tab${if (count == 1) "" else "s"}" else "No idle tabs to hibernate")
    }

    fun inspectActiveSiteData() {
        val tab = _uiState.value.activeTab ?: return
        val host = extractHost(tab.url)
        _uiState.update {
            it.copy(
                activeSiteData = SiteDataSnapshot(host = host),
            )
        }
        if (!tab.isNewTab) {
            _webCommands.tryEmit(WebViewCommand.InspectSiteData(tab.id))
        }
    }

    fun onSiteDataInspected(
        host: String,
        cookies: List<SiteCookieItem>,
        localStorageCount: Int,
        sessionStorageCount: Int,
    ) {
        _uiState.update {
            it.copy(
                activeSiteData = SiteDataSnapshot(
                    host = host.ifBlank { it.activeSiteData?.host.orEmpty() },
                    cookies = cookies,
                    localStorageCount = localStorageCount,
                    sessionStorageCount = sessionStorageCount,
                ),
            )
        }
    }

    fun clearCookiesForHost(host: String) {
        val clean = extractHost(host).lowercase()
        val tab = _uiState.value.activeTab
        if (tab != null && !tab.isNewTab) {
            _webCommands.tryEmit(WebViewCommand.ClearSiteStorage(tab.id))
        }
        GeckoEngine.clearSiteDataForHost(clean) {
            viewModelScope.launch {
                inspectActiveSiteData()
            }
        }
        showToast("Cleared cookies & storage for ${clean.ifBlank { "site" }}")
    }

    fun setSitePermissionsForHost(host: String, permKeys: List<String>, allowed: Boolean) {
        val cleanHost = host.trim().lowercase()
        if (cleanHost.isBlank() || permKeys.isEmpty()) return
        val next = _uiState.value.sitePermissions.toMutableMap()
        val hostMap = next[cleanHost].orEmpty().toMutableMap()
        permKeys.forEach { key -> hostMap[key] = allowed }
        next[cleanHost] = hostMap
        _uiState.update { it.copy(sitePermissions = next) }
        GeckoEngine.clearPermissionsForHost(cleanHost)
        viewModelScope.launch { prefsRepo.setSitePermissions(next) }
    }

    fun setSitePermission(host: String, permKey: String, allowed: Boolean) {
        setSitePermissionsForHost(host, listOf(permKey), allowed)
    }

    fun clearSitePermissions(host: String) {
        val cleanHost = host.trim().lowercase()
        if (cleanHost.isBlank()) return
        val next = _uiState.value.sitePermissions.toMutableMap().apply { remove(cleanHost) }
        _uiState.update {
            it.copy(
                sitePermissions = next,
                statusBanner = "Reset permissions for $cleanHost",
            )
        }
        GeckoEngine.clearPermissionsForHost(cleanHost)
        viewModelScope.launch { prefsRepo.setSitePermissions(next) }
    }

    fun focusTabMatchingUrl(url: String, isPrivate: Boolean = false) {
        val cleanUrl = url.trim()
        val targetHost = extractHost(cleanUrl).lowercase()
        val state = _uiState.value
        val existing = state.tabs.firstOrNull { tab ->
            val tabIsGhost = tab.space == SpaceType.GHOST
            tabIsGhost == isPrivate && targetHost.isNotBlank() && extractHost(tab.url).lowercase() == targetHost
        }
        if (existing != null) {
            if (existing.effectiveSpaceId != state.activeSpaceId) {
                switchSpaceById(existing.effectiveSpaceId)
            }
            selectTab(existing.id)
        } else if (cleanUrl.startsWith("http://", ignoreCase = true) || cleanUrl.startsWith("https://", ignoreCase = true)) {
            if (isPrivate) {
                newTab(space = SpaceType.GHOST, url = cleanUrl)
            } else {
                newTab(space = state.activeSpace, url = cleanUrl, spaceId = state.activeSpaceId)
            }
        }
    }

    fun burnSite(host: String) {
        val clean = extractHost(host).lowercase()
        val tab = _uiState.value.activeTab
        val nextPerms = if (clean.isBlank()) {
            _uiState.value.sitePermissions
        } else {
            _uiState.value.sitePermissions.toMutableMap().apply { remove(clean) }
        }
        _uiState.update { state ->
            state.copy(
                activeSheet = ActiveSheet.NONE,
                burningSiteHost = clean.ifBlank { "site" },
                sitePermissions = nextPerms,
                history = if (clean.isBlank()) state.history else state.history.filterNot {
                    extractHost(it.url).lowercase().contains(clean)
                },
                recentSearches = if (clean.isBlank()) state.recentSearches else state.recentSearches.filterNot {
                    it.query.lowercase().contains(clean)
                },
            )
        }
        if (tab != null && !tab.isNewTab) {
            _webCommands.tryEmit(WebViewCommand.ClearSiteStorage(tab.id))
        }
        GeckoEngine.clearSiteDataForHost(clean) {
            if (tab != null && !tab.isNewTab) {
                _webCommands.tryEmit(WebViewCommand.Reload(tab.id))
            }
        }
        viewModelScope.launch {
            prefsRepo.setHistory(_uiState.value.history)
            prefsRepo.setRecentSearches(_uiState.value.recentSearches)
            if (clean.isNotBlank()) {
                prefsRepo.setSitePermissions(nextPerms)
                GeckoEngine.clearPermissionsForHost(clean)
            }
            kotlinx.coroutines.delay(950L)
            _uiState.update { it.copy(burningSiteHost = null) }
            showToast("Burned ${clean.ifBlank { "site" }} session & history")
        }
    }

    fun findMatchingQVaultPasskeys(
        rpId: String,
        allowCredIdsHex: List<String>,
    ): List<VaultCredentialItem> {
        val state = _uiState.value
        if (state.activeSpace == SpaceType.GHOST || state.isTorActive) return emptyList()
        val normalizedRp = rpId.trim().lowercase().trimEnd('.')
        if (normalizedRp.isBlank()) return emptyList()
        val allowSet = allowCredIdsHex.map { it.trim().lowercase() }.filter { it.isNotBlank() }.toSet()
        return state.vaultItems.filter { item ->
            if (item.itemType != "passkey") return@filter false
            val credId = item.passkeyCredentialId?.trim().orEmpty()
            val privJson = item.passkeyPrivateKeyJson?.trim().orEmpty()
            if (credId.isBlank() || privJson.isBlank()) return@filter false
            val itemRp = (item.passkeyRpId ?: extractHost(item.domain)).trim().lowercase().trimEnd('.')
            val rpMatches = itemRp == normalizedRp ||
                normalizedRp.endsWith(".$itemRp") ||
                itemRp.endsWith(".$normalizedRp")
            if (!rpMatches) return@filter false
            if (allowSet.isNotEmpty() && credId.lowercase() !in allowSet) return@filter false
            true
        }
    }

    fun saveCreatedQVaultPasskey(
        rpId: String,
        rpName: String,
        username: String,
        displayName: String,
        credentialIdHex: String,
        userHandleHex: String,
        publicKeyJson: String,
        privateKeyJson: String,
        backupEligible: Boolean,
    ) {
        val cleanRp = rpId.trim().lowercase().trimEnd('.')
        if (cleanRp.isBlank() || credentialIdHex.isBlank() || privateKeyJson.isBlank()) return
        val item = VaultCredentialItem(
            id = "pk_${UUID.randomUUID().toString().take(8)}",
            title = rpName.trim().ifBlank { cleanRp },
            username = username.trim().ifBlank { displayName.trim().ifBlank { "passkey" } },
            password = "",
            domain = cleanRp,
            itemType = "passkey",
            passkeyRpId = cleanRp,
            passkeyCredentialId = credentialIdHex,
            passkeyPrivateKeyJson = privateKeyJson,
            passkeyPublicKeyJson = publicKeyJson.takeIf { it.isNotBlank() },
            passkeyUserHandle = userHandleHex.takeIf { it.isNotBlank() },
            passkeyBackupEligible = backupEligible,
        )
        val updated = (listOf(item) + _uiState.value.vaultItems)
            .distinctBy { "${it.itemType}|${it.passkeyCredentialId ?: ""}|${it.domain.lowercase()}|${it.username.lowercase()}" }
        _uiState.update {
            it.copy(
                vaultItems = updated,
                statusBanner = "Saved passkey to QVault for $cleanRp",
            )
        }
        viewModelScope.launch { prefsRepo.setLocalVaultItems(updated) }
        pushVaultToQSyncAsync()
    }

    // --- Settings ---

    fun applyPreset(preset: ExperiencePreset) {
        viewModelScope.launch { prefsRepo.setPreset(preset) }
        scheduleMobileSettingsPush()
    }

    fun setSurfaceMode(mode: SurfaceMode) {
        viewModelScope.launch { prefsRepo.setSurfaceMode(mode) }
        scheduleMobileSettingsPush()
    }

    fun setTabSwitcherLayout(layout: TabSwitcherLayout) {
        viewModelScope.launch { prefsRepo.setTabLayout(layout) }
        scheduleMobileSettingsPush()
    }

    fun setWallpaperConfig(config: WallpaperConfig) {
        _uiState.update { it.copy(wallpaper = config) }
        viewModelScope.launch { prefsRepo.setWallpaperConfig(config) }
    }

    fun importLocalWallpaper(uri: Uri, mimeType: String) {
        val appCtx = getApplication<Application>().applicationContext
        val isVideo = mimeType.startsWith("video/", ignoreCase = true) ||
            WallpaperConfig.isVideoUri(uri.toString())
        val isAnimated = mimeType.contains("gif", ignoreCase = true) ||
            mimeType.contains("webp", ignoreCase = true)
        viewModelScope.launch(Dispatchers.IO) {
            val saved = runCatching {
                val dir = java.io.File(appCtx.filesDir, "wallpapers").apply { mkdirs() }
                val ts = System.currentTimeMillis()
                val outFile = if (isVideo || isAnimated) {
                    val ext = when {
                        mimeType.contains("webm", ignoreCase = true) -> "webm"
                        mimeType.contains("gif", ignoreCase = true) -> "gif"
                        mimeType.contains("webp", ignoreCase = true) -> "webp"
                        isVideo -> "mp4"
                        else -> "img"
                    }
                    val target = java.io.File(dir, "custom_wallpaper_$ts.$ext")
                    appCtx.contentResolver.openInputStream(uri)?.use { input ->
                        java.io.FileOutputStream(target).use { output ->
                            val buf = ByteArray(64 * 1024)
                            var copied = 0L
                            val maxBytes = 80L * 1024L * 1024L
                            while (true) {
                                val r = input.read(buf)
                                if (r <= 0) break
                                copied += r
                                if (copied > maxBytes) error("Selected wallpaper file is too large (>80 MB)")
                                output.write(buf, 0, r)
                            }
                        }
                    } ?: error("Cannot open wallpaper stream")
                    target
                } else {
                    val boundsOpts = android.graphics.BitmapFactory.Options().apply {
                        inJustDecodeBounds = true
                    }
                    appCtx.contentResolver.openInputStream(uri)?.use { input ->
                        android.graphics.BitmapFactory.decodeStream(input, null, boundsOpts)
                    } ?: error("Cannot read image bounds")
                    val srcMax = maxOf(boundsOpts.outWidth, boundsOpts.outHeight)
                    var sample = 1
                    while (srcMax / (sample * 2) >= 1600) {
                        sample *= 2
                    }
                    val decodeOpts = android.graphics.BitmapFactory.Options().apply {
                        inSampleSize = sample.coerceAtLeast(1)
                    }
                    val decoded = appCtx.contentResolver.openInputStream(uri)?.use { input ->
                        android.graphics.BitmapFactory.decodeStream(input, null, decodeOpts)
                    } ?: error("Cannot decode selected image")
                    val target = java.io.File(dir, "custom_wallpaper_$ts.jpg")
                    try {
                        java.io.FileOutputStream(target).use { output ->
                            decoded.compress(android.graphics.Bitmap.CompressFormat.JPEG, 90, output)
                        }
                    } finally {
                        decoded.recycle()
                    }
                    target
                }
                dir.listFiles()?.forEach { f ->
                    if (f.isFile && f.name.startsWith("custom_wallpaper_") && f.absolutePath != outFile.absolutePath) {
                        runCatching { f.delete() }
                    }
                }
                Uri.fromFile(outFile).toString()
            }.getOrNull()

            withContext(Dispatchers.Main) {
                if (saved != null) {
                    setLocalWallpaperUri(saved, isVideo = isVideo)
                } else {
                    _uiState.update { it.copy(statusBanner = "Could not load selected wallpaper") }
                }
            }
        }
    }

    fun setWallpaperPreset(preset: WallpaperPreset) {
        val current = _uiState.value.wallpaper
        setWallpaperConfig(
            current.copy(
                source = WallpaperSource.PRESET,
                presetId = preset.id,
                customUri = null,
                isVideo = false,
            ),
        )
    }

    fun setCustomWallpaperUrl(url: String) {
        val trimmed = url.trim()
        if (trimmed.isBlank()) return
        val current = _uiState.value.wallpaper
        setWallpaperConfig(
            current.copy(
                source = WallpaperSource.CUSTOM_URL,
                customUri = trimmed,
                isVideo = WallpaperConfig.isVideoUri(trimmed),
            ),
        )
    }

    fun setLocalWallpaperUri(uri: String, isVideo: Boolean) {
        val current = _uiState.value.wallpaper
        setWallpaperConfig(
            current.copy(
                source = WallpaperSource.LOCAL_FILE,
                customUri = uri,
                isVideo = isVideo || WallpaperConfig.isVideoUri(uri),
            ),
        )
    }

    fun setWallpaperDimming(dimming: Float) {
        val current = _uiState.value.wallpaper
        setWallpaperConfig(current.copy(dimming = dimming.coerceIn(0f, 0.85f)))
    }

    fun setWallpaperBlur(enabled: Boolean, radiusDp: Float = _uiState.value.wallpaper.blurRadiusDp) {
        val current = _uiState.value.wallpaper
        setWallpaperConfig(current.copy(blurEnabled = enabled, blurRadiusDp = radiusDp.coerceIn(4f, 40f)))
    }

    fun setUserAccentHex(hex: String) {
        viewModelScope.launch { prefsRepo.setUserAccentHex(hex) }
    }

    fun setHapticsEnabled(enabled: Boolean) {
        viewModelScope.launch { prefsRepo.setHapticsEnabled(enabled) }
        scheduleMobileSettingsPush()
    }

    fun setPageZoomPercent(percent: Int) {
        viewModelScope.launch { prefsRepo.setPageZoomPercent(percent.coerceIn(50, 200)) }
        scheduleMobileSettingsPush()
    }

    fun updateActiveTlsInfo(info: SiteTlsInfo?) {
        _uiState.update { it.copy(activeTlsInfo = info) }
    }

    fun showWebContextMenu(req: WebContextMenuRequest) {
        _uiState.update { it.copy(webContextMenu = req) }
    }

    fun dismissWebContextMenu() {
        _uiState.update { it.copy(webContextMenu = null) }
    }

    fun clearWebCache() {
        _webCommands.tryEmit(WebViewCommand.ClearCache)
        _uiState.update { it.copy(statusBanner = "Web cache cleared") }
    }

    fun setAddressBarPosition(position: AddressBarPosition) {
        _uiState.update { it.copy(addressBarPosition = position) }
        viewModelScope.launch { prefsRepo.setAddressBarPosition(position) }
        scheduleMobileSettingsPush()
    }

    fun dismissRemoteDevice(deviceId: String) {
        val updated = _uiState.value.dismissedRemoteDeviceIds + deviceId
        _uiState.update { it.copy(dismissedRemoteDeviceIds = updated) }
        viewModelScope.launch { prefsRepo.setDismissedRemoteDeviceIds(updated) }
    }

    fun clearInactiveRemoteDevices() {
        val activeIds = _uiState.value.activeRemoteTabs.map { it.deviceId }.toSet()
        val staleIds = _uiState.value.syncedDesktopTabs.map { it.deviceId }.filterNot { activeIds.contains(it) }.toSet()
        val updated = _uiState.value.dismissedRemoteDeviceIds + staleIds
        _uiState.update {
            it.copy(
                dismissedRemoteDeviceIds = updated,
                syncedDesktopTabs = it.syncedDesktopTabs.filter { tab -> activeIds.contains(tab.deviceId) },
                statusBanner = "Cleared inactive device tabs",
            )
        }
        viewModelScope.launch { prefsRepo.setDismissedRemoteDeviceIds(updated) }
    }

    fun saveAndPushQSyncProfile(profile: QSyncProfile) {
        val sanitized = profile.copy(customAvatarUrl = profile.sanitizedCustomAvatarUrl())
        _uiState.update { it.copy(qSyncProfile = sanitized) }
        viewModelScope.launch {
            prefsRepo.setQSyncProfile(sanitized)
            val session = qSyncSession
            if (session.uid.isNotBlank() && session.refreshToken.isNotBlank() && session.passphrase.isNotBlank()) {
                val tok = QSyncClient.refreshIdToken(session.refreshToken)
                if (tok.ok) {
                    val ok = QSyncClient.pushProfile(session.uid, tok.idToken, session.passphrase, sanitized)
                    _uiState.update {
                        it.copy(statusBanner = if (ok) "QSync profile synced" else "Profile saved locally")
                    }
                    return@launch
                }
            }
            _uiState.update { it.copy(statusBanner = "Profile saved locally") }
        }
    }

    fun importQSyncAvatarUri(uri: Uri) {
        viewModelScope.launch(Dispatchers.IO) {
            val dataUri = com.qbrowse.android.ui.components.encodeAvatarImageToDataUri(
                getApplication<Application>().applicationContext,
                uri,
            )
            if (dataUri == null) {
                _uiState.update { it.copy(statusBanner = "Could not load selected image") }
                return@launch
            }
            val next = _uiState.value.qSyncProfile.copy(
                customAvatarUrl = dataUri,
                updatedAt = java.time.Instant.now().toString(),
            )
            saveAndPushQSyncProfile(next)
        }
    }

    fun toggleElementEraser() {
        val tab = _uiState.value.activeTab
        if (tab == null || tab.isNewTab) {
            _uiState.update { it.copy(statusBanner = "Open a webpage to use Element Eraser") }
            return
        }
        _uiState.update {
            it.copy(
                isElementEraserActive = !it.isElementEraserActive,
                activeSheet = ActiveSheet.NONE,
            )
        }
    }

    fun setElementEraserActive(active: Boolean) {
        _uiState.update { it.copy(isElementEraserActive = active) }
    }

    fun addErasedSelector(host: String, selector: String) {
        val cleanHost = host.trim().lowercase()
        val cleanSel = selector.trim()
        if (cleanHost.isBlank() || cleanSel.isBlank()) return
        val current = _uiState.value.erasedSelectorsByHost
        val existing = current[cleanHost].orEmpty()
        if (existing.contains(cleanSel)) return
        val next = current + (cleanHost to (existing + cleanSel).takeLast(40))
        _uiState.update { it.copy(erasedSelectorsByHost = next) }
        viewModelScope.launch { prefsRepo.setErasedSelectorsByHost(next) }
    }

    fun undoLastErasedSelector(host: String) {
        val cleanHost = host.trim().lowercase()
        val current = _uiState.value.erasedSelectorsByHost
        val existing = current[cleanHost].orEmpty()
        if (existing.isEmpty()) return
        val trimmed = existing.dropLast(1)
        val next = if (trimmed.isEmpty()) current - cleanHost else current + (cleanHost to trimmed)
        _uiState.update { it.copy(erasedSelectorsByHost = next) }
        viewModelScope.launch { prefsRepo.setErasedSelectorsByHost(next) }
        _uiState.value.activeTab?.let { _webCommands.tryEmit(WebViewCommand.Reload(it.id)) }
    }

    fun clearErasedSelectors(host: String) {
        val cleanHost = host.trim().lowercase()
        val next = _uiState.value.erasedSelectorsByHost - cleanHost
        _uiState.update { it.copy(erasedSelectorsByHost = next, statusBanner = "Cleared hidden elements for $cleanHost") }
        viewModelScope.launch { prefsRepo.setErasedSelectorsByHost(next) }
        _uiState.value.activeTab?.let { _webCommands.tryEmit(WebViewCommand.Reload(it.id)) }
    }

    fun openScreenshotBar() {
        val tab = _uiState.value.activeTab
        if (tab == null || tab.isNewTab) {
            _uiState.update { it.copy(statusBanner = "Open a webpage to capture") }
            return
        }
        _uiState.update { it.copy(activeSheet = ActiveSheet.NONE, isScreenshotBarOpen = true, isSnippingMode = false) }
    }

    fun closeScreenshotBar() {
        _uiState.update { it.copy(isScreenshotBarOpen = false, isSnippingMode = false) }
    }

    fun setSnippingMode(active: Boolean) {
        _uiState.update { it.copy(isSnippingMode = active, isScreenshotBarOpen = false) }
    }

    fun captureActivePageScreenshot() {
        val tab = _uiState.value.activeTab
        if (tab == null || tab.isNewTab) {
            _uiState.update { it.copy(statusBanner = "Open a webpage to capture") }
            return
        }
        _uiState.update { it.copy(activeSheet = ActiveSheet.NONE, isScreenshotBarOpen = false, isSnippingMode = false) }
        _webCommands.tryEmit(WebViewCommand.CaptureScreenshot(tab.id))
    }

    fun captureFullPageScreenshot() {
        val tab = _uiState.value.activeTab
        if (tab == null || tab.isNewTab) {
            _uiState.update { it.copy(statusBanner = "Open a webpage to capture") }
            return
        }
        _uiState.update { it.copy(activeSheet = ActiveSheet.NONE, isScreenshotBarOpen = false, isSnippingMode = false) }
        _webCommands.tryEmit(WebViewCommand.CaptureFullPageScreenshot(tab.id))
    }

    fun captureRegionScreenshot(leftFrac: Float, topFrac: Float, rightFrac: Float, bottomFrac: Float) {
        val tab = _uiState.value.activeTab
        _uiState.update { it.copy(isSnippingMode = false, isScreenshotBarOpen = false) }
        if (tab == null || tab.isNewTab) return
        _webCommands.tryEmit(WebViewCommand.CaptureRegionScreenshot(tab.id, leftFrac, topFrac, rightFrac, bottomFrac))
    }

    fun onScreenshotCaptured(uriString: String?) {
        if (uriString.isNullOrBlank()) {
            _uiState.update { it.copy(statusBanner = "Screenshot capture failed") }
        } else {
            _uiState.update {
                it.copy(
                    lastScreenshotUri = uriString,
                    statusBanner = "Screenshot saved to Pictures/QBrowse",
                )
            }
        }
    }

    fun clearLastScreenshotUri() {
        _uiState.update { it.copy(lastScreenshotUri = null) }
    }

    fun openTranslateBar() {
        val tab = _uiState.value.activeTab
        if (tab == null || tab.isNewTab || !tab.url.startsWith("http")) {
            _uiState.update { it.copy(statusBanner = "Open a webpage to translate") }
            return
        }
        val defaultLang = Locale.getDefault().language.ifBlank { "en" }
        _uiState.update {
            it.copy(
                activeSheet = ActiveSheet.NONE,
                isTranslateBarOpen = true,
                translateTargetLang = it.translateTargetLang.ifBlank { defaultLang },
            )
        }
    }

    fun closeTranslateBar() {
        _uiState.update { it.copy(isTranslateBarOpen = false) }
    }

    fun setTranslateTargetLang(langCode: String) {
        _uiState.update { it.copy(translateTargetLang = langCode) }
    }

    fun translateActivePage(targetLang: String = _uiState.value.translateTargetLang) {
        val tab = _uiState.value.activeTab
        if (tab == null || tab.isNewTab || !tab.url.startsWith("http")) {
            _uiState.update { it.copy(statusBanner = "Open a webpage to translate") }
            return
        }
        val origUrl = _uiState.value.translatedOriginalUrls[tab.id] ?: tab.url
        val lang = targetLang.ifBlank { Locale.getDefault().language.ifBlank { "en" } }
        val encoded = URLEncoder.encode(origUrl, "UTF-8")
        val translateUrl = "https://translate.google.com/translate?sl=auto&tl=$lang&u=$encoded"
        _uiState.update {
            it.copy(
                activeSheet = ActiveSheet.NONE,
                isTranslateBarOpen = false,
                translateTargetLang = lang,
                translatedOriginalUrls = it.translatedOriginalUrls + (tab.id to origUrl),
            )
        }
        navigateActiveTab(translateUrl)
    }

    fun restoreOriginalFromTranslate() {
        val tab = _uiState.value.activeTab ?: return
        val origUrl = _uiState.value.translatedOriginalUrls[tab.id] ?: return
        _uiState.update {
            it.copy(
                isTranslateBarOpen = false,
                translatedOriginalUrls = it.translatedOriginalUrls - tab.id,
            )
        }
        navigateActiveTab(origUrl)
    }

    fun sendCurrentTabToDevices(targetDevice: SyncedDeviceInfo? = null) {
        val tab = _uiState.value.activeTab
        if (tab == null || tab.isNewTab || !tab.url.startsWith("http")) {
            _uiState.update { it.copy(statusBanner = "Open a webpage to send to your devices") }
            return
        }
        val session = qSyncSession
        if (session.uid.isBlank() || session.refreshToken.isBlank() || session.passphrase.isBlank()) {
            _uiState.update {
                it.copy(
                    activeSheet = ActiveSheet.QSYNC_AUTH,
                    statusBanner = "Sign in to QSync to send tabs to other devices",
                )
            }
            return
        }
        viewModelScope.launch {
            val token = getFreshIdToken(session.refreshToken)
            val spaceId = tab.effectiveSpaceId
            val ok = if (token != null) {
                QSyncClient.pushTabToDevices(
                    uid = session.uid,
                    idToken = token,
                    passphrase = session.passphrase,
                    title = tab.title,
                    tabUrl = tab.url,
                    spaceId = spaceId,
                    deviceId = getAndroidSyncDeviceId(),
                    deviceName = getResolvedAndroidDeviceName(),
                    targetDeviceId = targetDevice?.deviceId,
                    targetDeviceName = targetDevice?.deviceName,
                )
            } else {
                false
            }
            val destLabel = targetDevice?.deviceName ?: "your QSync devices"
            _uiState.update {
                it.copy(statusBanner = if (ok) "Sent \"${tab.displayHost}\" to $destLabel" else "Failed to send tab")
            }
        }
    }

    fun clearCookies(space: SpaceType = _uiState.value.activeSpace) {
        GeckoEngine.clearSiteData()
        _uiState.update { it.copy(statusBanner = "Cookies & site storage cleared") }
    }

    fun clearAllBrowsingData() {
        clearWebCache()
        clearCookies(_uiState.value.activeSpace)
        clearHistory(_uiState.value.activeSpace)
        _uiState.update { it.copy(statusBanner = "Cleared cache, cookies & history") }
    }

    fun setSearchEngine(engine: SearchEngine) {
        viewModelScope.launch { prefsRepo.setSearchEngine(engine) }
    }

    fun setTorrentSearchEngine(engine: TorrentSearchEngine) {
        viewModelScope.launch { prefsRepo.setTorrentSearchEngine(engine) }
    }

    fun toggleDockAction(action: DockAction) {
        val current = _uiState.value.dockActions.toMutableList()
        if (current.contains(action)) {
            if (current.size > 3) current.remove(action)
        } else {
            if (current.size < 7) current.add(action)
        }
        viewModelScope.launch { prefsRepo.setDockActions(current) }
        scheduleMobileSettingsPush()
    }

    fun moveDockAction(action: DockAction, delta: Int) {
        val current = _uiState.value.dockActions.toMutableList()
        val idx = current.indexOf(action)
        if (idx < 0) return
        val target = (idx + delta).coerceIn(0, current.lastIndex)
        if (target == idx) return
        current.removeAt(idx)
        current.add(target, action)
        viewModelScope.launch { prefsRepo.setDockActions(current) }
        scheduleMobileSettingsPush()
    }

    fun reorderDockAction(fromIndex: Int, toIndex: Int) {
        val current = VaultPinHelper.reorderList(_uiState.value.dockActions, fromIndex, toIndex)
        if (current == _uiState.value.dockActions) return
        _uiState.update { it.copy(dockActions = current) }
        viewModelScope.launch { prefsRepo.setDockActions(current) }
        scheduleMobileSettingsPush()
    }

    fun setShieldEnabled(enabled: Boolean) {
        updateShieldSettings { it.copy(enabled = enabled) }
    }

    fun updateShieldSettings(transform: (ShieldSettings) -> ShieldSettings) {
        val next = transform(_uiState.value.shieldSettings)
        _uiState.update { it.copy(shieldSettings = next) }
        viewModelScope.launch { prefsRepo.setShieldSettings(next) }
    }

    fun setShieldLevel(level: ShieldLevel) {
        updateShieldSettings { cur ->
            when (level) {
                ShieldLevel.STANDARD -> cur.copy(
                    level = ShieldLevel.STANDARD,
                    cosmeticHiding = true,
                    blockAnnoyances = true,
                    blockTelemetry = false,
                    blockMalware = true,
                    blockYoutubeAds = true,
                )
                ShieldLevel.STRICT -> cur.copy(
                    level = ShieldLevel.STRICT,
                    cosmeticHiding = true,
                    blockAnnoyances = true,
                    blockTelemetry = true,
                    blockMalware = true,
                    blockYoutubeAds = true,
                )
                ShieldLevel.CUSTOM -> cur.copy(level = ShieldLevel.CUSTOM)
            }
        }
    }

    fun addCustomBlockedDomain(domain: String) {
        val clean = extractHost(domain).lowercase()
        if (clean.isBlank()) return
        updateShieldSettings { cur ->
            if (cur.customBlockedDomains.contains(clean)) cur
            else cur.copy(customBlockedDomains = cur.customBlockedDomains + clean)
        }
    }

    fun removeCustomBlockedDomain(domain: String) {
        updateShieldSettings { cur ->
            cur.copy(customBlockedDomains = cur.customBlockedDomains.filterNot { it == domain })
        }
    }

    fun addPausedShieldDomain(domain: String) {
        val clean = extractHost(domain).lowercase()
        if (clean.isBlank()) return
        val current = _uiState.value.pausedShieldDomains
        if (current.contains(clean)) return
        val updated = current + clean
        QBrowseNativeBridge.setPausedDomains(updated)
        viewModelScope.launch { prefsRepo.setPausedShieldDomains(updated) }
    }

    fun removePausedShieldDomain(domain: String) {
        val updated = _uiState.value.pausedShieldDomains.filterNot { it == domain }
        QBrowseNativeBridge.setPausedDomains(updated)
        viewModelScope.launch { prefsRepo.setPausedShieldDomains(updated) }
    }

    fun setSmartDarkEnabled(enabled: Boolean) {
        updateSmartDarkSettings { it.copy(enabled = enabled) }
        val curSyncPrefs = _uiState.value.qSyncPrefs
        if (curSyncPrefs.syncSmartDark) {
            val nextSyncPrefs = curSyncPrefs.copy(syncSmartDark = false)
            _uiState.update { it.copy(qSyncPrefs = nextSyncPrefs) }
            viewModelScope.launch { prefsRepo.setQSyncPrefs(nextSyncPrefs) }
        }
    }

    fun updateSmartDarkSettings(transform: (SmartDarkSettings) -> SmartDarkSettings) {
        val next = transform(_uiState.value.smartDarkSettings)
        _uiState.update { it.copy(smartDarkSettings = next) }
        viewModelScope.launch { prefsRepo.setSmartDarkSettings(next) }
    }

    fun toggleSmartDarkExclusion(domain: String) {
        val clean = extractHost(domain).lowercase()
        if (clean.isBlank()) return
        updateSmartDarkSettings { cur ->
            val updated = if (cur.excludedDomains.contains(clean)) {
                cur.excludedDomains - clean
            } else {
                cur.excludedDomains + clean
            }
            cur.copy(excludedDomains = updated)
        }
    }

    fun addSmartDarkExclusion(domain: String) {
        val clean = extractHost(domain).lowercase()
        if (clean.isBlank()) return
        updateSmartDarkSettings { cur ->
            if (cur.excludedDomains.contains(clean)) cur
            else cur.copy(excludedDomains = cur.excludedDomains + clean)
        }
    }

    fun removeSmartDarkExclusion(domain: String) {
        updateSmartDarkSettings { cur ->
            cur.copy(excludedDomains = cur.excludedDomains.filterNot { it == domain })
        }
    }

    fun setSmartDarkSiteMode(domain: String, mode: SmartDarkSiteMode) {
        val clean = extractHost(domain).lowercase().removePrefix("www.")
        if (clean.isBlank()) return
        updateSmartDarkSettings { cur ->
            val filteredExcluded = cur.excludedDomains.filterNot {
                val nd = it.lowercase().removePrefix("www.")
                nd == clean
            }
            val nextOverrides = cur.siteModeOverrides.toMutableMap()
            when (mode) {
                SmartDarkSiteMode.OFF -> {
                    nextOverrides.remove(clean)
                    cur.copy(
                        excludedDomains = filteredExcluded + clean,
                        siteModeOverrides = nextOverrides,
                    )
                }
                SmartDarkSiteMode.AUTO -> {
                    nextOverrides.remove(clean)
                    cur.copy(
                        excludedDomains = filteredExcluded,
                        siteModeOverrides = nextOverrides,
                    )
                }
                SmartDarkSiteMode.DYNAMIC, SmartDarkSiteMode.FILTER -> {
                    nextOverrides[clean] = mode
                    cur.copy(
                        enabled = true,
                        excludedDomains = filteredExcluded,
                        siteModeOverrides = nextOverrides,
                    )
                }
            }
        }
    }

    fun setWifiOnlyTorrents(enabled: Boolean) {
        viewModelScope.launch { prefsRepo.setWifiOnlyTorrents(enabled) }
        scheduleMobileSettingsPush()
    }

    fun setStopSeedingOnComplete(enabled: Boolean) {
        viewModelScope.launch { prefsRepo.setStopSeedingOnComplete(enabled) }
        scheduleMobileSettingsPush()
    }

    private fun refreshGeminiNanoStatus() {
        viewModelScope.launch {
            val status = localAiEngine.checkGeminiNanoAvailability()
            _uiState.update { it.copy(geminiNanoAvailability = status) }
        }
    }

    fun setLocalAiTier(tier: LocalAiTier) {
        _uiState.update { it.copy(localAiTier = tier) }
        viewModelScope.launch { prefsRepo.setLocalAiTier(tier) }
        if (tier == LocalAiTier.GEMINI_NANO) {
            refreshGeminiNanoStatus()
        }
    }

    fun showToast(message: String) {
        _uiState.update { it.copy(statusBanner = message) }
    }

    fun onPwaManifestDetected(tabId: Long, info: WebAppManifestInfo) {
        _uiState.update { state ->
            state.copy(pwaManifestByTabId = state.pwaManifestByTabId + (tabId to info))
        }
    }

    fun buildFallbackPwaManifest(tab: BrowserTab): WebAppManifestInfo {
        val url = tab.url.ifBlank { "https://qbrowse.app" }
        val host = extractHost(url).ifBlank { "Web App" }
        val short = tab.title.trim().takeIf { it.isNotBlank() && it != "New Tab" } ?: host
        return WebAppManifestInfo(
            startUrl = url,
            scope = runCatching {
                val u = Uri.parse(url)
                "${u.scheme}://${u.authority}/"
            }.getOrDefault(url),
            name = short,
            shortName = short.take(18),
            display = "standalone",
            isInstallablePwa = false,
        )
    }

    fun installPwa(manifest: WebAppManifestInfo, customName: String) {
        val appCtx = getApplication<Application>().applicationContext
        viewModelScope.launch {
            val res = PwaManager.installPwa(appCtx, manifest, customName)
            res.onSuccess { pwa ->
                val updated = (_uiState.value.installedPwas.filterNot { it.id == pwa.id } + pwa)
                    .sortedByDescending { it.installedAtMs }
                _uiState.update {
                    it.copy(
                        installedPwas = updated,
                        statusBanner = "${pwa.name} installed as Web App",
                    )
                }
                prefsRepo.setInstalledPwas(updated)
            }.onFailure { err ->
                _uiState.update {
                    it.copy(statusBanner = "Couldn't install web app: ${err.localizedMessage ?: "error"}")
                }
            }
        }
    }

    fun launchInstalledPwa(pwa: InstalledPwa) {
        PwaManager.launchPwa(getApplication<Application>().applicationContext, pwa)
    }

    fun removeInstalledPwa(id: String) {
        val appCtx = getApplication<Application>().applicationContext
        val existing = _uiState.value.installedPwas.firstOrNull { it.id == id } ?: return
        PwaManager.deletePwaAssets(appCtx, existing)
        val updated = _uiState.value.installedPwas.filterNot { it.id == id }
        _uiState.update {
            it.copy(
                installedPwas = updated,
                statusBanner = "Removed ${existing.name}",
            )
        }
        viewModelScope.launch { prefsRepo.setInstalledPwas(updated) }
    }

    fun clearStatusBanner() {
        _uiState.update { it.copy(statusBanner = null) }
    }

    private fun persistTabsAsync() {
        val snapshot = _uiState.value
        val nonGhost = snapshot.tabs.filter { it.space != SpaceType.GHOST }
        val activeIds = snapshot.activeTabIdBySpaceId.filterKeys { it != CustomSpace.GHOST_ID }
        viewModelScope.launch {
            prefsRepo.setSavedTabs(nonGhost)
            prefsRepo.setLastActiveTabIdBySpaceId(activeIds)
        }
    }

    private fun persistLastActiveSpaceAsync(spaceId: String) {
        if (spaceId.isBlank() || spaceId == CustomSpace.GHOST_ID) return
        viewModelScope.launch { prefsRepo.setLastActiveSpaceId(spaceId) }
    }

    private fun persistActiveTabIdsAsync() {
        val activeIds = _uiState.value.activeTabIdBySpaceId.filterKeys { it != CustomSpace.GHOST_ID }
        viewModelScope.launch { prefsRepo.setLastActiveTabIdBySpaceId(activeIds) }
    }

    // --- In-App Auto-Updater (GitHub Releases) ---

    fun setUpdateChannel(channel: com.qbrowse.android.data.UpdateChannel) {
        _uiState.update {
            it.copy(
                updateChannel = channel,
                appUpdateState = it.appUpdateState.copy(
                    availableUpdate = null,
                    downloadedApkPath = null,
                    statusMessage = null,
                    errorMessage = null,
                ),
            )
        }
        viewModelScope.launch {
            prefsRepo.setUpdateChannel(channel)
            checkForAppUpdate(manual = true)
        }
    }

    fun checkForAppUpdate(manual: Boolean = true) {
        if (_uiState.value.appUpdateState.isChecking || _uiState.value.appUpdateState.isDownloading) return
        val channel = _uiState.value.updateChannel
        _uiState.update {
            it.copy(
                appUpdateState = it.appUpdateState.copy(
                    isChecking = true,
                    errorMessage = null,
                    statusMessage = if (manual) "Checking for updates…" else null,
                ),
            )
        }
        viewModelScope.launch {
            val result = com.qbrowse.android.data.AppUpdater.checkForUpdate(channel)
            prefsRepo.setLastUpdateCheckMs(System.currentTimeMillis())
            result.onSuccess { info ->
                if (info != null) {
                    _uiState.update {
                        it.copy(
                            appUpdateState = it.appUpdateState.copy(
                                isChecking = false,
                                availableUpdate = info,
                                statusMessage = "Update v${info.versionName} available",
                                errorMessage = null,
                                showModal = manual,
                            ),
                        )
                    }
                    if (!manual) {
                        showToast("Update v${info.versionName} available in Settings")
                    }
                } else {
                    _uiState.update {
                        it.copy(
                            appUpdateState = it.appUpdateState.copy(
                                isChecking = false,
                                availableUpdate = null,
                                statusMessage = if (manual) "You're up to date" else null,
                                errorMessage = null,
                            ),
                        )
                    }
                    if (manual) showToast("QBrowse is up to date (v${com.qbrowse.android.BuildConfig.VERSION_NAME})")
                }
            }.onFailure { err ->
                _uiState.update {
                    it.copy(
                        appUpdateState = it.appUpdateState.copy(
                            isChecking = false,
                            statusMessage = null,
                            errorMessage = if (manual) (err.message ?: "Update check failed") else null,
                        ),
                    )
                }
                if (manual) showToast("Could not check for updates")
            }
        }
    }

    fun openAppUpdateModal() {
        val st = _uiState.value.appUpdateState
        if (st.availableUpdate != null) {
            _uiState.update { it.copy(appUpdateState = it.appUpdateState.copy(showModal = true)) }
        } else {
            checkForAppUpdate(manual = true)
        }
    }

    fun dismissAppUpdateModal() {
        _uiState.update { it.copy(appUpdateState = it.appUpdateState.copy(showModal = false)) }
    }

    fun startAppUpdateDownload() {
        val info = _uiState.value.appUpdateState.availableUpdate ?: return
        if (_uiState.value.appUpdateState.isDownloading) return
        val ctx = getApplication<Application>().applicationContext
        _uiState.update {
            it.copy(
                appUpdateState = it.appUpdateState.copy(
                    isDownloading = true,
                    downloadProgress = 0f,
                    downloadedBytes = 0L,
                    totalBytes = info.apkSizeBytes,
                    downloadedApkPath = null,
                    needsInstallPermission = false,
                    errorMessage = null,
                    statusMessage = "Downloading v${info.versionName}…",
                    showModal = true,
                ),
            )
        }
        appUpdateJob?.cancel()
        appUpdateJob = viewModelScope.launch {
            val res = com.qbrowse.android.data.AppUpdater.downloadUpdateApk(
                context = ctx,
                info = info,
                onCallCreated = { call -> activeUpdateCall = call },
                onProgress = { dl, total ->
                    val frac = if (total > 0L) (dl.toFloat() / total.toFloat()).coerceIn(0f, 1f) else 0f
                    _uiState.update {
                        it.copy(
                            appUpdateState = it.appUpdateState.copy(
                                downloadedBytes = dl,
                                totalBytes = total,
                                downloadProgress = frac,
                            ),
                        )
                    }
                },
            )
            activeUpdateCall = null
            res.onSuccess { apkFile ->
                val canInstall = com.qbrowse.android.data.AppUpdater.canRequestPackageInstalls(ctx)
                _uiState.update {
                    it.copy(
                        appUpdateState = it.appUpdateState.copy(
                            isDownloading = false,
                            downloadProgress = 1f,
                            downloadedApkPath = apkFile.absolutePath,
                            needsInstallPermission = !canInstall,
                            statusMessage = if (canInstall) "Ready to install" else "Allow install permission to finish",
                            errorMessage = null,
                        ),
                    )
                }
                if (canInstall) {
                    runCatching {
                        ctx.startActivity(com.qbrowse.android.data.AppUpdater.createInstallApkIntent(ctx, apkFile))
                    }
                }
            }.onFailure { err ->
                _uiState.update {
                    it.copy(
                        appUpdateState = it.appUpdateState.copy(
                            isDownloading = false,
                            downloadProgress = 0f,
                            statusMessage = null,
                            errorMessage = err.message ?: "Download failed",
                        ),
                    )
                }
            }
        }
    }

    fun cancelAppUpdateDownload() {
        runCatching { activeUpdateCall?.cancel() }
        activeUpdateCall = null
        appUpdateJob?.cancel()
        appUpdateJob = null
        _uiState.update {
            it.copy(
                appUpdateState = it.appUpdateState.copy(
                    isDownloading = false,
                    downloadProgress = 0f,
                    statusMessage = "Download cancelled",
                ),
            )
        }
    }

    fun installDownloadedAppUpdate() {
        val ctx = getApplication<Application>().applicationContext
        val path = _uiState.value.appUpdateState.downloadedApkPath ?: return
        val file = java.io.File(path)
        if (!file.exists()) {
            startAppUpdateDownload()
            return
        }
        if (!com.qbrowse.android.data.AppUpdater.canRequestPackageInstalls(ctx)) {
            _uiState.update { it.copy(appUpdateState = it.appUpdateState.copy(needsInstallPermission = true)) }
            runCatching { ctx.startActivity(com.qbrowse.android.data.AppUpdater.createInstallPermissionIntent(ctx)) }
            return
        }
        _uiState.update { it.copy(appUpdateState = it.appUpdateState.copy(needsInstallPermission = false)) }
        runCatching {
            ctx.startActivity(com.qbrowse.android.data.AppUpdater.createInstallApkIntent(ctx, file))
        }.onFailure {
            showToast("Could not launch installer")
        }
    }

    private fun isOnWifiOrUnmetered(): Boolean {
        val cm = getApplication<Application>().getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
            ?: return true
        val net = cm.activeNetwork ?: return false
        val caps = cm.getNetworkCapabilities(net) ?: return false
        return caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) ||
            caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_METERED)
    }

    private fun normalizeInputToUrl(input: String): String {
        val s = input.trim()
        val encoded = { q: String -> URLEncoder.encode(q, "UTF-8") }
        val state = _uiState.value
        return when {
            s.equals("qbrowse://ghost", ignoreCase = true) || s.startsWith("qbrowse://ghost/", ignoreCase = true) || s.startsWith("qbrowse://ghost?", ignoreCase = true) -> "qbrowse://ghost"
            s.startsWith("moz-extension://", ignoreCase = true) ||
                s.startsWith("about:", ignoreCase = true) ||
                s.startsWith("view-source:", ignoreCase = true) -> s
            s.startsWith("!g ") -> "https://www.google.com/search?q=${encoded(s.removePrefix("!g "))}"
            s.startsWith("!yt ") -> "https://m.youtube.com/results?search_query=${encoded(s.removePrefix("!yt "))}"
            s.startsWith("!gh ") -> "https://github.com/search?q=${encoded(s.removePrefix("!gh "))}"
            s.startsWith("!w ") -> "https://en.m.wikipedia.org/wiki/Special:Search?search=${encoded(s.removePrefix("!w "))}"
            s.startsWith("!ddg ") -> "https://duckduckgo.com/?q=${encoded(s.removePrefix("!ddg "))}"
            s.startsWith("!t ") -> resolveTorrentSearchUrl(s.removePrefix("!t ").trim(), state)
            s.startsWith("http://") || s.startsWith("https://") -> stripTrackingParamsIfEnabled(s)
            s.contains(".") && !s.contains(" ") -> stripTrackingParamsIfEnabled("https://$s")
            state.isTorActive -> {
                val tmpl = if (state.torrentSearchEngine.isOnion) {
                    state.torrentSearchEngine.searchUrlTemplate
                } else {
                    TorrentSearchEngine.DUCKDUCKGO_ONION.searchUrlTemplate
                }
                tmpl.replace("%s", encoded(s))
            }
            else -> state.searchEngine.searchUrlTemplate.replace("%s", encoded(s))
        }
    }

    private fun resolveTorrentSearchUrl(query: String, state: BrowserUiState): String {
        val encoded = URLEncoder.encode(query, "UTF-8")
        val engine = state.torrentSearchEngine
        return if (engine.isOnion && !state.isTorActive) {
            _uiState.update {
                it.copy(statusBanner = "Enable Tor in Ghost to search .onion directly — using DuckDuckGo fallback")
            }
            TorrentSearchEngine.DUCKDUCKGO.searchUrlTemplate.replace("%s", encoded)
        } else {
            engine.searchUrlTemplate.replace("%s", encoded)
        }
    }

    private fun stripTrackingParamsIfEnabled(rawUrl: String): String {
        if (!_uiState.value.shieldSettings.enabled || !_uiState.value.shieldSettings.stripTrackingParams) {
            return rawUrl
        }
        return runCatching {
            val qIdx = rawUrl.indexOf('?')
            if (qIdx < 0) return rawUrl
            val base = rawUrl.substring(0, qIdx)
            val rest = rawUrl.substring(qIdx + 1)
            val hashIdx = rest.indexOf('#')
            val query = if (hashIdx >= 0) rest.substring(0, hashIdx) else rest
            val fragment = if (hashIdx >= 0) rest.substring(hashIdx) else ""
            val blockedKeys = setOf("fbclid", "gclid", "mc_cid", "mc_eid", "igshid", "si")
            val kept = query.split("&").filter { pair ->
                val key = pair.substringBefore("=").lowercase()
                key.isNotBlank() && !key.startsWith("utm_") && !blockedKeys.contains(key)
            }
            if (kept.isEmpty()) "$base$fragment" else "$base?${kept.joinToString("&")}$fragment"
        }.getOrDefault(rawUrl)
    }
}
