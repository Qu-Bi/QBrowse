package com.qbrowse.android.ui.components

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import kotlinx.coroutines.launch
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.text.PlatformTextStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.itemsIndexed
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.runtime.LaunchedEffect
import kotlinx.coroutines.delay
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.CreateNewFolder
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.DeleteSweep
import androidx.compose.material.icons.rounded.Folder
import androidx.compose.material.icons.rounded.FolderOpen
import androidx.compose.material.icons.rounded.KeyboardArrowDown
import androidx.compose.material.icons.rounded.KeyboardArrowRight
import androidx.compose.material.icons.rounded.LaptopMac
import androidx.compose.material.icons.rounded.Layers
import androidx.compose.material.icons.rounded.NightsStay
import androidx.compose.material.icons.rounded.Person
import androidx.compose.material.icons.rounded.PushPin
import androidx.compose.material.icons.rounded.Restore
import androidx.compose.material.icons.rounded.Security
import androidx.compose.material.icons.rounded.Sync
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlin.math.abs
import kotlin.math.roundToInt
import com.qbrowse.android.R
import com.qbrowse.android.model.BrowserTab
import com.qbrowse.android.model.CustomSpace
import com.qbrowse.android.model.DesktopSyncedTab
import com.qbrowse.android.model.QSyncAccountState
import com.qbrowse.android.model.SpaceCustomization
import com.qbrowse.android.model.SpaceType
import com.qbrowse.android.model.TabFolder
import com.qbrowse.android.model.TabSwitcherLayout
import com.qbrowse.android.model.TorConnectionState
import com.qbrowse.android.model.TorExitCountry
import com.qbrowse.android.model.WallpaperConfig
import com.qbrowse.android.model.displayLabel
import com.qbrowse.android.model.extractHost
import com.qbrowse.android.theme.LocalBackdropBlurAvailable
import com.qbrowse.android.theme.LocalHazeState
import com.qbrowse.android.theme.LocalQBrowseColors
import com.qbrowse.android.theme.QBrowseMotion
import com.qbrowse.android.theme.bounceClick
import com.qbrowse.android.theme.glassCard
import com.qbrowse.android.theme.liquidGlassSurface
import com.qbrowse.android.theme.qStatusBarsPadding
import com.qbrowse.android.ui.rememberQBrowseHaptics
import com.qbrowse.android.ui.sheets.GlassModalDialog
import dev.chrisbanes.haze.HazeStyle
import dev.chrisbanes.haze.HazeTint
import dev.chrisbanes.haze.hazeEffect
import dev.chrisbanes.haze.hazeSource
import dev.chrisbanes.haze.rememberHazeState

private val GhostMorphEasing = CubicBezierEasing(0.34f, 1.56f, 0.64f, 1f)

/**
 * QBrowse Flagship Tab Switcher:
 * - Full-screen WallpaperBackdrop (silky-smooth blur, zero banding)
 * - Desktop-exact full-width Space Switcher + Morphing Ghost/Tor Onion button
 * - Top-header TabCard previews (titles never clipped in Stack mode) + miniature New Tab preview
 * - Floating bottom action bar with inline Stack | Grid | List switcher + New Tab + Done
 */
@OptIn(ExperimentalFoundationApi::class, ExperimentalLayoutApi::class)
@Composable
fun TabSwitcherScreen(
    activeSpace: SpaceType,
    activeSpaceId: String = CustomSpace.PERSONAL_ID,
    customSpaces: List<CustomSpace> = CustomSpace.DEFAULT_SPACES,
    torEnabledInGhost: Boolean,
    torState: TorConnectionState = TorConnectionState(),
    initialShowDesktopTabs: Boolean = false,
    wallpaper: WallpaperConfig,
    layout: TabSwitcherLayout,
    tabs: List<BrowserTab>,
    activeTabId: Long?,
    desktopTabs: List<DesktopSyncedTab>,
    hasStaleDevices: Boolean = false,
    qSyncAccount: QSyncAccountState,
    hasRecentlyClosed: Boolean,
    spaceCustomizations: Map<SpaceType, SpaceCustomization> = emptyMap(),
    tabFolders: List<TabFolder> = emptyList(),
    onSwitchSpace: (SpaceType) -> Unit,
    onSwitchSpaceId: (String) -> Unit = {},
    onMoveTabToSpace: (tabId: Long, targetSpace: SpaceType) -> Unit = { _, _ -> },
    onMoveTabToSpaceId: (tabId: Long, targetSpaceId: String) -> Unit = { _, _ -> },
    onAddCustomSpace: (name: String, icon: String, accentHex: String) -> Unit = { _, _, _ -> },
    onCreateFolder: (name: String, colorHex: String) -> Unit = { _, _ -> },
    onToggleFolder: (folderId: String) -> Unit = {},
    onDeleteFolder: (folderId: String) -> Unit = {},
    onAssignTabToFolder: (tabId: Long, folderId: String?) -> Unit = { _, _ -> },
    onTogglePinTab: (tabId: Long) -> Unit = {},
    onHibernateTab: (tabId: Long) -> Unit = {},
    onHibernateIdleTabs: () -> Unit = {},
    onToggleGhost: () -> Unit,
    onToggleTorInGhost: () -> Unit,
    onRequestNewTorIdentity: () -> Unit = {},
    onSetTorExitCountry: (TorExitCountry) -> Unit = {},
    onOpenTorPanel: () -> Unit = {},
    onSetLayout: (TabSwitcherLayout) -> Unit,
    onSelectTab: (Long) -> Unit,
    onCloseTab: (Long) -> Unit,
    onReopenClosedTab: () -> Unit,
    onCloseAllTabs: () -> Unit,
    onNewTab: () -> Unit,
    onOpenDesktopTab: (DesktopSyncedTab) -> Unit,
    onDismissDevice: (String) -> Unit = {},
    onClearInactiveDevices: () -> Unit = {},
    onOpenQSyncAuth: () -> Unit,
    onCloseSwitcher: () -> Unit,
) {
    val qColors = LocalQBrowseColors.current
    val haptics = rememberQBrowseHaptics()
    val switcherHaze = rememberHazeState()
    val closeAllScope = rememberCoroutineScope()
    var showDesktopTabs by remember(initialShowDesktopTabs) { mutableStateOf(initialShowDesktopTabs) }
    var isClosingAll by remember { mutableStateOf(false) }
    var tabToMove by remember { mutableStateOf<BrowserTab?>(null) }
    var showCloseAllConfirm by remember { mutableStateOf(false) }

    CompositionLocalProvider(
        LocalHazeState provides switcherHaze,
        LocalBackdropBlurAvailable provides true,
    ) {
        var showCreateSpaceDialog by remember { mutableStateOf(false) }
        var showCreateFolderDialog by remember { mutableStateOf(false) }

    Box(modifier = Modifier.fillMaxSize()) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .hazeSource(state = switcherHaze, zIndex = 0f),
            ) {
                when {
                    qColors.isAmoled -> Box(modifier = Modifier.fillMaxSize().background(Color.Black))
                    !qColors.isLiquidGlass -> Box(
                        modifier = Modifier
                            .fillMaxSize()
                            .background(
                                Brush.verticalGradient(
                                    listOf(
                                        qColors.spaceAccent.copy(alpha = 0.14f),
                                        Color(0xFF0C0F17),
                                        Color(0xFF080A10),
                                    ),
                                ),
                            ),
                    )
                    else -> WallpaperBackdrop(
                        wallpaper = wallpaper,
                        extraBlurDp = 0.dp,
                        extraDimAlpha = 0.56f,
                    )
                }
            }

        Column(
            modifier = Modifier
                .fillMaxSize()
                .qStatusBarsPadding()
                .navigationBarsPadding()
                .padding(horizontal = 16.dp, vertical = 12.dp),
        ) {
            // Desktop-parity Header: Dynamic Space Switcher + Add Space + Synced Tabs + Morphing Ghost<->Onion Button
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                if (customSpaces.size <= 2) {
                    val items = customSpaces.map { sp ->
                        SlidingPillItem(
                            sp.id,
                            sp.name,
                            spaceIconForName(sp.icon, sp.id),
                        )
                    }
                    SlidingPillSwitcherWithIcons(
                        items = items,
                        selected = if (customSpaces.any { it.id == activeSpaceId }) activeSpaceId else (customSpaces.firstOrNull()?.id ?: CustomSpace.PERSONAL_ID),
                        onSelect = {
                            showDesktopTabs = false
                            onSwitchSpaceId(it)
                        },
                        showIndicator = activeSpace != SpaceType.GHOST && !showDesktopTabs,
                        modifier = Modifier.weight(1f),
                        heightDp = 40,
                    )
                } else {
                    Row(
                        modifier = Modifier
                            .weight(1f)
                            .height(40.dp)
                            .horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        customSpaces.forEach { sp ->
                            val selected = activeSpace != SpaceType.GHOST && !showDesktopTabs && sp.id == activeSpaceId
                            Row(
                                modifier = Modifier
                                    .height(38.dp)
                                    .glassCard(
                                        shape = RoundedCornerShape(14.dp),
                                        backgroundColor = if (selected) qColors.spaceAccent.copy(alpha = 0.22f) else Color.White.copy(alpha = 0.05f),
                                        borderColor = if (selected) qColors.spaceAccent.copy(alpha = 0.65f) else Color.White.copy(alpha = 0.10f),
                                    )
                                    .bounceClick {
                                        haptics.segmentSwitch()
                                        showDesktopTabs = false
                                        onSwitchSpaceId(sp.id)
                                    }
                                    .padding(horizontal = 11.dp),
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
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }
                        }
                    }
                }

                if (customSpaces.size < CustomSpace.MAX_SPACES) {
                    Spacer(Modifier.width(6.dp))
                    Box(
                        modifier = Modifier
                            .size(40.dp)
                            .glassCard(
                                shape = RoundedCornerShape(14.dp),
                                backgroundColor = Color.White.copy(alpha = 0.05f),
                                borderColor = Color.White.copy(alpha = 0.10f),
                            )
                            .bounceClick { showCreateSpaceDialog = true },
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(
                            imageVector = QBrowseIcons.Plus,
                            contentDescription = "New Workspace",
                            tint = qColors.textSecondary,
                            modifier = Modifier.size(16.dp),
                        )
                    }
                }

                Spacer(Modifier.width(8.dp))

                // Desktop Synced Tabs Pill Button (clean header toggle)
                Row(
                    modifier = Modifier
                        .height(40.dp)
                        .glassCard(
                            shape = RoundedCornerShape(14.dp),
                            backgroundColor = if (showDesktopTabs) qColors.spaceAccent.copy(alpha = 0.18f) else Color.White.copy(alpha = 0.05f),
                            borderColor = if (showDesktopTabs) qColors.spaceAccent.copy(alpha = 0.55f) else Color.White.copy(alpha = 0.10f),
                        )
                        .bounceClick {
                            haptics.segmentSwitch()
                            showDesktopTabs = !showDesktopTabs
                        }
                        .padding(horizontal = if (qSyncAccount.isSignedIn && desktopTabs.isNotEmpty()) 11.dp else 0.dp)
                        .then(if (qSyncAccount.isSignedIn && desktopTabs.isNotEmpty()) Modifier else Modifier.width(40.dp)),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.Center,
                ) {
                    Icon(
                        imageVector = QBrowseIcons.Laptop,
                        contentDescription = "Synced from Desktop",
                        tint = if (showDesktopTabs) qColors.spaceAccent else qColors.textSecondary,
                        modifier = Modifier.size(17.dp),
                    )
                    if (qSyncAccount.isSignedIn && desktopTabs.isNotEmpty()) {
                        Spacer(Modifier.width(5.dp))
                        Text(
                            text = desktopTabs.size.toString(),
                            color = if (showDesktopTabs) qColors.spaceAccent else qColors.textPrimary,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Bold,
                        )
                    }
                }

                Spacer(Modifier.width(8.dp))

                val ghostSelected = activeSpace == SpaceType.GHOST
                val torActive = ghostSelected && torEnabledInGhost
                val torProgress by animateFloatAsState(
                    targetValue = if (torEnabledInGhost) 1f else 0f,
                    animationSpec = tween(durationMillis = 480, easing = GhostMorphEasing),
                    label = "ghostTorMorph",
                )

                Box(
                    modifier = Modifier
                        .size(40.dp)
                        .glassCard(
                            shape = RoundedCornerShape(14.dp),
                            backgroundColor = when {
                                torActive -> qColors.torPurple.copy(alpha = 0.22f)
                                ghostSelected -> qColors.spaceAccent.copy(alpha = 0.18f)
                                else -> Color.White.copy(alpha = 0.05f)
                            },
                            borderColor = when {
                                torActive -> qColors.torPurple.copy(alpha = 0.7f)
                                ghostSelected -> qColors.spaceAccent.copy(alpha = 0.6f)
                                else -> Color.White.copy(alpha = 0.10f)
                            },
                        )
                        .combinedClickable(
                            interactionSource = remember { MutableInteractionSource() },
                            indication = null,
                            onClick = {
                                haptics.segmentSwitch()
                                onToggleGhost()
                            },
                            onLongClick = {
                                haptics.longPress()
                                onToggleTorInGhost()
                            },
                        ),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        imageVector = spaceIconVector(SpaceType.GHOST, spaceCustomizations[SpaceType.GHOST]?.iconId),
                        contentDescription = "Ghost Space (long-press for Tor)",
                        tint = if (ghostSelected) qColors.spaceAccent else qColors.textSecondary,
                        modifier = Modifier
                            .size(18.dp)
                            .graphicsLayer {
                                alpha = (1f - torProgress).coerceIn(0f, 1f)
                                rotationZ = torProgress * 90f
                                val s = (1f - torProgress).coerceAtLeast(0.01f)
                                scaleX = s
                                scaleY = s
                            },
                    )
                    Icon(
                        imageVector = QBrowseIcons.TorOnion,
                        contentDescription = "Tor Onion Space",
                        tint = if (torActive) qColors.torPurple else qColors.torPurple.copy(alpha = 0.75f),
                        modifier = Modifier
                            .size(18.dp)
                            .graphicsLayer {
                                alpha = torProgress.coerceIn(0f, 1f)
                                rotationZ = -90f * (1f - torProgress)
                                val s = torProgress.coerceAtLeast(0.01f)
                                scaleX = s
                                scaleY = s
                            },
                    )
                    if (torEnabledInGhost) {
                        Box(
                            modifier = Modifier
                                .align(Alignment.TopEnd)
                                .padding(5.dp)
                                .size(6.dp)
                                .clip(CircleShape)
                                .background(qColors.torPurple),
                        )
                    }
                }
            }

            // Inline Tor Onion Route toggle + Advanced Tor Controls inside Ghost Space
            if (activeSpace == SpaceType.GHOST) {
                Spacer(Modifier.height(10.dp))
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .glassCard(
                            shape = RoundedCornerShape(18.dp),
                            backgroundColor = if (torEnabledInGhost) qColors.torPurple.copy(alpha = 0.16f) else qColors.surfaceCard,
                            borderColor = if (torEnabledInGhost) qColors.torPurple.copy(alpha = 0.55f) else qColors.uniformBorder,
                        )
                        .padding(horizontal = 14.dp, vertical = 10.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.weight(1f)) {
                            Icon(
                                imageVector = Icons.Rounded.Security,
                                contentDescription = null,
                                tint = if (torEnabledInGhost) qColors.torPurple else qColors.textSecondary,
                                modifier = Modifier.size(18.dp),
                            )
                            Spacer(Modifier.width(10.dp))
                            Column {
                                Text("Tor Onion Route", color = qColors.textPrimary, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                                val sub = when {
                                    !torEnabledInGhost -> "Ephemeral • Never remembered on exit"
                                    torState.error != null -> torState.error
                                    torState.status == "ON" -> "Connected • SOCKS5 :${torState.socksPort} • ${torState.exitCountry.shortLabel}"
                                    else -> "Bootstrapping ${torState.bootstrapPercent}%…"
                                }
                                Text(sub, color = qColors.textSecondary, fontSize = 11.sp)
                            }
                        }
                        QBrowseSwitch(
                            checked = torEnabledInGhost,
                            onCheckedChange = { onToggleTorInGhost() },
                            accentColor = qColors.torPurple,
                        )
                    }

                    if (torEnabledInGhost) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Text(
                                text = "Exit: ${torState.exitCountry.label}",
                                color = qColors.textSecondary,
                                fontSize = 11.5.sp,
                                fontWeight = FontWeight.Medium,
                            )
                            Box(
                                modifier = Modifier
                                    .glassCard(
                                        shape = RoundedCornerShape(999.dp),
                                        backgroundColor = qColors.torPurple.copy(alpha = 0.20f),
                                        borderColor = qColors.torPurple.copy(alpha = 0.52f),
                                    )
                                    .bounceClick { onOpenTorPanel() }
                                    .padding(horizontal = 12.dp, vertical = 6.dp),
                            ) {
                                Text("Circuit & Exit", color = qColors.torPurple, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                            }
                        }
                    }
                }
            }

            Spacer(Modifier.height(12.dp))

            // Directional AnimatedContent when switching spaces or toggling Desktop Tabs
            Box(modifier = Modifier.weight(1f)) {
                AnimatedContent(
                    targetState = showDesktopTabs,
                    transitionSpec = {
                        fadeIn(tween(150)) togetherWith fadeOut(tween(110))
                    },
                    label = "desktopTabsToggle",
                ) { showingDesktop ->
                    if (showingDesktop) {
                        Column(modifier = Modifier.fillMaxSize()) {
                            Row(
                                modifier = Modifier.fillMaxWidth().padding(bottom = 10.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween,
                            ) {
                                Text(
                                    text = "SYNCED FROM DESKTOP (${desktopTabs.size})",
                                    color = qColors.textSecondary,
                                    fontSize = 10.sp,
                                    fontWeight = FontWeight.Bold,
                                    letterSpacing = 0.8.sp,
                                )
                                if (qSyncAccount.isSignedIn && (desktopTabs.isNotEmpty() || hasStaleDevices)) {
                                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                        if (hasStaleDevices) {
                                            Text(
                                                text = "Clear Inactive",
                                                color = qColors.textSecondary,
                                                fontSize = 11.sp,
                                                fontWeight = FontWeight.SemiBold,
                                                modifier = Modifier
                                                    .glassCard(
                                                        shape = RoundedCornerShape(999.dp),
                                                        backgroundColor = qColors.surfaceCard,
                                                        borderColor = qColors.uniformBorder,
                                                    )
                                                    .bounceClick {
                                                        haptics.tap()
                                                        onClearInactiveDevices()
                                                    }
                                                    .padding(horizontal = 10.dp, vertical = 4.dp),
                                            )
                                        }
                                        if (desktopTabs.isNotEmpty()) {
                                            Text(
                                                text = "Open All",
                                                color = qColors.spaceAccent,
                                                fontSize = 11.sp,
                                                fontWeight = FontWeight.SemiBold,
                                                modifier = Modifier
                                                    .glassCard(
                                                        shape = RoundedCornerShape(999.dp),
                                                        backgroundColor = qColors.spaceAccent.copy(alpha = 0.14f),
                                                        borderColor = qColors.spaceAccent.copy(alpha = 0.45f),
                                                    )
                                                    .bounceClick {
                                                        haptics.confirm()
                                                        desktopTabs.take(15).forEach { dt ->
                                                            if (dt.url.startsWith("http://", true) || dt.url.startsWith("https://", true)) {
                                                                onOpenDesktopTab(dt)
                                                            }
                                                        }
                                                    }
                                                    .padding(horizontal = 10.dp, vertical = 4.dp),
                                            )
                                        }
                                    }
                                }
                            }

                            if (!qSyncAccount.isSignedIn) {
                                Column(
                                    modifier = Modifier.fillMaxWidth().padding(top = 60.dp),
                                    horizontalAlignment = Alignment.CenterHorizontally,
                                    verticalArrangement = Arrangement.spacedBy(10.dp),
                                ) {
                                    Icon(QBrowseIcons.Laptop, contentDescription = null, tint = qColors.spaceAccent, modifier = Modifier.size(34.dp))
                                    Text("QSync Cloud Not Connected", color = qColors.textPrimary, fontSize = 15.sp, fontWeight = FontWeight.Bold)
                                    Text("Sign in to QSync to view and open tabs from your PC.", color = qColors.textSecondary, fontSize = 12.sp)
                                    Spacer(Modifier.height(4.dp))
                                    Box(
                                        modifier = Modifier
                                            .glassCard(
                                                shape = RoundedCornerShape(999.dp),
                                                backgroundColor = qColors.spaceAccent.copy(alpha = 0.20f),
                                                borderColor = qColors.spaceAccent.copy(alpha = 0.52f),
                                            )
                                            .bounceClick { onOpenQSyncAuth() }
                                            .padding(horizontal = 20.dp, vertical = 10.dp),
                                    ) {
                                        Text(
                                            text = "Sign In to QSync",
                                            color = qColors.spaceAccent,
                                            fontSize = 13.sp,
                                            fontWeight = FontWeight.Bold,
                                        )
                                    }
                                }
                            } else if (desktopTabs.isEmpty()) {
                                Column(
                                    modifier = Modifier.fillMaxWidth().padding(top = 60.dp),
                                    horizontalAlignment = Alignment.CenterHorizontally,
                                    verticalArrangement = Arrangement.spacedBy(6.dp),
                                ) {
                                    Icon(QBrowseIcons.Laptop, contentDescription = null, tint = qColors.textSecondary, modifier = Modifier.size(32.dp))
                                    Text("No open Desktop tabs", color = qColors.textPrimary, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                                    Text("Tabs open on QBrowse Desktop will appear here.", color = qColors.textSecondary, fontSize = 12.sp)
                                }
                            } else {
                                val groupedByDevice = remember(desktopTabs) {
                                    desktopTabs.groupBy { it.deviceId }
                                }
                                LazyColumn(
                                    verticalArrangement = Arrangement.spacedBy(8.dp),
                                    contentPadding = PaddingValues(bottom = 16.dp),
                                ) {
                                    groupedByDevice.forEach { (devId, devTabs) ->
                                        val first = devTabs.first()
                                        item(key = "dev_hdr_$devId") {
                                            Row(
                                                modifier = Modifier
                                                    .fillMaxWidth()
                                                    .padding(top = 4.dp, bottom = 2.dp),
                                                verticalAlignment = Alignment.CenterVertically,
                                                horizontalArrangement = Arrangement.SpaceBetween,
                                            ) {
                                                Text(
                                                    text = "${first.deviceName} • ${formatRelativeDeviceSync(first.lastSyncedMs)} (${devTabs.size})",
                                                    color = qColors.textSecondary,
                                                    fontSize = 11.sp,
                                                    fontWeight = FontWeight.SemiBold,
                                                    maxLines = 1,
                                                    overflow = TextOverflow.Ellipsis,
                                                    modifier = Modifier.weight(1f),
                                                )
                                                IconButton(
                                                    onClick = { onDismissDevice(devId) },
                                                    modifier = Modifier.size(24.dp),
                                                ) {
                                                    Icon(
                                                        imageVector = Icons.Rounded.Close,
                                                        contentDescription = "Hide device",
                                                        tint = qColors.textSecondary,
                                                        modifier = Modifier.size(14.dp),
                                                    )
                                                }
                                            }
                                        }
                                        items(devTabs, key = { "${it.deviceId}|${it.id}|${it.url}" }) { dt ->
                                            Row(
                                                modifier = Modifier
                                                    .fillMaxWidth()
                                                    .glassCard(
                                                        shape = RoundedCornerShape(16.dp),
                                                        backgroundColor = qColors.surfaceCard,
                                                        borderColor = qColors.uniformBorder,
                                                    )
                                                    .bounceClick {
                                                        if (dt.url.startsWith("http://", true) || dt.url.startsWith("https://", true)) {
                                                            onOpenDesktopTab(dt)
                                                        }
                                                    }
                                                    .padding(horizontal = 14.dp, vertical = 11.dp),
                                                verticalAlignment = Alignment.CenterVertically,
                                            ) {
                                                FaviconImage(url = dt.url, title = dt.title, size = 26.dp, cornerRadius = 7.dp)
                                                Spacer(Modifier.width(10.dp))
                                                Column(modifier = Modifier.weight(1f)) {
                                                    Text(
                                                        text = dt.title,
                                                        color = qColors.textPrimary,
                                                        fontSize = 13.5.sp,
                                                        fontWeight = FontWeight.SemiBold,
                                                        maxLines = 1,
                                                        overflow = TextOverflow.Ellipsis,
                                                    )
                                                    Text(
                                                        text = "${extractHost(dt.url)} • ${dt.space.label}",
                                                        color = qColors.textSecondary,
                                                        fontSize = 11.sp,
                                                        maxLines = 1,
                                                        overflow = TextOverflow.Ellipsis,
                                                    )
                                                }
                                                Icon(
                                                    imageVector = QBrowseIcons.Laptop,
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
                    } else {
                        val pinnedTabsInSpace = remember(tabs) { tabs.filter { it.isPinned } }
                        Column(modifier = Modifier.fillMaxSize()) {
                            if (activeSpace != SpaceType.GHOST) {
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(bottom = 8.dp),
                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Row(
                                        modifier = Modifier
                                            .glassCard(shape = RoundedCornerShape(999.dp), backgroundColor = qColors.surfaceCard)
                                            .bounceClick {
                                                haptics.tap()
                                                showCreateFolderDialog = true
                                            }
                                            .padding(horizontal = 10.dp, vertical = 5.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(5.dp),
                                    ) {
                                        Icon(Icons.Rounded.CreateNewFolder, contentDescription = null, tint = qColors.spaceAccent, modifier = Modifier.size(13.dp))
                                        Text("+ Folder", color = qColors.textPrimary, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
                                    }
                                    Row(
                                        modifier = Modifier
                                            .glassCard(shape = RoundedCornerShape(999.dp), backgroundColor = qColors.surfaceCard)
                                            .bounceClick {
                                                haptics.tap()
                                                onHibernateIdleTabs()
                                            }
                                            .padding(horizontal = 10.dp, vertical = 5.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(5.dp),
                                    ) {
                                        Icon(Icons.Rounded.NightsStay, contentDescription = null, tint = qColors.textSecondary, modifier = Modifier.size(13.dp))
                                        Text("Hibernate Idle", color = qColors.textSecondary, fontSize = 11.sp, fontWeight = FontWeight.Medium)
                                    }
                                }
                            }
                            if (pinnedTabsInSpace.isNotEmpty()) {
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .horizontalScroll(rememberScrollState())
                                        .padding(bottom = 8.dp),
                                    horizontalArrangement = Arrangement.spacedBy(7.dp),
                                ) {
                                    pinnedTabsInSpace.forEach { pTab ->
                                        val isPinnedActive = pTab.id == activeTabId
                                        Row(
                                            modifier = Modifier
                                                .glassCard(
                                                    shape = RoundedCornerShape(999.dp),
                                                    backgroundColor = if (isPinnedActive) qColors.spaceAccent.copy(alpha = 0.20f) else qColors.surfaceCard,
                                                    borderColor = if (isPinnedActive) qColors.spaceAccent.copy(alpha = 0.65f) else qColors.uniformBorder,
                                                )
                                                .combinedClickable(
                                                    onClick = { onSelectTab(pTab.id) },
                                                    onLongClick = {
                                                        haptics.longPress()
                                                        tabToMove = pTab
                                                    },
                                                )
                                                .padding(horizontal = 10.dp, vertical = 6.dp),
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                                        ) {
                                            Icon(Icons.Rounded.PushPin, contentDescription = null, tint = qColors.spaceAccent, modifier = Modifier.size(11.dp))
                                            FaviconImage(url = pTab.url, title = pTab.title, size = 14.dp, cornerRadius = 4.dp)
                                            Text(
                                                text = pTab.title.ifBlank { pTab.displayHost },
                                                color = if (isPinnedActive) qColors.spaceAccent else qColors.textPrimary,
                                                fontSize = 11.sp,
                                                fontWeight = FontWeight.SemiBold,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis,
                                            )
                                        }
                                    }
                                }
                            }
                            if (tabFolders.isNotEmpty()) {
                                Column(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(bottom = 8.dp),
                                    verticalArrangement = Arrangement.spacedBy(6.dp),
                                ) {
                                    tabFolders.forEach { folder ->
                                        val folderTabs = tabs.filter { it.folderId == folder.id }
                                        val fColor = runCatching { Color(android.graphics.Color.parseColor(folder.colorHex)) }.getOrDefault(qColors.spaceAccent)
                                        Column(
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .glassCard(
                                                    shape = RoundedCornerShape(14.dp),
                                                    backgroundColor = fColor.copy(alpha = 0.09f),
                                                    borderColor = fColor.copy(alpha = 0.32f),
                                                )
                                                .padding(horizontal = 10.dp, vertical = 7.dp),
                                        ) {
                                            Row(
                                                modifier = Modifier
                                                    .fillMaxWidth()
                                                    .clickable { onToggleFolder(folder.id) },
                                                verticalAlignment = Alignment.CenterVertically,
                                                horizontalArrangement = Arrangement.SpaceBetween,
                                            ) {
                                                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                                    Icon(
                                                        imageVector = if (folder.isOpen) Icons.Rounded.KeyboardArrowDown else Icons.Rounded.KeyboardArrowRight,
                                                        contentDescription = null,
                                                        tint = fColor,
                                                        modifier = Modifier.size(16.dp),
                                                    )
                                                    Icon(
                                                        imageVector = if (folder.isOpen) Icons.Rounded.FolderOpen else Icons.Rounded.Folder,
                                                        contentDescription = null,
                                                        tint = fColor,
                                                        modifier = Modifier.size(15.dp),
                                                    )
                                                    Text(folder.name, color = qColors.textPrimary, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                                                    Text("${folderTabs.size}", color = fColor, fontSize = 10.5.sp, fontWeight = FontWeight.Bold)
                                                }
                                                IconButton(onClick = { onDeleteFolder(folder.id) }, modifier = Modifier.size(22.dp)) {
                                                    Icon(Icons.Rounded.DeleteOutline, contentDescription = "Delete folder", tint = qColors.textSecondary, modifier = Modifier.size(13.dp))
                                                }
                                            }
                                            if (folder.isOpen && folderTabs.isNotEmpty()) {
                                                Row(
                                                    modifier = Modifier
                                                        .fillMaxWidth()
                                                        .horizontalScroll(rememberScrollState())
                                                        .padding(top = 6.dp),
                                                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                                                ) {
                                                    folderTabs.forEach { ft ->
                                                        Row(
                                                            modifier = Modifier
                                                                .glassCard(
                                                                    shape = RoundedCornerShape(10.dp),
                                                                    backgroundColor = if (ft.id == activeTabId) fColor.copy(alpha = 0.22f) else qColors.surfaceElevated,
                                                                    borderColor = if (ft.id == activeTabId) fColor else qColors.uniformBorder,
                                                                )
                                                                .combinedClickable(
                                                                    onClick = { onSelectTab(ft.id) },
                                                                    onLongClick = {
                                                                        haptics.longPress()
                                                                        tabToMove = ft
                                                                    },
                                                                )
                                                                .padding(horizontal = 9.dp, vertical = 5.dp),
                                                            verticalAlignment = Alignment.CenterVertically,
                                                            horizontalArrangement = Arrangement.spacedBy(5.dp),
                                                        ) {
                                                            FaviconImage(url = ft.url, title = ft.title, size = 13.dp, cornerRadius = 3.dp)
                                                            Text(
                                                                text = ft.title.ifBlank { ft.displayHost },
                                                                color = qColors.textPrimary,
                                                                fontSize = 11.sp,
                                                                maxLines = 1,
                                                                overflow = TextOverflow.Ellipsis,
                                                            )
                                                        }
                                                    }
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        AnimatedContent(
                            targetState = activeSpace,
                            modifier = Modifier.weight(1f),
                            transitionSpec = {
                                val dir = if (targetState.ordinal >= initialState.ordinal) 1 else -1
                                val easing = CubicBezierEasing(0.22f, 1f, 0.36f, 1f)
                                (slideInHorizontally(
                                    animationSpec = tween(180, easing = easing),
                                    initialOffsetX = { fullWidth -> dir * (fullWidth / 5) },
                                ) + fadeIn(tween(150))) togetherWith (slideOutHorizontally(
                                    animationSpec = tween(150, easing = easing),
                                    targetOffsetX = { fullWidth -> -dir * (fullWidth / 5) },
                                ) + fadeOut(tween(120)))
                            },
                            label = "spaceTabSlide",
                        ) { _ ->
                            AnimatedContent(
                                targetState = layout,
                                transitionSpec = {
                                    (fadeIn(tween(220)) + scaleIn(initialScale = 0.96f, animationSpec = tween(220))) togetherWith
                                        (fadeOut(tween(160)) + scaleOut(targetScale = 0.96f, animationSpec = tween(160)))
                                },
                                label = "tabLayoutSwitch",
                            ) { currentLayout ->
                            val cfg = LocalConfiguration.current
                            val screenW = cfg.screenWidthDp.coerceAtLeast(320)
                            val screenH = cfg.screenHeightDp.coerceAtLeast(560)
                            val phoneAspect = (screenH.toFloat() / screenW.toFloat()).coerceIn(1.5f, 2.35f)
                            val stackCardHeight = (screenH * 0.24f).toInt().coerceIn(168, 224)
                            val gridColW = (screenW - 42f) / 2f
                            val gridCardHeight = (34f + gridColW * phoneAspect * 0.62f).toInt().coerceIn(180, 268)
                            when (currentLayout) {
                        TabSwitcherLayout.STACK -> {
                            LazyColumn(
                                verticalArrangement = Arrangement.spacedBy((-42).dp),
                                contentPadding = PaddingValues(top = 8.dp, bottom = 56.dp),
                            ) {
                                itemsIndexed(tabs, key = { _, t -> t.id }) { idx, tab ->
                                    SwipeToCloseTabWrapper(
                                        closingAll = isClosingAll,
                                        itemIndex = idx,
                                        onClose = {
                                            haptics.reject()
                                            onCloseTab(tab.id)
                                        },
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .animateItem(
                                                fadeInSpec = tween(220),
                                                fadeOutSpec = tween(180),
                                                placementSpec = spring(dampingRatio = 0.86f, stiffness = 400f),
                                            )
                                            .graphicsLayer {
                                                rotationX = -2.5f
                                                cameraDistance = 16f * density
                                                shadowElevation = 10.dp.toPx()
                                                shape = RoundedCornerShape(20.dp)
                                                clip = true
                                            },
                                    ) { requestClose ->
                                        TabCard(
                                            tab = tab,
                                            isActive = tab.id == activeTabId,
                                            cardHeight = stackCardHeight,
                                            stackZIndex = (idx + 1).toFloat(),
                                            registerAsHazeSource = true,
                                            modifier = Modifier.fillMaxWidth(),
                                            onSelect = { onSelectTab(tab.id) },
                                            onLongPress = {
                                                haptics.longPress()
                                                tabToMove = tab
                                            },
                                            onMoveSpace = { tabToMove = tab },
                                            onClose = requestClose,
                                        )
                                    }
                                }
                            }
                        }
                        TabSwitcherLayout.GRID -> {
                            LazyVerticalGrid(
                                columns = GridCells.Fixed(2),
                                horizontalArrangement = Arrangement.spacedBy(10.dp),
                                verticalArrangement = Arrangement.spacedBy(10.dp),
                                contentPadding = PaddingValues(bottom = 16.dp),
                            ) {
                                itemsIndexed(tabs, key = { _, t -> t.id }) { idx, tab ->
                                    SwipeToCloseTabWrapper(
                                        closingAll = isClosingAll,
                                        itemIndex = idx,
                                        onClose = {
                                            haptics.reject()
                                            onCloseTab(tab.id)
                                        },
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .animateItem(
                                                fadeInSpec = tween(220),
                                                fadeOutSpec = tween(180),
                                                placementSpec = spring(dampingRatio = 0.86f, stiffness = 400f),
                                            ),
                                    ) { requestClose ->
                                        TabCard(
                                            tab = tab,
                                            isActive = tab.id == activeTabId,
                                            cardHeight = gridCardHeight,
                                            stackZIndex = 1f,
                                            registerAsHazeSource = false,
                                            modifier = Modifier.fillMaxWidth(),
                                            onSelect = { onSelectTab(tab.id) },
                                            onLongPress = {
                                                haptics.longPress()
                                                tabToMove = tab
                                            },
                                            onMoveSpace = { tabToMove = tab },
                                            onClose = requestClose,
                                        )
                                    }
                                }
                            }
                        }
                        TabSwitcherLayout.LIST -> {
                            LazyColumn(
                                verticalArrangement = Arrangement.spacedBy(8.dp),
                                contentPadding = PaddingValues(bottom = 16.dp),
                            ) {
                                itemsIndexed(tabs, key = { _, t -> t.id }) { idx, tab ->
                                    val isActive = tab.id == activeTabId
                                    SwipeToCloseTabWrapper(
                                        closingAll = isClosingAll,
                                        itemIndex = idx,
                                        onClose = {
                                            haptics.reject()
                                            onCloseTab(tab.id)
                                        },
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .animateItem(
                                                fadeInSpec = tween(220),
                                                fadeOutSpec = tween(180),
                                                placementSpec = spring(dampingRatio = 0.86f, stiffness = 400f),
                                            ),
                                    ) { requestClose ->
                                        Row(
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .glassCard(
                                                    shape = RoundedCornerShape(16.dp),
                                                    backgroundColor = if (isActive) qColors.spaceAccent.copy(alpha = 0.14f) else qColors.surfaceCard,
                                                    borderColor = if (isActive) qColors.spaceAccent else qColors.uniformBorder,
                                                )
                                                .combinedClickable(
                                                    interactionSource = remember { MutableInteractionSource() },
                                                    indication = null,
                                                    onClick = { onSelectTab(tab.id) },
                                                    onLongClick = {
                                                        haptics.longPress()
                                                        tabToMove = tab
                                                    },
                                                )
                                                .padding(horizontal = 14.dp, vertical = 12.dp),
                                            verticalAlignment = Alignment.CenterVertically,
                                        ) {
                                            if (tab.isNewTab) {
                                                Image(
                                                    painter = painterResource(id = R.drawable.qbrowse_logo),
                                                    contentDescription = null,
                                                    modifier = Modifier.size(24.dp).clip(RoundedCornerShape(7.dp)),
                                                )
                                            } else {
                                                FaviconImage(url = tab.url, title = tab.title, size = 24.dp, cornerRadius = 7.dp)
                                            }
                                            Spacer(Modifier.width(10.dp))
                                            Column(modifier = Modifier.weight(1f)) {
                                                Text(
                                                    text = tab.title,
                                                    color = qColors.textPrimary,
                                                    fontSize = 14.sp,
                                                    fontWeight = FontWeight.SemiBold,
                                                    maxLines = 1,
                                                    overflow = TextOverflow.Ellipsis,
                                                )
                                                Text(
                                                    text = if (tab.isNewTab) "QBrowse Start Page" else tab.displayHost,
                                                    color = qColors.textSecondary,
                                                    fontSize = 11.sp,
                                                    maxLines = 1,
                                                    overflow = TextOverflow.Ellipsis,
                                                )
                                            }
                                            IconButton(onClick = { tabToMove = tab }, modifier = Modifier.size(26.dp)) {
                                                Icon(Icons.Rounded.Layers, contentDescription = "Move tab to space", tint = qColors.textSecondary.copy(alpha = 0.78f), modifier = Modifier.size(14.dp))
                                            }
                                            IconButton(onClick = requestClose, modifier = Modifier.size(28.dp)) {
                                                Icon(Icons.Rounded.Close, contentDescription = "Close tab", tint = qColors.textSecondary, modifier = Modifier.size(16.dp))
                                            }
                                        }
                                    }
                                }
                            }
                        }
                            }
                        }
                    }
                    }
                }
            }
            }

            // Unified Floating Bottom Action Bar: Close All / Reopen (left) + New Tab (center) + Done (right)
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(top = 10.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                if (tabs.size > 1 || tabs.any { !it.isNewTab }) {
                    Row(
                        modifier = Modifier
                            .height(42.dp)
                            .liquidGlassSurface(
                                shape = RoundedCornerShape(999.dp),
                                backgroundColor = qColors.dangerRed.copy(alpha = 0.14f),
                                borderColor = qColors.dangerRed.copy(alpha = 0.38f),
                                blurRadius = 24.dp,
                            )
                            .bounceClick {
                                if (!isClosingAll) {
                                    showCloseAllConfirm = true
                                }
                            }
                            .padding(horizontal = 13.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Icon(Icons.Rounded.DeleteSweep, contentDescription = "Close All", tint = qColors.dangerRed, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(5.dp))
                        Text(
                            text = com.qbrowse.android.i18n.LocalQStrings.current.closeAll,
                            color = qColors.dangerRed,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold,
                            maxLines = 1,
                            softWrap = false,
                        )
                    }
                }

                if (hasRecentlyClosed) {
                    Box(
                        modifier = Modifier
                            .size(42.dp)
                            .liquidGlassSurface(
                                shape = CircleShape,
                                backgroundColor = qColors.wallpaperCard,
                                borderColor = qColors.uniformBorder,
                                blurRadius = 24.dp,
                            )
                            .bounceClick {
                                haptics.confirm()
                                onReopenClosedTab()
                            },
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Restore,
                            contentDescription = "Reopen closed tab",
                            tint = qColors.spaceAccent,
                            modifier = Modifier.size(18.dp),
                        )
                    }
                }

                Row(
                    modifier = Modifier
                        .weight(1f)
                        .height(42.dp)
                        .liquidGlassSurface(
                            shape = RoundedCornerShape(999.dp),
                            backgroundColor = qColors.spaceAccent.copy(alpha = 0.20f),
                            borderColor = qColors.spaceAccent.copy(alpha = 0.65f),
                            blurRadius = 24.dp,
                        )
                        .combinedClickable(
                            onClick = {
                                haptics.confirm()
                                onNewTab()
                            },
                            onLongClick = {
                                haptics.longPress()
                                if (activeSpace != SpaceType.GHOST) onToggleGhost()
                                onNewTab()
                            },
                        )
                        .padding(horizontal = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.Center,
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Add,
                        contentDescription = com.qbrowse.android.i18n.LocalQStrings.current.newTab,
                        tint = qColors.spaceAccent,
                        modifier = Modifier.size(17.dp),
                    )
                    Spacer(Modifier.width(4.dp))
                    Text(
                        text = com.qbrowse.android.i18n.LocalQStrings.current.newTab,
                        color = qColors.spaceAccent,
                        fontSize = 12.sp,
                        fontWeight = FontWeight.Bold,
                        maxLines = 1,
                        softWrap = false,
                        overflow = TextOverflow.Ellipsis,
                    )
                }

                Box(
                    modifier = Modifier
                        .size(42.dp)
                        .liquidGlassSurface(
                            shape = CircleShape,
                            backgroundColor = qColors.wallpaperCard,
                            borderColor = qColors.uniformBorder,
                            blurRadius = 24.dp,
                        )
                        .bounceClick { onCloseSwitcher() },
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Close,
                        contentDescription = "Done",
                        tint = qColors.textPrimary,
                        modifier = Modifier.size(18.dp),
                    )
                }
            }
        }
    }

        if (showCloseAllConfirm) {
            GlassModalDialog(
                title = "${com.qbrowse.android.i18n.LocalQStrings.current.closeAll}?",
                onDismiss = { showCloseAllConfirm = false },
                hazeState = switcherHaze,
                confirmLabel = com.qbrowse.android.i18n.LocalQStrings.current.closeAll,
                dismissLabel = com.qbrowse.android.i18n.LocalQStrings.current.cancel,
                onConfirm = {
                    showCloseAllConfirm = false
                    if (!isClosingAll) {
                        haptics.reject()
                        isClosingAll = true
                        closeAllScope.launch {
                            val staggerMs = (tabs.size.coerceAtMost(8) * 32L) + 210L
                            delay(staggerMs)
                            onCloseAllTabs()
                            isClosingAll = false
                        }
                    }
                },
            ) {
                Text(
                    text = "Close all ${tabs.size} open tabs in this Space?",
                    color = qColors.textSecondary,
                    fontSize = 13.sp,
                )
            }
        }

        tabToMove?.let { targetTab ->
            GlassModalDialog(
                title = "Tab Options",
                onDismiss = { tabToMove = null },
                confirmLabel = "",
                onConfirm = { tabToMove = null },
                showConfirmButton = false,
                dismissLabel = "Cancel",
                hazeState = switcherHaze,
            ) {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(
                        text = targetTab.title,
                        color = qColors.textSecondary,
                        fontSize = 12.sp,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Row(
                            modifier = Modifier
                                .weight(1f)
                                .glassCard(
                                    shape = RoundedCornerShape(12.dp),
                                    backgroundColor = if (targetTab.isPinned) qColors.spaceAccent.copy(alpha = 0.18f) else qColors.surfaceCard,
                                    borderColor = if (targetTab.isPinned) qColors.spaceAccent.copy(alpha = 0.45f) else qColors.uniformBorder,
                                )
                                .bounceClick {
                                    haptics.confirm()
                                    onTogglePinTab(targetTab.id)
                                    tabToMove = null
                                }
                                .padding(horizontal = 10.dp, vertical = 10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.Center,
                        ) {
                            Icon(Icons.Rounded.PushPin, contentDescription = null, tint = qColors.spaceAccent, modifier = Modifier.size(15.dp))
                            Spacer(Modifier.width(6.dp))
                            Text(if (targetTab.isPinned) "Unpin" else "Pin Tab", color = qColors.textPrimary, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                        }
                        if (targetTab.id != activeTabId) {
                            Row(
                                modifier = Modifier
                                    .weight(1f)
                                    .glassCard(
                                        shape = RoundedCornerShape(12.dp),
                                        backgroundColor = if (targetTab.isHibernated) qColors.torPurple.copy(alpha = 0.18f) else qColors.surfaceCard,
                                    )
                                    .bounceClick {
                                        haptics.tap()
                                        onHibernateTab(targetTab.id)
                                        tabToMove = null
                                    }
                                    .padding(horizontal = 10.dp, vertical = 10.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.Center,
                            ) {
                                Icon(Icons.Rounded.NightsStay, contentDescription = null, tint = qColors.textSecondary, modifier = Modifier.size(15.dp))
                                Spacer(Modifier.width(6.dp))
                                Text(if (targetTab.isHibernated) "Wake" else "Hibernate", color = qColors.textPrimary, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                            }
                        }
                    }
                    if (tabFolders.isNotEmpty() && targetTab.space != SpaceType.GHOST) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .horizontalScroll(rememberScrollState()),
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            if (targetTab.folderId != null) {
                                Box(
                                    modifier = Modifier
                                        .glassCard(shape = RoundedCornerShape(999.dp), backgroundColor = qColors.surfaceCard)
                                        .bounceClick {
                                            onAssignTabToFolder(targetTab.id, null)
                                            tabToMove = null
                                        }
                                        .padding(horizontal = 10.dp, vertical = 6.dp),
                                ) {
                                    Text("Remove from folder", color = qColors.textSecondary, fontSize = 11.sp)
                                }
                            }
                            tabFolders.forEach { fld ->
                                val inThis = targetTab.folderId == fld.id
                                Box(
                                    modifier = Modifier
                                        .glassCard(
                                            shape = RoundedCornerShape(999.dp),
                                            backgroundColor = if (inThis) qColors.spaceAccent.copy(alpha = 0.18f) else qColors.surfaceCard,
                                            borderColor = if (inThis) qColors.spaceAccent else qColors.uniformBorder,
                                        )
                                        .bounceClick {
                                            onAssignTabToFolder(targetTab.id, if (inThis) null else fld.id)
                                            tabToMove = null
                                        }
                                        .padding(horizontal = 10.dp, vertical = 6.dp),
                                ) {
                                    Text(fld.name, color = if (inThis) qColors.spaceAccent else qColors.textPrimary, fontSize = 11.sp, fontWeight = FontWeight.Medium)
                                }
                            }
                        }
                    }
                    val targets = buildList {
                        customSpaces.filter { it.id != targetTab.effectiveSpaceId }.forEach { sp ->
                            add(Triple(sp.id, sp.name, spaceIconForName(sp.icon, sp.id)))
                        }
                        if (targetTab.space != SpaceType.GHOST) {
                            add(
                                Triple(
                                    CustomSpace.GHOST_ID,
                                    SpaceType.GHOST.displayLabel(spaceCustomizations),
                                    spaceIconVector(SpaceType.GHOST, spaceCustomizations[SpaceType.GHOST]?.iconId),
                                ),
                            )
                        }
                    }
                    targets.forEach { (spId, spLabel, spIcon) ->
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .glassCard(
                                    shape = RoundedCornerShape(14.dp),
                                    backgroundColor = qColors.surfaceCard,
                                    borderColor = qColors.uniformBorder,
                                )
                                .bounceClick {
                                    haptics.confirm()
                                    onMoveTabToSpaceId(targetTab.id, spId)
                                    tabToMove = null
                                }
                                .padding(horizontal = 14.dp, vertical = 12.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Icon(spIcon, contentDescription = null, tint = qColors.spaceAccent, modifier = Modifier.size(18.dp))
                            Spacer(Modifier.width(10.dp))
                            Text(
                                text = "Move to $spLabel",
                                color = qColors.textPrimary,
                                fontSize = 13.5.sp,
                                fontWeight = FontWeight.SemiBold,
                            )
                        }
                    }
                }
            }
        }

        if (showCreateFolderDialog) {
            var newFolderName by remember { mutableStateOf("") }
            var newFolderColor by remember { mutableStateOf("#D4BC94") }
            val folderSwatches = remember {
                listOf("#D4BC94", "#60A5FA", "#34D399", "#F472B6", "#A78BFA", "#FB923C")
            }
            GlassModalDialog(
                title = "New Tab Folder",
                onDismiss = { showCreateFolderDialog = false },
                confirmLabel = "Create",
                onConfirm = {
                    if (newFolderName.isNotBlank()) {
                        onCreateFolder(newFolderName, newFolderColor)
                        showCreateFolderDialog = false
                    }
                },
                dismissLabel = "Cancel",
                hazeState = switcherHaze,
            ) {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    BasicTextField(
                        value = newFolderName,
                        onValueChange = { newFolderName = it.take(28) },
                        singleLine = true,
                        textStyle = TextStyle(
                            color = qColors.textPrimary,
                            fontSize = 13.5.sp,
                            lineHeight = 18.sp,
                            platformStyle = PlatformTextStyle(includeFontPadding = false),
                        ),
                        cursorBrush = SolidColor(qColors.spaceAccent),
                        modifier = Modifier
                            .fillMaxWidth()
                            .glassCard(shape = RoundedCornerShape(12.dp), backgroundColor = qColors.surfaceCard)
                            .padding(horizontal = 12.dp, vertical = 10.dp),
                        decorationBox = { inner ->
                            Box(contentAlignment = Alignment.CenterStart) {
                                if (newFolderName.isEmpty()) {
                                    Text("Folder name (e.g. Research)", color = qColors.textSecondary, fontSize = 13.sp)
                                }
                                inner()
                            }
                        },
                    )
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        folderSwatches.forEach { hex ->
                            val sel = newFolderColor == hex
                            val c = runCatching { Color(android.graphics.Color.parseColor(hex)) }.getOrDefault(qColors.spaceAccent)
                            Box(
                                modifier = Modifier
                                    .size(26.dp)
                                    .clip(CircleShape)
                                    .background(c)
                                    .border(if (sel) 2.5.dp else 1.dp, if (sel) Color.White else Color.White.copy(alpha = 0.25f), CircleShape)
                                    .bounceClick { newFolderColor = hex },
                            )
                        }
                    }
                }
            }
        }

        if (showCreateSpaceDialog) {
            var newSpaceName by remember { mutableStateOf("") }
            var newSpaceIcon by remember { mutableStateOf("Layers") }
            var newSpaceAccent by remember { mutableStateOf("") }
            val desktopIcons = remember {
                listOf("User", "Layers", "Briefcase", "Code", "Rocket", "Compass", "Bookmark", "Sparkles", "Globe", "Coffee", "Folder", "Terminal", "Shield", "Heart")
            }
            val swatchHexes = remember {
                listOf("#D4BC94", "#60A5FA", "#34D399", "#F472B6", "#A78BFA", "#FB923C", "#F87171")
            }
            GlassModalDialog(
                title = "New Workspace",
                onDismiss = { showCreateSpaceDialog = false },
                confirmLabel = "Create",
                onConfirm = {
                    if (newSpaceName.isNotBlank()) {
                        onAddCustomSpace(newSpaceName, newSpaceIcon, newSpaceAccent)
                        showCreateSpaceDialog = false
                    }
                },
                dismissLabel = "Cancel",
                hazeState = switcherHaze,
            ) {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    BasicTextField(
                        value = newSpaceName,
                        onValueChange = { newSpaceName = it.take(24) },
                        singleLine = true,
                        textStyle = TextStyle(
                            color = qColors.textPrimary,
                            fontSize = 13.5.sp,
                            lineHeight = 18.sp,
                            platformStyle = PlatformTextStyle(includeFontPadding = false),
                        ),
                        cursorBrush = SolidColor(qColors.spaceAccent),
                        modifier = Modifier
                            .fillMaxWidth()
                            .glassCard(
                                shape = RoundedCornerShape(12.dp),
                                backgroundColor = qColors.surfaceCard,
                                borderColor = qColors.uniformBorder,
                            )
                            .padding(horizontal = 12.dp, vertical = 10.dp),
                        decorationBox = { inner ->
                            Box(contentAlignment = Alignment.CenterStart) {
                                if (newSpaceName.isEmpty()) {
                                    Text("Workspace name (e.g. Research)", color = qColors.textSecondary.copy(alpha = 0.6f), fontSize = 13.sp)
                                }
                                inner()
                            }
                        },
                    )
                    FlowRow(
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        desktopIcons.forEach { ic ->
                            val sel = newSpaceIcon == ic
                            Box(
                                modifier = Modifier
                                    .size(34.dp)
                                    .glassCard(
                                        shape = RoundedCornerShape(10.dp),
                                        backgroundColor = if (sel) qColors.spaceAccent.copy(alpha = 0.20f) else qColors.surfaceCard,
                                        borderColor = if (sel) qColors.spaceAccent else qColors.uniformBorder,
                                    )
                                    .bounceClick { newSpaceIcon = ic },
                                contentAlignment = Alignment.Center,
                            ) {
                                Icon(
                                    imageVector = spaceIconForName(ic, "work"),
                                    contentDescription = ic,
                                    tint = if (sel) qColors.spaceAccent else qColors.textSecondary,
                                    modifier = Modifier.size(16.dp),
                                )
                            }
                        }
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        swatchHexes.forEach { hex ->
                            val sel = newSpaceAccent.equals(hex, ignoreCase = true)
                            Box(
                                modifier = Modifier
                                    .size(24.dp)
                                    .clip(CircleShape)
                                    .background(com.qbrowse.android.theme.parseAccentHex(hex))
                                    .border(
                                        width = if (sel) 2.dp else 1.dp,
                                        color = if (sel) Color.White else Color.White.copy(alpha = 0.25f),
                                        shape = CircleShape,
                                    )
                                    .bounceClick { newSpaceAccent = if (sel) "" else hex },
                            )
                        }
                    }
                }
            }
        }
    }
}

private fun formatRelativeDeviceSync(lastSyncedMs: Long): String {
    if (lastSyncedMs <= 0L) return "Recent"
    val diffSec = ((System.currentTimeMillis() - lastSyncedMs) / 1000L).coerceAtLeast(0L)
    return when {
        diffSec < 60L -> "Just now"
        diffSec < 3600L -> "${diffSec / 60L}m ago"
        diffSec < 86_400L -> "${diffSec / 3600L}h ago"
        else -> "${diffSec / 86_400L}d ago"
    }
}

@Composable
private fun SwipeToCloseTabWrapper(
    closingAll: Boolean = false,
    itemIndex: Int = 0,
    onClose: () -> Unit,
    modifier: Modifier = Modifier,
    content: @Composable (requestClose: () -> Unit) -> Unit,
) {
    val scope = rememberCoroutineScope()
    val offsetX = remember { Animatable(0f) }
    val scale = remember { Animatable(1f) }
    val alphaAnim = remember { Animatable(1f) }
    var isClosing by remember { mutableStateOf(false) }

    LaunchedEffect(closingAll) {
        if (closingAll && !isClosing) {
            isClosing = true
            delay(itemIndex.coerceAtMost(7) * 32L)
            launch { offsetX.animateTo(560f, tween(200, easing = QBrowseMotion.EaseOutExpo)) }
            launch { scale.animateTo(0.80f, tween(200, easing = QBrowseMotion.EaseOutExpo)) }
            alphaAnim.animateTo(0f, tween(180, easing = QBrowseMotion.EaseOutExpo))
        }
    }

    val triggerClose: (Float) -> Unit = { direction ->
        if (!isClosing) {
            isClosing = true
            scope.launch {
                val targetX = if (direction >= 0f) 760f else -760f
                launch { offsetX.animateTo(targetX, tween(190)) }
                launch { scale.animateTo(0.86f, tween(190)) }
                alphaAnim.animateTo(0f, tween(170))
                onClose()
            }
        }
    }

    Box(
        modifier = modifier
            .offset { IntOffset(offsetX.value.roundToInt(), 0) }
            .graphicsLayer {
                rotationZ = (offsetX.value / 45f).coerceIn(-10f, 10f)
                scaleX = scale.value
                scaleY = scale.value
                alpha = (alphaAnim.value * (1f - abs(offsetX.value) / 620f)).coerceIn(0f, 1f)
            }
            .pointerInput(Unit) {
                detectHorizontalDragGestures(
                    onDragEnd = {
                        if (abs(offsetX.value) > 150f) {
                            triggerClose(offsetX.value)
                        } else {
                            scope.launch {
                                offsetX.animateTo(0f, spring(dampingRatio = 0.82f, stiffness = 460f))
                            }
                        }
                    },
                    onDragCancel = {
                        scope.launch {
                            offsetX.animateTo(0f, spring(dampingRatio = 0.82f, stiffness = 460f))
                        }
                    },
                    onHorizontalDrag = { change, dragAmount ->
                        if (!isClosing) {
                            change.consume()
                            scope.launch { offsetX.snapTo(offsetX.value + dragAmount) }
                        }
                    },
                )
            },
    ) {
        content { triggerClose(1f) }
    }
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun TabCard(
    tab: BrowserTab,
    isActive: Boolean,
    cardHeight: Int,
    stackZIndex: Float = 1f,
    registerAsHazeSource: Boolean = false,
    modifier: Modifier = Modifier,
    onSelect: () -> Unit,
    onLongPress: () -> Unit = {},
    onMoveSpace: () -> Unit = {},
    onClose: () -> Unit,
) {
    val qColors = LocalQBrowseColors.current
    val hazeState = LocalHazeState.current
    val canBlur = LocalBackdropBlurAvailable.current
    val thumb = TabThumbnailCache.get(tab.id)
    val cardShape = RoundedCornerShape(20.dp)
    val headerShape = RoundedCornerShape(topStart = 20.dp, topEnd = 20.dp)

    val outerModifier = modifier
        .height(cardHeight.dp)
        .clip(cardShape)
        .let { m ->
            if (registerAsHazeSource && qColors.isLiquidGlass && hazeState != null) {
                m.hazeSource(state = hazeState, zIndex = stackZIndex, key = tab.id)
            } else {
                m
            }
        }

    val cardSurfaceModifier = if (qColors.isLiquidGlass && canBlur && hazeState != null) {
        val tintAlpha = (qColors.glassTintOpacity + 0.08f).coerceIn(0.32f, 0.86f)
        val effectiveBlur = qColors.glassBlurDp.coerceIn(10f, 34f).dp
        val cardHazeStyle = remember(qColors.surfaceElevated, tintAlpha, effectiveBlur) {
            HazeStyle(
                backgroundColor = Color(0xFF0A0C12),
                tints = listOf(HazeTint(qColors.surfaceElevated.copy(alpha = tintAlpha))),
                blurRadius = effectiveBlur,
                noiseFactor = 0f,
            )
        }
        Modifier
            .fillMaxSize()
            .clip(cardShape)
            .hazeEffect(state = hazeState, style = cardHazeStyle) {
                canDrawArea = { area -> area.zIndex < stackZIndex }
            }
    } else {
        Modifier
            .fillMaxSize()
            .clip(cardShape)
            .background(if (isActive) qColors.surfaceElevated else qColors.surfaceCard, cardShape)
    }

    val headerBgModifier = if (qColors.isLiquidGlass) {
        Modifier.background(
            Brush.verticalGradient(
                listOf(
                    Color.White.copy(alpha = 0.09f),
                    Color.White.copy(alpha = 0.02f),
                ),
            ),
            headerShape,
        )
    } else {
        Modifier.background(qColors.surfaceElevated, headerShape)
    }

    Box(modifier = outerModifier) {
        Column(
            modifier = cardSurfaceModifier
                .border(
                    width = if (isActive) 1.5.dp else 1.dp,
                    color = if (isActive) qColors.spaceAccent else qColors.uniformBorder,
                    shape = cardShape,
                )
                .combinedClickable(
                    interactionSource = remember { MutableInteractionSource() },
                    indication = null,
                    onClick = onSelect,
                    onLongClick = onLongPress,
                ),
        ) {
            // Top Header Strip (compact, rounded, and live-blurred with card surface)
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(34.dp)
                    .clip(headerShape)
                    .then(headerBgModifier)
                    .padding(start = 11.dp, end = 5.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
            Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.weight(1f)) {
                if (tab.isNewTab) {
                    Image(
                        painter = painterResource(id = R.drawable.qbrowse_logo),
                        contentDescription = null,
                        modifier = Modifier.size(16.dp).clip(RoundedCornerShape(4.dp)),
                    )
                } else {
                    FaviconImage(url = tab.url, title = tab.title, size = 16.dp, cornerRadius = 4.dp)
                }
                Spacer(Modifier.width(7.dp))
                Text(
                    text = tab.title,
                    color = if (isActive) qColors.spaceAccent else qColors.textPrimary,
                    fontSize = 12.5.sp,
                    fontWeight = FontWeight.SemiBold,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            Row(verticalAlignment = Alignment.CenterVertically) {
                if (tab.isHibernated) {
                    Icon(
                        imageVector = Icons.Rounded.NightsStay,
                        contentDescription = "Hibernated",
                        tint = qColors.textSecondary.copy(alpha = 0.72f),
                        modifier = Modifier.size(13.dp).padding(end = 2.dp),
                    )
                }
                IconButton(onClick = onMoveSpace, modifier = Modifier.size(24.dp)) {
                    Icon(Icons.Rounded.Layers, contentDescription = "Move tab to space", tint = qColors.textSecondary.copy(alpha = 0.78f), modifier = Modifier.size(13.dp))
                }
                IconButton(onClick = onClose, modifier = Modifier.size(26.dp)) {
                    Icon(Icons.Rounded.Close, contentDescription = "Close tab", tint = qColors.textSecondary, modifier = Modifier.size(14.dp))
                }
            }
        }
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(0.5.dp)
                .background(qColors.uniformBorder),
        )

        // Preview Body
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .weight(1f),
        ) {
            if (thumb != null && !thumb.isRecycled && !tab.isNewTab) {
                Image(
                    bitmap = thumb.asImageBitmap(),
                    contentDescription = null,
                    contentScale = ContentScale.Crop,
                    alignment = Alignment.TopCenter,
                    modifier = Modifier.fillMaxSize(),
                )
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .background(
                            Brush.verticalGradient(
                                0.0f to Color.Transparent,
                                0.72f to Color.Transparent,
                                1.0f to Color(0x45080A10),
                            ),
                        ),
                )
            } else {
                // Refined miniature Start Page / loading preview
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .background(
                            Brush.radialGradient(
                                colors = listOf(
                                    qColors.spaceAccent.copy(alpha = if (isActive) 0.16f else 0.08f),
                                    if (qColors.isLiquidGlass) Color.Transparent else qColors.surfaceCard,
                                ),
                            ),
                        ),
                    contentAlignment = Alignment.Center,
                ) {
                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        Image(
                            painter = painterResource(id = R.drawable.qbrowse_logo),
                            contentDescription = null,
                            modifier = Modifier
                                .size(28.dp)
                                .clip(RoundedCornerShape(8.dp))
                                .alpha(0.85f),
                        )
                        Spacer(Modifier.height(6.dp))
                        Text(
                            text = if (tab.isNewTab) "Start Page" else tab.displayHost,
                            color = qColors.textSecondary,
                            fontSize = 11.sp,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.padding(horizontal = 12.dp),
                        )
                    }
                }
            }

            if (tab.blockedCount > 0) {
                Box(
                    modifier = Modifier
                        .align(Alignment.BottomStart)
                        .padding(10.dp)
                        .clip(RoundedCornerShape(999.dp))
                        .background(Color(0xB3090C12))
                        .border(1.dp, qColors.shieldGreen.copy(alpha = 0.4f), RoundedCornerShape(999.dp))
                        .padding(horizontal = 8.dp, vertical = 3.dp),
                ) {
                    Text(
                        text = "${tab.blockedCount} blocked",
                        color = qColors.shieldGreen,
                        fontSize = 10.sp,
                        fontWeight = FontWeight.SemiBold,
                    )
                }
            }
        }
    }
    }
}
