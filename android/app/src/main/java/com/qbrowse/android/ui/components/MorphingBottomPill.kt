package com.qbrowse.android.ui.components

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateContentSize
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.wrapContentWidth
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.ViewCarousel
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.BlurredEdgeTreatment
import androidx.compose.ui.draw.blur
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.FilterQuality
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.boundsInWindow
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.text.PlatformTextStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.qbrowse.android.model.AddressBarPosition
import com.qbrowse.android.model.BackdropSnapshot
import com.qbrowse.android.model.BrowserTab
import com.qbrowse.android.model.DockAction
import com.qbrowse.android.model.PillState
import com.qbrowse.android.model.SpaceType
import com.qbrowse.android.theme.LocalBackdropBlurAvailable
import com.qbrowse.android.theme.LocalLiveGlGlassActive
import com.qbrowse.android.theme.LocalLiveGlassRegistry
import com.qbrowse.android.theme.LocalQBrowseColors
import com.qbrowse.android.theme.LocalWebBackdropState
import com.qbrowse.android.theme.LocalWebScrollYState
import com.qbrowse.android.theme.QBrowseMotion
import com.qbrowse.android.theme.bounceClick
import com.qbrowse.android.theme.liquidGlassSurface
import com.qbrowse.android.theme.qStatusBarsPadding
import com.qbrowse.android.ui.rememberQBrowseHaptics
import kotlin.math.abs
import kotlin.math.roundToInt

/**
 * 3-State Morphing Floating Pill (QBrowse Mobile):
 * - COLLAPSED: slim centered micro-capsule showing domain only when scrolling down
 * - MINIMAL (default): clean single pill with lock/shield + URL + home + refresh (zero inner outline)
 * - DOCK_EXPANDED: stays floating, reveals 1 non-scrolling row of 3-7 custom action icons
 */
@OptIn(ExperimentalFoundationApi::class)
@Composable
fun MorphingBottomPill(
    tab: BrowserTab?,
    activeSpace: SpaceType,
    torActive: Boolean,
    shieldEnabled: Boolean,
    pillState: PillState,
    dockActions: List<DockAction>,
    tabCountInSpace: Int,
    webBackdrop: BackdropSnapshot? = null,
    swipeTabsEnabled: Boolean = true,
    addressBarPosition: AddressBarPosition = AddressBarPosition.BOTTOM,
    prevTabPreview: BrowserTab? = null,
    nextTabPreview: BrowserTab? = null,
    onPillStateChange: (PillState) -> Unit,
    onOpenOmnibox: () -> Unit,
    onOpenSiteInfo: () -> Unit,
    onGoHome: () -> Unit,
    onRefreshOrStop: () -> Unit,
    onOpenQuickMenu: () -> Unit,
    onOpenTorPanel: () -> Unit = {},
    onOpenTabSwitcher: () -> Unit = {},
    onNewTab: () -> Unit = {},
    onSwipeTab: (Int) -> Unit,
    onDockAction: (DockAction) -> Unit,
    onGesturePulse: () -> Unit = {},
    modifier: Modifier = Modifier,
) {
    val qColors = LocalQBrowseColors.current
    val haptics = rememberQBrowseHaptics()
    val latestSwipeTabsEnabled by rememberUpdatedState(swipeTabsEnabled)
    val latestOnSwipeTab by rememberUpdatedState(onSwipeTab)
    val latestOnPillStateChange by rememberUpdatedState(onPillStateChange)
    val latestOnOpenTabSwitcher by rememberUpdatedState(onOpenTabSwitcher)
    val latestOnGesturePulse by rememberUpdatedState(onGesturePulse)
    var dragX by remember { mutableFloatStateOf(0f) }
    var dragY by remember { mutableFloatStateOf(0f) }
    val animatedOffsetX by animateFloatAsState(
        targetValue = (dragX * 0.35f).coerceIn(-64f, 64f),
        animationSpec = spring(dampingRatio = 0.80f, stiffness = 700f),
        label = "pillDragX",
    )
    val animatedOffsetY by animateFloatAsState(
        targetValue = (dragY * 0.25f).coerceIn(-26f, 22f),
        animationSpec = spring(dampingRatio = 0.80f, stiffness = 700f),
        label = "pillDragY",
    )

    val cornerRadius by animateDpAsState(
        targetValue = when (pillState) {
            PillState.COLLAPSED -> 18.dp
            PillState.MINIMAL -> 26.dp
            PillState.DOCK_EXPANDED -> 24.dp
        },
        animationSpec = QBrowseMotion.PillMorphSpring,
        label = "pillCorner",
    )

    val isTop = addressBarPosition == AddressBarPosition.TOP
    val swipePreviewTab = when {
        !swipeTabsEnabled || pillState == PillState.COLLAPSED -> null
        abs(dragX) <= 18f || abs(dragX) <= abs(dragY) -> null
        dragX < 0f -> nextTabPreview
        else -> prevTabPreview
    }
    val swipeWillSwitch = swipePreviewTab != null && abs(dragX) > 52f

    Column(
        modifier = modifier
            .fillMaxWidth()
            .then(
                if (isTop) Modifier.qStatusBarsPadding().padding(horizontal = 12.dp, vertical = 6.dp)
                else Modifier.navigationBarsPadding().padding(start = 14.dp, end = 14.dp, top = 8.dp, bottom = 14.dp),
            ),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        if (!isTop && swipePreviewTab != null) {
            SwipeTabPreviewPill(
                tab = swipePreviewTab,
                goingNext = dragX < 0f,
                armed = swipeWillSwitch,
                webBackdrop = webBackdrop,
            )
            Spacer(Modifier.height(8.dp))
        }
    BoxWithConstraints(
        modifier = Modifier
            .fillMaxWidth()
            .offset { IntOffset(animatedOffsetX.roundToInt(), animatedOffsetY.roundToInt()) },
        contentAlignment = if (isTop) Alignment.TopCenter else Alignment.BottomCenter,
    ) {
        val shape = RoundedCornerShape(cornerRadius.coerceAtLeast(0.dp))
        val containerMaxW = maxWidth.coerceAtLeast(112.dp)
        val animatedMinW by animateDpAsState(
            targetValue = if (pillState == PillState.COLLAPSED) 112.dp else containerMaxW,
            animationSpec = QBrowseMotion.PillMorphSpring,
            label = "pillMinW",
        )
        val animatedMaxW by animateDpAsState(
            targetValue = if (pillState == PillState.COLLAPSED) minOf(196.dp, containerMaxW) else containerMaxW,
            animationSpec = QBrowseMotion.PillMorphSpring,
            label = "pillMaxW",
        )
        val safeMinW = animatedMinW.coerceIn(0.dp, containerMaxW)
        val safeMaxW = animatedMaxW.coerceIn(safeMinW, containerMaxW)
        val canHazeBlur = LocalBackdropBlurAvailable.current
        var lastPulseMs by remember { mutableLongStateOf(0L) }
        val baseContainerModifier = Modifier
            .widthIn(min = safeMinW, max = safeMaxW)
            .animateContentSize(
                animationSpec = QBrowseMotion.PillSizeSpring,
            )
        val useLiveBackdrop = qColors.isLiquidGlass && !canHazeBlur
        val outerSurfaceModifier = if (useLiveBackdrop) {
            baseContainerModifier.clip(shape)
        } else {
            baseContainerModifier.liquidGlassSurface(
                shape = shape,
                backgroundColor = qColors.pillBackground,
                borderColor = null,
                borderWidth = 1.dp,
                blurRadius = qColors.glassBlurDp.dp,
                elevation = 0.dp,
            )
        }
        Box(
            modifier = outerSurfaceModifier,
            contentAlignment = Alignment.Center,
        ) {
            if (useLiveBackdrop) {
                LiveWebBackdropLayer(
                    shape = shape,
                    blurRadiusDp = qColors.glassBlurDp.coerceIn(6f, 36f),
                    borderColor = null,
                    explicitBackdrop = webBackdrop,
                    useBottomLuminance = true,
                    priority = 2,
                    modifier = Modifier.matchParentSize(),
                )
            }
            Column(
                modifier = Modifier
                    .then(if (pillState == PillState.COLLAPSED) Modifier.wrapContentWidth() else Modifier.fillMaxWidth())
                .pointerInput(pillState, isTop) {
                    detectDragGestures(
                        onDragStart = {
                            dragX = 0f
                            dragY = 0f
                            latestOnGesturePulse()
                        },
                        onDragCancel = {
                            dragX = 0f
                            dragY = 0f
                        },
                        onDragEnd = {
                            val absX = abs(dragX)
                            val absY = abs(dragY)
                            val expandSwipe = if (isTop) dragY > 0f else dragY < 0f
                            if (absY > absX && absY > 34f) {
                                haptics.pillSnap()
                                latestOnGesturePulse()
                                if (expandSwipe) {
                                    when (pillState) {
                                        PillState.COLLAPSED -> latestOnPillStateChange(PillState.MINIMAL)
                                        PillState.MINIMAL -> latestOnPillStateChange(PillState.DOCK_EXPANDED)
                                        PillState.DOCK_EXPANDED -> latestOnOpenTabSwitcher()
                                    }
                                } else {
                                    when (pillState) {
                                        PillState.DOCK_EXPANDED -> latestOnPillStateChange(PillState.MINIMAL)
                                        PillState.MINIMAL -> latestOnPillStateChange(PillState.COLLAPSED)
                                        PillState.COLLAPSED -> Unit
                                    }
                                }
                            } else if (latestSwipeTabsEnabled && absX > absY && absX > 52f && pillState != PillState.COLLAPSED) {
                                haptics.pillSnap()
                                latestOnGesturePulse()
                                if (dragX < 0f) latestOnSwipeTab(1) else latestOnSwipeTab(-1)
                            }
                            dragX = 0f
                            dragY = 0f
                        },
                        onDrag = { change, dragAmount ->
                            change.consume()
                            dragX += dragAmount.x
                            dragY += dragAmount.y
                            val now = System.currentTimeMillis()
                            if (now - lastPulseMs >= 48L) {
                                lastPulseMs = now
                                latestOnGesturePulse()
                            }
                        },
                    )
                },
        ) {
            AnimatedContent(
                targetState = pillState == PillState.COLLAPSED,
                transitionSpec = {
                    (fadeIn(tween(QBrowseMotion.FastMs, easing = QBrowseMotion.EaseOutExpo)) + scaleIn(
                        initialScale = 0.94f,
                        animationSpec = QBrowseMotion.CardSpring,
                    )) togetherWith (fadeOut(tween(130)) + scaleOut(targetScale = 0.94f)) using null
                },
                label = "pillCollapsedMorph",
            ) { isCollapsed ->
                if (isCollapsed) {
                    Row(
                        modifier = Modifier
                            .height(36.dp)
                            .wrapContentWidth()
                            .clickable {
                                haptics.pillSnap()
                                onPillStateChange(PillState.MINIMAL)
                            }
                            .padding(horizontal = 14.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.Center,
                    ) {
                        Icon(
                            imageVector = if (torActive) QBrowseIcons.TorOnion else if (shieldEnabled) QBrowseIcons.Shield else QBrowseIcons.Lock,
                            contentDescription = null,
                            tint = when {
                                torActive -> qColors.torPurple
                                shieldEnabled -> qColors.shieldGreen
                                else -> qColors.spaceAccent
                            },
                            modifier = Modifier.size(13.dp),
                        )
                        Spacer(Modifier.width(6.dp))
                        Text(
                            text = tab?.displayHost ?: "QBrowse",
                            color = qColors.textPrimary,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold,
                            textAlign = TextAlign.Center,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                } else {
                    Column(modifier = Modifier.fillMaxWidth()) {
                        // Minimal Floating Pill row: lock/shield + domain URL + home/tor + refresh/menu
                        if (pillState == PillState.DOCK_EXPANDED && !isTop) {
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clickable {
                                        haptics.pillSnap()
                                        onPillStateChange(PillState.MINIMAL)
                                    }
                                    .padding(top = 5.dp, bottom = 0.dp),
                                contentAlignment = Alignment.Center,
                            ) {
                                Box(
                                    modifier = Modifier
                                        .size(width = 30.dp, height = 3.dp)
                                        .clip(CircleShape)
                                        .background(androidx.compose.ui.graphics.Color.White.copy(alpha = 0.24f)),
                                )
                            }
                        }
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(44.dp)
                                .padding(horizontal = 10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(30.dp)
                                    .clip(CircleShape)
                                    .bounceClick {
                                        if (activeSpace == SpaceType.GHOST) onOpenTorPanel() else onOpenSiteInfo()
                                    },
                                contentAlignment = Alignment.Center,
                            ) {
                                Icon(
                                    imageVector = when {
                                        activeSpace == SpaceType.GHOST -> QBrowseIcons.TorOnion
                                        shieldEnabled -> QBrowseIcons.Shield
                                        else -> QBrowseIcons.Lock
                                    },
                                    contentDescription = if (activeSpace == SpaceType.GHOST) "Tor circuit" else "Site security",
                                    tint = when {
                                        torActive -> qColors.torPurple
                                        activeSpace == SpaceType.GHOST -> qColors.spaceAccent
                                        shieldEnabled -> qColors.shieldGreen
                                        else -> qColors.textSecondary
                                    },
                                    modifier = Modifier.size(17.dp),
                                )
                            }

                            Box(
                                modifier = Modifier
                                    .weight(1f)
                                    .height(36.dp)
                                    .combinedClickable(
                                        interactionSource = remember { MutableInteractionSource() },
                                        indication = null,
                                        onClick = {
                                            haptics.tap()
                                            onOpenOmnibox()
                                        },
                                        onLongClick = {
                                            haptics.pillSnap()
                                            onOpenTabSwitcher()
                                        },
                                    )
                                    .padding(horizontal = 8.dp),
                                contentAlignment = Alignment.CenterStart,
                            ) {
                                Text(
                                    text = tab?.displayHost ?: "Search or enter URL",
                                    color = if (tab?.isNewTab != false) qColors.textSecondary else qColors.textPrimary,
                                    fontSize = 14.sp,
                                    fontWeight = FontWeight.Medium,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }

                            Box(
                                modifier = Modifier
                                    .size(32.dp)
                                    .clip(CircleShape)
                                    .background(
                                        if (tab?.isNewTab != false) qColors.spaceAccent.copy(alpha = 0.16f)
                                        else androidx.compose.ui.graphics.Color.Transparent,
                                    )
                                    .bounceClick(pressedScale = 0.88f, onClick = onGoHome),
                                contentAlignment = Alignment.Center,
                            ) {
                                Icon(
                                    imageVector = QBrowseIcons.Home,
                                    contentDescription = "Home",
                                    tint = if (tab?.isNewTab != false) qColors.spaceAccent else qColors.textPrimary.copy(alpha = 0.86f),
                                    modifier = Modifier.size(17.dp),
                                )
                            }
                            Spacer(Modifier.width(2.dp))

                            Box(
                                modifier = Modifier
                                    .size(32.dp)
                                    .clip(CircleShape)
                                    .bounceClick(pressedScale = 0.88f, onClick = onRefreshOrStop),
                                contentAlignment = Alignment.Center,
                            ) {
                                Icon(
                                    imageVector = if (tab?.isLoading == true) QBrowseIcons.X else QBrowseIcons.RefreshCw,
                                    contentDescription = if (tab?.isLoading == true) "Stop loading" else "Refresh page",
                                    tint = qColors.textPrimary.copy(alpha = 0.86f),
                                    modifier = Modifier.size(16.dp),
                                )
                            }
                        }

                        // Smooth luminous loading progress bar integrated inside the pill
                        val showProgressBar = tab?.isLoading == true && tab.progress > 0f && tab.progress < 1f
                        val animatedProgress by animateFloatAsState(
                            targetValue = if (showProgressBar) tab?.progress?.coerceIn(0.06f, 1f) ?: 1f else 1f,
                            animationSpec = tween(durationMillis = 180, easing = QBrowseMotion.EaseOutExpo),
                            label = "pillLoadProgress",
                        )
                        AnimatedVisibility(
                            visible = showProgressBar,
                            enter = fadeIn(tween(120)),
                            exit = fadeOut(tween(240)),
                        ) {
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth(animatedProgress.coerceIn(0.06f, 1f))
                                    .height(2.dp)
                                    .background(
                                        Brush.horizontalGradient(
                                            listOf(
                                                qColors.spaceAccent.copy(alpha = 0.45f),
                                                qColors.spaceAccent,
                                                Color.White.copy(alpha = 0.72f),
                                            ),
                                        ),
                                    ),
                            )
                        }

                        // Floating Quick Dock: single non-scrolling evenly spaced row of 3-7 customizable icons
                        AnimatedVisibility(
                            visible = pillState == PillState.DOCK_EXPANDED && !isTop,
                            enter = expandVertically(QBrowseMotion.PillSizeSpring) + fadeIn(tween(QBrowseMotion.FastMs, easing = QBrowseMotion.EaseOutExpo)),
                            exit = shrinkVertically(QBrowseMotion.PillSizeSpring) + fadeOut(tween(140)),
                        ) {
                            Column {
                                Box(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .height(0.5.dp)
                                        .background(androidx.compose.ui.graphics.Color.White.copy(alpha = 0.08f)),
                                )
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(start = 8.dp, end = 8.dp, bottom = 6.dp, top = 3.dp),
                                    horizontalArrangement = Arrangement.SpaceEvenly,
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    val visibleActions = dockActions.take(7)
                                    visibleActions.forEach { action ->
                                        val enabled = when (action) {
                                            DockAction.BACK -> tab?.canGoBack == true
                                            DockAction.FORWARD -> tab?.canGoForward == true
                                            else -> true
                                        }
                                        DockIconButton(
                                            action = action,
                                            enabled = enabled,
                                            tabCount = tabCountInSpace,
                                            accentColor = qColors.spaceAccent,
                                            onClick = { onDockAction(action) },
                                            onLongClick = if (action == DockAction.TABS) onNewTab else null,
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
    }
        if (isTop && swipePreviewTab != null) {
            Spacer(Modifier.height(8.dp))
            SwipeTabPreviewPill(
                tab = swipePreviewTab,
                goingNext = dragX < 0f,
                armed = swipeWillSwitch,
                webBackdrop = webBackdrop,
            )
        }
    }
}

@Composable
private fun SwipeTabPreviewPill(
    tab: BrowserTab,
    goingNext: Boolean,
    armed: Boolean,
    webBackdrop: BackdropSnapshot?,
) {
    val qColors = LocalQBrowseColors.current
    WebBackdropGlassContainer(
        shape = RoundedCornerShape(999.dp),
        webBackdrop = webBackdrop,
        borderColor = if (armed) qColors.spaceAccent.copy(alpha = 0.72f) else null,
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 12.dp, vertical = 7.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Icon(
                imageVector = if (goingNext) QBrowseIcons.ArrowRight else QBrowseIcons.ArrowLeft,
                contentDescription = null,
                tint = if (armed) qColors.spaceAccent else qColors.textSecondary,
                modifier = Modifier.size(14.dp),
            )
            FaviconImage(
                url = tab.url,
                title = tab.title,
                size = 16.dp,
                cornerRadius = 4.dp,
            )
            Text(
                text = tab.title.ifBlank { tab.displayHost.ifBlank { "New Tab" } },
                color = if (armed) qColors.textPrimary else qColors.textSecondary,
                fontSize = 11.5.sp,
                fontWeight = if (armed) FontWeight.SemiBold else FontWeight.Medium,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.widthIn(max = 180.dp),
            )
        }
    }
}

@Composable
private fun DockIconButton(
    action: DockAction,
    enabled: Boolean,
    tabCount: Int,
    accentColor: androidx.compose.ui.graphics.Color,
    onClick: () -> Unit,
    onLongClick: (() -> Unit)? = null,
) {
    val qColors = LocalQBrowseColors.current
    val tint = if (enabled) qColors.textPrimary else qColors.textSecondary.copy(alpha = 0.35f)
    Box(
        modifier = Modifier
            .size(38.dp)
            .clip(RoundedCornerShape(12.dp))
            .bounceClick(
                enabled = enabled,
                pressedScale = 0.88f,
                onLongClick = onLongClick,
                onClick = onClick,
            ),
        contentAlignment = Alignment.Center,
    ) {
        if (action == DockAction.TABS) {
            val countLabel = if (tabCount > 99) "99+" else tabCount.toString()
            val countSize = if (tabCount >= 10) 9.5.sp else 11.sp
            Box(
                modifier = Modifier
                    .size(21.dp)
                    .clip(RoundedCornerShape(6.dp))
                    .background(Color.White.copy(alpha = 0.06f))
                    .border(1.5.dp, qColors.textPrimary.copy(alpha = 0.88f), RoundedCornerShape(6.dp)),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    text = countLabel,
                    style = TextStyle(
                        color = qColors.textPrimary,
                        fontSize = countSize,
                        lineHeight = countSize,
                        fontWeight = FontWeight.Bold,
                        textAlign = TextAlign.Center,
                        platformStyle = PlatformTextStyle(includeFontPadding = false),
                    ),
                )
            }
        } else {
            Icon(
                imageVector = iconForDockAction(action),
                contentDescription = action.label,
                tint = if (action == DockAction.AI) accentColor else tint,
                modifier = Modifier.size(21.dp),
            )
        }
    }
}

fun iconForDockAction(action: DockAction): ImageVector = when (action) {
    DockAction.BACK -> QBrowseIcons.ArrowLeft
    DockAction.FORWARD -> QBrowseIcons.ArrowRight
    DockAction.TABS -> Icons.Rounded.ViewCarousel
    DockAction.AI -> QBrowseIcons.Sparkles
    DockAction.DOWNLOADS -> QBrowseIcons.Download
    DockAction.READER -> QBrowseIcons.BookOpen
    DockAction.VAULT -> QBrowseIcons.Key
    DockAction.SHARE -> QBrowseIcons.Share2
    DockAction.MENU -> QBrowseIcons.Menu
}

private class BoundsHolder(var rect: Rect = Rect.Zero)

@Composable
fun WebBackdropBlurLayer(
    webBackdrop: BackdropSnapshot,
    blurRadiusDp: Float,
    modifier: Modifier = Modifier,
) {
    val boundsHolder = remember { BoundsHolder() }
    val version = webBackdrop.version

    Canvas(
        modifier = modifier
            .onGloballyPositioned { coords ->
                boundsHolder.rect = coords.boundsInWindow()
            }
            .blur(blurRadiusDp.dp, edgeTreatment = BlurredEdgeTreatment.Rectangle),
    ) {
        // Read version inside draw phase so Compose updates cleanly without recomposition
        @Suppress("UNUSED_VARIABLE")
        val frameTick = version
        val myBounds = boundsHolder.rect
        val bmp = webBackdrop.bitmap
        val bmpW = bmp.width
        val bmpH = bmp.height
        val webW = webBackdrop.webWidthPx.coerceAtLeast(1).toFloat()
        val webH = webBackdrop.webHeightPx.coerceAtLeast(1).toFloat()
        val dstW = size.width.roundToInt().coerceAtLeast(1)
        val dstH = size.height.roundToInt().coerceAtLeast(1)

        val relLeft = if (myBounds.width > 0f) myBounds.left - webBackdrop.webOriginX else 0f
        val relTop = if (myBounds.height > 0f) myBounds.top - webBackdrop.webOriginY else 0f
        val relW = if (myBounds.width > 0f) myBounds.width else size.width
        val relH = if (myBounds.height > 0f) myBounds.height else size.height

        val scaleX = bmpW.toFloat() / webW
        val scaleY = bmpH.toFloat() / webH

        val srcW = (relW * scaleX).roundToInt().coerceIn(1, bmpW)
        val srcH = (relH * scaleY).roundToInt().coerceIn(1, bmpH)
        val srcLeft = (relLeft * scaleX).roundToInt().coerceIn(0, (bmpW - srcW).coerceAtLeast(0))
        val srcTop = (relTop * scaleY).roundToInt().coerceIn(0, (bmpH - srcH).coerceAtLeast(0))

        drawImage(
            image = bmp,
            srcOffset = IntOffset(srcLeft, srcTop),
            srcSize = IntSize(srcW, srcH),
            dstOffset = IntOffset.Zero,
            dstSize = IntSize(dstW, dstH),
            filterQuality = FilterQuality.Medium,
        )
    }
}

@Composable
internal fun LiveWebBackdropLayer(
    shape: androidx.compose.ui.graphics.Shape,
    blurRadiusDp: Float,
    borderColor: Color?,
    modifier: Modifier = Modifier,
    explicitBackdrop: BackdropSnapshot? = null,
    useBottomLuminance: Boolean = false,
    tintScale: Float = 1f,
    priority: Int = 0,
) {
    val qColors = LocalQBrowseColors.current
    val useGlGlass = LocalLiveGlGlassActive.current
    val glRegistry = LocalLiveGlassRegistry.current

    if (useGlGlass && glRegistry != null && explicitBackdrop == null) {
        val density = LocalDensity.current
        val layoutDirection = LocalLayoutDirection.current
        val slotId = remember(glRegistry) { glRegistry.acquireSlot() }
        DisposableEffect(glRegistry, slotId) {
            onDispose { glRegistry.releaseSlot(slotId) }
        }
        if (slotId >= 0) {
            Box(
                modifier = modifier
                    .onGloballyPositioned { coords ->
                        if (!coords.isAttached) return@onGloballyPositioned
                        val b = coords.boundsInWindow()
                        val sz = Size(b.width, b.height)
                        val rTL: Float
                        val rTR: Float
                        val rBR: Float
                        val rBL: Float
                        if (shape is RoundedCornerShape) {
                            val sTopStart = shape.topStart.toPx(sz, density)
                            val sTopEnd = shape.topEnd.toPx(sz, density)
                            val sBotEnd = shape.bottomEnd.toPx(sz, density)
                            val sBotStart = shape.bottomStart.toPx(sz, density)
                            if (layoutDirection == LayoutDirection.Ltr) {
                                rTL = sTopStart
                                rTR = sTopEnd
                                rBR = sBotEnd
                                rBL = sBotStart
                            } else {
                                rTL = sTopEnd
                                rTR = sTopStart
                                rBR = sBotStart
                                rBL = sBotEnd
                            }
                        } else {
                            rTL = 0f
                            rTR = 0f
                            rBR = 0f
                            rBL = 0f
                        }
                        glRegistry.updateSlot(
                            slotId = slotId,
                            leftPx = b.left,
                            topPx = b.top,
                            rightPx = b.right,
                            bottomPx = b.bottom,
                            rTopRightPx = rTR,
                            rBottomRightPx = rBR,
                            rTopLeftPx = rTL,
                            rBottomLeftPx = rBL,
                            alphaVal = 1f,
                            tintScaleVal = tintScale,
                            priorityVal = priority,
                        )
                    }
                    .background(
                        Brush.verticalGradient(
                            listOf(
                                Color.White.copy(alpha = 0.12f),
                                Color.Transparent,
                            ),
                        ),
                        shape,
                    )
                    .border(
                        1.dp,
                        borderColor?.let { Brush.linearGradient(listOf(it, it.copy(alpha = 0.55f))) }
                            ?: Brush.verticalGradient(
                                listOf(
                                    Color.White.copy(alpha = 0.28f),
                                    Color.White.copy(alpha = 0.09f),
                                    Color.White.copy(alpha = 0.14f),
                                ),
                            ),
                        shape,
                    ),
            )
            return
        }
    }

    val snap = explicitBackdrop ?: LocalWebBackdropState.current.value
    val luma = if (snap == null) 0.25f else if (useBottomLuminance) snap.bottomBarLuminance else snap.averageLuminance
    val brightPageBoost = ((luma - 0.35f).coerceIn(0f, 0.65f)) * 0.56f
    val baseTint = qColors.glassTintOpacity.coerceIn(0.22f, 0.85f)
    val topAlpha = (baseTint * 0.88f + brightPageBoost).coerceIn(0.24f, 0.88f)
    val bottomAlpha = (baseTint * 0.96f + brightPageBoost).coerceIn(0.30f, 0.92f)
    val glassAlpha = (baseTint + 0.24f + brightPageBoost * 0.4f).coerceIn(0.54f, 0.92f)
    val rimTopAlpha = if (luma > 0.45f) 0.30f else 0.24f
    val blurAlpha by animateFloatAsState(
        targetValue = if (snap != null) 1f else 0f,
        animationSpec = tween(220),
        label = "liveWebBackdropAlpha",
    )

    Box(modifier = modifier) {
        if (snap != null && blurAlpha > 0.01f) {
            Box(
                modifier = Modifier
                    .matchParentSize()
                    .graphicsLayer { alpha = blurAlpha },
            ) {
                WebBackdropBlurLayer(
                    webBackdrop = snap,
                    blurRadiusDp = blurRadiusDp,
                    modifier = Modifier.matchParentSize(),
                )
            }
            Box(
                modifier = Modifier
                    .matchParentSize()
                    .background(
                        Brush.verticalGradient(
                            listOf(
                                Color(0xFF0E1118).copy(alpha = topAlpha),
                                Color(0xFF080A10).copy(alpha = bottomAlpha),
                            ),
                        ),
                        shape,
                    )
                    .background(
                        Brush.verticalGradient(
                            listOf(
                                Color.White.copy(alpha = if (luma > 0.45f) 0.10f else 0.13f),
                                Color.Transparent,
                            ),
                        ),
                        shape,
                    )
                    .border(
                        1.dp,
                        borderColor?.let { Brush.linearGradient(listOf(it, it.copy(alpha = 0.55f))) }
                            ?: Brush.verticalGradient(
                                listOf(
                                    Color.White.copy(alpha = rimTopAlpha),
                                    Color.White.copy(alpha = 0.09f),
                                    Color.White.copy(alpha = 0.14f),
                                ),
                            ),
                        shape,
                    ),
            )
        } else {
            Box(
                modifier = Modifier
                    .matchParentSize()
                    .background(
                        Brush.verticalGradient(
                            listOf(
                                Color(0xFF141822).copy(alpha = glassAlpha),
                                Color(0xFF0C0E15).copy(alpha = (glassAlpha + 0.05f).coerceAtMost(0.92f)),
                            ),
                        ),
                        shape,
                    )
                    .background(
                        Brush.verticalGradient(
                            listOf(
                                Color.White.copy(alpha = 0.11f),
                                Color.Transparent,
                            ),
                        ),
                        shape,
                    )
                    .border(
                        1.dp,
                        borderColor?.let { Brush.linearGradient(listOf(it, it.copy(alpha = 0.55f))) }
                            ?: Brush.verticalGradient(
                                listOf(
                                    Color.White.copy(alpha = 0.20f),
                                    Color.White.copy(alpha = 0.06f),
                                    Color.White.copy(alpha = 0.10f),
                                ),
                            ),
                        shape,
                    ),
            )
        }
    }
}

@Composable
fun WebBackdropGlassContainer(
    shape: androidx.compose.ui.graphics.Shape,
    webBackdrop: BackdropSnapshot?,
    modifier: Modifier = Modifier,
    borderColor: Color? = null,
    tintAlphaMultiplier: Float = 0.44f,
    tintScale: Float = 1f,
    priority: Int = 0,
    content: @Composable () -> Unit,
) {
    val qColors = LocalQBrowseColors.current
    val canHazeBlur = LocalBackdropBlurAvailable.current

    Box(
        modifier = modifier.clip(shape),
    ) {
        if (qColors.isLiquidGlass && !canHazeBlur) {
            LiveWebBackdropLayer(
                shape = shape,
                blurRadiusDp = qColors.glassBlurDp.coerceIn(6f, 36f),
                borderColor = borderColor,
                explicitBackdrop = webBackdrop,
                tintScale = tintScale,
                priority = priority,
                modifier = Modifier.matchParentSize(),
            )
        } else {
            Box(
                modifier = Modifier
                    .matchParentSize()
                    .liquidGlassSurface(
                        shape = shape,
                        backgroundColor = qColors.surfaceElevated,
                        borderColor = borderColor,
                        borderWidth = 1.dp,
                        blurRadius = qColors.glassBlurDp.dp,
                        elevation = 0.dp,
                    ),
            )
        }
        content()
    }
}

@Composable
fun TopModeBottomNavBar(
    tab: BrowserTab?,
    tabCountInSpace: Int,
    webBackdrop: BackdropSnapshot? = null,
    onBack: () -> Unit,
    onForward: () -> Unit,
    onOpenTabs: () -> Unit,
    onNewTab: () -> Unit = {},
    onOpenAi: () -> Unit,
    onOpenQuickMenu: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val qColors = LocalQBrowseColors.current
    val haptics = rememberQBrowseHaptics()
    val shape = RoundedCornerShape(24.dp)

    Box(
        modifier = modifier
            .fillMaxWidth()
            .navigationBarsPadding()
            .padding(start = 18.dp, end = 18.dp, bottom = 12.dp),
        contentAlignment = Alignment.BottomCenter,
    ) {
        WebBackdropGlassContainer(
            shape = shape,
            webBackdrop = webBackdrop,
            priority = 2,
            modifier = Modifier.fillMaxWidth(),
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(46.dp)
                    .padding(horizontal = 10.dp),
                horizontalArrangement = Arrangement.SpaceEvenly,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                DockIconButton(
                    action = DockAction.BACK,
                    enabled = tab?.canGoBack == true,
                    tabCount = tabCountInSpace,
                    accentColor = qColors.spaceAccent,
                    onClick = onBack,
                )
                DockIconButton(
                    action = DockAction.FORWARD,
                    enabled = tab?.canGoForward == true,
                    tabCount = tabCountInSpace,
                    accentColor = qColors.spaceAccent,
                    onClick = onForward,
                )
                DockIconButton(
                    action = DockAction.TABS,
                    enabled = true,
                    tabCount = tabCountInSpace,
                    accentColor = qColors.spaceAccent,
                    onClick = onOpenTabs,
                    onLongClick = onNewTab,
                )
                DockIconButton(
                    action = DockAction.AI,
                    enabled = true,
                    tabCount = tabCountInSpace,
                    accentColor = qColors.spaceAccent,
                    onClick = onOpenAi,
                )
                DockIconButton(
                    action = DockAction.MENU,
                    enabled = true,
                    tabCount = tabCountInSpace,
                    accentColor = qColors.spaceAccent,
                    onClick = onOpenQuickMenu,
                )
            }
        }
    }
}
