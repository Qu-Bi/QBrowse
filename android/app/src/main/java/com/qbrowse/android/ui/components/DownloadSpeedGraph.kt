package com.qbrowse.android.ui.components

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.qbrowse.android.theme.LocalQBrowseColors
import java.util.Locale

fun formatSpeed(bps: Long): String {
    if (bps <= 0L) return "0 B/s"
    return when {
        bps >= 1_000_000_000L -> String.format(Locale.US, "%.1f GB/s", bps / 1_000_000_000.0)
        bps >= 1_000_000L -> String.format(Locale.US, "%.1f MB/s", bps / 1_000_000.0)
        bps >= 1_000L -> String.format(Locale.US, "%.0f KB/s", bps / 1_000.0)
        else -> "$bps B/s"
    }
}

fun formatBytes(bytes: Long): String {
    if (bytes <= 0L) return "0 B"
    return when {
        bytes >= 1_000_000_000L -> String.format(Locale.US, "%.2f GB", bytes / 1_000_000_000.0)
        bytes >= 1_000_000L -> String.format(Locale.US, "%.1f MB", bytes / 1_000_000.0)
        bytes >= 1_000L -> String.format(Locale.US, "%.0f KB", bytes / 1_000.0)
        else -> "$bytes B"
    }
}

@Composable
fun DownloadSpeedGraph(
    samples: List<Long>,
    accentColor: Color = LocalQBrowseColors.current.spaceAccent,
    modifier: Modifier = Modifier,
) {
    val qColors = LocalQBrowseColors.current
    val safeSamples = if (samples.size >= 2) samples else listOf(0L, 0L)
    val maxSample = (safeSamples.maxOrNull() ?: 0L).coerceAtLeast(1_024L)
    val currentSpeed = safeSamples.lastOrNull() ?: 0L

    Box(
        modifier = modifier
            .fillMaxWidth()
            .height(68.dp)
            .clip(RoundedCornerShape(12.dp))
            .background(Color(0x660B0E14))
            .border(1.dp, qColors.uniformBorder, RoundedCornerShape(12.dp))
            .padding(horizontal = 8.dp, vertical = 6.dp),
    ) {
        Canvas(modifier = Modifier.fillMaxSize()) {
            val w = size.width
            val h = size.height
            val gridColor = Color.White.copy(alpha = 0.08f)

            // Vertical & horizontal grid lines
            for (i in 1..4) {
                val x = w * i / 5f
                drawLine(gridColor, Offset(x, 0f), Offset(x, h), strokeWidth = 1f)
            }
            for (i in 1..2) {
                val y = h * i / 3f
                drawLine(gridColor, Offset(0f, y), Offset(w, y), strokeWidth = 1f)
            }

            val count = safeSamples.size
            val pts = safeSamples.mapIndexed { idx, value ->
                val x = if (count <= 1) w else w * idx / (count - 1).toFloat()
                val ratio = (value.toFloat() / maxSample.toFloat()).coerceIn(0f, 1f)
                val y = h - (ratio * (h - 8f)) - 4f
                Offset(x, y)
            }

            val linePath = Path().apply {
                moveTo(pts.first().x, pts.first().y)
                for (i in 0 until pts.size - 1) {
                    val p0 = pts[i]
                    val p1 = pts[i + 1]
                    val cx = (p0.x + p1.x) / 2f
                    cubicTo(cx, p0.y, cx, p1.y, p1.x, p1.y)
                }
            }

            val areaPath = Path().apply {
                addPath(linePath)
                lineTo(pts.last().x, h)
                lineTo(pts.first().x, h)
                close()
            }

            drawPath(
                path = areaPath,
                brush = Brush.verticalGradient(
                    colors = listOf(accentColor.copy(alpha = 0.34f), accentColor.copy(alpha = 0.01f)),
                ),
            )
            drawPath(
                path = linePath,
                color = accentColor,
                style = Stroke(width = 3.2f, cap = StrokeCap.Round, join = StrokeJoin.Round),
            )
            val lastPt = pts.last()
            drawCircle(color = accentColor.copy(alpha = 0.35f), radius = 8f, center = lastPt)
            drawCircle(color = accentColor, radius = 4f, center = lastPt)
        }

        Column(
            modifier = Modifier.fillMaxSize(),
            verticalArrangement = Arrangement.SpaceBetween,
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = "Peak ${formatSpeed(maxSample)}",
                    color = qColors.textSecondary,
                    fontSize = 10.sp,
                )
                Text(
                    text = formatSpeed(currentSpeed),
                    color = accentColor,
                    fontSize = 11.sp,
                    fontWeight = FontWeight.SemiBold,
                )
            }
            Text(
                text = formatSpeed(maxSample / 2),
                color = qColors.textSecondary.copy(alpha = 0.7f),
                fontSize = 9.sp,
            )
        }
    }
}
