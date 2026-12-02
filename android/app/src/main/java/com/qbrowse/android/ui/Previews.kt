package com.qbrowse.android.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.tooling.preview.Preview
import com.qbrowse.android.model.BrowserTab
import com.qbrowse.android.model.BrowserUiState
import com.qbrowse.android.model.DockAction
import com.qbrowse.android.model.DownloadsTab
import com.qbrowse.android.model.ExperiencePreset
import com.qbrowse.android.model.LocalAiTier
import com.qbrowse.android.model.PillState
import com.qbrowse.android.model.QSyncAccountState
import com.qbrowse.android.model.SearchEngine
import com.qbrowse.android.model.ShieldSettings
import com.qbrowse.android.model.SmartDarkSettings
import com.qbrowse.android.model.SpaceType
import com.qbrowse.android.model.SurfaceMode
import com.qbrowse.android.model.TabSwitcherLayout
import com.qbrowse.android.model.TorrentUiItem
import com.qbrowse.android.model.WallpaperConfig
import com.qbrowse.android.theme.QBrowseTheme
import com.qbrowse.android.ui.components.MorphingBottomPill
import com.qbrowse.android.ui.components.NewTabPage
import com.qbrowse.android.ui.components.TabSwitcherScreen
import com.qbrowse.android.ui.components.WallpaperBackdrop
import com.qbrowse.android.ui.sheets.DownloadsSheet
import com.qbrowse.android.ui.sheets.SettingsSheet

@Preview(showBackground = true, widthDp = 390, heightDp = 844)
@Composable
fun MinimalFloatingPillPreview() {
    QBrowseTheme(space = SpaceType.PERSONAL) {
        Box(modifier = Modifier.fillMaxSize().background(Color(0xFF080B10))) {
            WallpaperBackdrop(wallpaper = WallpaperConfig())
            NewTabPage(
                space = SpaceType.PERSONAL,
                torActive = false,
                wallpaper = WallpaperConfig(),
                pinnedSites = BrowserUiState.DEFAULT_PINNED_SITES,
                shieldEnabled = true,
                qSyncAccount = QSyncAccountState(),
                onOpenUrl = {},
                onOpenTabSwitcher = {},
                onOpenQSyncAuth = {},
                onAddPinnedSite = { _, _ -> },
                onUpdatePinnedSite = { _, _, _ -> },
                onRemovePinnedSite = {},
                onMovePinnedSite = { _, _ -> },
            )
            MorphingBottomPill(
                tab = BrowserTab(1L, SpaceType.PERSONAL, "https://github.com/QBrowse", "GitHub"),
                activeSpace = SpaceType.PERSONAL,
                torActive = false,
                shieldEnabled = true,
                pillState = PillState.MINIMAL,
                dockActions = listOf(DockAction.BACK, DockAction.FORWARD, DockAction.TABS, DockAction.AI, DockAction.MENU),
                tabCountInSpace = 3,
                onPillStateChange = {},
                onOpenOmnibox = {},
                onOpenSiteInfo = {},
                onGoHome = {},
                onRefreshOrStop = {},
                onOpenQuickMenu = {},
                onSwipeTab = {},
                onDockAction = {},
                modifier = Modifier.align(Alignment.BottomCenter),
            )
        }
    }
}

@Preview(showBackground = true, widthDp = 390, heightDp = 844)
@Composable
fun TabSwitcherGhostTorPreview() {
    QBrowseTheme(space = SpaceType.GHOST, torEnabledInGhost = true) {
        TabSwitcherScreen(
            activeSpace = SpaceType.GHOST,
            torEnabledInGhost = true,
            wallpaper = WallpaperConfig(),
            layout = TabSwitcherLayout.STACK,
            tabs = listOf(
                BrowserTab(1L, SpaceType.GHOST, "https://duckduckgo.com", "DuckDuckGo Privacy", blockedCount = 12),
                BrowserTab(2L, SpaceType.GHOST, "https://proton.me", "Proton Mail", blockedCount = 4),
            ),
            activeTabId = 1L,
            desktopTabs = emptyList(),
            qSyncAccount = QSyncAccountState(),
            hasRecentlyClosed = false,
            onSwitchSpace = {},
            onToggleGhost = {},
            onToggleTorInGhost = {},
            onSetLayout = {},
            onSelectTab = {},
            onCloseTab = {},
            onReopenClosedTab = {},
            onCloseAllTabs = {},
            onNewTab = {},
            onOpenDesktopTab = {},
            onOpenQSyncAuth = {},
            onCloseSwitcher = {},
        )
    }
}

@Preview(showBackground = true, widthDp = 390, heightDp = 844)
@Composable
fun DownloadsTorrentsPreview() {
    QBrowseTheme(space = SpaceType.PERSONAL) {
        DownloadsSheet(
            selectedTab = DownloadsTab.TORRENTS,
            downloads = emptyList(),
            torrents = listOf(
                TorrentUiItem(
                    id = 1,
                    infoHash = "abc",
                    name = "linuxmint-22.3-cinnamon-64bit.iso",
                    state = "downloading",
                    paused = false,
                    finished = false,
                    progressBytes = 1_450_000_000L,
                    totalBytes = 2_900_000_000L,
                    downloadSpeedBps = 35_600_000L,
                    uploadSpeedBps = 420_000L,
                    etaSeconds = 42L,
                    peersLive = 18,
                    fileCount = 1,
                    speedHistory = listOf(4_000_000L, 12_000_000L, 28_000_000L, 35_600_000L, 31_000_000L, 35_600_000L),
                ),
            ),
            torrentError = null,
            isTorActive = false,
            wifiOnlyTorrents = true,
            stopSeedingOnComplete = true,
            onSelectTab = {},
            onAddMagnet = {},
            onPauseTorrent = {},
            onResumeTorrent = {},
            onDeleteTorrent = {},
            onDismiss = {},
        )
    }
}

@Preview(showBackground = true, widthDp = 390, heightDp = 844)
@Composable
fun SettingsSheetPreview() {
    QBrowseTheme(space = SpaceType.PERSONAL) {
        SettingsSheet(
            qSyncAccount = QSyncAccountState(),
            searchEngine = SearchEngine.GOOGLE,
            tabSwitcherLayout = TabSwitcherLayout.STACK,
            preset = ExperiencePreset.LIQUID_FLAGSHIP,
            surfaceMode = SurfaceMode.LIQUID_GLASS,
            wallpaper = WallpaperConfig(),
            userAccentHex = "#D4BC94",
            dockActions = listOf(DockAction.BACK, DockAction.FORWARD, DockAction.TABS, DockAction.AI, DockAction.MENU),
            shieldSettings = ShieldSettings(),
            pausedShieldDomains = emptyList(),
            smartDarkSettings = SmartDarkSettings(),
            wifiOnlyTorrents = true,
            stopSeedingOnComplete = true,
            hapticsEnabled = true,
            localAiTier = LocalAiTier.GEMINI_NANO,
            onOpenQSyncAuth = {},
            onSetSearchEngine = {},
            onSetTabLayout = {},
            onApplyPreset = {},
            onSetSurfaceMode = {},
            onSetUserAccentHex = {},
            onSetWallpaperPreset = {},
            onSetCustomWallpaperUrl = {},
            onPickLocalWallpaper = {},
            onSetWallpaperDimming = {},
            onSetWallpaperBlur = { _, _ -> },
            onUpdateShieldSettings = {},
            onSetShieldLevel = {},
            onAddPausedShieldDomain = {},
            onRemovePausedShieldDomain = {},
            onAddCustomBlockedDomain = {},
            onRemoveCustomBlockedDomain = {},
            onUpdateSmartDarkSettings = {},
            onAddSmartDarkExclusion = {},
            onRemoveSmartDarkExclusion = {},
            onToggleDockAction = {},
            onMoveDockAction = { _, _ -> },
            onReorderDockAction = { _, _ -> },
            onSetWifiOnlyTorrents = {},
            onSetStopSeeding = {},
            onSetHapticsEnabled = {},
            onClearCache = {},
            onClearCookies = {},
            onClearAllData = {},
            onSetLocalAiTier = {},
            onDismiss = {},
        )
    }
}
