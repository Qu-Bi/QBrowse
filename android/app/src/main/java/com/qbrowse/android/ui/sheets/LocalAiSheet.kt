package com.qbrowse.android.ui.sheets

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.Send
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.Bolt
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.Download
import androidx.compose.material.icons.rounded.Info
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.text.PlatformTextStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.qbrowse.android.model.GeminiNanoAvailability
import com.qbrowse.android.model.LocalAiTier
import com.qbrowse.android.theme.LocalQBrowseColors
import com.qbrowse.android.theme.bounceClick
import com.qbrowse.android.theme.glassCard
import com.qbrowse.android.ui.components.SlidingPillSwitcher

@Composable
fun LocalAiSheet(
    tier: LocalAiTier,
    pageTitle: String,
    isGenerating: Boolean,
    responseText: String,
    engineStatusLabel: String = "",
    geminiNanoAvailability: GeminiNanoAvailability = GeminiNanoAvailability.CHECKING,
    gemmaModelLoaded: Boolean = false,
    isDownloadingModel: Boolean = false,
    downloadProgress: Float = 0f,
    downloadDetail: String = "",
    onSelectTier: (LocalAiTier) -> Unit = {},
    onDownloadModel: () -> Unit = {},
    onImportModel: () -> Unit = {},
    onCancelDownload: () -> Unit = {},
    onDeleteModel: () -> Unit = {},
    onClearResponse: () -> Unit = {},
    onAskAi: (String) -> Unit,
    onDismiss: () -> Unit,
) {
    val qColors = LocalQBrowseColors.current
    var prompt by remember { mutableStateOf("") }

    GlassSheetContainer(
        title = "QBrowse Local AI",
        onDismiss = onDismiss,
        leadingIcon = {
            Icon(Icons.Rounded.AutoAwesome, contentDescription = null, tint = qColors.spaceAccent, modifier = Modifier.size(20.dp))
        },
        headerActions = {
            if (responseText.isNotBlank()) {
                Box(
                    modifier = Modifier
                        .size(30.dp)
                        .glassCard(
                            shape = CircleShape,
                            backgroundColor = qColors.surfaceCard,
                            borderColor = qColors.uniformBorder,
                        )
                        .bounceClick { onClearResponse() },
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(Icons.Rounded.DeleteOutline, contentDescription = "Clear", tint = qColors.textSecondary, modifier = Modifier.size(16.dp))
                }
            }
        },
    ) {
        SlidingPillSwitcher(
            items = listOf(
                LocalAiTier.GEMINI_NANO to "Gemini Nano",
                LocalAiTier.GEMMA_3_1B to "Compact LLM",
                LocalAiTier.READER_FAST to "Reader Fast",
            ),
            selected = tier,
            onSelect = onSelectTier,
            modifier = Modifier.fillMaxWidth(),
            heightDp = 36,
            fontSizeSp = 11f,
        )

        Spacer(Modifier.height(6.dp))
        val statusText = buildString {
            append("${tier.label} • ${tier.footprint}")
            if (engineStatusLabel.isNotBlank()) append(" • $engineStatusLabel")
        }
        Text(statusText, color = qColors.textSecondary, fontSize = 11.sp)

        AnimatedVisibility(visible = tier == LocalAiTier.GEMINI_NANO) {
            Column(modifier = Modifier.fillMaxWidth().padding(top = 8.dp)) {
                when (geminiNanoAvailability) {
                    GeminiNanoAvailability.UNAVAILABLE -> {
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .glassCard(
                                    shape = RoundedCornerShape(14.dp),
                                    backgroundColor = qColors.surfaceCard,
                                    borderColor = qColors.uniformBorder,
                                )
                                .padding(12.dp),
                            verticalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                            ) {
                                Icon(
                                    Icons.Rounded.Info,
                                    contentDescription = null,
                                    tint = qColors.spaceAccent,
                                    modifier = Modifier.size(15.dp),
                                )
                                Text(
                                    text = "Gemini Nano 3rd-party API unavailable",
                                    color = qColors.textPrimary,
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.SemiBold,
                                )
                            }
                            Text(
                                text = "Google limits third-party AICore access to supported devices and Android builds.",
                                color = qColors.textSecondary,
                                fontSize = 11.sp,
                                lineHeight = 15.sp,
                            )
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .glassCard(
                                        shape = RoundedCornerShape(999.dp),
                                        backgroundColor = qColors.spaceAccent.copy(alpha = 0.16f),
                                        borderColor = qColors.spaceAccent.copy(alpha = 0.45f),
                                    )
                                    .bounceClick { onSelectTier(LocalAiTier.GEMMA_3_1B) }
                                    .padding(horizontal = 12.dp, vertical = 8.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.Center,
                            ) {
                                Icon(
                                    Icons.Rounded.Bolt,
                                    contentDescription = null,
                                    tint = qColors.spaceAccent,
                                    modifier = Modifier.size(15.dp),
                                )
                                Spacer(Modifier.width(5.dp))
                                Text(
                                    text = "Switch to Compact LLM",
                                    color = qColors.spaceAccent,
                                    fontSize = 11.5.sp,
                                    fontWeight = FontWeight.Bold,
                                )
                            }
                        }
                    }
                    GeminiNanoAvailability.AVAILABLE -> {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .glassCard(
                                    shape = RoundedCornerShape(14.dp),
                                    backgroundColor = qColors.shieldGreen.copy(alpha = 0.10f),
                                    borderColor = qColors.shieldGreen.copy(alpha = 0.30f),
                                )
                                .padding(horizontal = 12.dp, vertical = 8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Icon(Icons.Rounded.CheckCircle, contentDescription = null, tint = qColors.shieldGreen, modifier = Modifier.size(15.dp))
                            Spacer(Modifier.width(6.dp))
                            Text("Gemini Nano (AICore) ready on-device", color = qColors.textPrimary, fontSize = 11.5.sp, fontWeight = FontWeight.Medium)
                        }
                    }
                    GeminiNanoAvailability.DOWNLOADABLE -> {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .glassCard(
                                    shape = RoundedCornerShape(14.dp),
                                    backgroundColor = qColors.spaceAccent.copy(alpha = 0.12f),
                                    borderColor = qColors.spaceAccent.copy(alpha = 0.32f),
                                )
                                .padding(horizontal = 12.dp, vertical = 8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Icon(Icons.Rounded.Download, contentDescription = null, tint = qColors.spaceAccent, modifier = Modifier.size(15.dp))
                            Spacer(Modifier.width(6.dp))
                            Text("Gemini Nano downloadable via AICore on first prompt", color = qColors.textPrimary, fontSize = 11.5.sp, fontWeight = FontWeight.Medium)
                        }
                    }
                    GeminiNanoAvailability.CHECKING -> Unit
                }
            }
        }

        AnimatedVisibility(visible = tier == LocalAiTier.GEMMA_3_1B) {
            Column(modifier = Modifier.fillMaxWidth().padding(top = 8.dp)) {
                when {
                    isDownloadingModel -> {
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .glassCard(shape = RoundedCornerShape(14.dp), backgroundColor = qColors.surfaceCard)
                                .padding(12.dp),
                            verticalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween,
                            ) {
                                Text(
                                    text = downloadDetail.ifBlank { "Downloading on-device LLM…" },
                                    color = qColors.textPrimary,
                                    fontSize = 11.5.sp,
                                    fontWeight = FontWeight.SemiBold,
                                )
                                Box(
                                    modifier = Modifier
                                        .glassCard(
                                            shape = RoundedCornerShape(999.dp),
                                            backgroundColor = qColors.dangerRed.copy(alpha = 0.14f),
                                            borderColor = qColors.dangerRed.copy(alpha = 0.35f),
                                        )
                                        .bounceClick { onCancelDownload() }
                                        .padding(horizontal = 9.dp, vertical = 4.dp),
                                ) {
                                    Row(verticalAlignment = Alignment.CenterVertically) {
                                        Icon(Icons.Rounded.Close, contentDescription = null, tint = qColors.dangerRed, modifier = Modifier.size(12.dp))
                                        Spacer(Modifier.width(3.dp))
                                        Text("Cancel", color = qColors.dangerRed, fontSize = 10.5.sp, fontWeight = FontWeight.SemiBold)
                                    }
                                }
                            }
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(5.dp)
                                    .clip(CircleShape)
                                    .background(Color.White.copy(alpha = 0.08f)),
                            ) {
                                Box(
                                    modifier = Modifier
                                        .fillMaxWidth(downloadProgress.coerceIn(0.02f, 1f))
                                        .height(5.dp)
                                        .clip(CircleShape)
                                        .background(qColors.spaceAccent),
                                )
                            }
                        }
                    }
                    !gemmaModelLoaded -> {
                        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .glassCard(
                                        shape = RoundedCornerShape(14.dp),
                                        backgroundColor = qColors.spaceAccent.copy(alpha = 0.16f),
                                        borderColor = qColors.spaceAccent.copy(alpha = 0.45f),
                                    )
                                    .bounceClick { onDownloadModel() }
                                    .padding(horizontal = 14.dp, vertical = 10.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.Center,
                            ) {
                                Icon(Icons.Rounded.Download, contentDescription = null, tint = qColors.spaceAccent, modifier = Modifier.size(16.dp))
                                Spacer(Modifier.width(7.dp))
                                Text(
                                    text = "Download Compact LLM (~500 MB)",
                                    color = qColors.spaceAccent,
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.Bold,
                                )
                            }
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .glassCard(
                                        shape = RoundedCornerShape(14.dp),
                                        backgroundColor = qColors.surfaceCard,
                                        borderColor = qColors.uniformBorder,
                                    )
                                    .bounceClick { onImportModel() }
                                    .padding(horizontal = 14.dp, vertical = 9.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.Center,
                            ) {
                                Icon(Icons.Rounded.Bolt, contentDescription = null, tint = qColors.textSecondary, modifier = Modifier.size(15.dp))
                                Spacer(Modifier.width(6.dp))
                                Text(
                                    text = "Import Local .task Model",
                                    color = qColors.textPrimary,
                                    fontSize = 11.5.sp,
                                    fontWeight = FontWeight.SemiBold,
                                )
                            }
                        }
                    }
                    else -> {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .glassCard(
                                    shape = RoundedCornerShape(14.dp),
                                    backgroundColor = qColors.shieldGreen.copy(alpha = 0.10f),
                                    borderColor = qColors.shieldGreen.copy(alpha = 0.30f),
                                )
                                .padding(horizontal = 12.dp, vertical = 8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Icon(Icons.Rounded.CheckCircle, contentDescription = null, tint = qColors.shieldGreen, modifier = Modifier.size(15.dp))
                                Spacer(Modifier.width(6.dp))
                                Text("Local LLM Ready (Auto-unloads in 45s)", color = qColors.textPrimary, fontSize = 11.5.sp, fontWeight = FontWeight.Medium)
                            }
                            Text(
                                text = "Remove",
                                color = qColors.dangerRed,
                                fontSize = 11.sp,
                                fontWeight = FontWeight.SemiBold,
                                modifier = Modifier.bounceClick { onDeleteModel() },
                            )
                        }
                    }
                }
            }
        }

        Spacer(Modifier.height(10.dp))

        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            listOf("Summarize", "Key Points", "Explain").forEach { action ->
                Box(
                    modifier = Modifier
                        .weight(1f)
                        .glassCard(
                            shape = RoundedCornerShape(999.dp),
                            backgroundColor = qColors.spaceAccent.copy(alpha = 0.16f),
                            borderColor = qColors.spaceAccent.copy(alpha = 0.45f),
                        )
                        .bounceClick { onAskAi("$action: $pageTitle") }
                        .padding(vertical = 8.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        text = action,
                        color = qColors.spaceAccent,
                        fontSize = 11.5.sp,
                        fontWeight = FontWeight.SemiBold,
                        textAlign = TextAlign.Center,
                        maxLines = 1,
                    )
                }
            }
        }

        Spacer(Modifier.height(12.dp))

        Box(
            modifier = Modifier
                .fillMaxWidth()
                .weight(1f, fill = false)
                .heightIn(min = 110.dp, max = 250.dp)
                .glassCard(
                    shape = RoundedCornerShape(18.dp),
                    backgroundColor = qColors.surfaceCard,
                    borderColor = qColors.uniformBorder,
                )
                .padding(14.dp),
        ) {
            if (isGenerating) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    CircularProgressIndicator(modifier = Modifier.size(16.dp), strokeWidth = 2.dp, color = qColors.spaceAccent)
                    Spacer(Modifier.width(10.dp))
                    Text(engineStatusLabel.ifBlank { "Extracting & reasoning on-device…" }, color = qColors.textSecondary, fontSize = 13.sp)
                }
            } else {
                Text(
                    text = responseText.ifBlank {
                        "On-device Local AI ready.\n\n• 0% idle RAM/battery: model unloads automatically after 45s.\n• Uses Rust qbrowse-reader pre-extraction for instant summaries."
                    },
                    color = qColors.textPrimary,
                    fontSize = 13.sp,
                    lineHeight = 20.sp,
                    modifier = Modifier.verticalScroll(rememberScrollState()),
                )
            }
        }

        Spacer(Modifier.height(10.dp))

        fun submitPrompt() {
            if (prompt.isNotBlank()) {
                onAskAi(prompt)
                prompt = ""
            }
        }
        val inputStyle = TextStyle(
            color = qColors.textPrimary,
            fontSize = 13.sp,
            lineHeight = 18.sp,
            platformStyle = PlatformTextStyle(includeFontPadding = false),
        )
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .glassCard(
                    shape = RoundedCornerShape(22.dp),
                    backgroundColor = qColors.surfaceCard,
                    borderColor = qColors.uniformBorder,
                )
                .padding(horizontal = 14.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            BasicTextField(
                value = prompt,
                onValueChange = { prompt = it },
                singleLine = true,
                textStyle = inputStyle,
                cursorBrush = SolidColor(qColors.spaceAccent),
                keyboardOptions = KeyboardOptions(imeAction = ImeAction.Send),
                keyboardActions = KeyboardActions(onSend = { submitPrompt() }),
                modifier = Modifier.weight(1f),
                decorationBox = { innerTextField ->
                    Box(contentAlignment = Alignment.CenterStart) {
                        if (prompt.isEmpty()) {
                            Text(
                                text = "Ask about this page locally…",
                                style = inputStyle.copy(color = qColors.textSecondary),
                            )
                        }
                        innerTextField()
                    }
                },
            )
            Spacer(Modifier.width(8.dp))
            Box(
                modifier = Modifier
                    .size(32.dp)
                    .glassCard(
                        shape = CircleShape,
                        backgroundColor = qColors.spaceAccent.copy(alpha = 0.20f),
                        borderColor = qColors.spaceAccent.copy(alpha = 0.52f),
                    )
                    .bounceClick { submitPrompt() },
                contentAlignment = Alignment.Center,
            ) {
                Icon(Icons.AutoMirrored.Rounded.Send, contentDescription = "Ask", tint = qColors.spaceAccent, modifier = Modifier.size(16.dp))
            }
        }
    }
}
