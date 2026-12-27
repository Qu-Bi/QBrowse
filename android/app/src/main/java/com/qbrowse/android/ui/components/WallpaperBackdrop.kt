package com.qbrowse.android.ui.components

import android.content.Context
import android.graphics.Matrix
import android.graphics.SurfaceTexture
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.view.TextureView
import androidx.annotation.OptIn
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.blur
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.media3.common.MediaItem
import androidx.media3.common.Player
import androidx.media3.common.VideoSize
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DefaultDataSource
import androidx.media3.datasource.DefaultHttpDataSource
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import coil.ImageLoader
import coil.compose.AsyncImage
import coil.decode.GifDecoder
import coil.decode.ImageDecoderDecoder
import coil.disk.DiskCache
import coil.memory.MemoryCache
import coil.request.ImageRequest
import java.io.File
import com.qbrowse.android.model.WallpaperConfig
import com.qbrowse.android.model.WallpaperSource
import com.qbrowse.android.theme.LocalQBrowseColors

object QBrowseImageLoader {
    @Volatile
    private var instance: ImageLoader? = null

    fun get(context: Context): ImageLoader {
        instance?.let { return it }
        return synchronized(this) {
            instance?.let { return@synchronized it }
            val appCtx = context.applicationContext
            ImageLoader.Builder(appCtx)
                .memoryCache {
                    MemoryCache.Builder(appCtx)
                        .maxSizePercent(0.25)
                        .build()
                }
                .diskCache {
                    DiskCache.Builder()
                        .directory(File(appCtx.cacheDir, "wallpaper_cache"))
                        .maxSizeBytes(32L * 1024L * 1024L)
                        .build()
                }
                .components {
                    if (Build.VERSION.SDK_INT >= 28) {
                        add(ImageDecoderDecoder.Factory())
                    } else {
                        add(GifDecoder.Factory())
                    }
                }
                .crossfade(160)
                .build()
                .also { instance = it }
        }
    }
}

@Composable
fun rememberGifImageLoader(): ImageLoader {
    val context = LocalContext.current
    return remember(context) { QBrowseImageLoader.get(context) }
}

@Composable
fun WallpaperBackdrop(
    wallpaper: WallpaperConfig,
    modifier: Modifier = Modifier,
    extraBlurDp: Dp = 0.dp,
    extraDimAlpha: Float = 0f,
) {
    val qColors = LocalQBrowseColors.current

    if (qColors.isAmoled) {
        Box(modifier = modifier.fillMaxSize().background(Color.Black))
        return
    }

    val preset = remember(wallpaper.presetId) { wallpaper.resolvedPreset() }
    val bgBrush = remember(preset) {
        Brush.verticalGradient(
            listOf(
                Color(preset.topHex),
                Color(preset.midHex),
                Color(preset.bottomHex),
            ),
        )
    }

    val resolvedUri: String? = when (wallpaper.source) {
        WallpaperSource.PRESET -> preset.imageUrl
        WallpaperSource.QSYNC_URL,
        WallpaperSource.CUSTOM_URL,
        WallpaperSource.LOCAL_FILE -> wallpaper.customUri?.takeIf { it.isNotBlank() } ?: preset.imageUrl
    }

    val context = LocalContext.current
    val isPowerSave = remember(context) {
        (context.getSystemService(Context.POWER_SERVICE) as? PowerManager)?.isPowerSaveMode == true
    }
    val drift = if (qColors.isLiquidGlass && resolvedUri.isNullOrBlank() && !isPowerSave) {
        val infinite = rememberInfiniteTransition(label = "auroraDrift")
        val value by infinite.animateFloat(
            initialValue = 0f,
            targetValue = 1f,
            animationSpec = infiniteRepeatable(
                animation = tween(durationMillis = 24_000, easing = LinearEasing),
                repeatMode = RepeatMode.Reverse,
            ),
            label = "auroraPhase",
        )
        value
    } else {
        0.5f
    }

    val isVideoMedia = wallpaper.source != WallpaperSource.PRESET &&
        !wallpaper.customUri.isNullOrBlank() &&
        (wallpaper.isVideo || WallpaperConfig.isVideoUri(wallpaper.customUri))

    val totalBlurDp = (if (wallpaper.blurEnabled) wallpaper.blurRadiusDp else 0f) + extraBlurDp.value
    val mediaModifier = if (Build.VERSION.SDK_INT >= 31 && totalBlurDp >= 2f && !isVideoMedia) {
        Modifier.fillMaxSize().blur(totalBlurDp.dp)
    } else {
        Modifier.fillMaxSize()
    }

    val scrimColor by animateColorAsState(
        targetValue = Color.Black.copy(alpha = (wallpaper.dimming + extraDimAlpha).coerceIn(0f, 0.88f)),
        animationSpec = tween(250),
        label = "wallpaperScrim",
    )

    Box(modifier = modifier.fillMaxSize().background(bgBrush)) {
        if (resolvedUri.isNullOrBlank()) {
            Canvas(modifier = Modifier.fillMaxSize()) {
                val w = size.width
                val h = size.height
                drawCircle(
                    brush = Brush.radialGradient(
                        colors = listOf(qColors.spaceAccent.copy(alpha = 0.16f), Color.Transparent),
                        center = Offset(w * (0.25f + 0.4f * drift), h * 0.22f),
                        radius = w * 0.72f,
                    ),
                    center = Offset(w * (0.25f + 0.4f * drift), h * 0.22f),
                    radius = w * 0.72f,
                )
                drawCircle(
                    brush = Brush.radialGradient(
                        colors = listOf(Color(0xFF4F46E5).copy(alpha = 0.10f), Color.Transparent),
                        center = Offset(w * (0.8f - 0.35f * drift), h * 0.75f),
                        radius = w * 0.65f,
                    ),
                    center = Offset(w * (0.8f - 0.35f * drift), h * 0.75f),
                    radius = w * 0.65f,
                )
            }
        }

        if (!resolvedUri.isNullOrBlank()) {
            if (isVideoMedia) {
                VideoWallpaperPlayer(
                    uriString = resolvedUri,
                    modifier = Modifier.fillMaxSize(),
                )
            } else {
                val context = LocalContext.current
                val imageLoader = rememberGifImageLoader()
                val request = remember(resolvedUri) {
                    ImageRequest.Builder(context)
                        .data(resolvedUri)
                        .setHeader(
                            "User-Agent",
                            "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
                        )
                        .setHeader("Accept", "image/*,*/*;q=0.8")
                        .size(720, 1600)
                        .precision(coil.size.Precision.INEXACT)
                        .crossfade(160)
                        .build()
                }
                AsyncImage(
                    model = request,
                    imageLoader = imageLoader,
                    contentDescription = null,
                    contentScale = ContentScale.Crop,
                    modifier = mediaModifier,
                )
            }
        }

        if (scrimColor.alpha > 0.01f) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(scrimColor),
            )
        }
    }
}

@OptIn(UnstableApi::class)
@Composable
private fun VideoWallpaperPlayer(
    uriString: String,
    modifier: Modifier = Modifier,
) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current

    val exoPlayer = remember(context) {
        val httpFactory = DefaultHttpDataSource.Factory()
            .setUserAgent(
                "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
            )
            .setAllowCrossProtocolRedirects(true)
            .setConnectTimeoutMs(10_000)
            .setReadTimeoutMs(15_000)
        val dataSourceFactory = DefaultDataSource.Factory(context, httpFactory)
        ExoPlayer.Builder(context)
            .setMediaSourceFactory(DefaultMediaSourceFactory(dataSourceFactory))
            .build()
            .apply {
                repeatMode = Player.REPEAT_MODE_ALL
                volume = 0f
                playWhenReady = true
            }
    }

    LaunchedEffect(uriString) {
        runCatching {
            exoPlayer.setMediaItem(MediaItem.fromUri(Uri.parse(uriString)))
            exoPlayer.prepare()
            exoPlayer.playWhenReady = true
            exoPlayer.play()
        }
    }

    DisposableEffect(lifecycleOwner, exoPlayer) {
        val observer = LifecycleEventObserver { _, event ->
            when (event) {
                Lifecycle.Event.ON_PAUSE -> exoPlayer.pause()
                Lifecycle.Event.ON_RESUME -> exoPlayer.play()
                else -> Unit
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose {
            lifecycleOwner.lifecycle.removeObserver(observer)
            exoPlayer.release()
        }
    }

    AndroidView(
        factory = { ctx ->
            val textureView = TextureView(ctx).apply {
                isOpaque = false
            }
            var lastVideoWidth = 0
            var lastVideoHeight = 0

            var listenerRef: Player.Listener? = null
            val listener = object : Player.Listener {
                override fun onVideoSizeChanged(videoSize: VideoSize) {
                    lastVideoWidth = videoSize.width
                    lastVideoHeight = videoSize.height
                    if (textureView.width > 0 && textureView.height > 0 && lastVideoWidth > 0 && lastVideoHeight > 0) {
                        applyCenterCropMatrix(textureView, textureView.width, textureView.height, lastVideoWidth, lastVideoHeight)
                    }
                }

                override fun onPlayerError(error: androidx.media3.common.PlaybackException) {
                    // Fail gracefully instead of crashing when a video codec/URI is unsupported
                }
            }
            listenerRef = listener
            exoPlayer.addListener(listener)
            textureView.tag = listenerRef
            exoPlayer.setVideoTextureView(textureView)

            textureView.surfaceTextureListener = object : TextureView.SurfaceTextureListener {
                override fun onSurfaceTextureAvailable(st: SurfaceTexture, width: Int, height: Int) {
                    if (lastVideoWidth > 0 && lastVideoHeight > 0) {
                        applyCenterCropMatrix(textureView, width, height, lastVideoWidth, lastVideoHeight)
                    }
                }

                override fun onSurfaceTextureSizeChanged(st: SurfaceTexture, width: Int, height: Int) {
                    if (lastVideoWidth > 0 && lastVideoHeight > 0) {
                        applyCenterCropMatrix(textureView, width, height, lastVideoWidth, lastVideoHeight)
                    }
                }

                override fun onSurfaceTextureDestroyed(st: SurfaceTexture): Boolean {
                    (textureView.tag as? Player.Listener)?.let { runCatching { exoPlayer.removeListener(it) } }
                    textureView.tag = null
                    return true
                }
                override fun onSurfaceTextureUpdated(st: SurfaceTexture) = Unit
            }
            textureView
        },
        modifier = modifier,
    )
}

private fun applyCenterCropMatrix(
    textureView: TextureView,
    viewWidth: Int,
    viewHeight: Int,
    videoWidth: Int,
    videoHeight: Int,
) {
    if (viewWidth <= 0 || viewHeight <= 0 || videoWidth <= 0 || videoHeight <= 0) return
    val viewRatio = viewWidth.toFloat() / viewHeight.toFloat()
    val videoRatio = videoWidth.toFloat() / videoHeight.toFloat()
    val scaleX: Float
    val scaleY: Float
    if (videoRatio > viewRatio) {
        scaleX = videoRatio / viewRatio
        scaleY = 1f
    } else {
        scaleX = 1f
        scaleY = viewRatio / videoRatio
    }
    val matrix = Matrix()
    matrix.setScale(scaleX, scaleY, viewWidth / 2f, viewHeight / 2f)
    textureView.setTransform(matrix)
}
