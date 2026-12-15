package com.qbrowse.android.ui.components

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.qbrowse.android.theme.LocalQBrowseColors
import com.qbrowse.android.theme.bounceClick
import com.qbrowse.android.theme.glassCard
import com.qbrowse.android.theme.parseAccentHex

fun hexToHsv(hex: String): FloatArray {
    val color = parseAccentHex(hex)
    val hsv = FloatArray(3)
    android.graphics.Color.colorToHSV(
        android.graphics.Color.argb(
            255,
            (color.red * 255).toInt().coerceIn(0, 255),
            (color.green * 255).toInt().coerceIn(0, 255),
            (color.blue * 255).toInt().coerceIn(0, 255),
        ),
        hsv,
    )
    return hsv
}

fun hsvToHex(h: Float, s: Float, v: Float): String {
    val argb = android.graphics.Color.HSVToColor(
        floatArrayOf(h.coerceIn(0f, 360f), s.coerceIn(0f, 1f), v.coerceIn(0f, 1f)),
    )
    return String.format("#%06X", 0xFFFFFF and argb)
}

@Composable
fun QBrowseColorPicker(
    currentHex: String,
    defaultHex: String = "#D4BC94",
    onColorChange: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val qColors = LocalQBrowseColors.current
    val initialHsv = remember(currentHex) { hexToHsv(currentHex) }
    var hue by remember { mutableFloatStateOf(initialHsv[0]) }
    var sat by remember { mutableFloatStateOf(initialHsv[1]) }
    var value by remember { mutableFloatStateOf(initialHsv[2]) }
    var hexInput by remember(currentHex) { mutableStateOf(currentHex.uppercase()) }

    LaunchedEffect(currentHex) {
        val parsed = hexToHsv(currentHex)
        val currentComputed = hsvToHex(hue, sat, value)
        if (!currentComputed.equals(currentHex, ignoreCase = true)) {
            hue = parsed[0]
            sat = parsed[1]
            value = parsed[2]
        }
    }

    val selectedColor = remember(hue, sat, value) { Color.hsv(hue.coerceIn(0f, 360f), sat, value) }

    Column(
        modifier = modifier
            .fillMaxWidth()
            .glassCard(shape = RoundedCornerShape(16.dp), backgroundColor = qColors.surfaceCard)
            .padding(12.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        // 2D Saturation x Value gradient canvas
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(148.dp)
                .clip(RoundedCornerShape(14.dp))
                .border(1.dp, Color.White.copy(alpha = 0.12f), RoundedCornerShape(14.dp))
                .pointerInput(Unit) {
                    detectTapGestures { offset ->
                        val s = (offset.x / size.width.toFloat()).coerceIn(0f, 1f)
                        val v = 1f - (offset.y / size.height.toFloat()).coerceIn(0f, 1f)
                        sat = s
                        value = v
                        val hex = hsvToHex(hue, sat, value)
                        hexInput = hex
                        onColorChange(hex)
                    }
                }
                .pointerInput(Unit) {
                    detectDragGestures { change, _ ->
                        change.consume()
                        val s = (change.position.x / size.width.toFloat()).coerceIn(0f, 1f)
                        val v = 1f - (change.position.y / size.height.toFloat()).coerceIn(0f, 1f)
                        sat = s
                        value = v
                        val hex = hsvToHex(hue, sat, value)
                        hexInput = hex
                        onColorChange(hex)
                    }
                },
        ) {
            Canvas(modifier = Modifier.fillMaxSize()) {
                val hueColor = Color.hsv(hue.coerceIn(0f, 360f), 1f, 1f)
                drawRect(brush = Brush.horizontalGradient(listOf(Color.White, hueColor)))
                drawRect(brush = Brush.verticalGradient(listOf(Color.Transparent, Color.Black)))

                val cx = sat * size.width
                val cy = (1f - value) * size.height
                drawCircle(color = Color.Black.copy(alpha = 0.6f), radius = 8.dp.toPx(), center = Offset(cx, cy), style = Stroke(width = 2.dp.toPx()))
                drawCircle(color = Color.White, radius = 6.dp.toPx(), center = Offset(cx, cy), style = Stroke(width = 2.dp.toPx()))
            }
        }

        // Rainbow Hue Spectrum bar
        val hueColors = remember {
            listOf(
                Color.Red,
                Color.Yellow,
                Color.Green,
                Color.Cyan,
                Color.Blue,
                Color.Magenta,
                Color.Red,
            )
        }
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(20.dp)
                .clip(RoundedCornerShape(999.dp))
                .border(1.dp, Color.White.copy(alpha = 0.14f), RoundedCornerShape(999.dp))
                .pointerInput(Unit) {
                    detectTapGestures { offset ->
                        hue = ((offset.x / size.width.toFloat()).coerceIn(0f, 1f) * 360f)
                        val hex = hsvToHex(hue, sat, value)
                        hexInput = hex
                        onColorChange(hex)
                    }
                }
                .pointerInput(Unit) {
                    detectDragGestures { change, _ ->
                        change.consume()
                        hue = ((change.position.x / size.width.toFloat()).coerceIn(0f, 1f) * 360f)
                        val hex = hsvToHex(hue, sat, value)
                        hexInput = hex
                        onColorChange(hex)
                    }
                },
        ) {
            Canvas(modifier = Modifier.fillMaxSize()) {
                drawRect(brush = Brush.horizontalGradient(hueColors))
                val hx = (hue / 360f).coerceIn(0f, 1f) * size.width
                drawCircle(color = Color.Black.copy(alpha = 0.6f), radius = 8.dp.toPx(), center = Offset(hx, size.height / 2f), style = Stroke(width = 2.dp.toPx()))
                drawCircle(color = Color.White, radius = 6.dp.toPx(), center = Offset(hx, size.height / 2f), style = Stroke(width = 2.dp.toPx()))
            }
        }

        // Hex input + Reset row
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Box(
                modifier = Modifier
                    .size(26.dp)
                    .clip(CircleShape)
                    .background(selectedColor)
                    .border(1.dp, Color.White.copy(alpha = 0.25f), CircleShape),
            )
            Box(
                modifier = Modifier
                    .weight(1f)
                    .glassCard(shape = RoundedCornerShape(10.dp), backgroundColor = Color.White.copy(alpha = 0.04f))
                    .padding(horizontal = 10.dp, vertical = 7.dp),
            ) {
                BasicTextField(
                    value = hexInput,
                    onValueChange = { raw ->
                        val cleaned = raw.uppercase().take(7)
                        hexInput = cleaned
                        val normalized = if (cleaned.startsWith("#")) cleaned else "#$cleaned"
                        if (normalized.matches(Regex("^#[0-9A-F]{6}$"))) {
                            val hsv = hexToHsv(normalized)
                            hue = hsv[0]
                            sat = hsv[1]
                            value = hsv[2]
                            onColorChange(normalized)
                        }
                    },
                    singleLine = true,
                    textStyle = TextStyle(color = qColors.textPrimary, fontSize = 12.sp, fontFamily = FontFamily.Monospace, fontWeight = FontWeight.SemiBold),
                    cursorBrush = SolidColor(qColors.spaceAccent),
                    modifier = Modifier.fillMaxWidth(),
                )
            }
            Text(
                text = "Reset",
                color = qColors.textSecondary,
                fontSize = 11.sp,
                fontWeight = FontWeight.Medium,
                modifier = Modifier
                    .glassCard(shape = RoundedCornerShape(10.dp), backgroundColor = Color.White.copy(alpha = 0.04f))
                    .bounceClick {
                        val hsv = hexToHsv(defaultHex)
                        hue = hsv[0]
                        sat = hsv[1]
                        value = hsv[2]
                        hexInput = defaultHex.uppercase()
                        onColorChange(defaultHex)
                    }
                    .padding(horizontal = 10.dp, vertical = 7.dp),
            )
        }
    }
}
