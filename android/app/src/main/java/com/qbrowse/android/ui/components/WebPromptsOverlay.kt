package com.qbrowse.android.ui.components

import androidx.activity.compose.BackHandler
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.PlatformTextStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.qbrowse.android.model.WebPromptRequest
import com.qbrowse.android.theme.LocalQBrowseColors
import com.qbrowse.android.theme.QBrowseMotion
import com.qbrowse.android.theme.bounceClick
import com.qbrowse.android.theme.glassCard
import com.qbrowse.android.theme.liquidGlassSurface
import com.qbrowse.android.ui.rememberQBrowseHaptics
import com.qbrowse.android.ui.sheets.GlassModalDialog
import kotlin.math.roundToInt

data class ChoicePopoverPlacement(
    val xPx: Int,
    val yPx: Int,
    val openAbove: Boolean,
)

internal fun computeChoicePopoverPlacement(
    anchorX: Float,
    anchorY: Float,
    containerWidthPx: Int,
    containerHeightPx: Int,
    popoverWidthPx: Int,
    estimatedHeightPx: Int,
    marginPx: Int,
    topSafePx: Int,
    bottomSafePx: Int,
): ChoicePopoverPlacement {
    val safeW = containerWidthPx.coerceAtLeast(1)
    val safeH = containerHeightPx.coerceAtLeast(1)
    val maxX = (safeW - popoverWidthPx - marginPx).coerceAtLeast(marginPx)
    val minY = topSafePx + marginPx
    val maxY = (safeH - bottomSafePx - estimatedHeightPx - marginPx).coerceAtLeast(minY)

    if (anchorX < 0f || anchorY < 0f) {
        val cx = ((safeW - popoverWidthPx) / 2).coerceIn(marginPx, maxX)
        val cy = (safeH * 0.42f).roundToInt().coerceIn(minY, maxY)
        return ChoicePopoverPlacement(xPx = cx, yPx = cy, openAbove = false)
    }

    val openAbove = anchorY > safeH * 0.55f
    val rawX = (anchorX - popoverWidthPx * 0.5f).roundToInt()
    val rawY = if (openAbove) {
        (anchorY - estimatedHeightPx - marginPx).roundToInt()
    } else {
        (anchorY + marginPx).roundToInt()
    }
    return ChoicePopoverPlacement(
        xPx = rawX.coerceIn(marginPx, maxX),
        yPx = rawY.coerceIn(minY, maxY),
        openAbove = openAbove,
    )
}

/**
 * Shared Liquid Glass web prompts overlay used by both MainActivity (`QBrowseApp`) and
 * the Quick Browser (`CustomTabActivity`).
 * - `<select>` / choice menus render as a localized Safari-on-iOS style glass popover
 *   anchored near the tapped selector (never a heavy fullscreen modal).
 * - Alert, Confirm, TextInput, DateTime, and HTTP Auth prompts render as `GlassModalDialog`.
 */
@Composable
fun WebPromptOverlay(
    prompt: WebPromptRequest,
    onDismissPrompt: () -> Unit,
) {
    val qColors = LocalQBrowseColors.current
    val haptics = rememberQBrowseHaptics()

    when (prompt) {
        is WebPromptRequest.Alert -> {
            GlassModalDialog(
                title = prompt.title,
                confirmLabel = "OK",
                dismissLabel = "Close",
                onDismiss = {
                    onDismissPrompt()
                    prompt.onDismiss()
                },
                onConfirm = {
                    onDismissPrompt()
                    prompt.onDismiss()
                },
            ) {
                Text(prompt.message, color = qColors.textSecondary, fontSize = 13.sp, lineHeight = 18.sp)
            }
        }
        is WebPromptRequest.Confirm -> {
            GlassModalDialog(
                title = prompt.title,
                confirmLabel = prompt.positiveLabel,
                dismissLabel = prompt.negativeLabel,
                onDismiss = {
                    onDismissPrompt()
                    prompt.onResult(false)
                },
                onConfirm = {
                    onDismissPrompt()
                    prompt.onResult(true)
                },
            ) {
                Text(prompt.message, color = qColors.textSecondary, fontSize = 13.sp, lineHeight = 18.sp)
            }
        }
        is WebPromptRequest.TextInput -> {
            var input by remember(prompt) { mutableStateOf(prompt.defaultValue) }
            val inputStyle = TextStyle(
                color = qColors.textPrimary,
                fontSize = 13.5.sp,
                lineHeight = 18.sp,
                platformStyle = PlatformTextStyle(includeFontPadding = false),
            )
            GlassModalDialog(
                title = prompt.title,
                confirmLabel = "OK",
                onDismiss = {
                    onDismissPrompt()
                    prompt.onResult(null)
                },
                onConfirm = {
                    onDismissPrompt()
                    prompt.onResult(input)
                },
            ) {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    if (prompt.message.isNotBlank()) {
                        Text(prompt.message, color = qColors.textSecondary, fontSize = 13.sp, lineHeight = 18.sp)
                    }
                    BasicTextField(
                        value = input,
                        onValueChange = { input = it },
                        singleLine = true,
                        textStyle = inputStyle,
                        cursorBrush = SolidColor(qColors.spaceAccent),
                        keyboardOptions = KeyboardOptions(imeAction = ImeAction.Done),
                        keyboardActions = KeyboardActions(onDone = {
                            haptics.confirm()
                            onDismissPrompt()
                            prompt.onResult(input)
                        }),
                        modifier = Modifier
                            .fillMaxWidth()
                            .glassCard(shape = RoundedCornerShape(12.dp), backgroundColor = qColors.surfaceCard)
                            .padding(horizontal = 12.dp, vertical = 10.dp),
                        decorationBox = { inner ->
                            Box(contentAlignment = Alignment.CenterStart) { inner() }
                        },
                    )
                }
            }
        }
        is WebPromptRequest.DateTime -> {
            var input by remember(prompt) { mutableStateOf(prompt.defaultValue) }
            val inputStyle = TextStyle(
                color = qColors.textPrimary,
                fontSize = 14.sp,
                lineHeight = 18.sp,
                platformStyle = PlatformTextStyle(includeFontPadding = false),
            )
            GlassModalDialog(
                title = prompt.title,
                confirmLabel = "Set",
                onDismiss = {
                    onDismissPrompt()
                    prompt.onResult(null)
                },
                onConfirm = {
                    onDismissPrompt()
                    prompt.onResult(input)
                },
            ) {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Format: ${prompt.typeHint}", color = qColors.textSecondary, fontSize = 11.5.sp)
                    BasicTextField(
                        value = input,
                        onValueChange = { input = it },
                        singleLine = true,
                        textStyle = inputStyle,
                        cursorBrush = SolidColor(qColors.spaceAccent),
                        keyboardOptions = KeyboardOptions(imeAction = ImeAction.Done),
                        keyboardActions = KeyboardActions(onDone = {
                            haptics.confirm()
                            onDismissPrompt()
                            prompt.onResult(input)
                        }),
                        modifier = Modifier
                            .fillMaxWidth()
                            .glassCard(shape = RoundedCornerShape(12.dp), backgroundColor = qColors.surfaceCard)
                            .padding(horizontal = 12.dp, vertical = 10.dp),
                        decorationBox = { inner ->
                            Box(contentAlignment = Alignment.CenterStart) { inner() }
                        },
                    )
                }
            }
        }
        is WebPromptRequest.Auth -> {
            var user by remember(prompt) { mutableStateOf(prompt.defaultUsername) }
            var pass by remember(prompt) { mutableStateOf("") }
            val inputStyle = TextStyle(
                color = qColors.textPrimary,
                fontSize = 13.5.sp,
                lineHeight = 18.sp,
                platformStyle = PlatformTextStyle(includeFontPadding = false),
            )
            GlassModalDialog(
                title = prompt.title,
                confirmLabel = "Sign In",
                onDismiss = {
                    onDismissPrompt()
                    prompt.onResult(null, null)
                },
                onConfirm = {
                    onDismissPrompt()
                    prompt.onResult(user, pass)
                },
            ) {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    if (prompt.message.isNotBlank()) {
                        Text(prompt.message, color = qColors.textSecondary, fontSize = 12.5.sp)
                    }
                    if (!prompt.onlyPassword) {
                        BasicTextField(
                            value = user,
                            onValueChange = { user = it },
                            singleLine = true,
                            textStyle = inputStyle,
                            cursorBrush = SolidColor(qColors.spaceAccent),
                            modifier = Modifier
                                .fillMaxWidth()
                                .glassCard(shape = RoundedCornerShape(12.dp), backgroundColor = qColors.surfaceCard)
                                .padding(horizontal = 12.dp, vertical = 10.dp),
                            decorationBox = { inner ->
                                Box(contentAlignment = Alignment.CenterStart) {
                                    if (user.isEmpty()) Text("Username", color = qColors.textSecondary, fontSize = 13.sp)
                                    inner()
                                }
                            },
                        )
                    }
                    BasicTextField(
                        value = pass,
                        onValueChange = { pass = it },
                        singleLine = true,
                        visualTransformation = PasswordVisualTransformation(),
                        textStyle = inputStyle,
                        cursorBrush = SolidColor(qColors.spaceAccent),
                        keyboardOptions = KeyboardOptions(imeAction = ImeAction.Done),
                        keyboardActions = KeyboardActions(onDone = {
                            haptics.confirm()
                            onDismissPrompt()
                            prompt.onResult(user, pass)
                        }),
                        modifier = Modifier
                            .fillMaxWidth()
                            .glassCard(shape = RoundedCornerShape(12.dp), backgroundColor = qColors.surfaceCard)
                            .padding(horizontal = 12.dp, vertical = 10.dp),
                        decorationBox = { inner ->
                            Box(contentAlignment = Alignment.CenterStart) {
                                if (pass.isEmpty()) Text("Password", color = qColors.textSecondary, fontSize = 13.sp)
                                inner()
                            }
                        },
                    )
                }
            }
        }
        is WebPromptRequest.Choice -> {
            val selectedIds = remember(prompt) {
                mutableStateListOf<String>().apply {
                    addAll(prompt.items.filter { it.selected && !it.disabled }.map { it.id })
                }
            }
            var entered by remember(prompt) { mutableStateOf(false) }
            LaunchedEffect(prompt) {
                haptics.pillSnap()
                entered = true
            }
            BackHandler {
                haptics.tap()
                onDismissPrompt()
                prompt.onDismiss()
            }
            val scale by animateFloatAsState(
                targetValue = if (entered) 1f else 0.86f,
                animationSpec = spring(dampingRatio = 0.82f, stiffness = 520f),
                label = "choicePopoverScale",
            )
            val alpha by animateFloatAsState(
                targetValue = if (entered) 1f else 0f,
                animationSpec = tween(durationMillis = QBrowseMotion.FastMs, easing = QBrowseMotion.EaseOutExpo),
                label = "choicePopoverAlpha",
            )
            val density = LocalDensity.current

            BoxWithConstraints(
                modifier = Modifier
                    .fillMaxSize()
                    .background(Color.Black.copy(alpha = 0.14f * alpha))
                    .clickable(
                        interactionSource = remember { MutableInteractionSource() },
                        indication = null,
                        onClick = {
                            haptics.tap()
                            onDismissPrompt()
                            prompt.onDismiss()
                        },
                    ),
            ) {
                val containerW = constraints.maxWidth
                val containerH = constraints.maxHeight
                val popoverWidthPx = with(density) { 268.dp.roundToPx() }
                val marginPx = with(density) { 12.dp.roundToPx() }
                val topSafePx = with(density) { 52.dp.roundToPx() }
                val bottomSafePx = with(density) { 76.dp.roundToPx() }
                val rowHeightPx = with(density) { 42.dp.roundToPx() }
                val maxPopoverPx = with(density) { 310.dp.roundToPx() }
                val headerPx = if (prompt.isMultiple || prompt.title.isNotBlank()) with(density) { 40.dp.roundToPx() } else 0
                val estHeightPx = (prompt.items.size * rowHeightPx + headerPx + with(density) { 12.dp.roundToPx() })
                    .coerceIn(with(density) { 56.dp.roundToPx() }, maxPopoverPx)

                val placement = remember(prompt.anchorX, prompt.anchorY, containerW, containerH, estHeightPx) {
                    computeChoicePopoverPlacement(
                        anchorX = prompt.anchorX,
                        anchorY = prompt.anchorY,
                        containerWidthPx = containerW,
                        containerHeightPx = containerH,
                        popoverWidthPx = popoverWidthPx,
                        estimatedHeightPx = estHeightPx,
                        marginPx = marginPx,
                        topSafePx = topSafePx,
                        bottomSafePx = bottomSafePx,
                    )
                }

                val shape = RoundedCornerShape(18.dp)
                Column(
                    modifier = Modifier
                        .offset { IntOffset(placement.xPx, placement.yPx) }
                        .widthIn(min = 210.dp, max = 286.dp)
                        .heightIn(max = 310.dp)
                        .graphicsLayer {
                            this.alpha = alpha
                            scaleX = scale
                            scaleY = scale
                            transformOrigin = TransformOrigin(
                                pivotFractionX = 0.5f,
                                pivotFractionY = if (placement.openAbove) 1f else 0f,
                            )
                        }
                        .liquidGlassSurface(
                            shape = shape,
                            backgroundColor = qColors.surfaceElevated,
                            borderColor = qColors.uniformBorder,
                            blurRadius = qColors.glassBlurDp.dp,
                            elevation = 12.dp,
                        )
                        .clickable(
                            interactionSource = remember { MutableInteractionSource() },
                            indication = null,
                            onClick = {},
                        ),
                ) {
                    if (prompt.isMultiple || prompt.title.isNotBlank()) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = 14.dp, vertical = 9.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Text(
                                text = prompt.title.ifBlank { "Choose option" },
                                color = qColors.textSecondary,
                                fontSize = 11.5.sp,
                                fontWeight = FontWeight.SemiBold,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                modifier = Modifier.weight(1f),
                            )
                            if (prompt.isMultiple) {
                                Box(
                                    modifier = Modifier
                                        .glassCard(
                                            shape = RoundedCornerShape(999.dp),
                                            backgroundColor = qColors.spaceAccent.copy(alpha = 0.22f),
                                            borderColor = qColors.spaceAccent.copy(alpha = 0.55f),
                                        )
                                        .bounceClick {
                                            haptics.confirm()
                                            onDismissPrompt()
                                            prompt.onConfirm(selectedIds.toList())
                                        }
                                        .padding(horizontal = 10.dp, vertical = 3.dp),
                                ) {
                                    Text("Done", color = qColors.spaceAccent, fontSize = 11.5.sp, fontWeight = FontWeight.Bold)
                                }
                            }
                        }
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(0.5.dp)
                                .background(Color.White.copy(alpha = 0.10f)),
                        )
                    }

                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .verticalScroll(rememberScrollState()),
                    ) {
                        if (prompt.message.isNotBlank()) {
                            Text(
                                text = prompt.message,
                                color = qColors.textSecondary,
                                fontSize = 11.5.sp,
                                modifier = Modifier.padding(horizontal = 14.dp, vertical = 7.dp),
                            )
                        }
                        prompt.items.forEachIndexed { idx, item ->
                            if (item.isSeparator) {
                                Box(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(horizontal = 12.dp, vertical = 3.dp)
                                        .height(0.5.dp)
                                        .background(Color.White.copy(alpha = 0.14f)),
                                )
                            } else {
                                val isSelected = selectedIds.contains(item.id)
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .background(
                                            if (isSelected) qColors.spaceAccent.copy(alpha = 0.14f)
                                            else Color.Transparent,
                                        )
                                        .clickable(enabled = !item.disabled) {
                                            haptics.segmentSwitch()
                                            if (prompt.isMultiple) {
                                                if (isSelected) selectedIds.remove(item.id)
                                                else selectedIds.add(item.id)
                                            } else {
                                                onDismissPrompt()
                                                prompt.onConfirm(listOf(item.id))
                                            }
                                        }
                                        .padding(horizontal = 14.dp, vertical = 10.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                ) {
                                    Text(
                                        text = item.label,
                                        color = when {
                                            item.disabled -> qColors.textSecondary.copy(alpha = 0.45f)
                                            isSelected -> qColors.spaceAccent
                                            else -> qColors.textPrimary
                                        },
                                        fontSize = 13.5.sp,
                                        fontWeight = if (isSelected) FontWeight.SemiBold else FontWeight.Normal,
                                        maxLines = 2,
                                        overflow = TextOverflow.Ellipsis,
                                        modifier = Modifier.weight(1f),
                                    )
                                    if (isSelected) {
                                        Spacer(Modifier.size(6.dp))
                                        Icon(
                                            imageVector = Icons.Rounded.Check,
                                            contentDescription = null,
                                            tint = qColors.spaceAccent,
                                            modifier = Modifier.size(16.dp),
                                        )
                                    }
                                }
                                if (idx < prompt.items.lastIndex && !prompt.items[idx + 1].isSeparator) {
                                    Box(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .padding(horizontal = 14.dp)
                                            .height(0.5.dp)
                                            .background(Color.White.copy(alpha = 0.08f)),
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
