package com.qbrowse.android.ui.sheets

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Image
import androidx.compose.material.icons.rounded.Info
import androidx.compose.material.icons.rounded.Sync
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.PlatformTextStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.zIndex
import coil.compose.AsyncImage
import coil.request.ImageRequest
import com.qbrowse.android.R
import com.qbrowse.android.i18n.AppLanguage
import com.qbrowse.android.i18n.LocalQStrings
import com.qbrowse.android.model.AddressBarPosition
import com.qbrowse.android.model.AppIconStyle
import com.qbrowse.android.model.CustomSpace
import com.qbrowse.android.model.DockAction
import com.qbrowse.android.model.ExperiencePreset
import com.qbrowse.android.model.LocalAiTier
import com.qbrowse.android.model.QSyncAccountState
import com.qbrowse.android.model.SearchEngine
import com.qbrowse.android.model.ShieldLevel
import com.qbrowse.android.model.ShieldSettings
import com.qbrowse.android.model.SmartDarkEngine
import com.qbrowse.android.model.SmartDarkSettings
import com.qbrowse.android.model.SpaceCustomization
import com.qbrowse.android.model.SpaceType
import com.qbrowse.android.model.SurfaceMode
import com.qbrowse.android.model.TabSwitcherLayout
import com.qbrowse.android.model.TorrentSearchEngine
import com.qbrowse.android.model.WallpaperConfig
import com.qbrowse.android.model.WallpaperPreset
import com.qbrowse.android.model.WallpaperSource
import com.qbrowse.android.model.extractHost
import com.qbrowse.android.nativecore.QBrowseNativeBridge
import com.qbrowse.android.theme.LocalQBrowseColors
import com.qbrowse.android.theme.bounceClick
import com.qbrowse.android.theme.glassCard
import com.qbrowse.android.theme.parseAccentHex
import com.qbrowse.android.ui.components.QBrowseColorPicker
import com.qbrowse.android.ui.components.QBrowseIcons
import com.qbrowse.android.ui.components.QBrowseSlider
import com.qbrowse.android.ui.components.QBrowseSwitch
import com.qbrowse.android.ui.components.SlidingPillSwitcher
import com.qbrowse.android.ui.components.iconForDockAction
import com.qbrowse.android.ui.components.rememberGifImageLoader
import com.qbrowse.android.ui.components.spaceIconForName
import com.qbrowse.android.ui.components.spaceIconVector
import com.qbrowse.android.ui.rememberQBrowseHaptics
import kotlin.math.roundToInt

enum class SettingsTab(val label: String) {
    GENERAL("General"),
    APPEARANCE("Theme"),
    SHIELD("Shield"),
    SMART_DARK("Dark"),
    DOCK_AI("Dock"),
}

private val ACCENT_SWATCHES = listOf(
    "#D4BC94",
    "#5BA4FF",
    "#34D399",
    "#F472B6",
    "#FB923C",
    "#A855F7",
    "#38BDF8",
    "#E2E8F0",
)

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun SettingsSheet(
    qSyncAccount: QSyncAccountState,
    searchEngine: SearchEngine,
    torrentSearchEngine: TorrentSearchEngine = TorrentSearchEngine.DUCKDUCKGO_ONION,
    tabSwitcherLayout: TabSwitcherLayout,
    preset: ExperiencePreset,
    surfaceMode: SurfaceMode,
    wallpaper: WallpaperConfig,
    userAccentHex: String,
    textHighlightHex: String = "accent",
    glassBlurDp: Float = 22f,
    glassTintOpacity: Float = 0.46f,
    collapsePillOnScroll: Boolean = true,
    defaultDesktopMode: Boolean = false,
    use24HourClock: Boolean = true,
    restoreTabsOnStartup: Boolean = true,
    swipePillTabs: Boolean = true,
    clipboardLinkSuggestions: Boolean = true,
    hideStatusBar: Boolean = false,
    addressBarPosition: AddressBarPosition = AddressBarPosition.BOTTOM,
    appIconStyle: AppIconStyle = AppIconStyle.DEFAULT,
    recentSearchesEnabled: Boolean = true,
    initialTab: SettingsTab = SettingsTab.GENERAL,
    dockActions: List<DockAction>,
    shieldSettings: ShieldSettings,
    pausedShieldDomains: List<String>,
    smartDarkSettings: SmartDarkSettings,
    wifiOnlyTorrents: Boolean,
    stopSeedingOnComplete: Boolean,
    hapticsEnabled: Boolean,
    localAiTier: LocalAiTier,
    onOpenQSyncAuth: () -> Unit,
    onSetSearchEngine: (SearchEngine) -> Unit,
    onSetTorrentSearchEngine: (TorrentSearchEngine) -> Unit = {},
    onSetTabLayout: (TabSwitcherLayout) -> Unit,
    onApplyPreset: (ExperiencePreset) -> Unit,
    onSetSurfaceMode: (SurfaceMode) -> Unit,
    onSetUserAccentHex: (String) -> Unit,
    onSetTextHighlightHex: (String) -> Unit = {},
    onSetGlassBlurDp: (Float) -> Unit = {},
    onSetGlassTintOpacity: (Float) -> Unit = {},
    onSetCollapsePillOnScroll: (Boolean) -> Unit = {},
    onSetDefaultDesktopMode: (Boolean) -> Unit = {},
    onSetUse24HourClock: (Boolean) -> Unit = {},
    onSetRestoreTabsOnStartup: (Boolean) -> Unit = {},
    onSetSwipePillTabs: (Boolean) -> Unit = {},
    onSetClipboardLinkSuggestions: (Boolean) -> Unit = {},
    onSetHideStatusBar: (Boolean) -> Unit = {},
    onSetAddressBarPosition: (AddressBarPosition) -> Unit = {},
    onSetAppIconStyle: (AppIconStyle) -> Unit = {},
    onSetRecentSearchesEnabled: (Boolean) -> Unit = {},
    onClearRecentSearches: () -> Unit = {},
    onSetWallpaperPreset: (WallpaperPreset) -> Unit,
    onSetCustomWallpaperUrl: (String) -> Unit,
    onPickLocalWallpaper: () -> Unit,
    onSetWallpaperDimming: (Float) -> Unit,
    onSetWallpaperBlur: (Boolean, Float) -> Unit,
    onUpdateShieldSettings: ((ShieldSettings) -> ShieldSettings) -> Unit,
    onSetShieldLevel: (ShieldLevel) -> Unit,
    onAddPausedShieldDomain: (String) -> Unit,
    onRemovePausedShieldDomain: (String) -> Unit,
    onAddCustomBlockedDomain: (String) -> Unit,
    onRemoveCustomBlockedDomain: (String) -> Unit,
    onUpdateSmartDarkSettings: ((SmartDarkSettings) -> SmartDarkSettings) -> Unit,
    onAddSmartDarkExclusion: (String) -> Unit,
    onRemoveSmartDarkExclusion: (String) -> Unit,
    onToggleDockAction: (DockAction) -> Unit,
    onMoveDockAction: (DockAction, Int) -> Unit,
    onReorderDockAction: (Int, Int) -> Unit,
    onSetWifiOnlyTorrents: (Boolean) -> Unit,
    onSetStopSeeding: (Boolean) -> Unit,
    onSetHapticsEnabled: (Boolean) -> Unit,
    onClearCache: () -> Unit,
    onClearCookies: () -> Unit,
    onClearAllData: () -> Unit,
    onSetLocalAiTier: (LocalAiTier) -> Unit,
    spaceCustomizations: Map<SpaceType, SpaceCustomization> = emptyMap(),
    onUpdateSpaceCustomization: (SpaceType, SpaceCustomization) -> Unit = { _, _ -> },
    onResetSpaceCustomization: (SpaceType) -> Unit = {},
    customSpaces: List<CustomSpace> = CustomSpace.DEFAULT_SPACES,
    onAddCustomSpace: (name: String, icon: String, accentHex: String) -> Unit = { _, _, _ -> },
    onUpdateCustomSpace: (id: String, name: String, icon: String, accentHex: String) -> Unit = { _, _, _, _ -> },
    onRemoveCustomSpace: (String) -> Unit = {},
    onReorderCustomSpace: (String, Int) -> Unit = { _, _ -> },
    appLanguage: String = "system",
    onSetAppLanguage: (String) -> Unit = {},
    onOpenPresetStudio: () -> Unit = {},
    onDismiss: () -> Unit,
) {
    val qColors = LocalQBrowseColors.current
    val s = LocalQStrings.current
    val haptics = rememberQBrowseHaptics()
    var activeTab by remember(initialTab) { mutableStateOf(initialTab) }

    GlassSheetContainer(
        title = s.settingsTitle,
        expandable = true,
        onDismiss = onDismiss,
    ) {
        Column(modifier = Modifier.fillMaxWidth().weight(1f)) {
            // Single-line Desktop Sliding Pill category switcher
            SlidingPillSwitcher(
                items = SettingsTab.entries.map { tab ->
                    val label = when (tab) {
                        SettingsTab.GENERAL -> s.tabGeneral
                        SettingsTab.APPEARANCE -> s.tabGlass
                        SettingsTab.SHIELD -> s.shield
                        SettingsTab.SMART_DARK -> s.smartDark
                        SettingsTab.DOCK_AI -> tab.label
                    }
                    tab to label
                },
                selected = activeTab,
                onSelect = { activeTab = it },
                modifier = Modifier.fillMaxWidth(),
                heightDp = 36,
                fontSizeSp = 11f,
                compact = true,
            )

            Spacer(Modifier.height(14.dp))

            AnimatedContent(
                targetState = activeTab,
                modifier = Modifier.fillMaxWidth().weight(1f),
                transitionSpec = {
                    val dir = if (targetState.ordinal >= initialState.ordinal) 1 else -1
                    val easing = CubicBezierEasing(0.22f, 1f, 0.36f, 1f)
                    (slideInHorizontally(
                        animationSpec = tween(170, easing = easing),
                        initialOffsetX = { w -> dir * (w / 6) },
                    ) + fadeIn(tween(140))) togetherWith (slideOutHorizontally(
                        animationSpec = tween(140, easing = easing),
                        targetOffsetX = { w -> -dir * (w / 6) },
                    ) + fadeOut(tween(110)))
                },
                label = "settingsTabContent",
            ) { currentTab ->
                Column(
                    modifier = Modifier
                        .fillMaxSize()
                        .verticalScroll(rememberScrollState()),
                    verticalArrangement = Arrangement.spacedBy(18.dp),
                ) {
                    when (currentTab) {
                    SettingsTab.GENERAL -> {
                        SettingsSection("QSYNC CLOUD ACCOUNT") {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .glassCard(
                                        shape = RoundedCornerShape(16.dp),
                                        backgroundColor = qColors.surfaceCard,
                                        borderColor = if (qSyncAccount.isSignedIn) qColors.spaceAccent.copy(alpha = 0.5f) else qColors.uniformBorder,
                                    )
                                    .bounceClick { onOpenQSyncAuth() }
                                    .padding(horizontal = 14.dp, vertical = 12.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Icon(Icons.Rounded.Sync, contentDescription = null, tint = qColors.spaceAccent, modifier = Modifier.size(20.dp))
                                Spacer(Modifier.width(10.dp))
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(
                                        text = if (qSyncAccount.isSignedIn) qSyncAccount.email else "Sign in to QSync",
                                        color = qColors.textPrimary,
                                        fontSize = 13.sp,
                                        fontWeight = FontWeight.SemiBold,
                                    )
                                    Text(
                                        text = if (qSyncAccount.isSignedIn) {
                                            val extra = buildList {
                                                add("${qSyncAccount.syncedDesktopTabCount} tabs")
                                                if (qSyncAccount.syncedAccentFromPc) add("accent synced")
                                                if (wallpaper.source == WallpaperSource.QSYNC_URL) add("wallpaper synced")
                                            }.joinToString(" • ")
                                            "$extra • Tap to manage"
                                        } else {
                                            "Sync tabs, wallpapers, accent, Shield, QVault & history"
                                        },
                                        color = qColors.textSecondary,
                                        fontSize = 11.sp,
                                    )
                                }
                            }
                        }

                        SettingsSection(s.languageSection) {
                            FlowRow(
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                verticalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                AppLanguage.entries.forEach { lang ->
                                    val selected = appLanguage.equals(lang.code, ignoreCase = true)
                                    Box(
                                        modifier = Modifier
                                            .glassCard(
                                                shape = RoundedCornerShape(14.dp),
                                                backgroundColor = if (selected) qColors.spaceAccent.copy(alpha = 0.22f) else qColors.surfaceCard,
                                                borderColor = if (selected) qColors.spaceAccent else qColors.uniformBorder,
                                            )
                                            .bounceClick { onSetAppLanguage(lang.code) }
                                            .padding(horizontal = 11.dp, vertical = 8.dp),
                                    ) {
                                        Text(
                                            text = "${lang.flag} ${lang.nativeName}",
                                            color = if (selected) qColors.spaceAccent else qColors.textPrimary,
                                            fontSize = 12.sp,
                                            fontWeight = FontWeight.Medium,
                                        )
                                    }
                                }
                            }
                        }

                        SettingsSection("DEFAULT SEARCH ENGINE") {
                            FlowRow(
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                verticalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                SearchEngine.entries.forEach { engine ->
                                    val selected = searchEngine == engine
                                    Box(
                                        modifier = Modifier
                                            .glassCard(
                                                shape = RoundedCornerShape(14.dp),
                                                backgroundColor = if (selected) qColors.spaceAccent.copy(alpha = 0.22f) else qColors.surfaceCard,
                                                borderColor = if (selected) qColors.spaceAccent else qColors.uniformBorder,
                                            )
                                            .bounceClick { onSetSearchEngine(engine) }
                                            .padding(horizontal = 12.dp, vertical = 8.dp),
                                    ) {
                                        Text(
                                            text = engine.label,
                                            color = if (selected) qColors.spaceAccent else qColors.textPrimary,
                                            fontSize = 12.sp,
                                            fontWeight = FontWeight.Medium,
                                        )
                                    }
                                }
                            }
                        }

                        SettingsSection("DEFAULT TORRENT / ONION SEARCH ENGINE") {
                            FlowRow(
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                verticalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                TorrentSearchEngine.entries.forEach { engine ->
                                    val selected = torrentSearchEngine == engine
                                    Box(
                                        modifier = Modifier
                                            .glassCard(
                                                shape = RoundedCornerShape(14.dp),
                                                backgroundColor = if (selected) qColors.spaceAccent.copy(alpha = 0.22f) else qColors.surfaceCard,
                                                borderColor = if (selected) qColors.spaceAccent else qColors.uniformBorder,
                                            )
                                            .bounceClick { onSetTorrentSearchEngine(engine) }
                                            .padding(horizontal = 12.dp, vertical = 8.dp),
                                    ) {
                                        Text(
                                            text = engine.label,
                                            color = if (selected) qColors.spaceAccent else qColors.textPrimary,
                                            fontSize = 12.sp,
                                            fontWeight = FontWeight.Medium,
                                        )
                                    }
                                }
                            }
                        }

                        SettingsSection("TAB SWITCHER STYLE") {
                            SlidingPillSwitcher(
                                items = TabSwitcherLayout.entries.map { it to it.shortLabel },
                                selected = tabSwitcherLayout,
                                onSelect = onSetTabLayout,
                                modifier = Modifier.fillMaxWidth(),
                                heightDp = 38,
                            )
                        }

                        SettingsSection("ADDRESS BAR POSITION") {
                            SlidingPillSwitcher(
                                items = AddressBarPosition.entries.map { it to it.label },
                                selected = addressBarPosition,
                                onSelect = onSetAddressBarPosition,
                                modifier = Modifier.fillMaxWidth(),
                                heightDp = 38,
                            )
                        }

                        SettingsSection("BROWSING & STARTUP") {
                            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                ToggleRow("Restore Open Tabs on Launch", restoreTabsOnStartup, onSetRestoreTabsOnStartup)
                                ToggleRow("Suggest Copied Links in Omnibox", clipboardLinkSuggestions, onSetClipboardLinkSuggestions)
                                ToggleRow("Recent Search Suggestions", recentSearchesEnabled, onSetRecentSearchesEnabled)
                                if (recentSearchesEnabled) {
                                    Row(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .glassCard(shape = RoundedCornerShape(14.dp), backgroundColor = qColors.surfaceCard)
                                            .bounceClick { onClearRecentSearches() }
                                            .padding(horizontal = 12.dp, vertical = 10.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                    ) {
                                        Text("Clear Recent Searches", color = qColors.textPrimary, fontSize = 12.5.sp)
                                        Text("Clear", color = qColors.spaceAccent, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                                    }
                                }
                                ToggleRow("Auto-Collapse Pill on Scroll", collapsePillOnScroll, onSetCollapsePillOnScroll)
                                ToggleRow("Hide System Status Bar", hideStatusBar, onSetHideStatusBar)
                                ToggleRow("Request Desktop Sites by Default", defaultDesktopMode, onSetDefaultDesktopMode)
                                ToggleRow("24-Hour Clock on New Tab", use24HourClock, onSetUse24HourClock)
                            }
                        }

                        SettingsSection("DOWNLOADS, TORRENTS & HAPTICS") {
                            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                ToggleRow("Haptic Feedback (Tactile Ticks)", hapticsEnabled, onSetHapticsEnabled)
                                ToggleRow("Wi-Fi Only for Torrents", wifiOnlyTorrents, onSetWifiOnlyTorrents)
                                ToggleRow("Stop Seeding on Complete (Battery Saver)", stopSeedingOnComplete, onSetStopSeeding)
                            }
                        }

                        Text(
                            text = "Core: ${QBrowseNativeBridge.coreVersion()}",
                            color = qColors.textSecondary,
                            fontSize = 11.sp,
                        )
                    }

                    SettingsTab.APPEARANCE -> {
                        SettingsSection("PRESET STUDIO & THEME CODES") {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .glassCard(
                                        shape = RoundedCornerShape(14.dp),
                                        backgroundColor = qColors.spaceAccent.copy(alpha = 0.14f),
                                        borderColor = qColors.spaceAccent.copy(alpha = 0.42f),
                                    )
                                    .bounceClick { onOpenPresetStudio() }
                                    .padding(horizontal = 14.dp, vertical = 11.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween,
                            ) {
                                Text("Open Preset Studio & Share Codes", color = qColors.spaceAccent, fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold)
                                Text("QB1:", color = qColors.spaceAccent, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                            }
                        }

                        SettingsSection("EXPERIENCE PRESETS") {
                            FlowRow(
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                verticalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                ExperiencePreset.entries.forEach { item ->
                                    val selected = preset == item
                                    Box(
                                        modifier = Modifier
                                            .glassCard(
                                                shape = RoundedCornerShape(14.dp),
                                                backgroundColor = if (selected) qColors.spaceAccent.copy(alpha = 0.22f) else qColors.surfaceCard,
                                                borderColor = if (selected) qColors.spaceAccent else qColors.uniformBorder,
                                            )
                                            .bounceClick { onApplyPreset(item) }
                                            .padding(horizontal = 12.dp, vertical = 8.dp),
                                    ) {
                                        Text(
                                            text = item.label,
                                            color = if (selected) qColors.spaceAccent else qColors.textPrimary,
                                            fontSize = 12.sp,
                                            fontWeight = FontWeight.Medium,
                                        )
                                    }
                                }
                            }
                        }

                        SettingsSection("APP ICON") {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                AppIconStyle.entries.forEach { style ->
                                    val selected = appIconStyle == style
                                    val iconRes = if (style == AppIconStyle.DARK_GLASS) {
                                        R.drawable.ic_launcher_dark_glass_foreground
                                    } else {
                                        R.drawable.qbrowse_logo
                                    }
                                    Row(
                                        modifier = Modifier
                                            .weight(1f)
                                            .glassCard(
                                                shape = RoundedCornerShape(14.dp),
                                                backgroundColor = if (selected) qColors.spaceAccent.copy(alpha = 0.20f) else qColors.surfaceCard,
                                                borderColor = if (selected) qColors.spaceAccent else qColors.uniformBorder,
                                            )
                                            .bounceClick { onSetAppIconStyle(style) }
                                            .padding(horizontal = 10.dp, vertical = 9.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                                    ) {
                                        Box(
                                            modifier = Modifier
                                                .size(28.dp)
                                                .clip(RoundedCornerShape(8.dp))
                                                .background(if (style == AppIconStyle.DARK_GLASS) Color(0xFF0A0C12) else Color(0xFF121622)),
                                            contentAlignment = Alignment.Center,
                                        ) {
                                            Image(
                                                painter = painterResource(id = iconRes),
                                                contentDescription = style.label,
                                                modifier = Modifier.size(24.dp),
                                            )
                                        }
                                        Text(
                                            text = style.label,
                                            color = if (selected) qColors.spaceAccent else qColors.textPrimary,
                                            fontSize = 12.sp,
                                            fontWeight = FontWeight.SemiBold,
                                        )
                                    }
                                }
                            }
                        }

                        SettingsSection("WORKSPACES (${customSpaces.size}/${CustomSpace.MAX_SPACES})") {
                            var selectedId by remember(customSpaces) {
                                mutableStateOf(
                                    if (customSpaces.any { it.id == CustomSpace.PERSONAL_ID }) CustomSpace.PERSONAL_ID
                                    else customSpaces.firstOrNull()?.id ?: CustomSpace.PERSONAL_ID,
                                )
                            }
                            var isAddingNew by remember { mutableStateOf(false) }
                            var newName by remember { mutableStateOf("") }
                            var newIcon by remember { mutableStateOf("Layers") }
                            var newAccent by remember { mutableStateOf("") }

                            val desktopIconChoices = remember {
                                listOf(
                                    "User" to "User",
                                    "Layers" to "Layers",
                                    "Briefcase" to "Work",
                                    "Code" to "Code",
                                    "Rocket" to "Rocket",
                                    "Compass" to "Explore",
                                    "Bookmark" to "Bookmark",
                                    "Sparkles" to "Sparkles",
                                    "Globe" to "Globe",
                                    "Coffee" to "Coffee",
                                    "Folder" to "Folder",
                                    "Terminal" to "Terminal",
                                    "Shield" to "Shield",
                                    "Heart" to "Heart",
                                )
                            }

                            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                FlowRow(
                                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                                    verticalArrangement = Arrangement.spacedBy(6.dp),
                                ) {
                                    customSpaces.forEach { sp ->
                                        val selected = !isAddingNew && selectedId == sp.id
                                        Row(
                                            modifier = Modifier
                                                .glassCard(
                                                    shape = RoundedCornerShape(12.dp),
                                                    backgroundColor = if (selected) qColors.spaceAccent.copy(alpha = 0.20f) else qColors.surfaceCard,
                                                    borderColor = if (selected) qColors.spaceAccent else qColors.uniformBorder,
                                                )
                                                .bounceClick {
                                                    isAddingNew = false
                                                    selectedId = sp.id
                                                }
                                                .padding(horizontal = 10.dp, vertical = 7.dp),
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                                        ) {
                                            Icon(
                                                imageVector = spaceIconForName(sp.icon, sp.id),
                                                contentDescription = null,
                                                tint = if (selected) qColors.spaceAccent else qColors.textSecondary,
                                                modifier = Modifier.size(14.dp),
                                            )
                                            Text(
                                                text = sp.name,
                                                color = if (selected) qColors.textPrimary else qColors.textSecondary,
                                                fontSize = 12.sp,
                                                fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
                                            )
                                        }
                                    }
                                    val ghostSelected = !isAddingNew && selectedId == CustomSpace.GHOST_ID
                                    Row(
                                        modifier = Modifier
                                            .glassCard(
                                                shape = RoundedCornerShape(12.dp),
                                                backgroundColor = if (ghostSelected) qColors.torPurple.copy(alpha = 0.20f) else qColors.surfaceCard,
                                                borderColor = if (ghostSelected) qColors.torPurple else qColors.uniformBorder,
                                            )
                                            .bounceClick {
                                                isAddingNew = false
                                                selectedId = CustomSpace.GHOST_ID
                                            }
                                            .padding(horizontal = 10.dp, vertical = 7.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                                    ) {
                                        Icon(
                                            imageVector = spaceIconVector(SpaceType.GHOST, spaceCustomizations[SpaceType.GHOST]?.iconId),
                                            contentDescription = null,
                                            tint = if (ghostSelected) qColors.torPurple else qColors.textSecondary,
                                            modifier = Modifier.size(14.dp),
                                        )
                                        Text(
                                            text = "Ghost",
                                            color = if (ghostSelected) qColors.textPrimary else qColors.textSecondary,
                                            fontSize = 12.sp,
                                            fontWeight = if (ghostSelected) FontWeight.Bold else FontWeight.Medium,
                                        )
                                    }
                                    if (customSpaces.size < CustomSpace.MAX_SPACES) {
                                        Row(
                                            modifier = Modifier
                                                .glassCard(
                                                    shape = RoundedCornerShape(12.dp),
                                                    backgroundColor = if (isAddingNew) qColors.spaceAccent.copy(alpha = 0.20f) else qColors.surfaceCard,
                                                    borderColor = if (isAddingNew) qColors.spaceAccent else qColors.uniformBorder,
                                                )
                                                .bounceClick { isAddingNew = !isAddingNew }
                                                .padding(horizontal = 10.dp, vertical = 7.dp),
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(4.dp),
                                        ) {
                                            Icon(
                                                imageVector = QBrowseIcons.Plus,
                                                contentDescription = "New Space",
                                                tint = qColors.spaceAccent,
                                                modifier = Modifier.size(14.dp),
                                            )
                                            Text(
                                                text = "New",
                                                color = qColors.spaceAccent,
                                                fontSize = 12.sp,
                                                fontWeight = FontWeight.SemiBold,
                                            )
                                        }
                                    }
                                }

                                if (isAddingNew) {
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                                    ) {
                                        BasicTextField(
                                            value = newName,
                                            onValueChange = { newName = it.take(24) },
                                            singleLine = true,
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
                                                    if (newName.isEmpty()) {
                                                        Text("Workspace name (e.g. Research)", color = qColors.textSecondary.copy(alpha = 0.6f), fontSize = 13.sp)
                                                    }
                                                    inner()
                                                }
                                            },
                                        )
                                        Box(
                                            modifier = Modifier
                                                .glassCard(
                                                    shape = RoundedCornerShape(12.dp),
                                                    backgroundColor = qColors.spaceAccent.copy(alpha = 0.22f),
                                                    borderColor = qColors.spaceAccent.copy(alpha = 0.65f),
                                                )
                                                .bounceClick {
                                                    if (newName.isNotBlank()) {
                                                        onAddCustomSpace(newName, newIcon, newAccent)
                                                        newName = ""
                                                        newAccent = ""
                                                        isAddingNew = false
                                                    }
                                                }
                                                .padding(horizontal = 12.dp, vertical = 10.dp),
                                        ) {
                                            Text("Create", color = qColors.spaceAccent, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                                        }
                                    }
                                    FlowRow(
                                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                                        verticalArrangement = Arrangement.spacedBy(8.dp),
                                    ) {
                                        ACCENT_SWATCHES.forEach { hex ->
                                            val sel = newAccent.equals(hex, ignoreCase = true)
                                            Box(
                                                modifier = Modifier
                                                    .size(26.dp)
                                                    .clip(CircleShape)
                                                    .background(parseAccentHex(hex))
                                                    .border(
                                                        width = if (sel) 2.dp else 1.dp,
                                                        color = if (sel) Color.White else Color.White.copy(alpha = 0.2f),
                                                        shape = CircleShape,
                                                    )
                                                    .bounceClick { newAccent = if (sel) "" else hex },
                                            )
                                        }
                                    }
                                    FlowRow(
                                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                                        verticalArrangement = Arrangement.spacedBy(8.dp),
                                    ) {
                                        desktopIconChoices.forEach { (id, _) ->
                                            val sel = newIcon == id
                                            Box(
                                                modifier = Modifier
                                                    .size(34.dp)
                                                    .glassCard(
                                                        shape = RoundedCornerShape(10.dp),
                                                        backgroundColor = if (sel) qColors.spaceAccent.copy(alpha = 0.18f) else qColors.surfaceCard,
                                                        borderColor = if (sel) qColors.spaceAccent else qColors.uniformBorder,
                                                    )
                                                    .bounceClick { newIcon = id },
                                                contentAlignment = Alignment.Center,
                                            ) {
                                                Icon(
                                                    imageVector = spaceIconForName(id, "work"),
                                                    contentDescription = null,
                                                    tint = if (sel) qColors.spaceAccent else qColors.textSecondary,
                                                    modifier = Modifier.size(16.dp),
                                                )
                                            }
                                        }
                                    }
                                } else if (selectedId == CustomSpace.GHOST_ID) {
                                    val ghostCustom = spaceCustomizations[SpaceType.GHOST] ?: SpaceCustomization()
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                                    ) {
                                        BasicTextField(
                                            value = ghostCustom.customLabel,
                                            onValueChange = { nextLabel ->
                                                onUpdateSpaceCustomization(
                                                    SpaceType.GHOST,
                                                    ghostCustom.copy(customLabel = nextLabel.take(20)),
                                                )
                                            },
                                            singleLine = true,
                                            textStyle = TextStyle(
                                                color = qColors.textPrimary,
                                                fontSize = 13.sp,
                                                lineHeight = 18.sp,
                                                platformStyle = PlatformTextStyle(includeFontPadding = false),
                                            ),
                                            cursorBrush = SolidColor(qColors.torPurple),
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
                                                    if (ghostCustom.customLabel.isEmpty()) {
                                                        Text("Custom name (Ghost)", color = qColors.textSecondary.copy(alpha = 0.6f), fontSize = 13.sp)
                                                    }
                                                    inner()
                                                }
                                            },
                                        )
                                        Box(
                                            modifier = Modifier
                                                .glassCard(
                                                    shape = RoundedCornerShape(12.dp),
                                                    backgroundColor = qColors.surfaceCard,
                                                    borderColor = qColors.uniformBorder,
                                                )
                                                .bounceClick { onResetSpaceCustomization(SpaceType.GHOST) }
                                                .padding(horizontal = 12.dp, vertical = 10.dp),
                                        ) {
                                            Text("Reset", color = qColors.textSecondary, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                                        }
                                    }
                                } else {
                                    val editingCustomSpace = customSpaces.firstOrNull { it.id == selectedId }
                                    if (editingCustomSpace != null) {
                                        var draftName by remember(editingCustomSpace.id, editingCustomSpace.name) {
                                            mutableStateOf(editingCustomSpace.name)
                                        }
                                        val spaceIdx = customSpaces.indexOfFirst { it.id == editingCustomSpace.id }
                                        Row(
                                            modifier = Modifier.fillMaxWidth(),
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                                        ) {
                                            BasicTextField(
                                                value = draftName,
                                                onValueChange = { nextLabel ->
                                                    draftName = nextLabel.take(24)
                                                    if (draftName.isNotBlank()) {
                                                        onUpdateCustomSpace(
                                                            editingCustomSpace.id,
                                                            draftName,
                                                            editingCustomSpace.icon,
                                                            editingCustomSpace.accentHex,
                                                        )
                                                    }
                                                },
                                                singleLine = true,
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
                                                        if (draftName.isEmpty()) {
                                                            Text("Workspace name", color = qColors.textSecondary.copy(alpha = 0.6f), fontSize = 13.sp)
                                                        }
                                                        inner()
                                                    }
                                                },
                                            )
                                            if (customSpaces.size > 1) {
                                                Box(
                                                    modifier = Modifier
                                                        .glassCard(
                                                            shape = RoundedCornerShape(12.dp),
                                                            backgroundColor = qColors.surfaceCard,
                                                            borderColor = qColors.uniformBorder,
                                                        )
                                                        .bounceClick(enabled = spaceIdx > 0) {
                                                            onReorderCustomSpace(editingCustomSpace.id, -1)
                                                        }
                                                        .padding(horizontal = 10.dp, vertical = 10.dp),
                                                ) {
                                                    Icon(QBrowseIcons.ArrowLeft, contentDescription = "Move left", tint = qColors.textSecondary, modifier = Modifier.size(14.dp))
                                                }
                                                Box(
                                                    modifier = Modifier
                                                        .glassCard(
                                                            shape = RoundedCornerShape(12.dp),
                                                            backgroundColor = qColors.surfaceCard,
                                                            borderColor = qColors.uniformBorder,
                                                        )
                                                        .bounceClick(enabled = spaceIdx < customSpaces.lastIndex) {
                                                            onReorderCustomSpace(editingCustomSpace.id, 1)
                                                        }
                                                        .padding(horizontal = 10.dp, vertical = 10.dp),
                                                ) {
                                                    Icon(QBrowseIcons.ArrowRight, contentDescription = "Move right", tint = qColors.textSecondary, modifier = Modifier.size(14.dp))
                                                }
                                            }
                                            if (editingCustomSpace.id != CustomSpace.PERSONAL_ID) {
                                                Box(
                                                    modifier = Modifier
                                                        .glassCard(
                                                            shape = RoundedCornerShape(12.dp),
                                                            backgroundColor = qColors.dangerRed.copy(alpha = 0.16f),
                                                            borderColor = qColors.dangerRed.copy(alpha = 0.45f),
                                                        )
                                                        .bounceClick {
                                                            onRemoveCustomSpace(editingCustomSpace.id)
                                                            selectedId = CustomSpace.PERSONAL_ID
                                                        }
                                                        .padding(horizontal = 10.dp, vertical = 10.dp),
                                                ) {
                                                    Icon(QBrowseIcons.Trash2, contentDescription = "Delete Space", tint = qColors.dangerRed, modifier = Modifier.size(14.dp))
                                                }
                                            }
                                        }

                                        FlowRow(
                                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                                            verticalArrangement = Arrangement.spacedBy(8.dp),
                                        ) {
                                            ACCENT_SWATCHES.forEach { hex ->
                                                val selected = editingCustomSpace.accentHex.equals(hex, ignoreCase = true)
                                                Box(
                                                    modifier = Modifier
                                                        .size(26.dp)
                                                        .clip(CircleShape)
                                                        .background(parseAccentHex(hex))
                                                        .border(
                                                            width = if (selected) 2.dp else 1.dp,
                                                            color = if (selected) Color.White else Color.White.copy(alpha = 0.2f),
                                                            shape = CircleShape,
                                                        )
                                                        .bounceClick {
                                                            val nextHex = if (selected) "" else hex
                                                            onUpdateCustomSpace(
                                                                editingCustomSpace.id,
                                                                editingCustomSpace.name,
                                                                editingCustomSpace.icon,
                                                                nextHex,
                                                            )
                                                        },
                                                )
                                            }
                                        }

                                        FlowRow(
                                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                                            verticalArrangement = Arrangement.spacedBy(8.dp),
                                        ) {
                                            desktopIconChoices.forEach { (id, _) ->
                                                val selected = editingCustomSpace.icon.equals(id, ignoreCase = true)
                                                Box(
                                                    modifier = Modifier
                                                        .size(34.dp)
                                                        .glassCard(
                                                            shape = RoundedCornerShape(10.dp),
                                                            backgroundColor = if (selected) qColors.spaceAccent.copy(alpha = 0.18f) else qColors.surfaceCard,
                                                            borderColor = if (selected) qColors.spaceAccent else qColors.uniformBorder,
                                                        )
                                                        .bounceClick {
                                                            onUpdateCustomSpace(
                                                                editingCustomSpace.id,
                                                                editingCustomSpace.name,
                                                                id,
                                                                editingCustomSpace.accentHex,
                                                            )
                                                        },
                                                    contentAlignment = Alignment.Center,
                                                ) {
                                                    Icon(
                                                        imageVector = spaceIconForName(id, editingCustomSpace.id),
                                                        contentDescription = null,
                                                        tint = if (selected) qColors.spaceAccent else qColors.textSecondary,
                                                        modifier = Modifier.size(16.dp),
                                                    )
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }

                        SettingsSection("SURFACE & BATTERY MODE") {
                            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                SurfaceMode.entries.forEach { mode ->
                                    val selected = surfaceMode == mode
                                    Row(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .glassCard(
                                                shape = RoundedCornerShape(16.dp),
                                                backgroundColor = if (selected) qColors.spaceAccent.copy(alpha = 0.16f) else qColors.surfaceCard,
                                                borderColor = if (selected) qColors.spaceAccent else qColors.uniformBorder,
                                            )
                                            .bounceClick { onSetSurfaceMode(mode) }
                                            .padding(horizontal = 12.dp, vertical = 10.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                    ) {
                                        Column {
                                            Text(mode.label, color = qColors.textPrimary, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                                            Text(mode.subtitle, color = qColors.textSecondary, fontSize = 11.sp)
                                        }
                                        if (selected) {
                                            Box(modifier = Modifier.size(10.dp).clip(CircleShape).background(qColors.spaceAccent))
                                        }
                                    }
                                }
                            }
                        }

                        SettingsSection(
                            if (qSyncAccount.syncedAccentFromPc) "ACCENT COLOR (SYNCED WITH PC)" else "ACCENT COLOR",
                        ) {
                            var showCustomAccentPicker by remember { mutableStateOf(false) }
                            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                FlowRow(
                                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                                    verticalArrangement = Arrangement.spacedBy(10.dp),
                                ) {
                                    ACCENT_SWATCHES.forEach { hex ->
                                        val color = parseAccentHex(hex)
                                        val selected = userAccentHex.equals(hex, ignoreCase = true)
                                        Box(
                                            modifier = Modifier
                                                .size(34.dp)
                                                .clip(CircleShape)
                                                .background(color)
                                                .border(
                                                    width = if (selected) 2.5.dp else 1.dp,
                                                    color = if (selected) Color.White else Color.White.copy(alpha = 0.2f),
                                                    shape = CircleShape,
                                                )
                                                .bounceClick { onSetUserAccentHex(hex) },
                                            contentAlignment = Alignment.Center,
                                        ) {
                                            if (selected) {
                                                Icon(
                                                    imageVector = Icons.Rounded.Check,
                                                    contentDescription = null,
                                                    tint = Color(0xFF0A0D12),
                                                    modifier = Modifier.size(16.dp),
                                                )
                                            }
                                        }
                                    }

                                    Row(
                                        modifier = Modifier
                                            .height(34.dp)
                                            .glassCard(
                                                shape = RoundedCornerShape(999.dp),
                                                backgroundColor = if (showCustomAccentPicker) qColors.spaceAccent.copy(alpha = 0.20f) else qColors.surfaceCard,
                                                borderColor = if (showCustomAccentPicker) qColors.spaceAccent else qColors.uniformBorder,
                                            )
                                            .bounceClick { showCustomAccentPicker = !showCustomAccentPicker }
                                            .padding(horizontal = 12.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        Box(
                                            modifier = Modifier
                                                .size(14.dp)
                                                .clip(CircleShape)
                                                .background(
                                                    Brush.sweepGradient(
                                                        listOf(Color.Red, Color.Yellow, Color.Green, Color.Cyan, Color.Blue, Color.Magenta, Color.Red),
                                                    ),
                                                ),
                                        )
                                        Spacer(Modifier.width(6.dp))
                                        Text(
                                            text = "Custom",
                                            color = if (showCustomAccentPicker) qColors.spaceAccent else qColors.textPrimary,
                                            fontSize = 11.sp,
                                            fontWeight = FontWeight.SemiBold,
                                        )
                                    }
                                }

                                if (showCustomAccentPicker) {
                                    QBrowseColorPicker(
                                        currentHex = userAccentHex,
                                        defaultHex = "#D4BC94",
                                        onColorChange = onSetUserAccentHex,
                                    )
                                }
                            }
                        }

                        SettingsSection("WEBPAGE TEXT HIGHLIGHT COLOR") {
                            var showCustomHighlightPicker by remember { mutableStateOf(false) }
                            val isAccentHighlight = textHighlightHex.equals("accent", ignoreCase = true)
                            val resolvedHighlight = if (isAccentHighlight) userAccentHex else textHighlightHex
                            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                FlowRow(
                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                    verticalArrangement = Arrangement.spacedBy(8.dp),
                                ) {
                                    Row(
                                        modifier = Modifier
                                            .height(34.dp)
                                            .glassCard(
                                                shape = RoundedCornerShape(999.dp),
                                                backgroundColor = if (isAccentHighlight) qColors.spaceAccent.copy(alpha = 0.20f) else qColors.surfaceCard,
                                                borderColor = if (isAccentHighlight) qColors.spaceAccent else qColors.uniformBorder,
                                            )
                                            .bounceClick { onSetTextHighlightHex("accent") }
                                            .padding(horizontal = 12.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        Box(modifier = Modifier.size(12.dp).clip(CircleShape).background(qColors.spaceAccent))
                                        Spacer(Modifier.width(6.dp))
                                        Text(
                                            text = "Match Accent",
                                            color = if (isAccentHighlight) qColors.spaceAccent else qColors.textPrimary,
                                            fontSize = 11.sp,
                                            fontWeight = FontWeight.SemiBold,
                                        )
                                    }

                                    ACCENT_SWATCHES.take(5).forEach { hex ->
                                        val color = parseAccentHex(hex)
                                        val selected = !isAccentHighlight && textHighlightHex.equals(hex, ignoreCase = true)
                                        Box(
                                            modifier = Modifier
                                                .size(34.dp)
                                                .clip(CircleShape)
                                                .background(color)
                                                .border(
                                                    width = if (selected) 2.5.dp else 1.dp,
                                                    color = if (selected) Color.White else Color.White.copy(alpha = 0.2f),
                                                    shape = CircleShape,
                                                )
                                                .bounceClick { onSetTextHighlightHex(hex) },
                                            contentAlignment = Alignment.Center,
                                        ) {
                                            if (selected) {
                                                Icon(
                                                    imageVector = Icons.Rounded.Check,
                                                    contentDescription = null,
                                                    tint = Color(0xFF0A0D12),
                                                    modifier = Modifier.size(16.dp),
                                                )
                                            }
                                        }
                                    }

                                    Row(
                                        modifier = Modifier
                                            .height(34.dp)
                                            .glassCard(
                                                shape = RoundedCornerShape(999.dp),
                                                backgroundColor = if (showCustomHighlightPicker) qColors.spaceAccent.copy(alpha = 0.20f) else qColors.surfaceCard,
                                                borderColor = if (showCustomHighlightPicker) qColors.spaceAccent else qColors.uniformBorder,
                                            )
                                            .bounceClick { showCustomHighlightPicker = !showCustomHighlightPicker }
                                            .padding(horizontal = 12.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        Box(
                                            modifier = Modifier
                                                .size(14.dp)
                                                .clip(CircleShape)
                                                .background(
                                                    Brush.sweepGradient(
                                                        listOf(Color.Red, Color.Yellow, Color.Green, Color.Cyan, Color.Blue, Color.Magenta, Color.Red),
                                                    ),
                                                ),
                                        )
                                        Spacer(Modifier.width(6.dp))
                                        Text(
                                            text = "Custom",
                                            color = if (showCustomHighlightPicker) qColors.spaceAccent else qColors.textPrimary,
                                            fontSize = 11.sp,
                                            fontWeight = FontWeight.SemiBold,
                                        )
                                    }
                                }

                                if (showCustomHighlightPicker) {
                                    QBrowseColorPicker(
                                        currentHex = resolvedHighlight,
                                        defaultHex = userAccentHex,
                                        onColorChange = onSetTextHighlightHex,
                                    )
                                }
                            }
                        }

                        SettingsSection("LIQUID GLASS TUNING") {
                            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                SliderRow(
                                    label = "Glass Blur Intensity (${glassBlurDp.roundToInt()} dp)",
                                    value = glassBlurDp,
                                    range = 8f..36f,
                                    onValueChange = onSetGlassBlurDp,
                                )
                                SliderRow(
                                    label = "Glass Tint Opacity (${(glassTintOpacity * 100).roundToInt()}%)",
                                    value = glassTintOpacity,
                                    range = 0.22f..0.85f,
                                    onValueChange = onSetGlassTintOpacity,
                                )
                            }
                        }

                        SettingsSection("WALLPAPER & LIVE WALLPAPER STUDIO") {
                            var wallpaperUrlInput by remember(wallpaper.customUri) {
                                mutableStateOf(
                                    if (wallpaper.source == WallpaperSource.CUSTOM_URL || wallpaper.source == WallpaperSource.QSYNC_URL) {
                                        wallpaper.customUri.orEmpty()
                                    } else {
                                        ""
                                    },
                                )
                            }

                            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                val badgeText = when {
                                    wallpaper.isVideo -> "Live Video"
                                    wallpaper.source == WallpaperSource.QSYNC_URL -> {
                                        val host = wallpaper.customUri?.let { extractHost(it) }.orEmpty()
                                        if (host.isNotBlank()) "Synced from PC • $host" else "Synced from PC"
                                    }
                                    wallpaper.source == WallpaperSource.LOCAL_FILE -> "Local File"
                                    wallpaper.source == WallpaperSource.CUSTOM_URL -> "Custom URL"
                                    else -> wallpaper.resolvedPreset().label
                                }

                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .glassCard(shape = RoundedCornerShape(16.dp), backgroundColor = qColors.surfaceCard)
                                        .padding(10.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                                ) {
                                    val presetItem = wallpaper.resolvedPreset()
                                    Box(
                                        modifier = Modifier
                                            .size(width = 76.dp, height = 52.dp)
                                            .clip(RoundedCornerShape(12.dp))
                                            .background(Brush.verticalGradient(listOf(Color(presetItem.topHex), Color(presetItem.midHex)))),
                                        contentAlignment = Alignment.Center,
                                    ) {
                                        val previewUri = wallpaper.customUri?.takeIf { wallpaper.source != WallpaperSource.PRESET } ?: presetItem.imageUrl
                                        if (!previewUri.isNullOrBlank() && !wallpaper.isVideo) {
                                            AsyncImage(
                                                model = ImageRequest.Builder(LocalContext.current)
                                                    .data(previewUri)
                                                    .setHeader(
                                                        "User-Agent",
                                                        "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
                                                    )
                                                    .setHeader("Accept", "image/*,*/*;q=0.8")
                                                    .size(240, 180)
                                                    .crossfade(true)
                                                    .build(),
                                                imageLoader = rememberGifImageLoader(),
                                                contentDescription = null,
                                                contentScale = ContentScale.Crop,
                                                modifier = Modifier.fillMaxSize(),
                                            )
                                        } else if (wallpaper.isVideo) {
                                            Text("MP4", color = qColors.spaceAccent, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                                        }
                                    }
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(badgeText, color = qColors.textPrimary, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                                        Text(
                                            text = "Supports PNG, JPG, animated GIF & MP4/WebM",
                                            color = qColors.textSecondary,
                                            fontSize = 11.sp,
                                        )
                                    }
                                    Box(
                                        modifier = Modifier
                                            .glassCard(
                                                shape = RoundedCornerShape(12.dp),
                                                backgroundColor = qColors.spaceAccent.copy(alpha = 0.20f),
                                                borderColor = qColors.spaceAccent.copy(alpha = 0.6f),
                                            )
                                            .bounceClick { onPickLocalWallpaper() }
                                            .padding(horizontal = 10.dp, vertical = 8.dp),
                                    ) {
                                        Row(verticalAlignment = Alignment.CenterVertically) {
                                            Icon(Icons.Rounded.Image, contentDescription = null, tint = qColors.spaceAccent, modifier = Modifier.size(15.dp))
                                            Spacer(Modifier.width(5.dp))
                                            Text("Pick", color = qColors.spaceAccent, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                                        }
                                    }
                                }

                                if (wallpaper.pcUsesLocalFileWallpaper) {
                                    Row(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .glassCard(
                                                shape = RoundedCornerShape(14.dp),
                                                backgroundColor = qColors.spaceAccent.copy(alpha = 0.10f),
                                                borderColor = qColors.spaceAccent.copy(alpha = 0.35f),
                                            )
                                            .padding(horizontal = 12.dp, vertical = 9.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        Icon(Icons.Rounded.Info, contentDescription = null, tint = qColors.spaceAccent, modifier = Modifier.size(16.dp))
                                        Spacer(Modifier.width(8.dp))
                                        Text(
                                            text = "Your PC uses a local wallpaper file (QSync syncs URL wallpapers automatically). Paste a URL or pick a local image/GIF/video here.",
                                            color = qColors.textSecondary,
                                            fontSize = 11.sp,
                                        )
                                    }
                                }

                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Box(modifier = Modifier.weight(1f)) {
                                        SettingsInputField(
                                            value = wallpaperUrlInput,
                                            onValueChange = { wallpaperUrlInput = it },
                                            placeholder = "Paste image, GIF or .mp4 URL…",
                                        )
                                    }
                                    Box(
                                        modifier = Modifier
                                            .glassCard(
                                                shape = RoundedCornerShape(14.dp),
                                                backgroundColor = qColors.spaceAccent.copy(alpha = 0.22f),
                                                borderColor = qColors.spaceAccent,
                                            )
                                            .bounceClick {
                                                if (wallpaperUrlInput.isNotBlank()) onSetCustomWallpaperUrl(wallpaperUrlInput)
                                            }
                                            .padding(horizontal = 14.dp, vertical = 10.dp),
                                    ) {
                                        Text("Apply", color = qColors.spaceAccent, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                                    }
                                }

                                Row(
                                    modifier = Modifier.horizontalScroll(rememberScrollState()),
                                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                                ) {
                                    WallpaperPreset.entries.forEach { wp ->
                                        val selected = wallpaper.source == WallpaperSource.PRESET && wallpaper.presetId == wp.id
                                        Column(
                                            horizontalAlignment = Alignment.CenterHorizontally,
                                            modifier = Modifier.bounceClick { onSetWallpaperPreset(wp) },
                                        ) {
                                            Box(
                                                modifier = Modifier
                                                    .size(48.dp)
                                                    .clip(CircleShape)
                                                    .background(Brush.verticalGradient(listOf(Color(wp.topHex), Color(wp.midHex))))
                                                    .border(
                                                        width = if (selected) 2.dp else 1.dp,
                                                        color = if (selected) qColors.spaceAccent else qColors.uniformBorder,
                                                        shape = CircleShape,
                                                    ),
                                            ) {
                                                if (!wp.imageUrl.isNullOrBlank()) {
                                                    AsyncImage(
                                                        model = ImageRequest.Builder(LocalContext.current).data(wp.imageUrl).size(128, 128).crossfade(true).build(),
                                                        contentDescription = wp.label,
                                                        contentScale = ContentScale.Crop,
                                                        modifier = Modifier.fillMaxSize().clip(CircleShape),
                                                    )
                                                }
                                            }
                                            Spacer(Modifier.height(4.dp))
                                            Text(
                                                text = wp.label.substringBefore(" "),
                                                color = if (selected) qColors.spaceAccent else qColors.textSecondary,
                                                fontSize = 10.sp,
                                            )
                                        }
                                    }
                                }

                                SliderRow(
                                    label = "Wallpaper Dimming (${(wallpaper.dimming * 100).roundToInt()}%)",
                                    value = wallpaper.dimming,
                                    range = 0f..0.80f,
                                    onValueChange = onSetWallpaperDimming,
                                )

                                ToggleRow(
                                    label = "Blur Wallpaper",
                                    checked = wallpaper.blurEnabled,
                                    onCheckedChange = { onSetWallpaperBlur(it, wallpaper.blurRadiusDp) },
                                )

                                if (wallpaper.blurEnabled) {
                                    SliderRow(
                                        label = "Blur Intensity (${wallpaper.blurRadiusDp.roundToInt()} dp)",
                                        value = wallpaper.blurRadiusDp,
                                        range = 4f..36f,
                                        onValueChange = { onSetWallpaperBlur(true, it) },
                                    )
                                }
                            }
                        }
                    }

                    SettingsTab.SHIELD -> {
                        SettingsSection("QBROWSE SHIELD") {
                            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                ToggleRow(
                                    label = "Enable QBrowse Shield",
                                    checked = shieldSettings.enabled,
                                    onCheckedChange = { v -> onUpdateShieldSettings { it.copy(enabled = v) } },
                                )
                                SlidingPillSwitcher(
                                    items = ShieldLevel.entries.map { it to it.label },
                                    selected = shieldSettings.level,
                                    onSelect = onSetShieldLevel,
                                    modifier = Modifier.fillMaxWidth(),
                                    heightDp = 38,
                                )
                            }
                        }

                        SettingsSection("PROTECTION FILTERS") {
                            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                ToggleRow("Cosmetic Element Hiding", shieldSettings.cosmeticHiding) { v ->
                                    onUpdateShieldSettings { it.copy(level = ShieldLevel.CUSTOM, cosmeticHiding = v) }
                                }
                                ToggleRow("Block Annoyances & Cookie Banners", shieldSettings.blockAnnoyances) { v ->
                                    onUpdateShieldSettings { it.copy(level = ShieldLevel.CUSTOM, blockAnnoyances = v) }
                                }
                                ToggleRow("Block Telemetry & Analytics", shieldSettings.blockTelemetry) { v ->
                                    onUpdateShieldSettings { it.copy(level = ShieldLevel.CUSTOM, blockTelemetry = v) }
                                }
                                ToggleRow("Block Malware & Phishing", shieldSettings.blockMalware) { v ->
                                    onUpdateShieldSettings { it.copy(level = ShieldLevel.CUSTOM, blockMalware = v) }
                                }
                                ToggleRow("YouTube Ad Shield", shieldSettings.blockYoutubeAds) { v ->
                                    onUpdateShieldSettings { it.copy(level = ShieldLevel.CUSTOM, blockYoutubeAds = v) }
                                }
                                ToggleRow("HTTPS-Only Connection Upgrade", shieldSettings.httpsOnly) { v ->
                                    onUpdateShieldSettings { it.copy(httpsOnly = v) }
                                }
                                ToggleRow("Block 3rd-Party Tracking Cookies", shieldSettings.blockThirdPartyCookies) { v ->
                                    onUpdateShieldSettings { it.copy(blockThirdPartyCookies = v) }
                                }
                                ToggleRow("Send Do Not Track & GPC Signal", shieldSettings.sendDnt) { v ->
                                    onUpdateShieldSettings { it.copy(sendDnt = v) }
                                }
                                ToggleRow("Block Pop-ups", shieldSettings.blockPopups) { v ->
                                    onUpdateShieldSettings { it.copy(blockPopups = v) }
                                }
                                ToggleRow("Strip URL Tracking Parameters (utm, fbclid)", shieldSettings.stripTrackingParams) { v ->
                                    onUpdateShieldSettings { it.copy(stripTrackingParams = v) }
                                }
                                ToggleRow("Allow JavaScript", shieldSettings.javaScriptEnabled) { v ->
                                    onUpdateShieldSettings { it.copy(javaScriptEnabled = v) }
                                }
                            }
                        }

                        DomainListSection(
                            title = "TRUSTED SITES (SHIELD PAUSED)",
                            placeholder = "Add trusted domain (e.g. github.com)",
                            domains = pausedShieldDomains,
                            onAdd = onAddPausedShieldDomain,
                            onRemove = onRemovePausedShieldDomain,
                        )

                        DomainListSection(
                            title = "CUSTOM BLOCKED DOMAINS",
                            placeholder = "Add domain to block (e.g. tracker.com)",
                            domains = shieldSettings.customBlockedDomains,
                            onAdd = onAddCustomBlockedDomain,
                            onRemove = onRemoveCustomBlockedDomain,
                        )

                        SettingsSection("PRIVACY & BROWSING DATA") {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                Box(
                                    modifier = Modifier
                                        .weight(1f)
                                        .glassCard(shape = RoundedCornerShape(14.dp), backgroundColor = qColors.surfaceCard)
                                        .bounceClick {
                                            haptics.confirm()
                                            onClearCache()
                                        }
                                        .padding(vertical = 10.dp),
                                    contentAlignment = Alignment.Center,
                                ) {
                                    Text("Clear Cache", color = qColors.textPrimary, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
                                }
                                Box(
                                    modifier = Modifier
                                        .weight(1f)
                                        .glassCard(shape = RoundedCornerShape(14.dp), backgroundColor = qColors.surfaceCard)
                                        .bounceClick {
                                            haptics.confirm()
                                            onClearCookies()
                                        }
                                        .padding(vertical = 10.dp),
                                    contentAlignment = Alignment.Center,
                                ) {
                                    Text("Clear Cookies", color = qColors.textPrimary, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
                                }
                                Box(
                                    modifier = Modifier
                                        .weight(1f)
                                        .glassCard(
                                            shape = RoundedCornerShape(14.dp),
                                            backgroundColor = qColors.dangerRed.copy(alpha = 0.14f),
                                            borderColor = qColors.dangerRed.copy(alpha = 0.45f),
                                        )
                                        .bounceClick {
                                            haptics.reject()
                                            onClearAllData()
                                        }
                                        .padding(vertical = 10.dp),
                                    contentAlignment = Alignment.Center,
                                ) {
                                    Text("Clear All", color = qColors.dangerRed, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                                }
                            }
                        }
                    }

                    SettingsTab.SMART_DARK -> {
                        SettingsSection("SMART DARK MODE") {
                            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                ToggleRow(
                                    label = "Enable Smart Dark Mode",
                                    checked = smartDarkSettings.enabled,
                                    onCheckedChange = { v -> onUpdateSmartDarkSettings { it.copy(enabled = v) } },
                                )
                                SlidingPillSwitcher(
                                    items = SmartDarkEngine.entries.map { it to it.label },
                                    selected = smartDarkSettings.engine,
                                    onSelect = { eng -> onUpdateSmartDarkSettings { it.copy(engine = eng) } },
                                    modifier = Modifier.fillMaxWidth(),
                                    heightDp = 38,
                                )
                            }
                        }

                        SettingsSection("DARKENING TUNING") {
                            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                ToggleRow("Exclude Images & Videos", smartDarkSettings.excludeMedia) { v ->
                                    onUpdateSmartDarkSettings { it.copy(excludeMedia = v) }
                                }
                                ToggleRow("OLED True Black Background", smartDarkSettings.oledTrueBlack) { v ->
                                    onUpdateSmartDarkSettings { it.copy(oledTrueBlack = v) }
                                }
                                SliderRow(
                                    label = "Brightness (${(smartDarkSettings.brightness * 100).roundToInt()}%)",
                                    value = smartDarkSettings.brightness,
                                    range = 0.65f..1.25f,
                                    onValueChange = { b -> onUpdateSmartDarkSettings { it.copy(brightness = b) } },
                                )
                                SliderRow(
                                    label = "Contrast (${(smartDarkSettings.contrast * 100).roundToInt()}%)",
                                    value = smartDarkSettings.contrast,
                                    range = 0.75f..1.35f,
                                    onValueChange = { c -> onUpdateSmartDarkSettings { it.copy(contrast = c) } },
                                )
                            }
                        }

                        DomainListSection(
                            title = "EXCLUDED SITES (NEVER DARKEN)",
                            placeholder = "Add domain to exclude (e.g. docs.google.com)",
                            domains = smartDarkSettings.excludedDomains,
                            onAdd = onAddSmartDarkExclusion,
                            onRemove = onRemoveSmartDarkExclusion,
                        )
                    }

                    SettingsTab.DOCK_AI -> {
                        SettingsSection("BOTTOM DOCK (${dockActions.size}/7 ICONS • MIN 3)") {
                            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                Text(
                                    text = "Drag icons left or right to reorder • Tap chips below to add/remove",
                                    color = qColors.textSecondary,
                                    fontSize = 11.sp,
                                )
                                BoxWithConstraints(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .glassCard(shape = RoundedCornerShape(16.dp), backgroundColor = qColors.surfaceCard),
                                ) {
                                    val density = LocalDensity.current
                                    val slotWidthPx = with(density) { (maxWidth - 16.dp).toPx() } / dockActions.size.coerceAtLeast(1)
                                    val latestSlotWidthPx by rememberUpdatedState(slotWidthPx)
                                    var draggingAction by remember { mutableStateOf<DockAction?>(null) }
                                    var dragOffsetPx by remember { mutableFloatStateOf(0f) }
                                    val currentDockActions by rememberUpdatedState(dockActions)

                                    Row(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .padding(horizontal = 8.dp, vertical = 10.dp),
                                        horizontalArrangement = Arrangement.spacedBy(4.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        dockActions.forEach { action ->
                                            key(action) {
                                                val isDragging = draggingAction == action
                                                val scale by animateFloatAsState(
                                                    targetValue = if (isDragging) 1.18f else 1f,
                                                    label = "dockDragScale_${action.name}",
                                                )
                                                Column(
                                                    modifier = Modifier
                                                        .weight(1f)
                                                        .zIndex(if (isDragging) 10f else 0f)
                                                        .graphicsLayer {
                                                            translationX = if (isDragging) dragOffsetPx else 0f
                                                            scaleX = scale
                                                            scaleY = scale
                                                        }
                                                        .glassCard(
                                                            shape = RoundedCornerShape(12.dp),
                                                            backgroundColor = if (isDragging) qColors.spaceAccent.copy(alpha = 0.22f) else Color.White.copy(alpha = 0.04f),
                                                            borderColor = if (isDragging) qColors.spaceAccent else Color.Transparent,
                                                        )
                                                        .pointerInput(action) {
                                                            detectHorizontalDragGestures(
                                                                onDragStart = {
                                                                    draggingAction = action
                                                                    dragOffsetPx = 0f
                                                                    haptics.tap()
                                                                },
                                                                onDragEnd = {
                                                                    draggingAction = null
                                                                    dragOffsetPx = 0f
                                                                },
                                                                onDragCancel = {
                                                                    draggingAction = null
                                                                    dragOffsetPx = 0f
                                                                },
                                                                onHorizontalDrag = { change, dragAmount ->
                                                                    change.consume()
                                                                    dragOffsetPx += dragAmount
                                                                    val curSlotWidth = latestSlotWidthPx
                                                                    val idx = currentDockActions.indexOf(action)
                                                                    if (idx >= 0 && curSlotWidth > 0f) {
                                                                        val threshold = curSlotWidth * 0.55f
                                                                        if (dragOffsetPx > threshold && idx < currentDockActions.lastIndex) {
                                                                            onReorderDockAction(idx, idx + 1)
                                                                            dragOffsetPx -= curSlotWidth
                                                                            haptics.segmentSwitch()
                                                                        } else if (dragOffsetPx < -threshold && idx > 0) {
                                                                            onReorderDockAction(idx, idx - 1)
                                                                            dragOffsetPx += curSlotWidth
                                                                            haptics.segmentSwitch()
                                                                        }
                                                                    }
                                                                },
                                                            )
                                                        }
                                                        .padding(vertical = 8.dp, horizontal = 2.dp),
                                                    horizontalAlignment = Alignment.CenterHorizontally,
                                                ) {
                                                    Icon(
                                                        imageVector = iconForDockAction(action),
                                                        contentDescription = action.label,
                                                        tint = if (isDragging) qColors.spaceAccent else qColors.textPrimary,
                                                        modifier = Modifier.size(18.dp),
                                                    )
                                                    Spacer(Modifier.height(3.dp))
                                                    Text(
                                                        text = action.label,
                                                        color = if (isDragging) qColors.spaceAccent else qColors.textSecondary,
                                                        fontSize = 9.sp,
                                                        maxLines = 1,
                                                        overflow = TextOverflow.Ellipsis,
                                                    )
                                                }
                                            }
                                        }
                                    }
                                }

                                FlowRow(
                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                    verticalArrangement = Arrangement.spacedBy(8.dp),
                                ) {
                                    DockAction.entries.forEach { action ->
                                        val active = dockActions.contains(action)
                                        Row(
                                            modifier = Modifier
                                                .glassCard(
                                                    shape = RoundedCornerShape(12.dp),
                                                    backgroundColor = if (active) qColors.spaceAccent.copy(alpha = 0.20f) else qColors.surfaceCard,
                                                    borderColor = if (active) qColors.spaceAccent else qColors.uniformBorder,
                                                )
                                                .bounceClick { onToggleDockAction(action) }
                                                .padding(horizontal = 10.dp, vertical = 7.dp),
                                            verticalAlignment = Alignment.CenterVertically,
                                        ) {
                                            Icon(
                                                imageVector = iconForDockAction(action),
                                                contentDescription = null,
                                                tint = if (active) qColors.spaceAccent else qColors.textSecondary,
                                                modifier = Modifier.size(14.dp),
                                            )
                                            Spacer(Modifier.width(5.dp))
                                            Text(action.label, color = qColors.textPrimary, fontSize = 11.sp)
                                        }
                                    }
                                }
                            }
                        }

                        SettingsSection("GESTURES") {
                            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                ToggleRow("Swipe Bottom Pill to Switch Tabs", swipePillTabs, onSetSwipePillTabs)
                                Text(
                                    text = "Tip: Long-press the URL bar or swipe up on the expanded dock to open the Tab Switcher.",
                                    color = qColors.textSecondary,
                                    fontSize = 11.sp,
                                )
                            }
                        }

                        SettingsSection("LOCAL AI ENGINE") {
                            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                LocalAiTier.entries.forEach { tier ->
                                    val selected = localAiTier == tier
                                    Row(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .glassCard(
                                                shape = RoundedCornerShape(16.dp),
                                                backgroundColor = if (selected) qColors.spaceAccent.copy(alpha = 0.16f) else qColors.surfaceCard,
                                                borderColor = if (selected) qColors.spaceAccent else qColors.uniformBorder,
                                            )
                                            .bounceClick { onSetLocalAiTier(tier) }
                                            .padding(horizontal = 12.dp, vertical = 10.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                    ) {
                                        Column(modifier = Modifier.weight(1f)) {
                                            Text(tier.label, color = qColors.textPrimary, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                                            Text(tier.subtitle, color = qColors.textSecondary, fontSize = 11.sp)
                                        }
                                        Text(tier.footprint, color = qColors.spaceAccent, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                                    }
                                }
                            }
                        }
                    }
                }
                Spacer(Modifier.height(12.dp))
                }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun DomainListSection(
    title: String,
    placeholder: String,
    domains: List<String>,
    onAdd: (String) -> Unit,
    onRemove: (String) -> Unit,
) {
    val qColors = LocalQBrowseColors.current
    var input by remember { mutableStateOf("") }

    SettingsSection(title) {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Box(modifier = Modifier.weight(1f)) {
                    SettingsInputField(value = input, onValueChange = { input = it }, placeholder = placeholder)
                }
                Box(
                    modifier = Modifier
                        .size(38.dp)
                        .glassCard(
                            shape = RoundedCornerShape(12.dp),
                            backgroundColor = qColors.spaceAccent.copy(alpha = 0.20f),
                            borderColor = qColors.spaceAccent,
                        )
                        .bounceClick {
                            if (input.isNotBlank()) {
                                onAdd(input)
                                input = ""
                            }
                        },
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(Icons.Rounded.Add, contentDescription = "Add", tint = qColors.spaceAccent, modifier = Modifier.size(18.dp))
                }
            }

            if (domains.isNotEmpty()) {
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    domains.forEach { domain ->
                        Row(
                            modifier = Modifier
                                .glassCard(shape = RoundedCornerShape(999.dp), backgroundColor = qColors.surfaceCard)
                                .bounceClick { onRemove(domain) }
                                .padding(horizontal = 10.dp, vertical = 5.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(domain, color = qColors.textPrimary, fontSize = 11.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Spacer(Modifier.width(5.dp))
                            Icon(Icons.Rounded.Close, contentDescription = "Remove", tint = qColors.textSecondary, modifier = Modifier.size(13.dp))
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun SettingsInputField(
    value: String,
    onValueChange: (String) -> Unit,
    placeholder: String,
) {
    val qColors = LocalQBrowseColors.current
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .glassCard(shape = RoundedCornerShape(14.dp), backgroundColor = qColors.surfaceCard)
            .padding(horizontal = 12.dp, vertical = 10.dp),
    ) {
        if (value.isEmpty()) {
            Text(placeholder, color = qColors.textSecondary, fontSize = 12.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        BasicTextField(
            value = value,
            onValueChange = onValueChange,
            singleLine = true,
            textStyle = TextStyle(color = qColors.textPrimary, fontSize = 12.sp),
            cursorBrush = SolidColor(qColors.spaceAccent),
            modifier = Modifier.fillMaxWidth(),
        )
    }
}

@Composable
private fun SliderRow(
    label: String,
    value: Float,
    range: ClosedFloatingPointRange<Float>,
    onValueChange: (Float) -> Unit,
) {
    val qColors = LocalQBrowseColors.current
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .glassCard(shape = RoundedCornerShape(16.dp), backgroundColor = qColors.surfaceCard)
            .padding(horizontal = 12.dp, vertical = 8.dp),
    ) {
        Text(label, color = qColors.textPrimary, fontSize = 12.sp, fontWeight = FontWeight.Medium)
        QBrowseSlider(
            value = value.coerceIn(range.start, range.endInclusive),
            onValueChange = onValueChange,
            valueRange = range,
        )
    }
}

@Composable
private fun SettingsSection(title: String, content: @Composable () -> Unit) {
    val qColors = LocalQBrowseColors.current
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(
            text = title,
            color = qColors.textSecondary,
            fontSize = 11.sp,
            fontWeight = FontWeight.Bold,
            letterSpacing = 0.7.sp,
        )
        content()
    }
}

@Composable
private fun ToggleRow(label: String, checked: Boolean, onCheckedChange: (Boolean) -> Unit) {
    val qColors = LocalQBrowseColors.current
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
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        Text(label, color = qColors.textPrimary, fontSize = 13.sp, modifier = Modifier.weight(1f))
        QBrowseSwitch(
            checked = checked,
            onCheckedChange = onCheckedChange,
        )
    }
}
