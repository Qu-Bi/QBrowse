package com.qbrowse.android.ui.components

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.qbrowse.android.theme.LocalQBrowseColors
import com.qbrowse.android.ui.rememberQBrowseHaptics

data class SlidingPillItem<T>(
    val value: T,
    val label: String,
    val icon: ImageVector? = null,
)

private val DesktopPillEasing = CubicBezierEasing(0.22f, 1f, 0.36f, 1f)

/**
 * Direct Compose port of Desktop QBrowse's SlidingPillSwitcher.jsx & Sidebar.jsx Space Switcher:
 * Dark frosted pill track + translucent accent gliding capsule with top inner specular sheen.
 */
@Composable
fun <T> SlidingPillSwitcher(
    items: List<Pair<T, String>>,
    selected: T,
    onSelect: (T) -> Unit,
    modifier: Modifier = Modifier,
    heightDp: Int = 38,
    showIndicator: Boolean = true,
    fontSizeSp: Float = 12f,
    compact: Boolean = false,
) {
    SlidingPillSwitcherWithIcons(
        items = items.map { SlidingPillItem(it.first, it.second) },
        selected = selected,
        onSelect = onSelect,
        modifier = modifier,
        heightDp = heightDp,
        showIndicator = showIndicator,
        fontSizeSp = fontSizeSp,
        compact = compact,
    )
}

@Composable
fun <T> SlidingPillSwitcherWithIcons(
    items: List<SlidingPillItem<T>>,
    selected: T,
    onSelect: (T) -> Unit,
    modifier: Modifier = Modifier,
    heightDp: Int = 38,
    showIndicator: Boolean = true,
    fontSizeSp: Float = 12f,
    compact: Boolean = false,
) {
    val qColors = LocalQBrowseColors.current
    val haptics = rememberQBrowseHaptics()
    val count = items.size.coerceAtLeast(1)
    val selectedIndex = items.indexOfFirst { it.value == selected }.coerceAtLeast(0)
    val indicatorAlpha by animateFloatAsState(
        targetValue = if (showIndicator) 1f else 0f,
        animationSpec = tween(durationMillis = 150, easing = DesktopPillEasing),
        label = "slidingPillAlpha",
    )
    val indicatorScale by animateFloatAsState(
        targetValue = if (showIndicator) 1f else 0.94f,
        animationSpec = tween(durationMillis = 160, easing = DesktopPillEasing),
        label = "slidingPillScale",
    )

    BoxWithConstraints(
        modifier = modifier
            .clip(RoundedCornerShape(999.dp))
            .background(Color.Black.copy(alpha = 0.30f))
            .border(1.dp, Color.White.copy(alpha = 0.08f), RoundedCornerShape(999.dp))
            .padding(3.dp)
            .height(heightDp.dp),
    ) {
        val segmentWidth = maxWidth / count
        val indicatorOffset by animateDpAsState(
            targetValue = segmentWidth * selectedIndex,
            animationSpec = tween(durationMillis = 185, easing = DesktopPillEasing),
            label = "slidingPillOffset",
        )

        Box(
            modifier = Modifier
                .offset(x = indicatorOffset)
                .width(segmentWidth)
                .fillMaxHeight()
                .graphicsLayer {
                    scaleX = indicatorScale
                    scaleY = indicatorScale
                }
                .alpha(indicatorAlpha)
                .clip(RoundedCornerShape(999.dp))
                .background(qColors.spaceAccent.copy(alpha = 0.16f))
                .background(
                    Brush.verticalGradient(
                        0f to Color.White.copy(alpha = 0.16f),
                        0.45f to Color.Transparent,
                    ),
                )
                .border(1.dp, qColors.spaceAccent.copy(alpha = 0.45f), RoundedCornerShape(999.dp)),
        )

        Row(modifier = Modifier.fillMaxWidth().fillMaxHeight()) {
            items.forEach { item ->
                val isSelected = showIndicator && item.value == selected
                val textColor by animateColorAsState(
                    targetValue = if (isSelected) qColors.spaceAccent else qColors.textSecondary,
                    animationSpec = tween(durationMillis = 140, easing = DesktopPillEasing),
                    label = "pillTextColor",
                )
                Row(
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxHeight()
                        .clip(RoundedCornerShape(999.dp))
                        .clickable(
                            interactionSource = remember { MutableInteractionSource() },
                            indication = null,
                            onClick = {
                                if (item.value != selected) haptics.segmentSwitch()
                                onSelect(item.value)
                            },
                        )
                        .semantics {
                            role = Role.Tab
                            this.selected = isSelected
                        }
                        .padding(horizontal = if (compact) 2.dp else 6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.Center,
                ) {
                    if (item.icon != null) {
                        Icon(
                            imageVector = item.icon,
                            contentDescription = null,
                            tint = textColor,
                            modifier = Modifier.size(if (compact) 13.dp else 14.dp),
                        )
                        Spacer(Modifier.width(if (compact) 3.dp else 5.dp))
                    }
                    Text(
                        text = item.label,
                        color = textColor,
                        fontSize = fontSizeSp.sp,
                        fontWeight = if (isSelected) FontWeight.Bold else FontWeight.SemiBold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
        }
    }
}
