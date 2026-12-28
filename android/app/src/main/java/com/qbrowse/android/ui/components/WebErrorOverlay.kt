package com.qbrowse.android.ui.components

import android.content.Context
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.waitForUpOrCancellation
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.KeyboardArrowDown
import androidx.compose.material.icons.rounded.KeyboardArrowUp
import androidx.compose.material.icons.rounded.Shield
import androidx.compose.material.icons.rounded.WifiOff
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.graphics.lerp as lerpColor
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.qbrowse.android.model.WallpaperConfig
import com.qbrowse.android.model.WebPageError
import com.qbrowse.android.model.extractHost
import com.qbrowse.android.theme.LocalBackdropBlurAvailable
import com.qbrowse.android.theme.LocalHazeState
import com.qbrowse.android.theme.LocalQBrowseColors
import com.qbrowse.android.theme.bounceClick
import com.qbrowse.android.theme.glassCard
import com.qbrowse.android.theme.liquidGlassSurface
import com.qbrowse.android.theme.qStatusBarsPadding
import com.qbrowse.android.ui.rememberQBrowseHaptics
import dev.chrisbanes.haze.hazeSource
import dev.chrisbanes.haze.rememberHazeState
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.sin
import kotlin.random.Random

@Composable
fun WebErrorOverlay(
    error: WebPageError,
    wallpaper: WallpaperConfig,
    onRetry: () -> Unit,
    onSearchWeb: (String) -> Unit,
    onNavigateHome: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val qColors = LocalQBrowseColors.current
    val errorHaze = rememberHazeState()
    var showDiagnostics by remember { mutableStateOf(false) }
    val host = remember(error.url) { extractHost(error.url).ifBlank { error.url } }
    val accentTint = if (error.isSecurityError) qColors.dangerRed else qColors.spaceAccent

    CompositionLocalProvider(
        LocalHazeState provides errorHaze,
        LocalBackdropBlurAvailable provides true,
    ) {
        Box(modifier = modifier.fillMaxSize()) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .hazeSource(state = errorHaze),
            ) {
                WallpaperBackdrop(
                    wallpaper = wallpaper,
                    extraBlurDp = 4.dp,
                    extraDimAlpha = 0.56f,
                )
            }

            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .qStatusBarsPadding()
                    .navigationBarsPadding()
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = 18.dp, vertical = 20.dp)
                    .padding(bottom = 86.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                // Main Morphe-inspired Liquid Glass Error Card
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .liquidGlassSurface(
                            shape = RoundedCornerShape(28.dp),
                            backgroundColor = qColors.surfaceElevated,
                            borderColor = null,
                            blurRadius = qColors.glassBlurDp.dp,
                            elevation = 0.dp,
                        )
                        .padding(18.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                            modifier = Modifier.weight(1f),
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(38.dp)
                                    .glassCard(
                                        shape = CircleShape,
                                        backgroundColor = accentTint.copy(alpha = 0.16f),
                                        borderColor = accentTint.copy(alpha = 0.40f),
                                    ),
                                contentAlignment = Alignment.Center,
                            ) {
                                Icon(
                                    imageVector = if (error.isSecurityError) Icons.Rounded.Shield else Icons.Rounded.WifiOff,
                                    contentDescription = null,
                                    tint = accentTint,
                                    modifier = Modifier.size(19.dp),
                                )
                            }
                            Column {
                                Text(
                                    text = error.badge,
                                    color = accentTint,
                                    fontSize = 10.sp,
                                    fontWeight = FontWeight.Bold,
                                    fontFamily = FontFamily.Monospace,
                                    letterSpacing = 0.7.sp,
                                )
                                Text(
                                    text = error.title,
                                    color = qColors.textPrimary,
                                    fontSize = 17.sp,
                                    fontWeight = FontWeight.Bold,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }
                        }
                    }

                    Text(
                        text = error.message,
                        color = qColors.textSecondary,
                        fontSize = 12.5.sp,
                        lineHeight = 18.sp,
                    )

                    if (host.isNotBlank()) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .glassCard(
                                    shape = RoundedCornerShape(14.dp),
                                    backgroundColor = qColors.surfaceCard,
                                    borderColor = qColors.uniformBorder,
                                )
                                .padding(horizontal = 12.dp, vertical = 9.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Icon(
                                imageVector = QBrowseIcons.Compass,
                                contentDescription = null,
                                tint = qColors.textSecondary,
                                modifier = Modifier.size(14.dp),
                            )
                            Text(
                                text = error.url,
                                color = qColors.textPrimary.copy(alpha = 0.85f),
                                fontSize = 11.5.sp,
                                fontFamily = FontFamily.Monospace,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                    }

                    // Offline / Network Error Mini-Game: Ghost Hop (120fps Compose Canvas)
                    if (!error.isSecurityError) {
                        GhostHopGameCard()
                    }

                    // Action Pills
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Row(
                            modifier = Modifier
                                .weight(1f)
                                .height(42.dp)
                                .glassCard(
                                    shape = RoundedCornerShape(999.dp),
                                    backgroundColor = accentTint.copy(alpha = 0.20f),
                                    borderColor = accentTint.copy(alpha = 0.50f),
                                )
                                .bounceClick { onRetry() },
                            horizontalArrangement = Arrangement.Center,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Icon(
                                imageVector = QBrowseIcons.RefreshCw,
                                contentDescription = null,
                                tint = accentTint,
                                modifier = Modifier.size(15.dp),
                            )
                            Spacer(Modifier.width(6.dp))
                            Text(
                                text = "Try Again",
                                color = accentTint,
                                fontSize = 13.sp,
                                fontWeight = FontWeight.Bold,
                            )
                        }

                        if (host.isNotBlank()) {
                            Row(
                                modifier = Modifier
                                    .height(42.dp)
                                    .glassCard(
                                        shape = RoundedCornerShape(999.dp),
                                        backgroundColor = qColors.surfaceCard,
                                        borderColor = qColors.uniformBorder,
                                    )
                                    .bounceClick { onSearchWeb(host) }
                                    .padding(horizontal = 14.dp),
                                horizontalArrangement = Arrangement.Center,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Icon(
                                    imageVector = QBrowseIcons.Search,
                                    contentDescription = "Search Web",
                                    tint = qColors.textPrimary,
                                    modifier = Modifier.size(15.dp),
                                )
                                Spacer(Modifier.width(5.dp))
                                Text(
                                    text = "Search",
                                    color = qColors.textPrimary,
                                    fontSize = 12.5.sp,
                                    fontWeight = FontWeight.SemiBold,
                                )
                            }
                        }

                        Row(
                            modifier = Modifier
                                .height(42.dp)
                                .widthIn(min = 46.dp)
                                .glassCard(
                                    shape = RoundedCornerShape(999.dp),
                                    backgroundColor = qColors.surfaceCard,
                                    borderColor = qColors.uniformBorder,
                                )
                                .bounceClick { onNavigateHome() }
                                .padding(horizontal = 14.dp),
                            horizontalArrangement = Arrangement.Center,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Icon(
                                imageVector = QBrowseIcons.Home,
                                contentDescription = "Home",
                                tint = qColors.textPrimary,
                                modifier = Modifier.size(17.dp),
                            )
                        }
                    }

                    // Collapsible Diagnostics Card
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .glassCard(
                                shape = RoundedCornerShape(16.dp),
                                backgroundColor = qColors.surfaceCard,
                                borderColor = qColors.uniformBorder,
                            )
                            .bounceClick { showDiagnostics = !showDiagnostics }
                            .padding(horizontal = 12.dp, vertical = 10.dp),
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Text(
                                text = "Diagnostics & Details",
                                color = qColors.textSecondary,
                                fontSize = 12.sp,
                                fontWeight = FontWeight.SemiBold,
                            )
                            Icon(
                                imageVector = if (showDiagnostics) Icons.Rounded.KeyboardArrowUp else Icons.Rounded.KeyboardArrowDown,
                                contentDescription = null,
                                tint = qColors.textSecondary,
                                modifier = Modifier.size(16.dp),
                            )
                        }
                        AnimatedVisibility(
                            visible = showDiagnostics,
                            enter = expandVertically() + fadeIn(),
                            exit = shrinkVertically() + fadeOut(),
                        ) {
                            Column(
                                modifier = Modifier.padding(top = 8.dp),
                                verticalArrangement = Arrangement.spacedBy(4.dp),
                            ) {
                                Text(
                                    text = "Status: ${error.errorCodeLabel} (${error.code})",
                                    color = accentTint,
                                    fontSize = 11.sp,
                                    fontFamily = FontFamily.Monospace,
                                )
                                Text(
                                    text = "Host: $host",
                                    color = qColors.textSecondary,
                                    fontSize = 11.sp,
                                    fontFamily = FontFamily.Monospace,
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

private data class HopBiome(
    val name: String,
    val skyTop: Color,
    val skyBot: Color,
    val aurora: Color,
    val auroraAlt: Color,
    val mFar: Color,
    val mMid: Color,
    val mNear: Color,
)

private val HOP_BIOMES = listOf(
    HopBiome("Starlight", Color(0xFF090C18), Color(0xFF12162A), Color(0xFF6366F1), Color(0xFF38BDF8), Color(0xFF181D34), Color(0xFF111526), Color(0xFF0C0F1C)),
    HopBiome("Aurora", Color(0xFF06141C), Color(0xFF0D222A), Color(0xFF34D399), Color(0xFF22D3EE), Color(0xFF102E34), Color(0xFF0B2128), Color(0xFF08161C)),
    HopBiome("Nebula", Color(0xFF160A1C), Color(0xFF24102A), Color(0xFFF472B6), Color(0xFFA855F7), Color(0xFF301638), Color(0xFF220F2A), Color(0xFF160A1E)),
    HopBiome("Eclipse", Color(0xFF18100A), Color(0xFF26180E), Color(0xFFFBBF24), Color(0xFFF97316), Color(0xFF342214), Color(0xFF24180E), Color(0xFF18100A)),
)

private data class HopObstacle(
    var x: Float,
    var y: Float,
    var w: Float,
    var h: Float,
    var isDrone: Boolean,
    var phase: Float = 0f,
    var shards: Int = 2,
    var passed: Boolean = false,
)

private data class HopSpark(
    var x: Float,
    var y: Float,
    var phase: Float = 0f,
)

private data class HopShieldOrb(
    var x: Float,
    var y: Float,
    var phase: Float = 0f,
)

private data class HopParticle(
    var x: Float,
    var y: Float,
    var vx: Float,
    var vy: Float,
    var life: Float,
    val maxLife: Float,
    val r: Float,
    val tintKind: Int = 0, // 0=accent, 1=white, 2=emerald
)

private data class HopRing(
    val x: Float,
    val y: Float,
    val r: Float,
    val maxR: Float,
    var life: Float,
    val maxLife: Float,
)

private data class HopPopup(
    var x: Float,
    var y: Float,
    val text: String,
    var life: Float,
)

private data class HopTrailPt(
    var x: Float,
    var y: Float,
)

private data class HopShootingStar(
    var x: Float,
    var y: Float,
    val vx: Float,
    val vy: Float,
    var life: Float,
    val maxLife: Float,
)

@Composable
fun GhostHopArcadePage(
    onNavigateHome: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val qColors = LocalQBrowseColors.current
    val arcadeHaze = rememberHazeState()
    var hudPhase by remember { mutableStateOf("idle") }
    var hudScore by remember { mutableIntStateOf(0) }
    var hudBest by remember { mutableIntStateOf(0) }
    var hudCombo by remember { mutableIntStateOf(1) }
    var hudShield by remember { mutableStateOf(false) }
    var hudBiome by remember { mutableStateOf("Starlight") }
    var hudNewRecord by remember { mutableStateOf(false) }
    var triggerStartSignal by remember { mutableIntStateOf(0) }

    CompositionLocalProvider(
        LocalHazeState provides arcadeHaze,
        LocalBackdropBlurAvailable provides true,
    ) {
        Box(modifier = modifier.fillMaxSize()) {
            // Full-bleed 1:1 120fps Ghost Hop Arena as hazeSource
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .hazeSource(state = arcadeHaze),
            ) {
                GhostHopArenaCanvas(
                    arcadeMode = true,
                    externalStartSignal = triggerStartSignal,
                    onHudUpdate = { p, s, b, c, sh, bm, rec ->
                        hudPhase = p
                        hudScore = s
                        hudBest = b
                        hudCombo = c
                        hudShield = sh
                        hudBiome = bm
                        hudNewRecord = rec
                    },
                    modifier = Modifier.fillMaxSize(),
                )
            }

            // Floating Liquid Glass Top HUD
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .align(Alignment.TopCenter)
                    .qStatusBarsPadding()
                    .padding(horizontal = 14.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Row(
                    modifier = Modifier
                        .liquidGlassSurface(
                            shape = RoundedCornerShape(999.dp),
                            backgroundColor = qColors.pillBackground,
                            borderColor = qColors.uniformBorder,
                            blurRadius = 20.dp,
                        )
                        .padding(horizontal = 12.dp, vertical = 7.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(7.dp),
                ) {
                    Icon(QBrowseIcons.Ghost, contentDescription = null, tint = qColors.spaceAccent, modifier = Modifier.size(15.dp))
                    Text(
                        text = hudBiome,
                        color = qColors.textPrimary,
                        fontSize = 12.sp,
                        fontWeight = FontWeight.SemiBold,
                    )
                    if (hudShield) {
                        Icon(QBrowseIcons.Shield, contentDescription = "Shield Active", tint = qColors.shieldGreen, modifier = Modifier.size(13.dp))
                    }
                }

                Row(
                    modifier = Modifier
                        .liquidGlassSurface(
                            shape = RoundedCornerShape(999.dp),
                            backgroundColor = qColors.pillBackground,
                            borderColor = qColors.uniformBorder,
                            blurRadius = 20.dp,
                        )
                        .padding(horizontal = 14.dp, vertical = 7.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(9.dp),
                ) {
                    Text(
                        text = hudScore.toString().padStart(4, '0'),
                        color = qColors.textPrimary,
                        fontSize = 13.sp,
                        fontWeight = FontWeight.Bold,
                        fontFamily = FontFamily.Monospace,
                    )
                    if (hudCombo > 1) {
                        Box(
                            modifier = Modifier
                                .clip(RoundedCornerShape(999.dp))
                                .background(qColors.spaceAccent.copy(alpha = 0.22f))
                                .padding(horizontal = 6.dp, vertical = 1.dp),
                        ) {
                            Text(
                                text = "x$hudCombo",
                                color = qColors.spaceAccent,
                                fontSize = 10.sp,
                                fontWeight = FontWeight.Bold,
                                fontFamily = FontFamily.Monospace,
                            )
                        }
                    }
                    Text(
                        text = "BEST ${hudBest.toString().padStart(4, '0')}",
                        color = qColors.textSecondary,
                        fontSize = 11.sp,
                        fontFamily = FontFamily.Monospace,
                    )
                }

                Box(
                    modifier = Modifier
                        .size(36.dp)
                        .liquidGlassSurface(
                            shape = CircleShape,
                            backgroundColor = qColors.pillBackground,
                            borderColor = qColors.uniformBorder,
                            blurRadius = 20.dp,
                        )
                        .bounceClick { onNavigateHome() },
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(QBrowseIcons.Home, contentDescription = "Home", tint = qColors.textPrimary, modifier = Modifier.size(16.dp))
                }
            }

            // Centered Floating Liquid Glass Start / Game Over Overlay
            if (hudPhase != "playing") {
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(horizontal = 28.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Column(
                        modifier = Modifier
                            .widthIn(max = 320.dp)
                            .fillMaxWidth()
                            .liquidGlassSurface(
                                shape = RoundedCornerShape(28.dp),
                                backgroundColor = qColors.surfaceElevated,
                                borderColor = qColors.uniformBorder,
                                blurRadius = qColors.glassBlurDp.dp,
                            )
                            .bounceClick { triggerStartSignal += 1 }
                            .padding(22.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        Box(
                            modifier = Modifier
                                .size(48.dp)
                                .glassCard(
                                    shape = RoundedCornerShape(16.dp),
                                    backgroundColor = qColors.spaceAccent.copy(alpha = 0.16f),
                                    borderColor = qColors.spaceAccent.copy(alpha = 0.42f),
                                ),
                            contentAlignment = Alignment.Center,
                        ) {
                            Icon(QBrowseIcons.Ghost, contentDescription = null, tint = qColors.spaceAccent, modifier = Modifier.size(25.dp))
                        }

                        Text(
                            text = if (hudPhase == "gameover") "Run Complete" else "Ghost Hop",
                            color = qColors.textPrimary,
                            fontSize = 20.sp,
                            fontWeight = FontWeight.Bold,
                        )

                        if (hudPhase == "gameover") {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                Text(
                                    text = "Score $hudScore",
                                    color = qColors.spaceAccent,
                                    fontSize = 15.sp,
                                    fontWeight = FontWeight.Bold,
                                    fontFamily = FontFamily.Monospace,
                                )
                                if (hudNewRecord) {
                                    Text(
                                        text = "NEW BEST",
                                        color = qColors.spaceAccent,
                                        fontSize = 10.sp,
                                        fontWeight = FontWeight.Bold,
                                        modifier = Modifier
                                            .clip(RoundedCornerShape(999.dp))
                                            .background(qColors.spaceAccent.copy(alpha = 0.20f))
                                            .padding(horizontal = 8.dp, vertical = 2.dp),
                                    )
                                }
                            }
                        } else {
                            Text(
                                text = "Double-jump, hold mid-air to glide, and collect golden Q sparks.",
                                color = qColors.textSecondary,
                                fontSize = 12.sp,
                                textAlign = TextAlign.Center,
                            )
                        }

                        Row(
                            modifier = Modifier
                                .glassCard(
                                    shape = RoundedCornerShape(999.dp),
                                    backgroundColor = qColors.spaceAccent.copy(alpha = 0.22f),
                                    borderColor = qColors.spaceAccent.copy(alpha = 0.55f),
                                )
                                .padding(horizontal = 20.dp, vertical = 10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(7.dp),
                        ) {
                            Icon(QBrowseIcons.RefreshCw, contentDescription = null, tint = qColors.spaceAccent, modifier = Modifier.size(14.dp))
                            Text(
                                text = if (hudPhase == "gameover") "Play Again" else "Start Run",
                                color = qColors.spaceAccent,
                                fontSize = 13.sp,
                                fontWeight = FontWeight.Bold,
                            )
                        }

                        Text(
                            text = "Tap to jump • Hold mid-air to glide",
                            color = qColors.textSecondary.copy(alpha = 0.7f),
                            fontSize = 10.5.sp,
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun GhostHopGameCard(canvasHeightDp: Dp = 180.dp) {
    val qColors = LocalQBrowseColors.current
    var hudPhase by remember { mutableStateOf("idle") }
    var hudScore by remember { mutableIntStateOf(0) }
    var hudBest by remember { mutableIntStateOf(0) }
    var hudCombo by remember { mutableIntStateOf(1) }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .glassCard(
                shape = RoundedCornerShape(18.dp),
                backgroundColor = qColors.surfaceCard,
                borderColor = qColors.uniformBorder,
            )
            .clip(RoundedCornerShape(18.dp)),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 12.dp, vertical = 7.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Icon(QBrowseIcons.Ghost, contentDescription = null, tint = qColors.spaceAccent, modifier = Modifier.size(14.dp))
                Text(
                    text = "Ghost Hop",
                    color = qColors.textPrimary,
                    fontSize = 11.5.sp,
                    fontWeight = FontWeight.SemiBold,
                    fontFamily = FontFamily.Monospace,
                )
                if (hudCombo > 1) {
                    Text(
                        text = "x$hudCombo",
                        color = qColors.spaceAccent,
                        fontSize = 10.5.sp,
                        fontWeight = FontWeight.Bold,
                        fontFamily = FontFamily.Monospace,
                    )
                }
            }
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(
                    text = hudScore.toString().padStart(4, '0'),
                    color = qColors.textPrimary,
                    fontSize = 11.5.sp,
                    fontWeight = FontWeight.Bold,
                    fontFamily = FontFamily.Monospace,
                )
                Text(
                    text = "BEST ${hudBest.toString().padStart(4, '0')}",
                    color = qColors.textSecondary,
                    fontSize = 11.sp,
                    fontFamily = FontFamily.Monospace,
                )
            }
        }

        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(canvasHeightDp),
        ) {
            GhostHopArenaCanvas(
                arcadeMode = false,
                onHudUpdate = { p, s, b, c, _, _, _ ->
                    hudPhase = p
                    hudScore = s
                    hudBest = b
                    hudCombo = c
                },
                modifier = Modifier.fillMaxSize(),
            )
            if (hudPhase != "playing") {
                Box(
                    modifier = Modifier.fillMaxSize(),
                    contentAlignment = Alignment.Center,
                ) {
                    Box(
                        modifier = Modifier
                            .glassCard(
                                shape = RoundedCornerShape(999.dp),
                                backgroundColor = qColors.surfaceElevated,
                                borderColor = qColors.spaceAccent.copy(alpha = 0.45f),
                            )
                            .padding(horizontal = 14.dp, vertical = 7.dp),
                    ) {
                        Text(
                            text = if (hudPhase == "gameover") "Score $hudScore • Tap to hop again" else "Tap to hop • Hold to glide",
                            color = qColors.textPrimary,
                            fontSize = 11.5.sp,
                            fontWeight = FontWeight.SemiBold,
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun GhostHopArenaCanvas(
    arcadeMode: Boolean,
    externalStartSignal: Int = 0,
    onHudUpdate: (phase: String, score: Int, best: Int, combo: Int, shield: Boolean, biome: String, newRecord: Boolean) -> Unit,
    modifier: Modifier = Modifier,
) {
    val qColors = LocalQBrowseColors.current
    val context = LocalContext.current
    val haptics = rememberQBrowseHaptics()
    val prefs = remember(context) {
        context.getSharedPreferences("qbrowse_ghost_hop", Context.MODE_PRIVATE)
    }

    var phase by remember { mutableStateOf("idle") }
    var score by remember { mutableIntStateOf(0) }
    var bestScore by remember { mutableIntStateOf(prefs.getInt("best", 0)) }
    var combo by remember { mutableIntStateOf(1) }
    var comboTimer by remember { mutableFloatStateOf(0f) }
    var hasShield by remember { mutableStateOf(false) }
    var invulnTimer by remember { mutableFloatStateOf(0f) }
    var shake by remember { mutableFloatStateOf(0f) }
    var isNewRecord by remember { mutableStateOf(false) }

    var ghostY by remember { mutableFloatStateOf(0f) }
    var ghostVy by remember { mutableFloatStateOf(0f) }
    var jumpsUsed by remember { mutableIntStateOf(0) }
    var isHolding by remember { mutableStateOf(false) }
    var squashX by remember { mutableFloatStateOf(1f) }
    var squashY by remember { mutableFloatStateOf(1f) }
    var elapsed by remember { mutableFloatStateOf(0f) }
    var blinkTimer by remember { mutableFloatStateOf(2.2f) }
    var isBlinking by remember { mutableStateOf(false) }
    var scoreAccum by remember { mutableFloatStateOf(0f) }
    var speed by remember { mutableFloatStateOf(260f) }
    var spawnTimer by remember { mutableFloatStateOf(0.95f) }
    var sparkTimer by remember { mutableFloatStateOf(1.25f) }
    var shieldTimer by remember { mutableFloatStateOf(10f) }
    var shootingTimer by remember { mutableFloatStateOf(4.2f) }
    var hillOffset by remember { mutableFloatStateOf(0f) }
    var worldWState by remember { mutableFloatStateOf(420f) }
    var groundYState by remember { mutableFloatStateOf(208f) }
    var ghostXState by remember { mutableFloatStateOf(80f) }
    var frameTick by remember { mutableLongStateOf(0L) }

    val obstacles = remember { mutableStateListOf<HopObstacle>() }
    val sparks = remember { mutableStateListOf<HopSpark>() }
    val shieldOrbs = remember { mutableStateListOf<HopShieldOrb>() }
    val particles = remember { mutableStateListOf<HopParticle>() }
    val rings = remember { mutableStateListOf<HopRing>() }
    val popups = remember { mutableStateListOf<HopPopup>() }
    val trail = remember { mutableStateListOf<HopTrailPt>() }
    val shootingStars = remember { mutableStateListOf<HopShootingStar>() }

    fun emitHud() {
        val bName = HOP_BIOMES[(score / 250) % HOP_BIOMES.size].name
        onHudUpdate(phase, score, bestScore, combo, hasShield, bName, isNewRecord)
    }

    LaunchedEffect(Unit) { emitHud() }

    fun handleHopPress() {
        if (phase != "playing") {
            haptics.tap()
            phase = "playing"
            score = 0
            scoreAccum = 0f
            combo = 1
            comboTimer = 0f
            hasShield = false
            invulnTimer = 0f
            shake = 0f
            isNewRecord = false
            speed = 260f
            ghostY = 0f
            ghostVy = -490f
            jumpsUsed = 1
            squashX = 0.80f
            squashY = 1.24f
            obstacles.clear()
            sparks.clear()
            shieldOrbs.clear()
            particles.clear()
            rings.clear()
            popups.clear()
            trail.clear()
            rings.add(HopRing(ghostXState, groundYState, 6f, 30f, 0.36f, 0.36f))
            spawnTimer = 0.85f
            sparkTimer = 1.15f
            shieldTimer = 10f + Random.nextFloat() * 6f
            emitHud()
            return
        }
        if (jumpsUsed < 2) {
            haptics.tap()
            val isDouble = jumpsUsed == 1
            ghostVy = if (isDouble) -445f else -495f
            jumpsUsed += 1
            squashX = 0.80f
            squashY = 1.22f
            if (isDouble) {
                rings.add(HopRing(ghostXState, (groundYState - 16f) + ghostY, 6f, 36f, 0.40f, 0.40f))
            }
            repeat(if (isDouble) 10 else 6) {
                val vx = (Random.nextFloat() - 0.5f) * 140f
                val vy = 35f + Random.nextFloat() * 75f
                particles.add(HopParticle(ghostXState, (groundYState - 4f) + ghostY, vx, vy, 0.42f, 0.42f, 2.2f, if (isDouble) 0 else 1))
            }
        }
    }

    LaunchedEffect(externalStartSignal) {
        if (externalStartSignal > 0 && phase != "playing") {
            handleHopPress()
        }
    }

    LaunchedEffect(Unit) {
        var lastNs = 0L
        while (true) {
            withFrameNanos { ns ->
                if (lastNs == 0L) {
                    lastNs = ns
                    return@withFrameNanos
                }
                val dt = ((ns - lastNs) / 1_000_000_000f).coerceIn(0f, 0.04f)
                lastNs = ns
                elapsed += dt

                blinkTimer -= dt
                if (blinkTimer <= 0f) {
                    isBlinking = !isBlinking
                    blinkTimer = if (isBlinking) 0.11f else (2.1f + Random.nextFloat() * 2.4f)
                }
                if (shake > 0f) shake = (shake - dt * 28f).coerceAtLeast(0f)
                if (invulnTimer > 0f) invulnTimer = (invulnTimer - dt).coerceAtLeast(0f)

                shootingTimer -= dt
                if (shootingTimer <= 0f) {
                    shootingStars.add(
                        HopShootingStar(
                            x = worldWState * (0.35f + Random.nextFloat() * 0.65f),
                            y = 18f + Random.nextFloat() * 55f,
                            vx = -260f - Random.nextFloat() * 140f,
                            vy = 95f + Random.nextFloat() * 45f,
                            life = 0.65f,
                            maxLife = 0.65f,
                        ),
                    )
                    shootingTimer = 3.2f + Random.nextFloat() * 4.5f
                }
                for (i in shootingStars.indices.reversed()) {
                    val ss = shootingStars[i]
                    ss.x += ss.vx * dt
                    ss.y += ss.vy * dt
                    ss.life -= dt
                    if (ss.life <= 0f) shootingStars.removeAt(i)
                }

                val groundYWorld = groundYState
                if (phase == "playing") {
                    val baseSpeed = if (arcadeMode && worldWState < 440f) 205f else 245f
                    val maxSpeed = if (arcadeMode && worldWState < 440f) 410f else 500f
                    speed = (baseSpeed + score * 0.18f).coerceAtMost(maxSpeed)
                    hillOffset += speed * dt

                    if (combo > 1) {
                        comboTimer -= dt
                        if (comboTimer <= 0f) {
                            combo = 1
                            emitHud()
                        }
                    }

                    val isGliding = isHolding && ghostVy > 0f && ghostY < -4f
                    val effGravity = if (isGliding) 1380f * 0.34f else 1380f
                    ghostVy += effGravity * dt
                    if (isGliding && ghostVy > 85f) ghostVy = 85f
                    ghostY += ghostVy * dt

                    if (isGliding && Random.nextFloat() < 0.45f) {
                        particles.add(
                            HopParticle(
                                ghostXState - 8f + (Random.nextFloat() - 0.5f) * 8f,
                                groundYWorld - 10f + ghostY,
                                -60f - Random.nextFloat() * 40f,
                                10f + Random.nextFloat() * 25f,
                                0.32f,
                                0.32f,
                                1.7f,
                                0,
                            ),
                        )
                    }

                    if (ghostY >= 0f) {
                        if (jumpsUsed > 0 && ghostVy > 150f) {
                            squashX = 1.20f
                            squashY = 0.82f
                            repeat(4) {
                                particles.add(
                                    HopParticle(
                                        ghostXState + (Random.nextFloat() - 0.5f) * 14f,
                                        groundYWorld - 1f,
                                        (Random.nextFloat() - 0.5f) * 70f,
                                        -15f - Random.nextFloat() * 35f,
                                        0.28f,
                                        0.28f,
                                        1.8f,
                                        1,
                                    ),
                                )
                            }
                        }
                        ghostY = 0f
                        ghostVy = 0f
                        jumpsUsed = 0
                    }

                    squashX += (1f - squashX) * (dt * 14f).coerceAtMost(1f)
                    squashY += (1f - squashY) * (dt * 14f).coerceAtMost(1f)

                    scoreAccum += dt * 18f
                    val nextInt = scoreAccum.toInt()
                    if (nextInt != score) {
                        score = nextInt
                        if (nextInt > bestScore) {
                            bestScore = nextInt
                            isNewRecord = true
                        }
                        emitHud()
                    }

                    spawnTimer -= dt
                    if (spawnTimer <= 0f) {
                        val drone = score > 75 && Random.nextFloat() < 0.35f
                        obstacles.add(
                            if (drone) {
                                HopObstacle(worldWState + 36f, groundYWorld - 52f - (if (Random.nextBoolean()) 24f else 0f), 28f, 20f, true, Random.nextFloat() * 6f)
                            } else {
                                HopObstacle(worldWState + 36f, groundYWorld, 24f + Random.nextFloat() * 14f, 30f + Random.nextFloat() * 20f, false, shards = if (Random.nextFloat() > 0.45f) 3 else 2)
                            },
                        )
                        spawnTimer = (1.42f - score * 0.0008f).coerceAtLeast(0.76f) + Random.nextFloat() * 0.46f
                    }

                    sparkTimer -= dt
                    if (sparkTimer <= 0f) {
                        sparks.add(HopSpark(worldWState + 24f, groundYWorld - 32f - Random.nextFloat() * 68f, Random.nextFloat() * 6f))
                        sparkTimer = 1.45f + Random.nextFloat() * 1.45f
                    }

                    shieldTimer -= dt
                    if (shieldTimer <= 0f && !hasShield) {
                        shieldOrbs.add(HopShieldOrb(worldWState + 24f, groundYWorld - 58f - Random.nextFloat() * 44f, Random.nextFloat() * 6f))
                        shieldTimer = 13f + Random.nextFloat() * 9f
                    }

                    val ghostCx = ghostXState
                    val ghostCy = groundYWorld - 17f + ghostY
                    val gx0 = ghostCx - 10f
                    val gx1 = ghostCx + 10f
                    val gy0 = ghostCy - 12f
                    val gy1 = ghostCy + 12f

                    for (i in obstacles.indices.reversed()) {
                        val ob = obstacles[i]
                        ob.x -= speed * dt
                        if (ob.isDrone) ob.phase += dt * 5f
                        if (ob.x < -60f) {
                            obstacles.removeAt(i)
                            continue
                        }
                        val ox0: Float
                        val ox1: Float
                        val oy0: Float
                        val oy1: Float
                        if (ob.isDrone) {
                            val dy = sin(ob.phase) * 5f
                            ox0 = ob.x - ob.w * 0.42f
                            ox1 = ob.x + ob.w * 0.42f
                            oy0 = ob.y + dy - ob.h * 0.42f
                            oy1 = ob.y + dy + ob.h * 0.42f
                        } else {
                            ox0 = ob.x - ob.w * 0.36f
                            ox1 = ob.x + ob.w * 0.36f
                            oy0 = ob.y - ob.h * 0.88f
                            oy1 = ob.y
                        }

                        if (!ob.passed && ox1 < gx0) {
                            ob.passed = true
                            val vGap = if (ob.isDrone) {
                                kotlin.math.min(kotlin.math.abs(gy0 - oy1), kotlin.math.abs(oy0 - gy1))
                            } else {
                                kotlin.math.abs(oy0 - gy1)
                            }
                            if (vGap < 20f) {
                                scoreAccum += 15f
                                score = scoreAccum.toInt()
                                popups.add(HopPopup(ghostCx + 8f, ghostCy - 22f, "CLOSE +15", 0.75f))
                                emitHud()
                            }
                        }

                        if (invulnTimer <= 0f && gx1 > ox0 && gx0 < ox1 && gy1 > oy0 && gy0 < oy1) {
                            if (hasShield) {
                                hasShield = false
                                invulnTimer = 1.1f
                                shake = 7f
                                haptics.confirm()
                                rings.add(HopRing(ghostCx, ghostCy, 10f, 54f, 0.45f, 0.45f))
                                popups.add(HopPopup(ghostCx, ghostCy - 26f, "SHIELD SAVED!", 0.85f))
                                repeat(14) { pIdx ->
                                    val a = (pIdx / 14f) * (2f * PI.toFloat())
                                    particles.add(HopParticle(ghostCx, ghostCy, cos(a) * 115f, sin(a) * 115f, 0.45f, 0.45f, 2.5f, 2))
                                }
                                obstacles.removeAt(i)
                                emitHud()
                                continue
                            }
                            haptics.reject()
                            phase = "gameover"
                            shake = 10f
                            isHolding = false
                            if (score >= bestScore) {
                                bestScore = score
                                prefs.edit().putInt("best", bestScore).apply()
                            }
                            emitHud()
                            break
                        }
                    }

                    for (i in sparks.indices.reversed()) {
                        val sp = sparks[i]
                        sp.x -= speed * dt
                        sp.phase += dt * 4.5f
                        if (sp.x < -30f) {
                            sparks.removeAt(i)
                            continue
                        }
                        val dx = sp.x - ghostCx
                        val dy = sp.y - ghostCy
                        if (dx * dx + dy * dy < 24f * 24f) {
                            haptics.confirm()
                            val pts = 25 * combo
                            scoreAccum += pts
                            score = scoreAccum.toInt()
                            combo = (combo + 1).coerceAtMost(4)
                            comboTimer = 4.2f
                            if (score > bestScore) {
                                bestScore = score
                                prefs.edit().putInt("best", bestScore).apply()
                                isNewRecord = true
                            }
                            popups.add(HopPopup(sp.x, sp.y, "+$pts", 0.75f))
                            repeat(10) { pIdx ->
                                val a = (pIdx / 10f) * (2f * PI.toFloat())
                                particles.add(HopParticle(sp.x, sp.y, cos(a) * 85f, sin(a) * 85f, 0.42f, 0.42f, 2.2f, 0))
                            }
                            sparks.removeAt(i)
                            emitHud()
                        }
                    }

                    for (i in shieldOrbs.indices.reversed()) {
                        val orb = shieldOrbs[i]
                        orb.x -= speed * dt
                        orb.phase += dt * 4f
                        if (orb.x < -30f) {
                            shieldOrbs.removeAt(i)
                            continue
                        }
                        val dx = orb.x - ghostCx
                        val dy = orb.y - ghostCy
                        if (dx * dx + dy * dy < 26f * 26f) {
                            haptics.confirm()
                            hasShield = true
                            popups.add(HopPopup(orb.x, orb.y, "SHIELD!", 0.85f))
                            shieldOrbs.removeAt(i)
                            emitHud()
                        }
                    }
                } else {
                    hillOffset += 42f * dt
                    squashX += (1f - squashX) * (dt * 10f).coerceAtMost(1f)
                    squashY += (1f - squashY) * (dt * 10f).coerceAtMost(1f)
                }

                val idleBob = if (phase == "idle") sin(elapsed * 4.0f) * 4f else 0f
                val ghostCyNow = groundYWorld - 17f + ghostY + idleBob
                val tSpeed = if (phase == "playing") speed else 70f
                trail.add(0, HopTrailPt(ghostXState - 8f, ghostCyNow + 2f))
                for (i in 1 until trail.size) {
                    trail[i].x -= tSpeed * dt
                }
                while (trail.size > 14) trail.removeAt(trail.lastIndex)

                for (i in particles.indices.reversed()) {
                    val p = particles[i]
                    p.x += p.vx * dt
                    p.y += p.vy * dt
                    p.life -= dt
                    if (p.life <= 0f) particles.removeAt(i)
                }
                for (i in rings.indices.reversed()) {
                    val rg = rings[i]
                    rg.life -= dt
                    if (rg.life <= 0f) rings.removeAt(i)
                }
                for (i in popups.indices.reversed()) {
                    val pop = popups[i]
                    pop.y -= 34f * dt
                    pop.life -= dt
                    if (pop.life <= 0f) popups.removeAt(i)
                }

                frameTick = ns
            }
        }
    }

    val popupPaint = remember(qColors.spaceAccent) {
        android.graphics.Paint().apply {
            isAntiAlias = true
            color = qColors.spaceAccent.toArgb()
            textAlign = android.graphics.Paint.Align.CENTER
            typeface = android.graphics.Typeface.MONOSPACE
            isFakeBoldText = true
        }
    }

    Canvas(
        modifier = modifier
            .pointerInput(Unit) {
                awaitEachGesture {
                    awaitFirstDown(requireUnconsumed = false)
                    isHolding = true
                    handleHopPress()
                    waitForUpOrCancellation()
                    isHolding = false
                }
            },
    ) {
        @Suppress("UNUSED_VARIABLE")
        val tick = frameTick

        // ONE UNIFORM SCALE FACTOR FOR BOTH X AND Y (Ensures full horizontal lookahead in portrait!)
        val minWorldW = if (arcadeMode) 360f else 340f
        val u = minOf(size.height / 260f, size.width / minWorldW).coerceAtLeast(0.1f)
        val worldW = size.width / u
        val worldH = size.height / u
        val groundYWorld = if (arcadeMode) worldH * 0.72f else worldH * 0.80f
        val ghostX = (worldW * 0.16f).coerceIn(46f, 118f)
        worldWState = worldW
        groundYState = groundYWorld
        ghostXState = ghostX

        val biomeProgress = score / 250
        val curB = HOP_BIOMES[biomeProgress % HOP_BIOMES.size]
        val nextB = HOP_BIOMES[(biomeProgress + 1) % HOP_BIOMES.size]
        val localT = (score % 250) / 250f
        val blend = if (localT > 0.82f) (localT - 0.82f) / 0.18f else 0f

        val skyTop = lerpColor(curB.skyTop, nextB.skyTop, blend)
        val skyBot = lerpColor(curB.skyBot, nextB.skyBot, blend)
        val aurCol = lerpColor(curB.aurora, nextB.aurora, blend)
        val aurAltCol = lerpColor(curB.auroraAlt, nextB.auroraAlt, blend)

        val shakeX = if (shake > 0.2f) (Random.nextFloat() - 0.5f) * shake else 0f
        val shakeY = if (shake > 0.2f) (Random.nextFloat() - 0.5f) * shake else 0f

        withTransform({
            scale(u, u, pivot = Offset.Zero)
            translate(shakeX, shakeY)
        }) {
            // Sky gradient
            drawRect(
                brush = Brush.verticalGradient(listOf(skyTop, skyBot), startY = 0f, endY = worldH),
                topLeft = Offset(-16f, -16f),
                size = Size(worldW + 32f, worldH + 32f),
            )

            // Crescent Moon + Halo
            val moonX = worldW * 0.78f
            val moonY = (groundYWorld * 0.24f).coerceIn(48f, 130f)
            drawCircle(
                brush = Brush.radialGradient(
                    listOf(qColors.spaceAccent.copy(alpha = 0.28f), aurCol.copy(alpha = 0.12f), Color.Transparent),
                    center = Offset(moonX, moonY),
                    radius = 56f,
                ),
                radius = 56f,
                center = Offset(moonX, moonY),
            )
            drawCircle(qColors.spaceAccent, radius = 15f, center = Offset(moonX, moonY))
            drawCircle(skyTop, radius = 13f, center = Offset(moonX + 6f, moonY - 4f))

            // Multi-depth Twinkling Stars
            for (i in 0 until 40) {
                val depth = 0.3f + (i % 4) * 0.2f
                val nx = ((i * 73 + 17) % 100) / 100f
                val ny = 0.05f + ((i * 41 + 9) % 58) / 100f
                val px = ((nx * worldW - hillOffset * 0.03f * depth) % worldW + worldW) % worldW
                val py = ny * groundYWorld
                val alpha = 0.25f + 0.65f * (0.5f + 0.5f * sin(elapsed * 2.4f + i * 0.7f))
                drawCircle(
                    color = Color.White.copy(alpha = alpha * 0.78f),
                    radius = 0.7f + (i % 3) * 0.45f,
                    center = Offset(px, py),
                )
            }

            // Shooting Stars
            shootingStars.forEach { ss ->
                val a = (ss.life / ss.maxLife).coerceIn(0f, 1f)
                drawLine(
                    color = Color.White.copy(alpha = a * 0.75f),
                    start = Offset(ss.x, ss.y),
                    end = Offset(ss.x - ss.vx * 0.08f, ss.y - ss.vy * 0.08f),
                    strokeWidth = 1.4f,
                )
            }

            // Animated Aurora Ribbons
            for (layer in 0..1) {
                val col = if (layer == 0) aurCol else aurAltCol
                val aurPath = Path().apply {
                    moveTo(0f, groundYWorld)
                    var x = 0f
                    while (x <= worldW + 24f) {
                        val y = (groundYWorld - 135f) + layer * 24f + sin(x * 0.012f + elapsed * (0.9f + layer * 0.35f) + layer) * 16f
                        lineTo(x, y)
                        x += 22f
                    }
                    lineTo(worldW + 24f, groundYWorld)
                    close()
                }
                drawPath(
                    path = aurPath,
                    brush = Brush.verticalGradient(
                        listOf(Color.Transparent, col.copy(alpha = 0.17f), Color.Transparent),
                        startY = (groundYWorld - 175f).coerceAtLeast(10f),
                        endY = groundYWorld - 10f,
                    ),
                )
            }

            // 3 Parallax Mountain Layers
            fun drawMountains(speedFactor: Float, baseH: Float, amp1: Float, amp2: Float, col: Color) {
                val off = hillOffset * speedFactor
                val p = Path().apply {
                    moveTo(0f, groundYWorld)
                    var x = 0f
                    while (x <= worldW + 20f) {
                        val h = sin((x + off) * 0.011f) * amp1 + cos((x + off) * 0.025f) * amp2
                        lineTo(x, groundYWorld - baseH - kotlin.math.abs(h))
                        x += 18f
                    }
                    lineTo(worldW + 20f, groundYWorld)
                    close()
                }
                drawPath(p, color = col.copy(alpha = 0.92f))
            }
            drawMountains(0.10f, 44f, 24f, 10f, lerpColor(curB.mFar, nextB.mFar, blend))
            drawMountains(0.24f, 26f, 18f, 9f, lerpColor(curB.mMid, nextB.mMid, blend))
            drawMountains(0.46f, 12f, 12f, 6f, lerpColor(curB.mNear, nextB.mNear, blend))

            // Reflective Ground Plane
            drawRect(
                brush = Brush.verticalGradient(listOf(Color(0xFF0A0D16), Color(0xFF05070C)), startY = groundYWorld, endY = worldH),
                topLeft = Offset(-16f, groundYWorld),
                size = Size(worldW + 32f, worldH - groundYWorld + 16f),
            )
            drawLine(
                color = qColors.spaceAccent.copy(alpha = 0.55f),
                start = Offset(0f, groundYWorld),
                end = Offset(worldW, groundYWorld),
                strokeWidth = 1.6f,
            )
            drawRect(
                brush = Brush.verticalGradient(listOf(qColors.spaceAccent.copy(alpha = 0.14f), Color.Transparent), startY = groundYWorld, endY = groundYWorld + 24f),
                topLeft = Offset(0f, groundYWorld),
                size = Size(worldW, 24f),
            )

            // Jump & Shield Rings
            rings.forEach { rg ->
                val p = 1f - (rg.life / rg.maxLife).coerceIn(0f, 1f)
                val rad = rg.r + (rg.maxR - rg.r) * p
                drawCircle(
                    color = qColors.spaceAccent.copy(alpha = (1f - p) * 0.65f),
                    radius = rad,
                    center = Offset(rg.x, rg.y),
                    style = Stroke(width = 2f),
                )
            }

            // Golden Q Diamond Sparks
            sparks.forEach { sp ->
                val sy = sp.y + sin(sp.phase) * 3.5f
                drawCircle(
                    brush = Brush.radialGradient(listOf(qColors.spaceAccent.copy(alpha = 0.45f), Color.Transparent), center = Offset(sp.x, sy), radius = 16f),
                    radius = 16f,
                    center = Offset(sp.x, sy),
                )
                withTransform({
                    translate(sp.x, sy)
                    rotate(sp.phase * 28f, pivot = Offset.Zero)
                }) {
                    val diamond = Path().apply {
                        for (k in 0 until 4) {
                            val a = (k * PI / 2.0).toFloat()
                            val ox = cos(a) * 8.5f
                            val oy = sin(a) * 8.5f
                            val ix = cos(a + (PI / 4.0).toFloat()) * 3.2f
                            val iy = sin(a + (PI / 4.0).toFloat()) * 3.2f
                            if (k == 0) moveTo(ox, oy) else lineTo(ox, oy)
                            lineTo(ix, iy)
                        }
                        close()
                    }
                    drawPath(diamond, color = qColors.spaceAccent)
                }
            }

            // Q-Shield Orbs
            shieldOrbs.forEach { orb ->
                val oy = orb.y + sin(orb.phase) * 4f
                drawCircle(qColors.shieldGreen.copy(alpha = 0.20f), radius = 14f, center = Offset(orb.x, oy))
                drawCircle(qColors.shieldGreen, radius = 9.5f, center = Offset(orb.x, oy), style = Stroke(width = 1.8f))
                drawCircle(qColors.shieldGreen, radius = 3.5f, center = Offset(orb.x, oy))
            }

            // Faceted Crystal Spires & Orbital Sentinel Drones
            obstacles.forEach { ob ->
                if (ob.isDrone) {
                    val dy = sin(ob.phase) * 5f
                    val cy = ob.y + dy
                    drawCircle(
                        brush = Brush.radialGradient(listOf(qColors.dangerRed.copy(alpha = 0.35f), Color.Transparent), center = Offset(ob.x, cy), radius = 22f),
                        radius = 22f,
                        center = Offset(ob.x, cy),
                    )
                    drawOval(
                        color = qColors.dangerRed.copy(alpha = 0.55f),
                        topLeft = Offset(ob.x - ob.w * 0.64f, cy - ob.h * 0.34f),
                        size = Size(ob.w * 1.28f, ob.h * 0.68f),
                        style = Stroke(width = 1.2f),
                    )
                    val hex = Path().apply {
                        moveTo(ob.x - ob.w * 0.48f, cy)
                        lineTo(ob.x - ob.w * 0.24f, cy - ob.h * 0.45f)
                        lineTo(ob.x + ob.w * 0.24f, cy - ob.h * 0.45f)
                        lineTo(ob.x + ob.w * 0.48f, cy)
                        lineTo(ob.x + ob.w * 0.24f, cy + ob.h * 0.45f)
                        lineTo(ob.x - ob.w * 0.24f, cy + ob.h * 0.45f)
                        close()
                    }
                    drawPath(hex, color = qColors.dangerRed)
                    drawCircle(Color(0xFFFFF1F2), radius = 3.2f, center = Offset(ob.x - 3f, cy))
                } else {
                    drawRect(
                        brush = Brush.radialGradient(listOf(qColors.dangerRed.copy(alpha = 0.28f), Color.Transparent), center = Offset(ob.x, ob.y), radius = ob.w * 0.9f),
                        topLeft = Offset(ob.x - ob.w, ob.y - 8f),
                        size = Size(ob.w * 2f, 16f),
                    )
                    fun drawCrystal(cx: Float, baseW: Float, height: Float, lean: Float) {
                        val tipX = cx + lean
                        val tipY = ob.y - height
                        val lit = Path().apply {
                            moveTo(tipX, tipY)
                            lineTo(cx, ob.y)
                            lineTo(cx - baseW * 0.5f, ob.y)
                            close()
                        }
                        val dark = Path().apply {
                            moveTo(tipX, tipY)
                            lineTo(cx + baseW * 0.5f, ob.y)
                            lineTo(cx, ob.y)
                            close()
                        }
                        drawPath(lit, color = Color(0xFFFDA4AF))
                        drawPath(dark, color = Color(0xFFE11D48))
                    }
                    drawCrystal(ob.x - ob.w * 0.26f, ob.w * 0.48f, ob.h * 0.64f, -3f)
                    if (ob.shards >= 3) {
                        drawCrystal(ob.x + ob.w * 0.28f, ob.w * 0.44f, ob.h * 0.54f, 3f)
                    }
                    drawCrystal(ob.x, ob.w * 0.58f, ob.h, 0f)
                }
            }

            // Tapered Spectral Ribbon Trail
            if (trail.size > 2) {
                for (i in 0 until trail.size - 1) {
                    val p0 = trail[i]
                    val p1 = trail[i + 1]
                    val a = (1f - i.toFloat() / trail.size) * 0.34f
                    val w = ((1f - i.toFloat() / trail.size) * 14f).coerceAtLeast(1f)
                    drawLine(
                        color = qColors.spaceAccent.copy(alpha = a),
                        start = Offset(p0.x, p0.y),
                        end = Offset(p1.x, p1.y),
                        strokeWidth = w,
                        cap = StrokeCap.Round,
                    )
                }
            }

            // Particles
            particles.forEach { p ->
                val a = (p.life / p.maxLife).coerceIn(0f, 1f)
                val c = when (p.tintKind) {
                    2 -> qColors.shieldGreen
                    1 -> Color.White
                    else -> qColors.spaceAccent
                }
                drawCircle(color = c.copy(alpha = a), radius = p.r, center = Offset(p.x, p.y))
            }

            // Cute Q-Ghost Mascot
            val idleBob = if (phase == "idle") sin(elapsed * 4.0f) * 4f else 0f
            val cy = groundYWorld - 17f + ghostY + idleBob
            val tiltDeg = (ghostVy * 0.025f).coerceIn(-12f, 14f)
            withTransform({
                translate(ghostX, cy)
                rotate(tiltDeg, pivot = Offset.Zero)
                scale(squashX, squashY, pivot = Offset.Zero)
            }) {
                if (invulnTimer <= 0f || (invulnTimer * 18f).toInt() % 2 == 0) {
                    drawCircle(
                        brush = Brush.radialGradient(listOf(qColors.spaceAccent.copy(alpha = 0.34f), Color.Transparent), center = Offset.Zero, radius = 32f),
                        radius = 32f,
                        center = Offset.Zero,
                    )
                    val wave = sin(elapsed * 12f) * 1.8f
                    val body = Path().apply {
                        moveTo(-13.5f, -4f)
                        cubicTo(-13.5f, -20f, 13.5f, -20f, 13.5f, -4f)
                        lineTo(13.5f, 12f + wave)
                        lineTo(7f, 8f - wave)
                        lineTo(0f, 12f + wave)
                        lineTo(-7f, 8f - wave)
                        lineTo(-13.5f, 12f + wave)
                        close()
                    }
                    drawPath(body, color = Color(0xFFF8FAFC))

                    if (bestScore > 0 && score >= bestScore && phase == "playing") {
                        val crown = Path().apply {
                            moveTo(-6f, -18f)
                            lineTo(-7f, -25f)
                            lineTo(-2f, -21f)
                            lineTo(0f, -27f)
                            lineTo(2f, -21f)
                            lineTo(7f, -25f)
                            lineTo(6f, -18f)
                            close()
                        }
                        drawPath(crown, color = qColors.spaceAccent)
                    }

                    drawCircle(Color(0xFFFB7185).copy(alpha = 0.50f), radius = 2.4f, center = Offset(-7f, 2.5f))
                    drawCircle(Color(0xFFFB7185).copy(alpha = 0.50f), radius = 2.4f, center = Offset(8f, 2.5f))

                    if (isBlinking) {
                        drawLine(Color(0xFF0F172A), Offset(-6f, -2.5f), Offset(-2f, -2.5f), strokeWidth = 1.6f, cap = StrokeCap.Round)
                        drawLine(Color(0xFF0F172A), Offset(3f, -2.5f), Offset(7f, -2.5f), strokeWidth = 1.6f, cap = StrokeCap.Round)
                    } else {
                        val lookY = (ghostVy * 0.003f).coerceIn(-1.6f, 1.4f)
                        drawCircle(Color(0xFF0F172A), radius = 2.3f, center = Offset(-3.5f, -2.5f + lookY))
                        drawCircle(Color(0xFF0F172A), radius = 2.3f, center = Offset(5f, -2.5f + lookY))
                        drawCircle(Color.White, radius = 0.85f, center = Offset(-2.8f, -3.2f + lookY))
                        drawCircle(Color.White, radius = 0.85f, center = Offset(5.7f, -3.2f + lookY))
                    }
                }
                if (hasShield) {
                    drawCircle(qColors.shieldGreen.copy(alpha = 0.12f), radius = 22f, center = Offset(0f, -1f))
                    drawCircle(qColors.shieldGreen.copy(alpha = 0.85f), radius = 22f, center = Offset(0f, -1f), style = Stroke(width = 1.6f))
                }
            }

            // Floating score popups
            popupPaint.textSize = 11f
            popups.forEach { pop ->
                popupPaint.alpha = ((pop.life / 0.75f).coerceIn(0f, 1f) * 255).toInt()
                drawContext.canvas.nativeCanvas.drawText(pop.text, pop.x, pop.y, popupPaint)
            }
        }
    }
}
