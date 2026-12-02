package com.qbrowse.android.ui.components

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.path
import androidx.compose.ui.unit.dp

/**
 * Custom vector icons matching QBrowse Desktop's Lucide Ghost & Tor Onion SVG paths.
 */
object QBrowseIcons {
    val Ghost: ImageVector by lazy {
        ImageVector.Builder(
            name = "QBrowseGhost",
            defaultWidth = 24.dp,
            defaultHeight = 24.dp,
            viewportWidth = 24f,
            viewportHeight = 24f,
        ).apply {
            val stroke = SolidColor(Color.Black)
            // Outer ghost body
            path(
                stroke = stroke,
                strokeLineWidth = 2f,
                strokeLineCap = StrokeCap.Round,
                strokeLineJoin = StrokeJoin.Round,
            ) {
                moveTo(12f, 2f)
                curveTo(7.58f, 2f, 4f, 5.58f, 4f, 10f)
                verticalLineTo(21f)
                lineTo(7f, 19f)
                lineTo(9.5f, 21f)
                lineTo(12f, 19f)
                lineTo(14.5f, 21f)
                lineTo(17f, 19f)
                lineTo(20f, 21f)
                verticalLineTo(10f)
                curveTo(20f, 5.58f, 16.42f, 2f, 12f, 2f)
                close()
            }
            // Left eye
            path(
                stroke = stroke,
                strokeLineWidth = 2.2f,
                strokeLineCap = StrokeCap.Round,
            ) {
                moveTo(9f, 10f)
                lineTo(9.01f, 10f)
            }
            // Right eye
            path(
                stroke = stroke,
                strokeLineWidth = 2.2f,
                strokeLineCap = StrokeCap.Round,
            ) {
                moveTo(15f, 10f)
                lineTo(15.01f, 10f)
            }
        }.build()
    }

    val TorOnion: ImageVector by lazy {
        ImageVector.Builder(
            name = "QBrowseTorOnion",
            defaultWidth = 24.dp,
            defaultHeight = 24.dp,
            viewportWidth = 24f,
            viewportHeight = 24f,
        ).apply {
            val stroke = SolidColor(Color.Black)
            // Outer onion ring (matches Desktop Sidebar.jsx SVG)
            path(
                stroke = stroke,
                strokeLineWidth = 2.1f,
                strokeLineCap = StrokeCap.Round,
                strokeLineJoin = StrokeJoin.Round,
            ) {
                moveTo(12f, 2f)
                curveTo(8f, 2f, 4f, 6f, 4f, 11f)
                curveTo(4f, 16f, 8f, 22f, 12f, 22f)
                curveTo(16f, 22f, 20f, 16f, 20f, 11f)
                curveTo(20f, 6f, 16f, 2f, 12f, 2f)
                close()
            }
            // Inner onion ring
            path(
                stroke = stroke,
                strokeLineWidth = 2.0f,
                strokeLineCap = StrokeCap.Round,
                strokeLineJoin = StrokeJoin.Round,
            ) {
                moveTo(12f, 6f)
                curveTo(9.5f, 6f, 7f, 8.5f, 7f, 11.5f)
                curveTo(7f, 14.5f, 9.5f, 18f, 12f, 18f)
                curveTo(14.5f, 18f, 17f, 14.5f, 17f, 11.5f)
                curveTo(17f, 8.5f, 14.5f, 6f, 12f, 6f)
                close()
            }
            // Center core dot
            path(
                stroke = stroke,
                strokeLineWidth = 2.2f,
                strokeLineCap = StrokeCap.Round,
            ) {
                moveTo(12f, 12f)
                moveToRelative(-1.3f, 0f)
                arcToRelative(1.3f, 1.3f, 0f, true, true, 2.6f, 0f)
                arcToRelative(1.3f, 1.3f, 0f, true, true, -2.6f, 0f)
            }
        }.build()
    }

    val User: ImageVector by lazy {
        ImageVector.Builder(
            name = "QBrowseUser",
            defaultWidth = 24.dp,
            defaultHeight = 24.dp,
            viewportWidth = 24f,
            viewportHeight = 24f,
        ).apply {
            val stroke = SolidColor(Color.Black)
            path(
                stroke = stroke,
                strokeLineWidth = 1.9f,
                strokeLineCap = StrokeCap.Round,
                strokeLineJoin = StrokeJoin.Round,
            ) {
                moveTo(12f, 8f)
                moveToRelative(-4f, 0f)
                arcToRelative(4f, 4f, 0f, true, true, 8f, 0f)
                arcToRelative(4f, 4f, 0f, true, true, -8f, 0f)
            }
            path(
                stroke = stroke,
                strokeLineWidth = 1.9f,
                strokeLineCap = StrokeCap.Round,
                strokeLineJoin = StrokeJoin.Round,
            ) {
                moveTo(5f, 20f)
                curveTo(5f, 16.5f, 8f, 14f, 12f, 14f)
                curveTo(16f, 14f, 19f, 16.5f, 19f, 20f)
            }
        }.build()
    }

    val Briefcase: ImageVector by lazy {
        ImageVector.Builder(
            name = "QBrowseBriefcase",
            defaultWidth = 24.dp,
            defaultHeight = 24.dp,
            viewportWidth = 24f,
            viewportHeight = 24f,
        ).apply {
            val stroke = SolidColor(Color.Black)
            path(
                stroke = stroke,
                strokeLineWidth = 1.9f,
                strokeLineCap = StrokeCap.Round,
                strokeLineJoin = StrokeJoin.Round,
            ) {
                moveTo(5f, 7f)
                horizontalLineTo(19f)
                arcTo(2f, 2f, 0f, false, true, 21f, 9f)
                verticalLineTo(18f)
                arcTo(2f, 2f, 0f, false, true, 19f, 20f)
                horizontalLineTo(5f)
                arcTo(2f, 2f, 0f, false, true, 3f, 18f)
                verticalLineTo(9f)
                arcTo(2f, 2f, 0f, false, true, 5f, 7f)
                close()
            }
            path(
                stroke = stroke,
                strokeLineWidth = 1.9f,
                strokeLineCap = StrokeCap.Round,
                strokeLineJoin = StrokeJoin.Round,
            ) {
                moveTo(9f, 7f)
                verticalLineTo(5f)
                curveTo(9f, 3.9f, 9.9f, 3f, 11f, 3f)
                horizontalLineTo(13f)
                curveTo(14.1f, 3f, 15f, 3.9f, 15f, 5f)
                verticalLineTo(7f)
            }
        }.build()
    }

    val Laptop: ImageVector by lazy {
        ImageVector.Builder(
            name = "QBrowseLaptop",
            defaultWidth = 24.dp,
            defaultHeight = 24.dp,
            viewportWidth = 24f,
            viewportHeight = 24f,
        ).apply {
            val stroke = SolidColor(Color.Black)
            path(
                stroke = stroke,
                strokeLineWidth = 1.9f,
                strokeLineCap = StrokeCap.Round,
                strokeLineJoin = StrokeJoin.Round,
            ) {
                moveTo(6f, 5f)
                horizontalLineTo(18f)
                arcTo(2f, 2f, 0f, false, true, 20f, 7f)
                verticalLineTo(15f)
                arcTo(1f, 1f, 0f, false, true, 19f, 16f)
                horizontalLineTo(5f)
                arcTo(1f, 1f, 0f, false, true, 4f, 15f)
                verticalLineTo(7f)
                arcTo(2f, 2f, 0f, false, true, 6f, 5f)
                close()
            }
            path(
                stroke = stroke,
                strokeLineWidth = 1.9f,
                strokeLineCap = StrokeCap.Round,
                strokeLineJoin = StrokeJoin.Round,
            ) {
                moveTo(2f, 19f)
                horizontalLineTo(22f)
            }
        }.build()
    }

    val StickyNote: ImageVector by lazy {
        ImageVector.Builder(
            name = "QBrowseStickyNote",
            defaultWidth = 24.dp,
            defaultHeight = 24.dp,
            viewportWidth = 24f,
            viewportHeight = 24f,
        ).apply {
            val stroke = SolidColor(Color.Black)
            path(
                stroke = stroke,
                strokeLineWidth = 1.9f,
                strokeLineCap = StrokeCap.Round,
                strokeLineJoin = StrokeJoin.Round,
            ) {
                moveTo(6f, 4f)
                horizontalLineTo(18f)
                arcTo(2f, 2f, 0f, false, true, 20f, 6f)
                verticalLineTo(14f)
                lineTo(14f, 20f)
                horizontalLineTo(6f)
                arcTo(2f, 2f, 0f, false, true, 4f, 18f)
                verticalLineTo(6f)
                arcTo(2f, 2f, 0f, false, true, 6f, 4f)
                close()
            }
            path(
                stroke = stroke,
                strokeLineWidth = 1.9f,
                strokeLineCap = StrokeCap.Round,
                strokeLineJoin = StrokeJoin.Round,
            ) {
                moveTo(14f, 20f)
                verticalLineTo(15f)
                arcTo(1f, 1f, 0f, false, true, 15f, 14f)
                horizontalLineTo(20f)
            }
        }.build()
    }

    private fun lucide(
        name: String,
        block: ImageVector.Builder.(SolidColor) -> Unit,
    ): ImageVector {
        val stroke = SolidColor(Color.Black)
        return ImageVector.Builder(
            name = name,
            defaultWidth = 24.dp,
            defaultHeight = 24.dp,
            viewportWidth = 24f,
            viewportHeight = 24f,
        ).apply { block(stroke) }.build()
    }

    private fun ImageVector.Builder.strokePath(
        stroke: SolidColor,
        strokeWidth: Float = 2f,
        block: androidx.compose.ui.graphics.vector.PathBuilder.() -> Unit,
    ) {
        path(
            stroke = stroke,
            strokeLineWidth = strokeWidth,
            strokeLineCap = StrokeCap.Round,
            strokeLineJoin = StrokeJoin.Round,
            pathBuilder = block,
        )
    }

    val Home: ImageVector by lazy {
        lucide("LucideHome") { s ->
            strokePath(s) {
                moveTo(15f, 21f); verticalLineTo(13f)
                arcTo(1f, 1f, 0f, false, false, 14f, 12f); horizontalLineTo(10f)
                arcTo(1f, 1f, 0f, false, false, 9f, 13f); verticalLineTo(21f)
            }
            strokePath(s) {
                moveTo(3f, 10f); arcTo(2f, 2f, 0f, false, true, 3.709f, 8.472f)
                lineTo(10.709f, 2.473f); arcTo(2f, 2f, 0f, false, true, 13.29f, 2.473f)
                lineTo(20.29f, 8.472f); arcTo(2f, 2f, 0f, false, true, 21f, 10f)
                verticalLineTo(19f); arcTo(2f, 2f, 0f, false, true, 19f, 21f)
                horizontalLineTo(5f); arcTo(2f, 2f, 0f, false, true, 3f, 19f); close()
            }
        }
    }

    val RefreshCw: ImageVector by lazy {
        lucide("LucideRefreshCw") { s ->
            strokePath(s) { moveTo(3f, 12f); arcTo(9f, 9f, 0f, false, true, 18.36f, 5.64f); lineTo(21f, 8f) }
            strokePath(s) { moveTo(21f, 3f); verticalLineTo(8f); horizontalLineTo(16f) }
            strokePath(s) { moveTo(21f, 12f); arcTo(9f, 9f, 0f, false, true, 5.64f, 18.36f); lineTo(3f, 16f) }
            strokePath(s) { moveTo(8f, 16f); horizontalLineTo(3f); verticalLineTo(21f) }
        }
    }

    val Menu: ImageVector by lazy {
        lucide("LucideMenu") { s ->
            strokePath(s) { moveTo(4f, 12f); horizontalLineTo(20f) }
            strokePath(s) { moveTo(4f, 6f); horizontalLineTo(20f) }
            strokePath(s) { moveTo(4f, 18f); horizontalLineTo(20f) }
        }
    }

    val ArrowLeft: ImageVector by lazy {
        lucide("LucideArrowLeft") { s ->
            strokePath(s) { moveTo(12f, 19f); lineTo(5f, 12f); lineTo(12f, 5f) }
            strokePath(s) { moveTo(19f, 12f); horizontalLineTo(5f) }
        }
    }

    val ArrowRight: ImageVector by lazy {
        lucide("LucideArrowRight") { s ->
            strokePath(s) { moveTo(5f, 12f); horizontalLineTo(19f) }
            strokePath(s) { moveTo(12f, 5f); lineTo(19f, 12f); lineTo(12f, 19f) }
        }
    }

    val Shield: ImageVector by lazy {
        lucide("LucideShield") { s ->
            strokePath(s) {
                moveTo(20f, 13f); curveTo(20f, 18f, 16.5f, 20.5f, 12.34f, 21.95f)
                curveTo(12.12f, 22.02f, 11.88f, 22.02f, 11.66f, 21.95f)
                curveTo(7.5f, 20.5f, 4f, 18f, 4f, 13f); verticalLineTo(6f)
                arcTo(1f, 1f, 0f, false, true, 5f, 5f)
                curveTo(7f, 5f, 9.5f, 3.8f, 11.24f, 2.28f)
                curveTo(11.67f, 1.9f, 12.33f, 1.9f, 12.76f, 2.28f)
                curveTo(14.51f, 3.81f, 17f, 5f, 19f, 5f)
                arcTo(1f, 1f, 0f, false, true, 20f, 6f); close()
            }
        }
    }

    val Lock: ImageVector by lazy {
        lucide("LucideLock") { s ->
            strokePath(s) {
                moveTo(5f, 11f); horizontalLineTo(19f); arcTo(2f, 2f, 0f, false, true, 21f, 13f)
                verticalLineTo(20f); arcTo(2f, 2f, 0f, false, true, 19f, 22f)
                horizontalLineTo(5f); arcTo(2f, 2f, 0f, false, true, 3f, 20f)
                verticalLineTo(13f); arcTo(2f, 2f, 0f, false, true, 5f, 11f); close()
            }
            strokePath(s) { moveTo(7f, 11f); verticalLineTo(7f); arcTo(5f, 5f, 0f, false, true, 17f, 7f); verticalLineTo(11f) }
        }
    }

    val Key: ImageVector by lazy {
        lucide("LucideKey") { s ->
            strokePath(s) { moveTo(21f, 2f); lineTo(11.4f, 11.6f) }
            strokePath(s) { moveTo(15.5f, 7.5f); lineTo(18.5f, 10.5f) }
            strokePath(s) {
                moveTo(7.5f, 15.5f); moveToRelative(-5.5f, 0f)
                arcToRelative(5.5f, 5.5f, 0f, true, true, 11f, 0f)
                arcToRelative(5.5f, 5.5f, 0f, true, true, -11f, 0f)
            }
        }
    }

    val Sparkles: ImageVector by lazy {
        lucide("LucideSparkles") { s ->
            strokePath(s) {
                moveTo(9.937f, 15.5f); arcTo(2f, 2f, 0f, false, false, 8.5f, 14.063f)
                lineTo(2.365f, 12.488f); arcTo(0.5f, 0.5f, 0f, false, true, 2.365f, 11.512f)
                lineTo(8.5f, 9.937f); arcTo(2f, 2f, 0f, false, false, 9.937f, 8.5f)
                lineTo(11.512f, 2.365f); arcTo(0.5f, 0.5f, 0f, false, true, 12.488f, 2.365f)
                lineTo(14.063f, 8.5f); arcTo(2f, 2f, 0f, false, false, 15.5f, 9.937f)
                lineTo(21.635f, 11.512f); arcTo(0.5f, 0.5f, 0f, false, true, 21.635f, 12.488f)
                lineTo(15.5f, 14.063f); arcTo(2f, 2f, 0f, false, false, 14.063f, 15.5f)
                lineTo(12.488f, 21.635f); arcTo(0.5f, 0.5f, 0f, false, true, 11.512f, 21.635f); close()
            }
            strokePath(s) { moveTo(20f, 3f); verticalLineTo(7f) }
            strokePath(s) { moveTo(22f, 5f); horizontalLineTo(18f) }
        }
    }

    val Download: ImageVector by lazy {
        lucide("LucideDownload") { s ->
            strokePath(s) { moveTo(21f, 15f); verticalLineTo(19f); arcTo(2f, 2f, 0f, false, true, 19f, 21f); horizontalLineTo(5f); arcTo(2f, 2f, 0f, false, true, 3f, 19f); verticalLineTo(15f) }
            strokePath(s) { moveTo(7f, 10f); lineTo(12f, 15f); lineTo(17f, 10f) }
            strokePath(s) { moveTo(12f, 15f); verticalLineTo(3f) }
        }
    }

    val BookOpen: ImageVector by lazy {
        lucide("LucideBookOpen") { s ->
            strokePath(s) { moveTo(12f, 7f); verticalLineTo(21f) }
            strokePath(s) {
                moveTo(3f, 18f); arcTo(1f, 1f, 0f, false, true, 2f, 17f); verticalLineTo(4f); arcTo(1f, 1f, 0f, false, true, 3f, 3f)
                horizontalLineTo(8f); arcTo(4f, 4f, 0f, false, true, 12f, 7f); arcTo(4f, 4f, 0f, false, true, 16f, 3f)
                horizontalLineTo(21f); arcTo(1f, 1f, 0f, false, true, 22f, 4f); verticalLineTo(17f); arcTo(1f, 1f, 0f, false, true, 21f, 18f)
                horizontalLineTo(15f); arcTo(3f, 3f, 0f, false, false, 12f, 21f); arcTo(3f, 3f, 0f, false, false, 9f, 18f); close()
            }
        }
    }

    val Share2: ImageVector by lazy {
        lucide("LucideShare2") { s ->
            strokePath(s) { moveTo(18f, 5f); moveToRelative(-3f, 0f); arcToRelative(3f, 3f, 0f, true, true, 6f, 0f); arcToRelative(3f, 3f, 0f, true, true, -6f, 0f) }
            strokePath(s) { moveTo(6f, 12f); moveToRelative(-3f, 0f); arcToRelative(3f, 3f, 0f, true, true, 6f, 0f); arcToRelative(3f, 3f, 0f, true, true, -6f, 0f) }
            strokePath(s) { moveTo(18f, 19f); moveToRelative(-3f, 0f); arcToRelative(3f, 3f, 0f, true, true, 6f, 0f); arcToRelative(3f, 3f, 0f, true, true, -6f, 0f) }
            strokePath(s) { moveTo(8.59f, 13.51f); lineTo(15.42f, 17.49f) }
            strokePath(s) { moveTo(15.41f, 6.51f); lineTo(8.59f, 10.49f) }
        }
    }

    val Search: ImageVector by lazy {
        lucide("LucideSearch") { s ->
            strokePath(s) { moveTo(11f, 11f); moveToRelative(-8f, 0f); arcToRelative(8f, 8f, 0f, true, true, 16f, 0f); arcToRelative(8f, 8f, 0f, true, true, -16f, 0f) }
            strokePath(s) { moveTo(21f, 21f); lineTo(16.65f, 16.65f) }
        }
    }

    val X: ImageVector by lazy {
        lucide("LucideX") { s ->
            strokePath(s) { moveTo(18f, 6f); lineTo(6f, 18f) }
            strokePath(s) { moveTo(6f, 6f); lineTo(18f, 18f) }
        }
    }

    val Plus: ImageVector by lazy {
        lucide("LucidePlus") { s ->
            strokePath(s) { moveTo(5f, 12f); horizontalLineTo(19f) }
            strokePath(s) { moveTo(12f, 5f); verticalLineTo(19f) }
        }
    }

    val Camera: ImageVector by lazy {
        lucide("LucideCamera") { s ->
            strokePath(s) {
                moveTo(14.5f, 4f); horizontalLineTo(9.5f); lineTo(7.5f, 7f); horizontalLineTo(4f)
                arcTo(2f, 2f, 0f, false, false, 2f, 9f); verticalLineTo(18f); arcTo(2f, 2f, 0f, false, false, 4f, 20f)
                horizontalLineTo(20f); arcTo(2f, 2f, 0f, false, false, 22f, 18f); verticalLineTo(9f); arcTo(2f, 2f, 0f, false, false, 20f, 7f)
                horizontalLineTo(16.5f); close()
            }
            strokePath(s) { moveTo(12f, 13f); moveToRelative(-3f, 0f); arcToRelative(3f, 3f, 0f, true, true, 6f, 0f); arcToRelative(3f, 3f, 0f, true, true, -6f, 0f) }
        }
    }

    val EyeOff: ImageVector by lazy {
        lucide("LucideEyeOff") { s ->
            strokePath(s) { moveTo(10.73f, 5.08f); curveTo(11.15f, 5.03f, 11.57f, 5f, 12f, 5f); curveTo(17f, 5f, 20.5f, 9f, 22f, 12f); curveTo(21.4f, 13.2f, 20.5f, 14.5f, 19.3f, 15.6f) }
            strokePath(s) { moveTo(6.61f, 6.61f); curveTo(4.6f, 7.9f, 3.1f, 9.8f, 2f, 12f); curveTo(3.5f, 15f, 7f, 19f, 12f, 19f); curveTo(13.8f, 19f, 15.5f, 18.4f, 17f, 17.5f) }
            strokePath(s) { moveTo(2f, 2f); lineTo(22f, 22f) }
        }
    }

    val Languages: ImageVector by lazy {
        lucide("LucideLanguages") { s ->
            strokePath(s) { moveTo(5f, 8f); lineTo(11f, 14f) }
            strokePath(s) { moveTo(4f, 14f); lineTo(10f, 8f); lineTo(12f, 5f) }
            strokePath(s) { moveTo(2f, 5f); horizontalLineTo(14f) }
            strokePath(s) { moveTo(7f, 2f); verticalLineTo(5f) }
            strokePath(s) { moveTo(22f, 22f); lineTo(17f, 12f); lineTo(12f, 22f) }
            strokePath(s) { moveTo(14f, 18f); horizontalLineTo(20f) }
        }
    }

    val Rocket: ImageVector by lazy {
        lucide("LucideRocket") { s ->
            strokePath(s) {
                moveTo(4.5f, 16.5f); curveTo(3f, 17.76f, 2.5f, 21.5f, 2.5f, 21.5f); curveTo(2.5f, 21.5f, 6.24f, 21f, 7.5f, 19.5f)
                curveTo(8.21f, 18.66f, 8.2f, 17.37f, 7.41f, 16.59f); curveTo(6.63f, 15.81f, 5.34f, 15.79f, 4.5f, 16.5f); close()
            }
            strokePath(s) {
                moveTo(12f, 15f); lineTo(9f, 12f); curveTo(10.2f, 7.4f, 14.3f, 3.8f, 21f, 3f); curveTo(20.2f, 9.7f, 16.6f, 13.8f, 12f, 15f); close()
            }
            strokePath(s) { moveTo(9f, 12f); horizontalLineTo(4f); lineTo(7f, 9f); horizontalLineTo(10f) }
            strokePath(s) { moveTo(12f, 15f); verticalLineTo(20f); lineTo(15f, 17f); verticalLineTo(14f) }
        }
    }

    val Zap: ImageVector by lazy {
        lucide("LucideZap") { s ->
            strokePath(s) { moveTo(13f, 2f); lineTo(3f, 14f); horizontalLineTo(12f); lineTo(11f, 22f); lineTo(21f, 10f); horizontalLineTo(12f); close() }
        }
    }

    val Terminal: ImageVector by lazy {
        lucide("LucideTerminal") { s ->
            strokePath(s) { moveTo(4f, 17f); lineTo(10f, 11f); lineTo(4f, 5f) }
            strokePath(s) { moveTo(12f, 19f); horizontalLineTo(20f) }
        }
    }

    val Compass: ImageVector by lazy {
        lucide("LucideCompass") { s ->
            strokePath(s) { moveTo(12f, 12f); moveToRelative(-10f, 0f); arcToRelative(10f, 10f, 0f, true, true, 20f, 0f); arcToRelative(10f, 10f, 0f, true, true, -20f, 0f) }
            strokePath(s) { moveTo(16.24f, 7.76f); lineTo(14.12f, 14.12f); lineTo(7.76f, 16.24f); lineTo(9.88f, 9.88f); close() }
        }
    }

    val Gem: ImageVector by lazy {
        lucide("LucideGem") { s ->
            strokePath(s) { moveTo(6f, 3f); horizontalLineTo(18f); lineTo(22f, 9f); lineTo(12f, 22f); lineTo(2f, 9f); close() }
            strokePath(s) { moveTo(11f, 3f); lineTo(8f, 9f); lineTo(12f, 22f); lineTo(16f, 9f); lineTo(13f, 3f) }
            strokePath(s) { moveTo(2f, 9f); horizontalLineTo(22f) }
        }
    }

    val Flame: ImageVector by lazy {
        lucide("LucideFlame") { s ->
            strokePath(s) {
                moveTo(8.5f, 14.5f); curveTo(8.5f, 11f, 12f, 9f, 12f, 3f); curveTo(15.5f, 6f, 19.5f, 9.5f, 19.5f, 14.5f)
                arcTo(7.5f, 7.5f, 0f, false, true, 4.5f, 14.5f); curveTo(4.5f, 11.5f, 6.5f, 9f, 8f, 7.5f); curveTo(7.5f, 10.5f, 8.5f, 12.5f, 8.5f, 14.5f); close()
            }
        }
    }

    val Crown: ImageVector by lazy {
        lucide("LucideCrown") { s ->
            strokePath(s) { moveTo(2f, 4f); lineTo(5f, 16f); horizontalLineTo(19f); lineTo(22f, 4f); lineTo(16f, 10f); lineTo(12f, 4f); lineTo(8f, 10f); close() }
            strokePath(s) { moveTo(5f, 20f); horizontalLineTo(19f) }
        }
    }

    val Activity: ImageVector by lazy {
        lucide("LucideActivity") { s ->
            strokePath(s) { moveTo(22f, 12f); horizontalLineTo(18f); lineTo(15f, 21f); lineTo(9f, 3f); lineTo(6f, 12f); horizontalLineTo(2f) }
        }
    }

    val Layers: ImageVector by lazy {
        lucide("LucideLayers") { s ->
            strokePath(s) { moveTo(12f, 2f); lineTo(2f, 7f); lineTo(12f, 12f); lineTo(22f, 7f); close() }
            strokePath(s) { moveTo(2f, 17f); lineTo(12f, 22f); lineTo(22f, 17f) }
            strokePath(s) { moveTo(2f, 12f); lineTo(12f, 17f); lineTo(22f, 12f) }
        }
    }

    val Code: ImageVector by lazy {
        lucide("LucideCode") { s ->
            strokePath(s) { moveTo(16f, 18f); lineTo(22f, 12f); lineTo(16f, 6f) }
            strokePath(s) { moveTo(8f, 6f); lineTo(2f, 12f); lineTo(8f, 18f) }
        }
    }

    val Bookmark: ImageVector by lazy {
        lucide("LucideBookmark") { s ->
            strokePath(s) { moveTo(19f, 21f); lineTo(12f, 17f); lineTo(5f, 21f); verticalLineTo(5f); curveTo(5f, 3.895f, 5.895f, 3f, 7f, 3f); horizontalLineTo(17f); curveTo(18.105f, 3f, 19f, 3.895f, 19f, 5f); close() }
        }
    }

    val Globe: ImageVector by lazy {
        lucide("LucideGlobe") { s ->
            strokePath(s) {
                moveTo(22f, 12f); arcTo(10f, 10f, 0f, true, true, 2f, 12f); arcTo(10f, 10f, 0f, true, true, 22f, 12f); close()
                moveTo(2f, 12f); horizontalLineTo(22f)
                moveTo(12f, 2f); curveTo(14.5f, 4.7f, 16f, 8.2f, 16f, 12f); curveTo(16f, 15.8f, 14.5f, 19.3f, 12f, 22f)
                curveTo(9.5f, 19.3f, 8f, 15.8f, 8f, 12f); curveTo(8f, 8.2f, 9.5f, 4.7f, 12f, 2f)
            }
        }
    }

    val Coffee: ImageVector by lazy {
        lucide("LucideCoffee") { s ->
            strokePath(s) { moveTo(10f, 2f); verticalLineTo(4f); moveTo(14f, 2f); verticalLineTo(4f); moveTo(6f, 2f); verticalLineTo(4f) }
            strokePath(s) { moveTo(16f, 8f); horizontalLineTo(18f); curveTo(19.657f, 8f, 21f, 9.343f, 21f, 11f); curveTo(21f, 12.657f, 19.657f, 14f, 18f, 14f); horizontalLineTo(16f) }
            strokePath(s) { moveTo(4f, 8f); horizontalLineTo(16f); verticalLineTo(16f); curveTo(16f, 18.209f, 14.209f, 20f, 12f, 20f); horizontalLineTo(8f); curveTo(5.791f, 20f, 4f, 18.209f, 4f, 16f); close() }
        }
    }

    val Folder: ImageVector by lazy {
        lucide("LucideFolder") { s ->
            strokePath(s) { moveTo(20f, 20f); curveTo(21.105f, 20f, 22f, 19.105f, 22f, 18f); verticalLineTo(8f); curveTo(22f, 6.895f, 21.105f, 6f, 20f, 6f); horizontalLineTo(12.1f); lineTo(10.1f, 3.4f); curveTo(9.7f, 2.9f, 9.1f, 2.6f, 8.5f, 2.6f); horizontalLineTo(4f); curveTo(2.895f, 2.6f, 2f, 3.495f, 2f, 4.6f); verticalLineTo(18f); curveTo(2f, 19.105f, 2.895f, 20f, 4f, 20f); close() }
        }
    }

    val Heart: ImageVector by lazy {
        lucide("LucideHeart") { s ->
            strokePath(s) { moveTo(19f, 14f); curveTo(20.49f, 12.54f, 22f, 10.79f, 22f, 8.5f); curveTo(22f, 5.42f, 19.58f, 3f, 16.5f, 3f); curveTo(14.74f, 3f, 13.5f, 3.8f, 12f, 5.5f); curveTo(10.5f, 3.8f, 9.26f, 3f, 7.5f, 3f); curveTo(4.42f, 3f, 2f, 5.42f, 2f, 8.5f); curveTo(2f, 10.8f, 3.5f, 12.55f, 5f, 14f); lineTo(12f, 21f); close() }
        }
    }

    val Trash2: ImageVector by lazy {
        lucide("LucideTrash2") { s ->
            strokePath(s) { moveTo(3f, 6f); horizontalLineTo(21f); moveTo(19f, 6f); verticalLineTo(20f); curveTo(19f, 21.105f, 18.105f, 22f, 17f, 22f); horizontalLineTo(7f); curveTo(5.895f, 22f, 5f, 21.105f, 5f, 20f); verticalLineTo(6f) }
            strokePath(s) { moveTo(8f, 6f); verticalLineTo(4f); curveTo(8f, 2.895f, 8.895f, 2f, 10f, 2f); horizontalLineTo(14f); curveTo(15.105f, 2f, 16f, 2.895f, 16f, 4f); verticalLineTo(6f) }
            strokePath(s) { moveTo(10f, 11f); verticalLineTo(17f); moveTo(14f, 11f); verticalLineTo(17f) }
        }
    }
}

fun spaceIconForName(iconName: String?, fallbackSpaceId: String = "personal"): ImageVector =
    when (iconName?.trim()?.lowercase()) {
        "user" -> QBrowseIcons.User
        "layers" -> QBrowseIcons.Layers
        "briefcase" -> QBrowseIcons.Briefcase
        "code" -> QBrowseIcons.Code
        "rocket" -> QBrowseIcons.Rocket
        "compass" -> QBrowseIcons.Compass
        "bookmark" -> QBrowseIcons.Bookmark
        "sparkles" -> QBrowseIcons.Sparkles
        "globe" -> QBrowseIcons.Globe
        "coffee" -> QBrowseIcons.Coffee
        "folder" -> QBrowseIcons.Folder
        "terminal" -> QBrowseIcons.Terminal
        "shield" -> QBrowseIcons.Shield
        "heart" -> QBrowseIcons.Heart
        "ghost" -> QBrowseIcons.Ghost
        "zap" -> QBrowseIcons.Zap
        "gem" -> QBrowseIcons.Gem
        "flame" -> QBrowseIcons.Flame
        "crown" -> QBrowseIcons.Crown
        else -> when (fallbackSpaceId.trim().lowercase()) {
            "ghost" -> QBrowseIcons.Ghost
            "work" -> QBrowseIcons.Layers
            "personal" -> QBrowseIcons.User
            else -> QBrowseIcons.Layers
        }
    }

fun spaceIconVector(space: com.qbrowse.android.model.SpaceType, iconId: String?): ImageVector =
    spaceIconForName(iconId, space.name.lowercase())
