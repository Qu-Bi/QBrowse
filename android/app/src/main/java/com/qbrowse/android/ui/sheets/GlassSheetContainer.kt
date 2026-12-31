package com.qbrowse.android.ui.sheets

import androidx.activity.compose.BackHandler
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import kotlinx.coroutines.launch
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectVerticalDragGestures
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material3.Icon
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.qbrowse.android.theme.LocalBackdropBlurAvailable
import com.qbrowse.android.theme.LocalHazeState
import com.qbrowse.android.theme.LocalLiveGlGlassActive
import com.qbrowse.android.theme.LocalQBrowseColors
import com.qbrowse.android.theme.LocalWebBackdropState
import com.qbrowse.android.theme.QBrowseMotion
import com.qbrowse.android.theme.bounceClick
import com.qbrowse.android.theme.glassCard
import com.qbrowse.android.theme.liquidGlassSurface
import com.qbrowse.android.theme.qStatusBarsPadding
import com.qbrowse.android.ui.components.LiveWebBackdropLayer
import com.qbrowse.android.ui.rememberQBrowseHaptics
import dev.chrisbanes.haze.HazeState
import kotlin.math.roundToInt

/**
 * Shared Desktop-parity Liquid Glass bottom sheet container:
 * - Soft dark scrim
 * - Rounded-top 32.dp GPU-blurred frosted drawer
 * - Swipe-down drag handle
 * - Clean header + circular frosted close button
 */
@Composable
fun GlassSheetContainer(
    title: String,
    onDismiss: () -> Unit,
    maxHeightFraction: Float = 0.84f,
    showHeader: Boolean = true,
    expandable: Boolean = false,
    headerActions: @Composable RowScope.() -> Unit = {},
    leadingIcon: @Composable (() -> Unit)? = null,
    content: @Composable ColumnScope.() -> Unit,
) {
    val qColors = LocalQBrowseColors.current
    val haptics = rememberQBrowseHaptics()
    androidx.compose.runtime.LaunchedEffect(Unit) { haptics.sheetOpen() }
    var isExpanded by remember { mutableStateOf(false) }
    var rawDragY by remember { mutableFloatStateOf(0f) }
    var isDragging by remember { mutableStateOf(false) }
    val animatedDragY by animateFloatAsState(
        targetValue = rawDragY,
        animationSpec = spring(dampingRatio = Spring.DampingRatioNoBouncy, stiffness = 520f),
        label = "sheetDragSettle",
    )

    BoxWithConstraints(
        modifier = Modifier
            .fillMaxSize()
            .clickable(
                interactionSource = remember { MutableInteractionSource() },
                indication = null,
                onClick = onDismiss,
            ),
        contentAlignment = Alignment.BottomCenter,
    ) {
        val collapsedHeight = (maxHeight * maxHeightFraction).coerceAtMost(660.dp)
        val animatedSheetHeight by animateDpAsState(
            targetValue = if (isExpanded) maxHeight else collapsedHeight,
            animationSpec = spring(dampingRatio = Spring.DampingRatioNoBouncy, stiffness = 440f),
            label = "sheetExpandHeight",
        )
        val animatedTopCorner by animateDpAsState(
            targetValue = if (expandable && isExpanded) 10.dp else 28.dp,
            animationSpec = spring(dampingRatio = Spring.DampingRatioNoBouncy, stiffness = 460f),
            label = "sheetTopCorner",
        )
        val sheetShape = RoundedCornerShape(
            topStart = animatedTopCorner.coerceAtLeast(0.dp),
            topEnd = animatedTopCorner.coerceAtLeast(0.dp),
        )
        val sizeModifier = if (expandable) {
            Modifier.height(animatedSheetHeight.coerceAtLeast(0.dp))
        } else {
            Modifier.heightIn(max = 720.dp)
        }
        val dragModifier = Modifier.pointerInput(expandable, isExpanded) {
            detectVerticalDragGestures(
                onDragStart = {
                    isDragging = true
                    rawDragY = 0f
                },
                onDragCancel = {
                    isDragging = false
                    rawDragY = 0f
                },
                onDragEnd = {
                    val cur = rawDragY
                    when {
                        expandable && !isExpanded && cur < -52f -> {
                            isExpanded = true
                            haptics.pillSnap()
                        }
                        expandable && isExpanded && cur > 72f -> {
                            isExpanded = false
                            haptics.pillSnap()
                        }
                        !isExpanded && cur > 88f -> {
                            haptics.tap()
                            onDismiss()
                        }
                    }
                    isDragging = false
                    rawDragY = 0f
                },
                onVerticalDrag = { _, dy ->
                    val minDrag = if (expandable && !isExpanded) -200f else 0f
                    rawDragY = (rawDragY + dy).coerceIn(minDrag, 500f)
                },
            )
        }

        val canHazeBlur = LocalBackdropBlurAvailable.current
        val sheetUseLiveWebBackdrop = qColors.isLiquidGlass && !canHazeBlur

        Box(
            modifier = Modifier
                .fillMaxWidth()
                .then(sizeModifier)
                .graphicsLayer {
                    val offsetY = if (isDragging) rawDragY else animatedDragY
                    translationY = offsetY.coerceAtLeast(if (expandable && !isExpanded) -48f else 0f)
                }
                .clip(sheetShape),
        ) {
            if (sheetUseLiveWebBackdrop) {
                LiveWebBackdropLayer(
                    shape = sheetShape,
                    blurRadiusDp = qColors.glassBlurDp.coerceIn(6f, 36f),
                    borderColor = null,
                    tintScale = 0.68f,
                    priority = 1,
                    modifier = Modifier.matchParentSize(),
                )
            } else {
                Box(
                    modifier = Modifier
                        .matchParentSize()
                        .liquidGlassSurface(
                            shape = sheetShape,
                            backgroundColor = qColors.surfaceElevated,
                            borderColor = null,
                            blurRadius = qColors.glassBlurDp.dp,
                            elevation = 0.dp,
                        ),
                )
            }

            Column(
                modifier = Modifier
                    .then(if (expandable) Modifier.fillMaxSize() else Modifier.fillMaxWidth())
                    .clickable(
                        interactionSource = remember { MutableInteractionSource() },
                        indication = null,
                        onClick = {},
                    )
                    .then(if (expandable && isExpanded) Modifier.qStatusBarsPadding() else Modifier)
                    .navigationBarsPadding()
                    .imePadding()
                    .padding(horizontal = 18.dp, vertical = 10.dp),
            ) {
            // Drag handle
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .then(dragModifier)
                    .padding(top = 4.dp, bottom = if (showHeader) 12.dp else 8.dp),
                contentAlignment = Alignment.Center,
            ) {
                Box(
                    modifier = Modifier
                        .size(width = 38.dp, height = 4.dp)
                        .clip(CircleShape)
                        .background(Color.White.copy(alpha = 0.24f)),
                )
            }

            if (showHeader) {
                // Header row (also draggable up/down to maximize or dismiss)
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .then(dragModifier),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        leadingIcon?.invoke()
                        Text(
                            text = title,
                            color = qColors.textPrimary,
                            fontSize = 18.sp,
                            fontWeight = FontWeight.Bold,
                        )
                    }

                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        headerActions()
                        Box(
                            modifier = Modifier
                                .size(30.dp)
                                .glassCard(
                                    shape = CircleShape,
                                    backgroundColor = qColors.surfaceCard,
                                    borderColor = qColors.uniformBorder,
                                )
                                .bounceClick { onDismiss() },
                            contentAlignment = Alignment.Center,
                        ) {
                            Icon(
                                imageVector = Icons.Rounded.Close,
                                contentDescription = "Close",
                                tint = qColors.textSecondary,
                                modifier = Modifier.size(16.dp),
                            )
                        }
                    }
                }

                Spacer(Modifier.height(14.dp))
            }
            content()
            Spacer(Modifier.height(8.dp))
            }
        }
    }
}

/**
 * Shared Liquid Glass modal popup dialog (replaces opaque Material3 AlertDialog).
 * Renders a GPU-blurred frosted glass card over a dimmed scrim. When opened over a sheet,
 * pass a dedicated [hazeState] attached via `.hazeSource(hazeState)` on the sheet wrapper.
 */
@Composable
fun GlassModalDialog(
    title: String,
    onDismiss: () -> Unit,
    confirmLabel: String,
    onConfirm: () -> Unit,
    confirmEnabled: Boolean = true,
    showConfirmButton: Boolean = true,
    dismissLabel: String = "Cancel",
    hazeState: HazeState? = null,
    content: @Composable ColumnScope.() -> Unit,
) {
    val qColors = LocalQBrowseColors.current
    val haptics = rememberQBrowseHaptics()
    BackHandler(onBack = {
        haptics.tap()
        onDismiss()
    })
    var entered by remember { mutableStateOf(false) }
    androidx.compose.runtime.LaunchedEffect(Unit) {
        haptics.tap()
        entered = true
    }
    val dialogAlpha by animateFloatAsState(
        targetValue = if (entered) 1f else 0f,
        animationSpec = tween(QBrowseMotion.FastMs, easing = QBrowseMotion.EaseOutExpo),
        label = "dialogAlpha",
    )
    val dialogScale by animateFloatAsState(
        targetValue = if (entered) 1f else 0.94f,
        animationSpec = QBrowseMotion.CardSpring,
        label = "dialogScale",
    )

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Color.Black.copy(alpha = 0.45f * dialogAlpha))
            .clickable(
                interactionSource = remember { MutableInteractionSource() },
                indication = null,
                onClick = onDismiss,
            )
            .qStatusBarsPadding()
            .navigationBarsPadding()
            .imePadding()
            .padding(horizontal = 20.dp, vertical = 20.dp),
        contentAlignment = Alignment.Center,
    ) {
        val dialogShape = RoundedCornerShape(26.dp)
        val canHazeBlur = LocalBackdropBlurAvailable.current
        val hasLiveWebSource = LocalLiveGlGlassActive.current || LocalWebBackdropState.current.value != null
        val dialogUseLiveWebBackdrop = hazeState == null && qColors.isLiquidGlass && !canHazeBlur && hasLiveWebSource

        val renderCard: @Composable () -> Unit = {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .widthIn(max = 420.dp)
                    .graphicsLayer {
                        alpha = dialogAlpha
                        scaleX = dialogScale
                        scaleY = dialogScale
                    }
                    .clip(dialogShape),
            ) {
                if (dialogUseLiveWebBackdrop) {
                    LiveWebBackdropLayer(
                        shape = dialogShape,
                        blurRadiusDp = qColors.glassBlurDp.coerceIn(6f, 36f),
                        borderColor = null,
                        priority = 2,
                        modifier = Modifier.matchParentSize(),
                    )
                } else {
                    Box(
                        modifier = Modifier
                            .matchParentSize()
                            .liquidGlassSurface(
                                shape = dialogShape,
                                backgroundColor = qColors.surfaceElevated,
                                borderColor = null,
                                blurRadius = qColors.glassBlurDp.dp,
                                elevation = 0.dp,
                            ),
                    )
                }

                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clickable(
                            interactionSource = remember { MutableInteractionSource() },
                            indication = null,
                            onClick = {},
                        )
                        .padding(20.dp),
                ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Text(
                        text = title,
                        color = qColors.textPrimary,
                        fontSize = 17.sp,
                        fontWeight = FontWeight.Bold,
                        modifier = Modifier.weight(1f),
                    )
                    Box(
                        modifier = Modifier
                            .size(30.dp)
                            .glassCard(
                                shape = CircleShape,
                                backgroundColor = qColors.surfaceCard,
                                borderColor = qColors.uniformBorder,
                            )
                            .bounceClick { onDismiss() },
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Close,
                            contentDescription = "Close",
                            tint = qColors.textSecondary,
                            modifier = Modifier.size(16.dp),
                        )
                    }
                }

                Spacer(Modifier.height(14.dp))

                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .weight(1f, fill = false)
                        .verticalScroll(rememberScrollState()),
                ) {
                    content()
                }

                Spacer(Modifier.height(16.dp))

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp, Alignment.End),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Box(
                        modifier = Modifier
                            .glassCard(
                                shape = RoundedCornerShape(999.dp),
                                backgroundColor = qColors.surfaceCard,
                                borderColor = qColors.uniformBorder,
                            )
                            .bounceClick { onDismiss() }
                            .padding(horizontal = 16.dp, vertical = 9.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            text = dismissLabel,
                            color = qColors.textSecondary,
                            fontSize = 13.sp,
                            fontWeight = FontWeight.SemiBold,
                        )
                    }
                    if (showConfirmButton && confirmLabel.isNotBlank()) {
                        Box(
                            modifier = Modifier
                                .alpha(if (confirmEnabled) 1f else 0.45f)
                                .glassCard(
                                    shape = RoundedCornerShape(999.dp),
                                    backgroundColor = qColors.spaceAccent.copy(alpha = 0.20f),
                                    borderColor = qColors.spaceAccent.copy(alpha = 0.52f),
                                )
                                .bounceClick(enabled = confirmEnabled) {
                                    haptics.confirm()
                                    onConfirm()
                                }
                                .padding(horizontal = 18.dp, vertical = 9.dp),
                            contentAlignment = Alignment.Center,
                        ) {
                            Text(
                                text = confirmLabel,
                                color = qColors.spaceAccent,
                                fontSize = 13.sp,
                                fontWeight = FontWeight.Bold,
                            )
                        }
                    }
                }
            }
            }
        }

        if (hazeState != null) {
            CompositionLocalProvider(
                LocalHazeState provides hazeState,
                LocalBackdropBlurAvailable provides true,
            ) {
                renderCard()
            }
        } else {
            renderCard()
        }
    }
}

/**
 * Morphe-inspired grouped Liquid Glass container with clean rounded shell and hairline inner dividers.
 */
@Composable
fun GroupedGlassCard(
    modifier: Modifier = Modifier,
    borderColor: Color? = null,
    content: @Composable ColumnScope.() -> Unit,
) {
    val qColors = LocalQBrowseColors.current
    Column(
        modifier = modifier
            .fillMaxWidth()
            .glassCard(
                shape = RoundedCornerShape(22.dp),
                backgroundColor = qColors.surfaceCard,
                borderColor = borderColor ?: qColors.uniformBorder,
            )
            .padding(vertical = 4.dp),
        content = content,
    )
}

@Composable
fun GroupedGlassDivider() {
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 14.dp)
            .height(0.5.dp)
            .background(Color.White.copy(alpha = 0.08f)),
    )
}
