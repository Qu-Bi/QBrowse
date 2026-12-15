package com.qbrowse.android.ui.sheets

import android.util.Base64
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.Palette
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
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.PlatformTextStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.qbrowse.android.model.AddressBarPosition
import com.qbrowse.android.model.SurfaceMode
import com.qbrowse.android.model.TabSwitcherLayout
import com.qbrowse.android.model.WallpaperPreset
import com.qbrowse.android.theme.LocalQBrowseColors
import com.qbrowse.android.theme.bounceClick
import com.qbrowse.android.theme.glassCard
import com.qbrowse.android.ui.components.SlidingPillSwitcher
import org.json.JSONObject

private data class StudioPreset(
    val name: String,
    val accentHex: String,
    val surfaceMode: SurfaceMode,
    val blurDp: Float,
    val tintOpacity: Float,
    val wallpaperPreset: WallpaperPreset,
)

private val STUDIO_PRESETS = listOf(
    StudioPreset("QBrowse Gold", "#D4BC94", SurfaceMode.LIQUID_GLASS, 22f, 0.46f, WallpaperPreset.QBROWSE_GOLD),
    StudioPreset("Midnight Aurora", "#38BDF8", SurfaceMode.LIQUID_GLASS, 24f, 0.44f, WallpaperPreset.MIDNIGHT_AURORA),
    StudioPreset("Cyber Emerald", "#10B981", SurfaceMode.LIQUID_GLASS, 22f, 0.46f, WallpaperPreset.OBSIDIAN_GLASS),
    StudioPreset("Royal Violet", "#A855F7", SurfaceMode.LIQUID_GLASS, 26f, 0.42f, WallpaperPreset.DEEP_AMETHYST),
    StudioPreset("Obsidian AMOLED", "#D4BC94", SurfaceMode.AMOLED, 12f, 0.65f, WallpaperPreset.PURE_BLACK),
    StudioPreset("Eco Slate", "#60A5FA", SurfaceMode.ECO, 12f, 0.55f, WallpaperPreset.OBSIDIAN_GLASS),
)

private val STUDIO_ACCENTS = listOf("#D4BC94", "#3B82F6", "#10B981", "#8B5CF6", "#F43F5E", "#F97316", "#06B6D4")

@Composable
fun PresetStudioSheet(
    surfaceMode: SurfaceMode,
    userAccentHex: String,
    glassBlurDp: Float,
    glassTintOpacity: Float,
    addressBarPosition: AddressBarPosition,
    tabSwitcherLayout: TabSwitcherLayout,
    onSetSurfaceMode: (SurfaceMode) -> Unit,
    onSetUserAccentHex: (String) -> Unit,
    onSetGlassBlurDp: (Float) -> Unit,
    onSetGlassTintOpacity: (Float) -> Unit,
    onSetAddressBarPosition: (AddressBarPosition) -> Unit,
    onSetTabLayout: (TabSwitcherLayout) -> Unit,
    onSelectWallpaperPreset: (WallpaperPreset) -> Unit,
    onToast: (String) -> Unit,
    onDismiss: () -> Unit,
) {
    val qColors = LocalQBrowseColors.current
    val clipboard = LocalClipboardManager.current
    var importInput by remember { mutableStateOf("") }

    fun encodeCurrentThemeCode(): String {
        val obj = JSONObject()
            .put("accentColor", userAccentHex)
            .put("surfaceMode", surfaceMode.name)
            .put("glassBlurDp", glassBlurDp.toDouble())
            .put("glassTintOpacity", glassTintOpacity.toDouble())
            .put("addressBarPosition", addressBarPosition.name)
            .put("tabLayout", tabSwitcherLayout.name)
        val b64 = Base64.encodeToString(obj.toString().toByteArray(Charsets.UTF_8), Base64.NO_WRAP)
        return "QB1:$b64"
    }

    fun applyThemeCode(raw: String) {
        val trimmed = raw.trim()
        if (trimmed.isBlank()) {
            onToast("Paste a QB1: theme code first")
            return
        }
        val ok = runCatching {
            val jsonStr = if (trimmed.startsWith("QB1:", ignoreCase = true)) {
                String(Base64.decode(trimmed.substring(4), Base64.DEFAULT), Charsets.UTF_8)
            } else {
                trimmed
            }
            val obj = JSONObject(jsonStr)
            obj.optString("accentColor").takeIf { it.startsWith("#") && it.length == 7 }?.let(onSetUserAccentHex)
            obj.optString("surfaceMode").takeIf { it.isNotBlank() }?.let {
                runCatching { SurfaceMode.valueOf(it) }.getOrNull()?.let(onSetSurfaceMode)
            }
            if (obj.has("glassBlurDp")) {
                onSetGlassBlurDp(obj.optDouble("glassBlurDp", glassBlurDp.toDouble()).toFloat().coerceIn(8f, 34f))
            }
            if (obj.has("glassTintOpacity")) {
                onSetGlassTintOpacity(obj.optDouble("glassTintOpacity", glassTintOpacity.toDouble()).toFloat().coerceIn(0.22f, 0.80f))
            }
            obj.optString("addressBarPosition").takeIf { it.isNotBlank() }?.let {
                runCatching { AddressBarPosition.valueOf(it) }.getOrNull()?.let(onSetAddressBarPosition)
            }
            obj.optString("tabLayout").takeIf { it.isNotBlank() }?.let {
                runCatching { TabSwitcherLayout.valueOf(it) }.getOrNull()?.let(onSetTabLayout)
            }
            true
        }.getOrDefault(false)
        if (ok) {
            importInput = ""
            onToast("Applied theme preset code")
        } else {
            onToast("Invalid theme code")
        }
    }

    GlassSheetContainer(
        title = "Preset Studio",
        onDismiss = onDismiss,
        leadingIcon = {
            Icon(Icons.Rounded.Palette, contentDescription = null, tint = qColors.spaceAccent, modifier = Modifier.size(19.dp))
        },
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .imePadding()
                .verticalScroll(rememberScrollState()),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text("CURATED PRESETS", color = qColors.textSecondary, fontSize = 10.5.sp, fontWeight = FontWeight.Bold)
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                STUDIO_PRESETS.chunked(2).forEach { pair ->
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        pair.forEach { preset ->
                            val accent = runCatching { Color(android.graphics.Color.parseColor(preset.accentHex)) }.getOrDefault(qColors.spaceAccent)
                            val isSelected = userAccentHex.equals(preset.accentHex, ignoreCase = true) && surfaceMode == preset.surfaceMode
                            Row(
                                modifier = Modifier
                                    .weight(1f)
                                    .glassCard(
                                        shape = RoundedCornerShape(14.dp),
                                        backgroundColor = if (isSelected) accent.copy(alpha = 0.16f) else qColors.surfaceCard,
                                        borderColor = if (isSelected) accent else qColors.uniformBorder,
                                    )
                                    .bounceClick {
                                        onSetSurfaceMode(preset.surfaceMode)
                                        onSetUserAccentHex(preset.accentHex)
                                        onSetGlassBlurDp(preset.blurDp)
                                        onSetGlassTintOpacity(preset.tintOpacity)
                                        onSelectWallpaperPreset(preset.wallpaperPreset)
                                        onToast("Applied ${preset.name}")
                                    }
                                    .padding(horizontal = 11.dp, vertical = 10.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                Box(
                                    modifier = Modifier
                                        .size(16.dp)
                                        .clip(CircleShape)
                                        .background(accent),
                                )
                                Text(preset.name, color = qColors.textPrimary, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                            }
                        }
                    }
                }
            }

            Text("SURFACE & ACCENT", color = qColors.textSecondary, fontSize = 10.5.sp, fontWeight = FontWeight.Bold)
            SlidingPillSwitcher(
                items = SurfaceMode.entries.map { it to it.label },
                selected = surfaceMode,
                onSelect = onSetSurfaceMode,
                modifier = Modifier.fillMaxWidth(),
                heightDp = 36,
            )
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                STUDIO_ACCENTS.forEach { hex ->
                    val sel = userAccentHex.equals(hex, ignoreCase = true)
                    val c = runCatching { Color(android.graphics.Color.parseColor(hex)) }.getOrDefault(qColors.spaceAccent)
                    Box(
                        modifier = Modifier
                            .size(30.dp)
                            .clip(CircleShape)
                            .background(c)
                            .border(if (sel) 2.5.dp else 1.dp, if (sel) Color.White else Color.White.copy(alpha = 0.2f), CircleShape)
                            .bounceClick { onSetUserAccentHex(hex) },
                    )
                }
            }

            Text("SHAREABLE THEME CODE", color = qColors.textSecondary, fontSize = 10.5.sp, fontWeight = FontWeight.Bold)
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .glassCard(
                        shape = RoundedCornerShape(14.dp),
                        backgroundColor = qColors.spaceAccent.copy(alpha = 0.16f),
                        borderColor = qColors.spaceAccent.copy(alpha = 0.45f),
                    )
                    .bounceClick {
                        val code = encodeCurrentThemeCode()
                        clipboard.setText(AnnotatedString(code))
                        onToast("Copied theme code to clipboard")
                    }
                    .padding(horizontal = 14.dp, vertical = 11.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.Center,
            ) {
                Icon(Icons.Rounded.ContentCopy, contentDescription = null, tint = qColors.spaceAccent, modifier = Modifier.size(16.dp))
                Box(Modifier.size(8.dp))
                Text("Copy Shareable Theme Code", color = qColors.spaceAccent, fontSize = 12.5.sp, fontWeight = FontWeight.Bold)
            }

            val inputStyle = TextStyle(
                color = qColors.textPrimary,
                fontSize = 12.sp,
                lineHeight = 17.sp,
                platformStyle = PlatformTextStyle(includeFontPadding = false),
            )
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Box(
                    modifier = Modifier
                        .weight(1f)
                        .glassCard(shape = RoundedCornerShape(12.dp), backgroundColor = qColors.surfaceCard)
                        .padding(horizontal = 12.dp, vertical = 10.dp),
                    contentAlignment = Alignment.CenterStart,
                ) {
                    BasicTextField(
                        value = importInput,
                        onValueChange = { importInput = it },
                        singleLine = true,
                        textStyle = inputStyle,
                        cursorBrush = SolidColor(qColors.spaceAccent),
                        modifier = Modifier.fillMaxWidth(),
                        decorationBox = { inner ->
                            Box(contentAlignment = Alignment.CenterStart) {
                                if (importInput.isEmpty()) {
                                    Text("Paste QB1: theme code…", style = inputStyle.copy(color = qColors.textSecondary))
                                }
                                inner()
                            }
                        },
                    )
                }
                Box(
                    modifier = Modifier
                        .glassCard(shape = RoundedCornerShape(12.dp), backgroundColor = qColors.surfaceElevated)
                        .bounceClick { applyThemeCode(importInput) }
                        .padding(horizontal = 13.dp, vertical = 10.dp),
                ) {
                    Text("Apply", color = qColors.textPrimary, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                }
            }
        }
    }
}
