package com.qbrowse.android.ui.components

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.ProgressBarRangeInfo
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.progressBarRangeInfo
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.setProgress
import androidx.compose.ui.semantics.toggleableState
import androidx.compose.ui.state.ToggleableState
import androidx.compose.ui.unit.dp
import com.qbrowse.android.theme.LocalQBrowseColors
import com.qbrowse.android.ui.rememberQBrowseHaptics

/**
 * Custom Desktop QBrowse-parity pill toggle switch (replaces chunky Android Material Switch).
 */
@Composable
fun QBrowseSwitch(
    checked: Boolean,
    onCheckedChange: (Boolean) -> Unit,
    modifier: Modifier = Modifier,
    accentColor: Color = LocalQBrowseColors.current.spaceAccent,
) {
    val haptics = rememberQBrowseHaptics()
    val trackColor by animateColorAsState(
        targetValue = if (checked) accentColor.copy(alpha = 0.88f) else Color.White.copy(alpha = 0.12f),
        animationSpec = tween(160),
        label = "qSwitchTrack",
    )
    val borderColor by animateColorAsState(
        targetValue = if (checked) accentColor else Color.White.copy(alpha = 0.14f),
        animationSpec = tween(160),
        label = "qSwitchBorder",
    )
    val thumbColor by animateColorAsState(
        targetValue = if (checked) Color(0xFF0A0C12) else Color.White.copy(alpha = 0.85f),
        animationSpec = tween(160),
        label = "qSwitchThumb",
    )
    val thumbOffset by animateDpAsState(
        targetValue = if (checked) 19.dp else 3.dp,
        animationSpec = spring(dampingRatio = 0.75f, stiffness = 650f),
        label = "qSwitchOffset",
    )

    Box(
        modifier = modifier
            .size(width = 38.dp, height = 22.dp)
            .clip(RoundedCornerShape(999.dp))
            .background(trackColor)
            .border(1.dp, borderColor, RoundedCornerShape(999.dp))
            .clickable(
                interactionSource = remember { MutableInteractionSource() },
                indication = null,
                onClick = {
                    haptics.segmentSwitch()
                    onCheckedChange(!checked)
                },
            )
            .semantics {
                role = Role.Switch
                toggleableState = ToggleableState(checked)
            },
        contentAlignment = Alignment.CenterStart,
    ) {
        Box(
            modifier = Modifier
                .offset(x = thumbOffset)
                .size(16.dp)
                .clip(CircleShape)
                .background(thumbColor),
        )
    }
}

/**
 * Sleek Desktop QBrowse-parity slim horizontal slider (replaces bulky Material 3 Slider).
 */
@Composable
fun QBrowseSlider(
    value: Float,
    onValueChange: (Float) -> Unit,
    valueRange: ClosedFloatingPointRange<Float>,
    modifier: Modifier = Modifier,
    accentColor: Color = LocalQBrowseColors.current.spaceAccent,
) {
    val span = (valueRange.endInclusive - valueRange.start).takeIf { it > 0f } ?: 1f
    val fraction = ((value - valueRange.start) / span).coerceIn(0f, 1f)
    val latestOnChange by rememberUpdatedState(onValueChange)
    val haptics = rememberQBrowseHaptics()
    var lastStepBucket by remember { mutableIntStateOf((fraction * 24f).toInt()) }

    BoxWithConstraints(
        modifier = modifier
            .fillMaxWidth()
            .height(28.dp),
        contentAlignment = Alignment.CenterStart,
    ) {
        val density = LocalDensity.current
        val thumbSize = 15.dp
        val maxWidthPx = with(density) { maxWidth.toPx() }.coerceAtLeast(1f)
        val thumbPx = with(density) { thumbSize.toPx() }
        val usableWidth = (maxWidth - thumbSize).coerceAtLeast(0.dp)

        fun updateFromPx(x: Float, isDragStartOrTap: Boolean = false) {
            val f = (x / maxWidthPx).coerceIn(0f, 1f)
            val bucket = (f * 24f).toInt()
            if (isDragStartOrTap) {
                haptics.tap()
                lastStepBucket = bucket
            } else if (bucket != lastStepBucket) {
                lastStepBucket = bucket
                if (f <= 0.001f || f >= 0.999f) haptics.edgeBump() else haptics.lightTick()
            }
            latestOnChange(valueRange.start + f * span)
        }

        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(28.dp)
                .semantics {
                    progressBarRangeInfo = ProgressBarRangeInfo(value.coerceIn(valueRange), valueRange)
                    setProgress { target ->
                        latestOnChange(target.coerceIn(valueRange))
                        true
                    }
                }
                .pointerInput(valueRange) {
                    detectTapGestures { offset -> updateFromPx(offset.x, isDragStartOrTap = true) }
                }
                .pointerInput(valueRange) {
                    detectHorizontalDragGestures(
                        onDragStart = { offset -> updateFromPx(offset.x, isDragStartOrTap = true) },
                    ) { change, _ ->
                        change.consume()
                        updateFromPx(change.position.x)
                    }
                },
            contentAlignment = Alignment.CenterStart,
        ) {
            // Inactive track
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(4.dp)
                    .clip(RoundedCornerShape(999.dp))
                    .background(Color.White.copy(alpha = 0.14f)),
            )
            // Active track
            Box(
                modifier = Modifier
                    .fillMaxWidth(fraction.coerceAtLeast(0.01f))
                    .height(4.dp)
                    .clip(RoundedCornerShape(999.dp))
                    .background(accentColor),
            )
            // Circular thumb
            Box(
                modifier = Modifier
                    .offset(x = usableWidth * fraction)
                    .size(thumbSize)
                    .clip(CircleShape)
                    .background(accentColor)
                    .border(2.dp, Color(0xFF0A0C12), CircleShape),
            )
        }
    }
}
