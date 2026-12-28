package com.qbrowse.android.ui.components

import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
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
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.GraphicEq
import androidx.compose.material.icons.rounded.Stop
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.heightIn
import androidx.compose.material.icons.rounded.BookmarkAdded
import androidx.compose.material.icons.rounded.DownloadForOffline
import androidx.compose.ui.layout.ContentScale
import coil.compose.AsyncImage
import coil.request.ImageRequest
import com.qbrowse.android.i18n.LocalQStrings
import com.qbrowse.android.model.ReaderContent
import java.io.File
import com.qbrowse.android.theme.LocalQBrowseColors
import com.qbrowse.android.theme.bounceClick
import com.qbrowse.android.theme.glassCard
import com.qbrowse.android.theme.qStatusBarsPadding
import java.util.Locale

private enum class ReaderThemeMode(val label: String, val bg: Color, val fg: Color, val muted: Color) {
    DARK("Dark", Color(0xFF0C0F14), Color(0xFFF3F4F6), Color(0xFF9CA3AF)),
    SEPIA("Sepia", Color(0xFFF4ECD8), Color(0xFF2B2118), Color(0xFF6B5B4B)),
    LIGHT("Light", Color(0xFFFAFAFA), Color(0xFF18181B), Color(0xFF52525B)),
    OLED("OLED", Color(0xFF000000), Color(0xFFFFFFFF), Color(0xFFA1A1AA)),
}

private enum class ReaderFontChoice(val label: String, val family: FontFamily) {
    SANS("Sans", FontFamily.SansSerif),
    SERIF("Serif", FontFamily.Serif),
    MONO("Mono", FontFamily.Monospace),
}

@Composable
fun ReaderOverlay(
    content: ReaderContent,
    isSavingOffline: Boolean = false,
    onSaveOffline: () -> Unit = {},
    onSummarizeWithAi: () -> Unit,
    onClose: () -> Unit,
) {
    val qColors = LocalQBrowseColors.current
    val s = LocalQStrings.current
    val context = LocalContext.current
    var fontSizeSp by remember { mutableIntStateOf(17) }
    var readerTheme by remember {
        mutableStateOf(if (qColors.isAmoled) ReaderThemeMode.OLED else ReaderThemeMode.DARK)
    }
    var fontChoice by remember { mutableStateOf(ReaderFontChoice.SERIF) }
    var isSpeaking by remember { mutableStateOf(false) }
    var speechRate by remember { mutableFloatStateOf(1.0f) }
    var activeParagraphIdx by remember { mutableIntStateOf(-1) }

    val tts = remember(context) {
        var engine: TextToSpeech? = null
        engine = TextToSpeech(context) { status ->
            if (status == TextToSpeech.SUCCESS) {
                engine?.language = Locale.getDefault()
            }
        }
        engine
    }

    DisposableEffect(tts) {
        val mainHandler = android.os.Handler(android.os.Looper.getMainLooper())
        tts.setOnUtteranceProgressListener(
            object : UtteranceProgressListener() {
                override fun onStart(utteranceId: String?) {
                    val idx = utteranceId?.removePrefix("qbrowse_reader_")?.toIntOrNull()
                    if (idx != null) {
                        mainHandler.post { activeParagraphIdx = idx - 1 }
                    }
                }
                override fun onDone(utteranceId: String?) {
                    if (utteranceId == "qbrowse_reader_end") {
                        mainHandler.post {
                            isSpeaking = false
                            activeParagraphIdx = -1
                        }
                    }
                }
                @Deprecated("Deprecated in Java")
                override fun onError(utteranceId: String?) {
                    mainHandler.post {
                        isSpeaking = false
                        activeParagraphIdx = -1
                    }
                }
            },
        )
        onDispose {
            runCatching {
                tts.stop()
                tts.shutdown()
            }
        }
    }

    fun toggleReadAloud() {
        if (isSpeaking) {
            tts.stop()
            isSpeaking = false
            activeParagraphIdx = -1
        } else {
            val blocks = listOf(content.title) + content.paragraphs
            if (blocks.isEmpty()) return
            isSpeaking = true
            activeParagraphIdx = -1
            tts.setSpeechRate(speechRate)
            tts.stop()
            blocks.forEachIndexed { idx, text ->
                val uid = if (idx == blocks.lastIndex) "qbrowse_reader_end" else "qbrowse_reader_$idx"
                tts.speak(text, TextToSpeech.QUEUE_ADD, null, uid)
            }
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(readerTheme.bg)
            .qStatusBarsPadding()
            .navigationBarsPadding(),
    ) {
        val chromeBg = readerTheme.fg.copy(alpha = 0.08f)
        val chromeBorder = readerTheme.fg.copy(alpha = 0.16f)
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 14.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Row(
                modifier = Modifier
                    .weight(1f)
                    .horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Box(
                    modifier = Modifier
                        .glassCard(shape = RoundedCornerShape(999.dp), backgroundColor = chromeBg, borderColor = chromeBorder)
                        .bounceClick { fontSizeSp = (fontSizeSp - 2).coerceAtLeast(13) }
                        .padding(horizontal = 10.dp, vertical = 6.dp),
                ) {
                    Text("A-", color = readerTheme.fg, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                }
                Box(
                    modifier = Modifier
                        .glassCard(shape = RoundedCornerShape(999.dp), backgroundColor = chromeBg, borderColor = chromeBorder)
                        .bounceClick { fontSizeSp = (fontSizeSp + 2).coerceAtMost(24) }
                        .padding(horizontal = 10.dp, vertical = 6.dp),
                ) {
                    Text("A+", color = readerTheme.fg, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                }
                Box(
                    modifier = Modifier
                        .glassCard(shape = RoundedCornerShape(999.dp), backgroundColor = chromeBg, borderColor = chromeBorder)
                        .bounceClick {
                            val entries = ReaderFontChoice.entries
                            fontChoice = entries[(fontChoice.ordinal + 1) % entries.size]
                        }
                        .padding(horizontal = 10.dp, vertical = 6.dp),
                ) {
                    Text(fontChoice.label, color = readerTheme.fg, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                }
                Row(
                    modifier = Modifier
                        .glassCard(
                            shape = RoundedCornerShape(999.dp),
                            backgroundColor = if (isSpeaking) qColors.spaceAccent.copy(alpha = 0.24f) else chromeBg,
                            borderColor = if (isSpeaking) qColors.spaceAccent else chromeBorder,
                        )
                        .bounceClick { toggleReadAloud() }
                        .padding(horizontal = 10.dp, vertical = 6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Icon(
                        imageVector = if (isSpeaking) Icons.Rounded.Stop else Icons.Rounded.GraphicEq,
                        contentDescription = "Read Aloud",
                        tint = if (isSpeaking) qColors.spaceAccent else readerTheme.fg,
                        modifier = Modifier.size(14.dp),
                    )
                    Spacer(Modifier.width(4.dp))
                    Text(
                        text = if (isSpeaking) s.readerStop else s.readerListen,
                        color = if (isSpeaking) qColors.spaceAccent else readerTheme.fg,
                        fontSize = 12.sp,
                        fontWeight = FontWeight.SemiBold,
                    )
                }
                if (isSpeaking) {
                    Box(
                        modifier = Modifier
                            .glassCard(shape = RoundedCornerShape(999.dp), backgroundColor = chromeBg, borderColor = chromeBorder)
                            .bounceClick {
                                val speeds = listOf(0.8f, 1.0f, 1.25f, 1.5f, 2.0f)
                                val next = speeds[(speeds.indexOfFirst { it == speechRate }.coerceAtLeast(0) + 1) % speeds.size]
                                speechRate = next
                                tts.setSpeechRate(next)
                            }
                            .padding(horizontal = 9.dp, vertical = 6.dp),
                    ) {
                        Text("${speechRate}x", color = qColors.spaceAccent, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                    }
                }
                Row(
                    modifier = Modifier
                        .glassCard(
                            shape = RoundedCornerShape(999.dp),
                            backgroundColor = qColors.spaceAccent.copy(alpha = 0.16f),
                            borderColor = qColors.spaceAccent.copy(alpha = 0.45f),
                        )
                        .bounceClick { onSummarizeWithAi() }
                        .padding(horizontal = 10.dp, vertical = 6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Icon(
                        imageVector = Icons.Rounded.AutoAwesome,
                        contentDescription = null,
                        tint = qColors.spaceAccent,
                        modifier = Modifier.size(13.dp),
                    )
                    Spacer(Modifier.width(4.dp))
                    Text(s.readerAi, color = qColors.spaceAccent, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                }
                if (content.url.startsWith("http://", true) || content.url.startsWith("https://", true)) {
                    Row(
                        modifier = Modifier
                            .glassCard(
                                shape = RoundedCornerShape(999.dp),
                                backgroundColor = if (content.isSavedOffline) qColors.shieldGreen.copy(alpha = 0.16f) else chromeBg,
                                borderColor = if (content.isSavedOffline) qColors.shieldGreen.copy(alpha = 0.45f) else chromeBorder,
                            )
                            .bounceClick { if (!isSavingOffline) onSaveOffline() }
                            .padding(horizontal = 10.dp, vertical = 6.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Icon(
                            imageVector = if (content.isSavedOffline) Icons.Rounded.BookmarkAdded else Icons.Rounded.DownloadForOffline,
                            contentDescription = s.saveOffline,
                            tint = if (content.isSavedOffline) qColors.shieldGreen else readerTheme.fg,
                            modifier = Modifier.size(13.dp),
                        )
                    }
                }
            }

            IconButton(onClick = onClose, modifier = Modifier.size(34.dp)) {
                Icon(Icons.Rounded.Close, contentDescription = "Close Reader", tint = readerTheme.fg)
            }
        }

        // Reader Theme Pill Switcher
        Box(modifier = Modifier.padding(horizontal = 16.dp, vertical = 2.dp)) {
            SlidingPillSwitcher(
                items = ReaderThemeMode.entries.map { it to it.label },
                selected = readerTheme,
                onSelect = { readerTheme = it },
                modifier = Modifier.fillMaxWidth(),
                heightDp = 32,
                fontSizeSp = 11f,
                compact = true,
            )
        }

        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 22.dp, vertical = 14.dp),
        ) {
            if (content.siteName.isNotBlank()) {
                Text(
                    text = "${content.siteName} • ${content.readingTimeMinutes} min read",
                    color = qColors.spaceAccent,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.SemiBold,
                    fontFamily = fontChoice.family,
                )
                Spacer(Modifier.height(8.dp))
            }
            Text(
                text = content.title,
                color = readerTheme.fg,
                fontSize = 25.sp,
                lineHeight = 32.sp,
                fontWeight = FontWeight.Bold,
                fontFamily = fontChoice.family,
            )
            if (content.byline.isNotBlank()) {
                Spacer(Modifier.height(6.dp))
                Text(content.byline, color = readerTheme.muted, fontSize = 13.sp, fontFamily = fontChoice.family)
            }
            val heroModel: Any? = content.leadImageLocalPath.takeIf { it.isNotBlank() && File(it).exists() }?.let { File(it) }
                ?: content.leadImageUrl.takeIf { it.isNotBlank() }
            if (heroModel != null) {
                Spacer(Modifier.height(14.dp))
                AsyncImage(
                    model = ImageRequest.Builder(context).data(heroModel).crossfade(true).build(),
                    contentDescription = content.title,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 140.dp, max = 260.dp)
                        .clip(RoundedCornerShape(16.dp))
                        .border(0.75.dp, readerTheme.muted.copy(alpha = 0.22f), RoundedCornerShape(16.dp)),
                )
            }
            Spacer(Modifier.height(20.dp))
            content.paragraphs.forEachIndexed { idx, para ->
                val isCurrentPara = isSpeaking && idx == activeParagraphIdx
                Text(
                    text = para,
                    color = if (isCurrentPara) readerTheme.fg else readerTheme.fg.copy(alpha = 0.92f),
                    fontSize = fontSizeSp.sp,
                    lineHeight = (fontSizeSp * 1.58f).sp,
                    fontFamily = fontChoice.family,
                    modifier = Modifier
                        .fillMaxWidth()
                        .then(
                            if (isCurrentPara) {
                                Modifier
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(qColors.spaceAccent.copy(alpha = 0.14f))
                                    .padding(horizontal = 10.dp, vertical = 6.dp)
                            } else {
                                Modifier
                            },
                        ),
                )
                Spacer(Modifier.height(14.dp))
                val inlineImages = content.images.filter { it.afterParagraphIndex == idx }
                inlineImages.forEach { img ->
                    val imgModel: Any? = img.localPath.takeIf { it.isNotBlank() && File(it).exists() }?.let { File(it) }
                        ?: img.remoteUrl.takeIf { it.isNotBlank() }
                    if (imgModel != null) {
                        AsyncImage(
                            model = ImageRequest.Builder(context).data(imgModel).crossfade(true).build(),
                            contentDescription = img.alt,
                            contentScale = ContentScale.FillWidth,
                            modifier = Modifier
                                .fillMaxWidth()
                                .heightIn(max = 320.dp)
                                .clip(RoundedCornerShape(14.dp))
                                .border(0.75.dp, readerTheme.muted.copy(alpha = 0.18f), RoundedCornerShape(14.dp)),
                        )
                        if (img.alt.isNotBlank()) {
                            Spacer(Modifier.height(4.dp))
                            Text(
                                text = img.alt,
                                color = readerTheme.muted,
                                fontSize = 11.5.sp,
                                fontFamily = fontChoice.family,
                            )
                        }
                        Spacer(Modifier.height(14.dp))
                    }
                }
            }
            Spacer(Modifier.height(48.dp))
        }
    }
}
