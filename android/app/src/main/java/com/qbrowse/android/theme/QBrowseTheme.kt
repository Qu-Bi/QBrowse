package com.qbrowse.android.theme

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.composed
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import com.qbrowse.android.model.SpaceType
import com.qbrowse.android.model.SurfaceMode
import com.qbrowse.android.ui.rememberQBrowseHaptics
import dev.chrisbanes.haze.HazeState
import dev.chrisbanes.haze.HazeStyle
import dev.chrisbanes.haze.HazeTint
import dev.chrisbanes.haze.hazeEffect

@Immutable
data class QBrowseColors(
    val spaceAccent: Color,
    val pillBackground: Color,
    val surfaceElevated: Color,
    val surfaceCard: Color,
    val wallpaperCard: Color,
    val uniformBorder: Color,
    val textPrimary: Color,
    val textSecondary: Color,
    val shieldGreen: Color,
    val torPurple: Color,
    val dangerRed: Color,
    val isAmoled: Boolean,
    val isLiquidGlass: Boolean,
    val glassBlurDp: Float = 22f,
    val glassTintOpacity: Float = 0.46f,
)

val LocalQBrowseColors = staticCompositionLocalOf {
    QBrowseColors(
        spaceAccent = Color(0xFFD4BC94),
        pillBackground = Color(0x750F1014),
        surfaceElevated = Color(0x800E0F13),
        surfaceCard = Color(0x0AFFFFFF),
        wallpaperCard = Color(0x6B0F1014),
        uniformBorder = Color(0x1AFFFFFF),
        textPrimary = Color(0xFFF5F6FA),
        textSecondary = Color(0xFFA0A8B8),
        shieldGreen = Color(0xFF34D399),
        torPurple = Color(0xFFC084FC),
        dangerRed = Color(0xFFF87171),
        isAmoled = false,
        isLiquidGlass = true,
        glassBlurDp = 22f,
        glassTintOpacity = 0.46f,
    )
}

val LocalHazeState = staticCompositionLocalOf<HazeState?> { null }
val LocalBackdropBlurAvailable = staticCompositionLocalOf { true }
val LocalWebViewBlurred = staticCompositionLocalOf { false }
val LocalHideStatusBar = staticCompositionLocalOf { false }
val LocalWebScrollYState = staticCompositionLocalOf<androidx.compose.runtime.IntState> {
    androidx.compose.runtime.mutableIntStateOf(0)
}
val LocalWebBackdropState = staticCompositionLocalOf<androidx.compose.runtime.State<com.qbrowse.android.model.BackdropSnapshot?>> {
    androidx.compose.runtime.mutableStateOf(null)
}
val LocalLiveGlassRegistry = staticCompositionLocalOf<com.qbrowse.android.ui.components.LiveGlassRegistry?> { null }
val LocalLiveGlGlassActive = staticCompositionLocalOf { false }

object QBrowseMotion {
    val EaseOutExpo = CubicBezierEasing(0.22f, 1f, 0.36f, 1f)
    val SheetEnterSpring = spring<IntOffset>(dampingRatio = 0.88f, stiffness = 430f)
    val PillMorphSpring = spring<Dp>(dampingRatio = Spring.DampingRatioNoBouncy, stiffness = 480f)
    val PillSizeSpring = spring<IntSize>(dampingRatio = Spring.DampingRatioNoBouncy, stiffness = 460f)
    val CardSpring = spring<Float>(dampingRatio = 0.86f, stiffness = 440f)
    const val FastMs = 190
    const val StandardMs = 240
    const val SlowMs = 300
}

fun Modifier.qStatusBarsPadding(extraTopDp: Dp = 10.dp): Modifier = composed {
    if (LocalHideStatusBar.current) {
        this.padding(top = extraTopDp)
    } else {
        this.statusBarsPadding()
    }
}

fun parseAccentHex(hex: String, fallback: Color = Color(0xFFD4BC94)): Color {
    val clean = hex.trim().removePrefix("#")
    return runCatching {
        when (clean.length) {
            3 -> {
                val r = "${clean[0]}${clean[0]}".toInt(16)
                val g = "${clean[1]}${clean[1]}".toInt(16)
                val b = "${clean[2]}${clean[2]}".toInt(16)
                Color(r, g, b)
            }
            6 -> Color((0xFF000000L or clean.toLong(16)))
            8 -> Color(clean.toLong(16))
            else -> fallback
        }
    }.getOrDefault(fallback)
}

fun accentForSpace(
    space: SpaceType,
    torEnabledInGhost: Boolean,
    userAccentHex: String = "#D4BC94",
    spaceCustomizations: Map<SpaceType, com.qbrowse.android.model.SpaceCustomization> = emptyMap(),
): Color {
    val customHex = spaceCustomizations[space]?.accentHex?.trim().orEmpty()
    if (customHex.isNotBlank()) {
        return parseAccentHex(customHex, fallback = when (space) {
            SpaceType.GHOST -> if (torEnabledInGhost) Color(0xFFC084FC) else Color(0xFFA855F7)
            else -> parseAccentHex(userAccentHex)
        })
    }
    return when (space) {
        SpaceType.PERSONAL, SpaceType.WORK -> parseAccentHex(userAccentHex)
        SpaceType.GHOST -> if (torEnabledInGhost) Color(0xFFC084FC) else Color(0xFFA855F7)
    }
}

@Composable
fun QBrowseTheme(
    space: SpaceType = SpaceType.PERSONAL,
    torEnabledInGhost: Boolean = false,
    surfaceMode: SurfaceMode = SurfaceMode.LIQUID_GLASS,
    userAccentHex: String = "#D4BC94",
    glassBlurDp: Float = 22f,
    glassTintOpacity: Float = 0.46f,
    spaceCustomizations: Map<SpaceType, com.qbrowse.android.model.SpaceCustomization> = emptyMap(),
    activeCustomSpace: com.qbrowse.android.model.CustomSpace? = null,
    content: @Composable () -> Unit,
) {
    val safeBlur = glassBlurDp.coerceIn(8f, 36f)
    val safeTint = glassTintOpacity.coerceIn(0.22f, 0.85f)
    val customHex = if (space != SpaceType.GHOST) activeCustomSpace?.accentHex?.trim().orEmpty() else ""
    val targetAccent = if (customHex.isNotBlank()) {
        parseAccentHex(customHex, fallback = parseAccentHex(userAccentHex))
    } else {
        accentForSpace(space, torEnabledInGhost, userAccentHex, spaceCustomizations)
    }
    val accent by animateColorAsState(
        targetValue = targetAccent,
        animationSpec = tween(durationMillis = 260, easing = CubicBezierEasing(0.22f, 1f, 0.36f, 1f)),
        label = "spaceAccent",
    )
    val qColors = when (surfaceMode) {
        SurfaceMode.LIQUID_GLASS -> QBrowseColors(
            spaceAccent = accent,
            pillBackground = Color(0xFF0F1014).copy(alpha = safeTint),
            surfaceElevated = Color(0xFF0E0F13).copy(alpha = (safeTint + 0.04f).coerceIn(0.26f, 0.88f)),
            surfaceCard = Color(0x08FFFFFF),
            wallpaperCard = Color(0xFF0F1014).copy(alpha = (safeTint - 0.04f).coerceIn(0.20f, 0.82f)),
            uniformBorder = Color(0x13FFFFFF),
            textPrimary = Color(0xFFF6F7FB),
            textSecondary = Color(0xFFA2AAB9),
            shieldGreen = Color(0xFF34D399),
            torPurple = Color(0xFFC084FC),
            dangerRed = Color(0xFFF87171),
            isAmoled = false,
            isLiquidGlass = true,
            glassBlurDp = safeBlur,
            glassTintOpacity = safeTint,
        )
        SurfaceMode.ECO -> QBrowseColors(
            spaceAccent = accent,
            pillBackground = Color(0xFF0C0D14),
            surfaceElevated = Color(0xFF0C0D14),
            surfaceCard = Color(0xFF151722),
            wallpaperCard = Color(0xD90C0D14),
            uniformBorder = Color(0x1FFFFFFF),
            textPrimary = Color(0xFFF3F4F6),
            textSecondary = Color(0xFF9CA3AF),
            shieldGreen = Color(0xFF34D399),
            torPurple = Color(0xFFC084FC),
            dangerRed = Color(0xFFF87171),
            isAmoled = false,
            isLiquidGlass = false,
        )
        SurfaceMode.AMOLED -> QBrowseColors(
            spaceAccent = accent,
            pillBackground = Color(0xFF050608),
            surfaceElevated = Color(0xFF050608),
            surfaceCard = Color(0xFF0D0F14),
            wallpaperCard = Color(0xCC050608),
            uniformBorder = Color(0x1CFFFFFF),
            textPrimary = Color(0xFFFFFFFF),
            textSecondary = Color(0xFF8E95A5),
            shieldGreen = Color(0xFF34D399),
            torPurple = Color(0xFFC084FC),
            dangerRed = Color(0xFFF87171),
            isAmoled = true,
            isLiquidGlass = false,
        )
    }

    val colorScheme = darkColorScheme(
        primary = accent,
        secondary = qColors.shieldGreen,
        background = if (qColors.isAmoled) Color.Black else Color(0xFF080B10),
        surface = qColors.surfaceElevated,
        onPrimary = Color(0xFF0B0D12),
        onBackground = qColors.textPrimary,
        onSurface = qColors.textPrimary,
    )

    CompositionLocalProvider(LocalQBrowseColors provides qColors) {
        MaterialTheme(
            colorScheme = colorScheme,
            content = content,
        )
    }
}

/**
 * Zero-artifact Desktop-parity Liquid Glass surface:
 * - Crisp multi-stop translucent dark glass without Haze/RenderEffect posterization
 * - Top-edge specular sheen + subtle depth gradient
 * - Specular vertical rim border (bright top edge fading cleanly) or explicit `borderColor`
 */
private val GlassSpecularOverlayBrush = Brush.verticalGradient(
    listOf(
        Color.White.copy(alpha = 0.07f),
        Color.Transparent,
    ),
)

private val GlassSpecularBorderBrush = Brush.verticalGradient(
    listOf(
        Color.White.copy(alpha = 0.24f),
        Color.White.copy(alpha = 0.08f),
        Color.White.copy(alpha = 0.04f),
    ),
)

fun Modifier.liquidGlassSurface(
    shape: Shape = RoundedCornerShape(24.dp),
    backgroundColor: Color? = null,
    borderColor: Color? = null,
    borderWidth: Dp = 1.dp,
    blurRadius: Dp = 24.dp,
    elevation: Dp = 0.dp,
    useBackdropBlur: Boolean = true,
): Modifier = composed {
    val qColors = LocalQBrowseColors.current
    val hazeState = LocalHazeState.current
    val canBlur = LocalBackdropBlurAvailable.current
    val webBlurred = LocalWebViewBlurred.current
    val bg = backgroundColor ?: qColors.pillBackground

    val base = if (elevation > 0.dp) {
        this.shadow(elevation = elevation, shape = shape, clip = false)
    } else {
        this
    }

    val clipped = base.clip(shape)
    val baseGlass = if (useBackdropBlur && qColors.isLiquidGlass && bg != Color.Transparent) {
        if (canBlur && hazeState != null) {
            val effectiveBlur = qColors.glassBlurDp.coerceIn(6f, 34f).dp
            val cleanBg = bg.copy(alpha = qColors.glassTintOpacity.coerceIn(0.20f, 0.84f))
            val style = remember(cleanBg, effectiveBlur) {
                HazeStyle(
                    backgroundColor = Color(0xFF0A0C12),
                    tints = listOf(HazeTint(cleanBg)),
                    blurRadius = effectiveBlur,
                    noiseFactor = 0f,
                )
            }
            clipped
                .hazeEffect(state = hazeState, style = style)
                .background(GlassSpecularOverlayBrush, shape)
        } else {
            val isShell = bg == qColors.surfaceElevated || bg == qColors.pillBackground || bg == qColors.wallpaperCard
            if (isShell && webBlurred) {
                clipped.background(
                    Color(0xFF101115).copy(alpha = qColors.glassTintOpacity.coerceIn(0.24f, 0.80f)),
                    shape,
                )
            } else if (isShell) {
                clipped.background(
                    Brush.verticalGradient(
                        listOf(Color(0xEB141418), Color(0xF20D0D10)),
                    ),
                    shape,
                )
            } else {
                clipped.background(bg, shape)
            }
        }
    } else {
        clipped.background(bg, shape)
    }

    if (borderColor == null && qColors.isLiquidGlass && useBackdropBlur) {
        baseGlass.border(
            width = borderWidth,
            brush = GlassSpecularBorderBrush,
            shape = shape,
        )
    } else {
        baseGlass.border(width = borderWidth, color = borderColor ?: qColors.uniformBorder, shape = shape)
    }
}

/**
 * Crisp inner glass card for items INSIDE sheets, modals, or TabSwitcherScreen.
 * Lightweight @Composable modifier — avoids composed{} overhead and unused Haze subscriptions.
 */
@Composable
fun Modifier.glassCard(
    shape: Shape = RoundedCornerShape(16.dp),
    backgroundColor: Color? = null,
    borderColor: Color? = null,
    borderWidth: Dp = 1.dp,
): Modifier {
    val qColors = LocalQBrowseColors.current
    val bg = backgroundColor ?: qColors.pillBackground
    val border = borderColor ?: qColors.uniformBorder
    return this
        .clip(shape)
        .background(bg, shape)
        .border(width = borderWidth, color = border, shape = shape)
}

/**
 * Tactile spring bounce press modifier (Desktop active:scale-95 parity).
 */
@OptIn(ExperimentalFoundationApi::class)
fun Modifier.bounceClick(
    enabled: Boolean = true,
    pressedScale: Float = 0.94f,
    onLongClick: (() -> Unit)? = null,
    onClick: () -> Unit,
): Modifier {
    if (!enabled) return this
    return composed {
    val haptics = rememberQBrowseHaptics()
    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()
    val scale by animateFloatAsState(
        targetValue = if (pressed && enabled) pressedScale else 1f,
        animationSpec = spring(
            dampingRatio = 0.78f,
            stiffness = 520f,
        ),
        label = "bounceScale",
    )
    val base = this.graphicsLayer {
        scaleX = scale
        scaleY = scale
    }
    if (onLongClick != null) {
        base.combinedClickable(
            interactionSource = interactionSource,
            indication = null,
            enabled = enabled,
            onClick = {
                haptics.tap()
                onClick()
            },
            onLongClick = {
                haptics.confirm()
                onLongClick()
            },
        )
    } else {
        base.clickable(
            interactionSource = interactionSource,
            indication = null,
            enabled = enabled,
            onClick = {
                haptics.tap()
                onClick()
            },
        )
    }
    }
}
