package com.qbrowse.android.ui.components

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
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
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.CloudSync
import androidx.compose.material.icons.rounded.Language
import androidx.compose.material.icons.rounded.QrCodeScanner
import androidx.compose.material.icons.rounded.Swipe
import androidx.compose.material.icons.rounded.TouchApp
import androidx.compose.material.icons.rounded.VerticalAlignBottom
import androidx.compose.material.icons.rounded.VerticalAlignTop
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.qbrowse.android.R
import com.qbrowse.android.i18n.LocalQStrings
import com.qbrowse.android.model.AddressBarPosition
import com.qbrowse.android.model.ExperiencePreset
import com.qbrowse.android.model.WallpaperConfig
import com.qbrowse.android.theme.LocalQBrowseColors
import com.qbrowse.android.theme.bounceClick
import com.qbrowse.android.theme.glassCard
import com.qbrowse.android.theme.liquidGlassSurface

/**
 * 3-step Liquid Glass first-run onboarding overlay (matching Desktop QBrowse).
 * Existing upgraders skip this automatically based on DataStore state.
 */
@Composable
fun OnboardingOverlay(
    wallpaper: WallpaperConfig,
    currentPreset: ExperiencePreset,
    addressBarPosition: AddressBarPosition,
    isDefaultBrowser: Boolean,
    onSelectPreset: (ExperiencePreset) -> Unit,
    onSelectAddressBarPosition: (AddressBarPosition) -> Unit,
    onRequestDefaultBrowser: () -> Unit,
    onOpenQSync: () -> Unit,
    onComplete: () -> Unit,
) {
    val qColors = LocalQBrowseColors.current
    val strings = LocalQStrings.current
    var step by remember { mutableIntStateOf(0) }

    Box(modifier = Modifier.fillMaxSize()) {
        WallpaperBackdrop(
            wallpaper = wallpaper,
            extraBlurDp = 10.dp,
            extraDimAlpha = 0.56f,
        )

        Column(
            modifier = Modifier
                .fillMaxSize()
                .statusBarsPadding()
                .navigationBarsPadding()
                .padding(horizontal = 20.dp, vertical = 16.dp),
            verticalArrangement = Arrangement.SpaceBetween,
        ) {
            // Top bar: Logo + Step indicators + Skip
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Image(
                        painter = painterResource(id = R.drawable.qbrowse_logo),
                        contentDescription = "QBrowse",
                        modifier = Modifier
                            .size(28.dp)
                            .clip(RoundedCornerShape(8.dp)),
                    )
                    Text(
                        text = "QBrowse",
                        color = qColors.textPrimary,
                        fontSize = 16.sp,
                        fontWeight = FontWeight.Bold,
                    )
                }

                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    repeat(3) { idx ->
                        val active = idx == step
                        val width by animateDpAsState(if (active) 22.dp else 7.dp, tween(220), label = "dotW")
                        val color by animateColorAsState(
                            if (active) qColors.spaceAccent else qColors.textSecondary.copy(alpha = 0.35f),
                            tween(220),
                            label = "dotC",
                        )
                        Box(
                            modifier = Modifier
                                .height(7.dp)
                                .width(width)
                                .clip(CircleShape)
                                .background(color),
                        )
                    }
                }

                Box(
                    modifier = Modifier
                        .glassCard(
                            shape = RoundedCornerShape(999.dp),
                            backgroundColor = qColors.surfaceCard,
                            borderColor = qColors.uniformBorder,
                        )
                        .bounceClick { onComplete() }
                        .padding(horizontal = 12.dp, vertical = 6.dp),
                ) {
                    Text(
                        text = strings.onboardingSkip,
                        color = qColors.textSecondary,
                        fontSize = 12.sp,
                        fontWeight = FontWeight.Medium,
                    )
                }
            }

            // Main glass card content
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .weight(1f)
                    .padding(vertical = 18.dp),
                contentAlignment = Alignment.Center,
            ) {
                AnimatedContent(
                    targetState = step,
                    transitionSpec = {
                        val dir = if (targetState > initialState) 1 else -1
                        (slideInHorizontally(tween(260)) { it * dir / 4 } + fadeIn(tween(220)))
                            .togetherWith(slideOutHorizontally(tween(200)) { -it * dir / 4 } + fadeOut(tween(160)))
                    },
                    label = "onboardingStep",
                ) { currentStep ->
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .liquidGlassSurface(
                                shape = RoundedCornerShape(28.dp),
                                backgroundColor = qColors.surfaceElevated,
                                borderColor = qColors.uniformBorder,
                                blurRadius = qColors.glassBlurDp.dp,
                                elevation = 8.dp,
                            )
                            .verticalScroll(rememberScrollState())
                            .padding(20.dp),
                        verticalArrangement = Arrangement.spacedBy(14.dp),
                    ) {
                        when (currentStep) {
                            0 -> {
                                OnboardingHeader(
                                    icon = Icons.Rounded.AutoAwesome,
                                    title = strings.onboardingStep1Title,
                                    subtitle = "Pick a visual preset and choose where your morphing address bar lives.",
                                )
                                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                    ExperiencePreset.entries.forEach { preset ->
                                        val selected = preset == currentPreset
                                        Row(
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .glassCard(
                                                    shape = RoundedCornerShape(16.dp),
                                                    backgroundColor = if (selected) qColors.spaceAccent.copy(alpha = 0.18f) else qColors.surfaceCard,
                                                    borderColor = if (selected) qColors.spaceAccent.copy(alpha = 0.55f) else qColors.uniformBorder,
                                                )
                                                .bounceClick { onSelectPreset(preset) }
                                                .padding(horizontal = 14.dp, vertical = 12.dp),
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.SpaceBetween,
                                        ) {
                                            Column(modifier = Modifier.weight(1f)) {
                                                Text(
                                                    text = preset.label,
                                                    color = qColors.textPrimary,
                                                    fontSize = 13.5.sp,
                                                    fontWeight = FontWeight.SemiBold,
                                                )
                                                Text(
                                                    text = preset.subtitle,
                                                    color = qColors.textSecondary,
                                                    fontSize = 11.5.sp,
                                                )
                                            }
                                            if (selected) {
                                                Box(
                                                    modifier = Modifier
                                                        .size(22.dp)
                                                        .clip(CircleShape)
                                                        .background(qColors.spaceAccent),
                                                    contentAlignment = Alignment.Center,
                                                ) {
                                                    Icon(Icons.Rounded.Check, contentDescription = null, tint = Color.Black, modifier = Modifier.size(14.dp))
                                                }
                                            }
                                        }
                                    }
                                }

                                Spacer(Modifier.height(2.dp))
                                Text(
                                    text = "Address Bar Position",
                                    color = qColors.textSecondary,
                                    fontSize = 11.5.sp,
                                    fontWeight = FontWeight.SemiBold,
                                )
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                                ) {
                                    AddressBarOptionChip(
                                        label = "Bottom",
                                        icon = Icons.Rounded.VerticalAlignBottom,
                                        selected = addressBarPosition == AddressBarPosition.BOTTOM,
                                        modifier = Modifier.weight(1f),
                                        onClick = { onSelectAddressBarPosition(AddressBarPosition.BOTTOM) },
                                    )
                                    AddressBarOptionChip(
                                        label = "Top",
                                        icon = Icons.Rounded.VerticalAlignTop,
                                        selected = addressBarPosition == AddressBarPosition.TOP,
                                        modifier = Modifier.weight(1f),
                                        onClick = { onSelectAddressBarPosition(AddressBarPosition.TOP) },
                                    )
                                }
                            }

                            1 -> {
                                OnboardingHeader(
                                    icon = Icons.Rounded.Swipe,
                                    title = strings.onboardingStep2Title,
                                    subtitle = "Everything is designed for fast, effortless one-handed browsing.",
                                )
                                GestureHintTile(
                                    icon = Icons.Rounded.Swipe,
                                    title = "Swipe to Switch Tabs",
                                    detail = "Swipe left or right across the pill to glide between open tabs in your Space.",
                                )
                                GestureHintTile(
                                    icon = Icons.Rounded.VerticalAlignBottom,
                                    title = "Pull Down to Minimize",
                                    detail = "Scroll down or drag the pill down to collapse it into a sleek floating capsule.",
                                )
                                GestureHintTile(
                                    icon = Icons.Rounded.QrCodeScanner,
                                    title = "Tap for Omnibox & QR",
                                    detail = "Tap the URL pill to search with bangs (!g, !yt, !w), paste links, or scan QR codes.",
                                )
                                GestureHintTile(
                                    icon = Icons.Rounded.TouchApp,
                                    title = "Long-Press for Tab Switcher",
                                    detail = "Hold the pill to jump into your 3D Stack/Grid switcher and Spaces.",
                                )
                            }

                            else -> {
                                OnboardingHeader(
                                    icon = Icons.Rounded.Language,
                                    title = strings.onboardingStep3Title,
                                    subtitle = "Make QBrowse your everyday browser with built-in Shield, Smart Dark, and Custom Tabs.",
                                )
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .glassCard(
                                            shape = RoundedCornerShape(18.dp),
                                            backgroundColor = if (isDefaultBrowser) qColors.shieldGreen.copy(alpha = 0.14f) else qColors.surfaceCard,
                                            borderColor = if (isDefaultBrowser) qColors.shieldGreen.copy(alpha = 0.45f) else qColors.uniformBorder,
                                        )
                                        .bounceClick { if (!isDefaultBrowser) onRequestDefaultBrowser() }
                                        .padding(14.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                                ) {
                                    Box(
                                        modifier = Modifier
                                            .size(40.dp)
                                            .clip(CircleShape)
                                            .background(
                                                (if (isDefaultBrowser) qColors.shieldGreen else qColors.spaceAccent).copy(alpha = 0.18f),
                                            ),
                                        contentAlignment = Alignment.Center,
                                    ) {
                                        Icon(
                                            imageVector = if (isDefaultBrowser) Icons.Rounded.Check else Icons.Rounded.Language,
                                            contentDescription = null,
                                            tint = if (isDefaultBrowser) qColors.shieldGreen else qColors.spaceAccent,
                                            modifier = Modifier.size(20.dp),
                                        )
                                    }
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(
                                            text = if (isDefaultBrowser) "QBrowse is Default Browser" else strings.setDefaultBrowser,
                                            color = qColors.textPrimary,
                                            fontSize = 13.5.sp,
                                            fontWeight = FontWeight.SemiBold,
                                        )
                                        Text(
                                            text = "Opens links from Gmail, News, and apps inside QBrowse mini-browser.",
                                            color = qColors.textSecondary,
                                            fontSize = 11.5.sp,
                                        )
                                    }
                                }

                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .glassCard(
                                            shape = RoundedCornerShape(18.dp),
                                            backgroundColor = qColors.surfaceCard,
                                            borderColor = qColors.uniformBorder,
                                        )
                                        .bounceClick { onOpenQSync() }
                                        .padding(14.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                                ) {
                                    Box(
                                        modifier = Modifier
                                            .size(40.dp)
                                            .clip(CircleShape)
                                            .background(qColors.spaceAccent.copy(alpha = 0.16f)),
                                        contentAlignment = Alignment.Center,
                                    ) {
                                        Icon(
                                            imageVector = Icons.Rounded.CloudSync,
                                            contentDescription = null,
                                            tint = qColors.spaceAccent,
                                            modifier = Modifier.size(20.dp),
                                        )
                                    }
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(
                                            text = "Sign in to QSync Cloud",
                                            color = qColors.textPrimary,
                                            fontSize = 13.5.sp,
                                            fontWeight = FontWeight.SemiBold,
                                        )
                                        Text(
                                            text = "End-to-end encrypted sync for tabs, pins, QVault, and wallpaper.",
                                            color = qColors.textSecondary,
                                            fontSize = 11.5.sp,
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }

            // Bottom Navigation Buttons
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                if (step > 0) {
                    Box(
                        modifier = Modifier
                            .weight(0.4f)
                            .height(48.dp)
                            .glassCard(
                                shape = RoundedCornerShape(24.dp),
                                backgroundColor = qColors.surfaceCard,
                                borderColor = qColors.uniformBorder,
                            )
                            .bounceClick { step-- },
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            text = strings.onboardingBack,
                            color = qColors.textPrimary,
                            fontSize = 14.sp,
                            fontWeight = FontWeight.SemiBold,
                        )
                    }
                }

                Box(
                    modifier = Modifier
                        .weight(1f)
                        .height(48.dp)
                        .clip(RoundedCornerShape(24.dp))
                        .background(qColors.spaceAccent)
                        .bounceClick {
                            if (step < 2) step++ else onComplete()
                        },
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        text = if (step < 2) strings.onboardingNext else strings.onboardingStart,
                        color = Color.Black,
                        fontSize = 14.5.sp,
                        fontWeight = FontWeight.Bold,
                    )
                }
            }
        }
    }
}

@Composable
private fun OnboardingHeader(
    icon: ImageVector,
    title: String,
    subtitle: String,
) {
    val qColors = LocalQBrowseColors.current
    Column(
        modifier = Modifier.fillMaxWidth(),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Box(
            modifier = Modifier
                .size(46.dp)
                .glassCard(
                    shape = CircleShape,
                    backgroundColor = qColors.spaceAccent.copy(alpha = 0.16f),
                    borderColor = qColors.spaceAccent.copy(alpha = 0.42f),
                ),
            contentAlignment = Alignment.Center,
        ) {
            Icon(icon, contentDescription = null, tint = qColors.spaceAccent, modifier = Modifier.size(22.dp))
        }
        Text(
            text = title,
            color = qColors.textPrimary,
            fontSize = 19.sp,
            fontWeight = FontWeight.Bold,
            textAlign = TextAlign.Center,
        )
        Text(
            text = subtitle,
            color = qColors.textSecondary,
            fontSize = 12.5.sp,
            lineHeight = 17.sp,
            textAlign = TextAlign.Center,
        )
    }
}

@Composable
private fun AddressBarOptionChip(
    label: String,
    icon: ImageVector,
    selected: Boolean,
    modifier: Modifier = Modifier,
    onClick: () -> Unit,
) {
    val qColors = LocalQBrowseColors.current
    Row(
        modifier = modifier
            .height(42.dp)
            .glassCard(
                shape = RoundedCornerShape(14.dp),
                backgroundColor = if (selected) qColors.spaceAccent.copy(alpha = 0.20f) else qColors.surfaceCard,
                borderColor = if (selected) qColors.spaceAccent.copy(alpha = 0.55f) else qColors.uniformBorder,
            )
            .bounceClick { onClick() },
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.Center,
    ) {
        Icon(
            icon,
            contentDescription = null,
            tint = if (selected) qColors.spaceAccent else qColors.textSecondary,
            modifier = Modifier.size(16.dp),
        )
        Spacer(Modifier.width(6.dp))
        Text(
            text = label,
            color = if (selected) qColors.spaceAccent else qColors.textPrimary,
            fontSize = 12.5.sp,
            fontWeight = FontWeight.SemiBold,
        )
    }
}

@Composable
private fun GestureHintTile(
    icon: ImageVector,
    title: String,
    detail: String,
) {
    val qColors = LocalQBrowseColors.current
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .glassCard(
                shape = RoundedCornerShape(16.dp),
                backgroundColor = qColors.surfaceCard,
                borderColor = qColors.uniformBorder,
            )
            .padding(12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Box(
            modifier = Modifier
                .size(36.dp)
                .clip(RoundedCornerShape(11.dp))
                .background(qColors.spaceAccent.copy(alpha = 0.14f)),
            contentAlignment = Alignment.Center,
        ) {
            Icon(icon, contentDescription = null, tint = qColors.spaceAccent, modifier = Modifier.size(18.dp))
        }
        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = title,
                color = qColors.textPrimary,
                fontSize = 13.sp,
                fontWeight = FontWeight.SemiBold,
            )
            Text(
                text = detail,
                color = qColors.textSecondary,
                fontSize = 11.5.sp,
                lineHeight = 15.sp,
            )
        }
    }
}
