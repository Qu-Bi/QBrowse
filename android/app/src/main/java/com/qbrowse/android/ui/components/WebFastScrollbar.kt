package com.qbrowse.android.ui.components

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.detectVerticalDragGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.qbrowse.android.theme.LocalQBrowseColors
import com.qbrowse.android.theme.glassCard
import com.qbrowse.android.ui.rememberQBrowseHaptics
import kotlinx.coroutines.delay
import kotlin.math.roundToInt

internal fun isFastScrollbarEligible(scrollHeight: Int, viewportHeight: Int): Boolean =
    viewportHeight > 0 && scrollHeight > (viewportHeight * 1.35f).toInt()

internal fun computeScrollFraction(scrollY: Int, scrollHeight: Int, viewportHeight: Int): Float {
    val maxScroll = (scrollHeight - viewportHeight).coerceAtLeast(1)
    return (scrollY.toFloat() / maxScroll.toFloat()).coerceIn(0f, 1f)
}

/**
 * Right-edge draggable Liquid Glass fast scrollbar for websites:
 * - Auto-appears while scrolling, fades out after 1.2s of idle.
 * - Expands into a glowing accent thumb + floating `%` glass chip when grabbed.
 * - Haptic click on grab, subtle ticks every ~3%, thud at top/bottom.
 */
@Composable
fun WebFastScrollbar(
    visible: Boolean,
    scrollY: Int,
    scrollHeight: Int,
    viewportHeight: Int,
    topInsetDp: Dp,
    bottomInsetDp: Dp,
    onScrollToFraction: (Float) -> Unit,
    modifier: Modifier = Modifier,
) {
    val qColors = LocalQBrowseColors.current
    val haptics = rememberQBrowseHaptics()
    val eligible = visible && isFastScrollbarEligible(scrollHeight, viewportHeight)
    val latestOnScroll by rememberUpdatedState(onScrollToFraction)

    var isDragging by remember { mutableStateOf(false) }
    var dragFraction by remember { mutableFloatStateOf(0f) }
    var isRecentlyScrolled by remember { mutableStateOf(false) }
    var lastHapticBucket by remember { mutableIntStateOf(-1) }

    val pageFraction = computeScrollFraction(scrollY, scrollHeight, viewportHeight)
    val activeFraction = if (isDragging) dragFraction else pageFraction

    LaunchedEffect(scrollY, eligible) {
        if (!eligible) {
            isRecentlyScrolled = false
            return@LaunchedEffect
        }
        isRecentlyScrolled = true
        delay(1_200L)
        if (!isDragging) {
            isRecentlyScrolled = false
        }
    }

    val barAlpha by animateFloatAsState(
        targetValue = if (eligible && (isDragging || isRecentlyScrolled)) 1f else 0f,
        animationSpec = tween(durationMillis = if (isDragging || isRecentlyScrolled) 120 else 280),
        label = "fastScrollbarAlpha",
    )
    val thumbWidth by animateDpAsState(
        targetValue = if (isDragging) 9.dp else 4.dp,
        animationSpec = spring(dampingRatio = 0.72f, stiffness = 560f),
        label = "fastScrollbarWidth",
    )

    if (!eligible || (barAlpha <= 0.01f && !isDragging && !isRecentlyScrolled)) return

    BoxWithConstraints(
        modifier = modifier
            .fillMaxHeight()
            .padding(top = topInsetDp + 8.dp, bottom = bottomInsetDp + 10.dp, end = 2.dp)
            .width(28.dp)
            .alpha(barAlpha),
        contentAlignment = Alignment.TopEnd,
    ) {
        val density = LocalDensity.current
        val trackHeightPx = with(density) { maxHeight.toPx() }.coerceAtLeast(1f)
        val thumbHeightFraction = (viewportHeight.toFloat() / scrollHeight.toFloat()).coerceIn(0.08f, 0.34f)
        val thumbHeightDp = (maxHeight * thumbHeightFraction).coerceIn(44.dp, 120.dp)
        val thumbHeightPx = with(density) { thumbHeightDp.toPx() }
        val maxOffsetPx = (trackHeightPx - thumbHeightPx).coerceAtLeast(1f)
        val thumbOffsetPx = (activeFraction * maxOffsetPx).roundToInt()

        fun applyDragY(yPx: Float, isStart: Boolean) {
            val f = ((yPx - thumbHeightPx * 0.5f) / maxOffsetPx).coerceIn(0f, 1f)
            dragFraction = f
            val bucket = (f * 33f).toInt()
            if (isStart) {
                haptics.pillSnap()
                lastHapticBucket = bucket
            } else if (bucket != lastHapticBucket) {
                lastHapticBucket = bucket
                if (f <= 0.002f || f >= 0.998f) haptics.edgeBump() else haptics.lightTick()
            }
            latestOnScroll(f)
        }

        Box(
            modifier = Modifier
                .fillMaxHeight()
                .width(28.dp)
                .pointerInput(trackHeightPx, thumbHeightPx) {
                    detectTapGestures { offset ->
                        isRecentlyScrolled = true
                        applyDragY(offset.y, isStart = true)
                    }
                }
                .pointerInput(trackHeightPx, thumbHeightPx) {
                    detectVerticalDragGestures(
                        onDragStart = { offset ->
                            isDragging = true
                            isRecentlyScrolled = true
                            applyDragY(offset.y, isStart = true)
                        },
                        onDragEnd = {
                            isDragging = false
                            haptics.tap()
                        },
                        onDragCancel = {
                            isDragging = false
                        },
                        onVerticalDrag = { change, _ ->
                            change.consume()
                            applyDragY(change.position.y, isStart = false)
                        },
                    )
                },
            contentAlignment = Alignment.TopEnd,
        ) {
            // Track indicator while dragging
            if (isDragging) {
                Box(
                    modifier = Modifier
                        .align(Alignment.CenterEnd)
                        .padding(end = 3.5.dp)
                        .width(2.dp)
                        .fillMaxHeight()
                        .clip(RoundedCornerShape(999.dp))
                        .background(Color.White.copy(alpha = 0.14f)),
                )
            }

            // Draggable Liquid Glass thumb + floating percentage chip
            Row(
                modifier = Modifier
                    .offset { IntOffset(0, thumbOffsetPx) },
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                AnimatedVisibility(
                    visible = isDragging,
                    enter = fadeIn(tween(90)),
                    exit = fadeOut(tween(140)),
                ) {
                    Box(
                        modifier = Modifier
                            .glassCard(
                                shape = RoundedCornerShape(999.dp),
                                backgroundColor = qColors.surfaceElevated.copy(alpha = 0.90f),
                                borderColor = qColors.spaceAccent.copy(alpha = 0.45f),
                            )
                            .padding(horizontal = 8.dp, vertical = 3.dp),
                    ) {
                        Text(
                            text = "${(activeFraction * 100f).roundToInt()}%",
                            color = qColors.textPrimary,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Bold,
                        )
                    }
                }

                Box(
                    modifier = Modifier
                        .width(thumbWidth)
                        .height(thumbHeightDp)
                        .then(
                            if (isDragging) {
                                Modifier.shadow(6.dp, RoundedCornerShape(999.dp), spotColor = qColors.spaceAccent)
                            } else {
                                Modifier
                            },
                        )
                        .clip(RoundedCornerShape(999.dp))
                        .background(
                            if (isDragging) qColors.spaceAccent.copy(alpha = 0.95f)
                            else Color.White.copy(alpha = 0.42f),
                        )
                        .border(
                            width = if (isDragging) 1.dp else 0.5.dp,
                            color = if (isDragging) Color.White.copy(alpha = 0.55f) else Color.White.copy(alpha = 0.20f),
                            shape = RoundedCornerShape(999.dp),
                        ),
                )
            }
        }
    }
}
