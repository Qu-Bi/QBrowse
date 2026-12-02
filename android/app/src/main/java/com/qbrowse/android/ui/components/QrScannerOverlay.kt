package com.qbrowse.android.ui.components

import android.Manifest
import android.content.pm.PackageManager
import android.graphics.BitmapFactory
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.camera.core.Camera
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.Preview
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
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
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.FlashlightOff
import androidx.compose.material.icons.rounded.FlashlightOn
import androidx.compose.material.icons.rounded.OpenInBrowser
import androidx.compose.material.icons.rounded.PhotoLibrary
import androidx.compose.material.icons.rounded.QrCodeScanner
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.Wifi
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.LocalLifecycleOwner
import com.google.zxing.BarcodeFormat
import com.google.zxing.BinaryBitmap
import com.google.zxing.DecodeHintType
import com.google.zxing.MultiFormatReader
import com.google.zxing.PlanarYUVLuminanceSource
import com.google.zxing.RGBLuminanceSource
import com.google.zxing.common.HybridBinarizer
import com.qbrowse.android.i18n.LocalQStrings
import com.qbrowse.android.theme.LocalQBrowseColors
import com.qbrowse.android.theme.bounceClick
import com.qbrowse.android.theme.glassCard
import com.qbrowse.android.theme.liquidGlassSurface
import com.qbrowse.android.theme.qStatusBarsPadding
import java.util.concurrent.Executors

private sealed interface ParsedQrResult {
    val raw: String
    data class WebLink(override val raw: String) : ParsedQrResult
    data class MagnetLink(override val raw: String) : ParsedQrResult
    data class WifiCredentials(
        override val raw: String,
        val ssid: String,
        val security: String,
        val password: String,
    ) : ParsedQrResult
    data class PlainText(override val raw: String) : ParsedQrResult
}

private fun parseQrValue(raw: String): ParsedQrResult {
    val trimmed = raw.trim()
    return when {
        trimmed.startsWith("http://", ignoreCase = true) ||
            trimmed.startsWith("https://", ignoreCase = true) -> ParsedQrResult.WebLink(trimmed)
        trimmed.startsWith("magnet:?", ignoreCase = true) -> ParsedQrResult.MagnetLink(trimmed)
        trimmed.startsWith("WIFI:", ignoreCase = true) -> {
            val ssid = Regex("(?:^|[;:])S:([^;]*)", RegexOption.IGNORE_CASE).find(trimmed)?.groupValues?.getOrNull(1).orEmpty()
            val sec = Regex("(?:^|[;:])T:([^;]*)", RegexOption.IGNORE_CASE).find(trimmed)?.groupValues?.getOrNull(1).orEmpty().ifBlank { "WPA" }
            val pass = Regex("(?:^|[;:])P:([^;]*)", RegexOption.IGNORE_CASE).find(trimmed)?.groupValues?.getOrNull(1).orEmpty()
            ParsedQrResult.WifiCredentials(trimmed, ssid, sec, pass)
        }
        else -> ParsedQrResult.PlainText(trimmed)
    }
}

@Composable
fun QrScannerOverlay(
    onNavigateOrSearch: (String) -> Unit,
    onCopiedNotice: (String) -> Unit,
    onDismiss: () -> Unit,
) {
    val qColors = LocalQBrowseColors.current
    val s = LocalQStrings.current
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    val clipboard = LocalClipboardManager.current

    var hasCameraPermission by remember {
        mutableStateOf(
            ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED,
        )
    }
    var torchEnabled by remember { mutableStateOf(false) }
    var boundCamera by remember { mutableStateOf<Camera?>(null) }
    var detectedResult by remember { mutableStateOf<ParsedQrResult?>(null) }

    val permissionLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestPermission(),
    ) { granted ->
        hasCameraPermission = granted
    }

    val galleryLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.GetContent(),
    ) { uri: Uri? ->
        if (uri == null) return@rememberLauncherForActivityResult
        runCatching {
            context.contentResolver.openInputStream(uri)?.use { stream ->
                val bmp = BitmapFactory.decodeStream(stream) ?: return@use
                val pixels = IntArray(bmp.width * bmp.height)
                bmp.getPixels(pixels, 0, bmp.width, 0, 0, bmp.width, bmp.height)
                val source = RGBLuminanceSource(bmp.width, bmp.height, pixels)
                val reader = MultiFormatReader().apply {
                    setHints(
                        mapOf(
                            DecodeHintType.TRY_HARDER to true,
                            DecodeHintType.POSSIBLE_FORMATS to listOf(
                                BarcodeFormat.QR_CODE,
                                BarcodeFormat.EAN_13,
                                BarcodeFormat.EAN_8,
                                BarcodeFormat.UPC_A,
                                BarcodeFormat.CODE_128,
                                BarcodeFormat.DATA_MATRIX,
                                BarcodeFormat.AZTEC,
                                BarcodeFormat.PDF_417,
                            ),
                        ),
                    )
                }
                val text = reader.decode(BinaryBitmap(HybridBinarizer(source))).text
                if (!text.isNullOrBlank()) {
                    detectedResult = parseQrValue(text)
                }
            }
        }
    }

    LaunchedEffect(Unit) {
        if (!hasCameraPermission) {
            permissionLauncher.launch(Manifest.permission.CAMERA)
        }
    }

    val scanTransition = rememberInfiniteTransition(label = "qrLaser")
    val laserProgress by scanTransition.animateFloat(
        initialValue = 0.08f,
        targetValue = 0.92f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 1700, easing = LinearEasing),
            repeatMode = RepeatMode.Reverse,
        ),
        label = "qrLaserY",
    )

    val analysisExecutor = remember { Executors.newSingleThreadExecutor() }
    val zxingReader = remember {
        MultiFormatReader().apply {
            setHints(
                mapOf(
                    DecodeHintType.POSSIBLE_FORMATS to listOf(
                        BarcodeFormat.QR_CODE,
                        BarcodeFormat.EAN_13,
                        BarcodeFormat.EAN_8,
                        BarcodeFormat.UPC_A,
                        BarcodeFormat.CODE_128,
                        BarcodeFormat.DATA_MATRIX,
                        BarcodeFormat.AZTEC,
                    ),
                ),
            )
        }
    }

    DisposableEffect(Unit) {
        onDispose {
            runCatching { boundCamera?.cameraControl?.enableTorch(false) }
            analysisExecutor.shutdownNow()
        }
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Color(0xF205070C))
            .clickable(
                interactionSource = remember { MutableInteractionSource() },
                indication = null,
                onClick = {},
            ),
    ) {
        if (hasCameraPermission) {
            AndroidView(
                modifier = Modifier.fillMaxSize(),
                factory = { ctx ->
                    val previewView = PreviewView(ctx).apply {
                        scaleType = PreviewView.ScaleType.FILL_CENTER
                    }
                    val cameraProviderFuture = ProcessCameraProvider.getInstance(ctx)
                    cameraProviderFuture.addListener(
                        {
                            runCatching {
                                val provider = cameraProviderFuture.get()
                                val preview = Preview.Builder().build().also {
                                    it.surfaceProvider = previewView.surfaceProvider
                                }
                                val analysis = ImageAnalysis.Builder()
                                    .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
                                    .build()
                                    .also { imageAnalysis ->
                                        imageAnalysis.setAnalyzer(analysisExecutor) { proxy ->
                                            try {
                                                if (detectedResult == null) {
                                                    val plane = proxy.planes[0]
                                                    val buffer = plane.buffer
                                                    val bytes = ByteArray(buffer.remaining())
                                                    buffer.get(bytes)
                                                    val source = PlanarYUVLuminanceSource(
                                                        bytes,
                                                        plane.rowStride,
                                                        proxy.height,
                                                        0,
                                                        0,
                                                        proxy.width,
                                                        proxy.height,
                                                        false,
                                                    )
                                                    val res = runCatching {
                                                        zxingReader.decodeWithState(BinaryBitmap(HybridBinarizer(source)))
                                                    }.getOrNull()
                                                    zxingReader.reset()
                                                    if (res != null && res.text.isNotBlank()) {
                                                        detectedResult = parseQrValue(res.text)
                                                    }
                                                }
                                            } finally {
                                                proxy.close()
                                            }
                                        }
                                    }
                                provider.unbindAll()
                                boundCamera = provider.bindToLifecycle(
                                    lifecycleOwner,
                                    CameraSelector.DEFAULT_BACK_CAMERA,
                                    preview,
                                    analysis,
                                )
                            }
                        },
                        ContextCompat.getMainExecutor(ctx),
                    )
                    previewView
                },
            )
        }

        // Reticle overlay
        if (hasCameraPermission && detectedResult == null) {
            val accent = qColors.spaceAccent
            Canvas(modifier = Modifier.fillMaxSize()) {
                val frameSize = size.minDimension * 0.64f
                val left = (size.width - frameSize) / 2f
                val top = (size.height - frameSize) / 2f
                val right = left + frameSize
                val bottom = top + frameSize
                val cornerLen = 28.dp.toPx()
                val stroke = 3.5.dp.toPx()

                // Corner brackets
                drawLine(accent, Offset(left, top), Offset(left + cornerLen, top), stroke, StrokeCap.Round)
                drawLine(accent, Offset(left, top), Offset(left, top + cornerLen), stroke, StrokeCap.Round)

                drawLine(accent, Offset(right - cornerLen, top), Offset(right, top), stroke, StrokeCap.Round)
                drawLine(accent, Offset(right, top), Offset(right, top + cornerLen), stroke, StrokeCap.Round)

                drawLine(accent, Offset(left, bottom), Offset(left + cornerLen, bottom), stroke, StrokeCap.Round)
                drawLine(accent, Offset(left, bottom - cornerLen), Offset(left, bottom), stroke, StrokeCap.Round)

                drawLine(accent, Offset(right - cornerLen, bottom), Offset(right, bottom), stroke, StrokeCap.Round)
                drawLine(accent, Offset(right, bottom - cornerLen), Offset(right, bottom), stroke, StrokeCap.Round)

                val ly = top + frameSize * laserProgress
                drawLine(
                    color = accent.copy(alpha = 0.85f),
                    start = Offset(left + 12.dp.toPx(), ly),
                    end = Offset(right - 12.dp.toPx(), ly),
                    strokeWidth = 2.dp.toPx(),
                    cap = StrokeCap.Round,
                )
            }
        }

        // Top Liquid Glass HUD
        Row(
            modifier = Modifier
                .align(Alignment.TopCenter)
                .fillMaxWidth()
                .qStatusBarsPadding()
                .padding(horizontal = 16.dp, vertical = 14.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Row(
                modifier = Modifier
                    .liquidGlassSurface(
                        shape = RoundedCornerShape(999.dp),
                        backgroundColor = qColors.surfaceElevated,
                        borderColor = qColors.uniformBorder,
                    )
                    .padding(horizontal = 14.dp, vertical = 9.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Icon(Icons.Rounded.QrCodeScanner, contentDescription = null, tint = qColors.spaceAccent, modifier = Modifier.size(18.dp))
                Text(s.qrScannerTitle, color = qColors.textPrimary, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
            }

            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                if (hasCameraPermission) {
                    Box(
                        modifier = Modifier
                            .size(40.dp)
                            .liquidGlassSurface(
                                shape = CircleShape,
                                backgroundColor = if (torchEnabled) qColors.spaceAccent.copy(alpha = 0.25f) else qColors.surfaceElevated,
                                borderColor = if (torchEnabled) qColors.spaceAccent else qColors.uniformBorder,
                            )
                            .bounceClick {
                                val next = !torchEnabled
                                torchEnabled = next
                                boundCamera?.cameraControl?.enableTorch(next)
                            },
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(
                            imageVector = if (torchEnabled) Icons.Rounded.FlashlightOn else Icons.Rounded.FlashlightOff,
                            contentDescription = "Torch",
                            tint = if (torchEnabled) qColors.spaceAccent else qColors.textPrimary,
                            modifier = Modifier.size(18.dp),
                        )
                    }
                }
                Box(
                    modifier = Modifier
                        .size(40.dp)
                        .liquidGlassSurface(
                            shape = CircleShape,
                            backgroundColor = qColors.surfaceElevated,
                            borderColor = qColors.uniformBorder,
                        )
                        .bounceClick { onDismiss() },
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(Icons.Rounded.Close, contentDescription = "Close", tint = qColors.textPrimary, modifier = Modifier.size(19.dp))
                }
            }
        }

        // Permission card when denied
        if (!hasCameraPermission) {
            Column(
                modifier = Modifier
                    .align(Alignment.Center)
                    .padding(horizontal = 24.dp)
                    .liquidGlassSurface(
                        shape = RoundedCornerShape(24.dp),
                        backgroundColor = qColors.surfaceElevated,
                        borderColor = qColors.uniformBorder,
                    )
                    .padding(22.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Icon(Icons.Rounded.QrCodeScanner, contentDescription = null, tint = qColors.spaceAccent, modifier = Modifier.size(34.dp))
                Text(s.qrCameraPermissionTitle, color = qColors.textPrimary, fontSize = 16.sp, fontWeight = FontWeight.Bold, textAlign = TextAlign.Center)
                Text(s.qrCameraPermissionBody, color = qColors.textSecondary, fontSize = 12.5.sp, textAlign = TextAlign.Center)
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Box(
                        modifier = Modifier
                            .glassCard(
                                shape = RoundedCornerShape(999.dp),
                                backgroundColor = qColors.spaceAccent.copy(alpha = 0.24f),
                                borderColor = qColors.spaceAccent,
                            )
                            .bounceClick { permissionLauncher.launch(Manifest.permission.CAMERA) }
                            .padding(horizontal = 16.dp, vertical = 10.dp),
                    ) {
                        Text(s.qrGrantPermission, color = qColors.spaceAccent, fontSize = 13.sp, fontWeight = FontWeight.Bold)
                    }
                    Box(
                        modifier = Modifier
                            .glassCard(shape = RoundedCornerShape(999.dp), backgroundColor = qColors.surfaceCard)
                            .bounceClick { galleryLauncher.launch("image/*") }
                            .padding(horizontal = 16.dp, vertical = 10.dp),
                    ) {
                        Text(s.qrPickFromGallery, color = qColors.textPrimary, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                    }
                }
            }
        }

        // Bottom Controls / Result Card
        Column(
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .fillMaxWidth()
                .navigationBarsPadding()
                .padding(horizontal = 18.dp, vertical = 22.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            val result = detectedResult
            if (result != null) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .liquidGlassSurface(
                            shape = RoundedCornerShape(22.dp),
                            backgroundColor = qColors.surfaceElevated,
                            borderColor = qColors.spaceAccent.copy(alpha = 0.55f),
                        )
                        .padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    when (result) {
                        is ParsedQrResult.WifiCredentials -> {
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                Icon(Icons.Rounded.Wifi, contentDescription = null, tint = qColors.spaceAccent, modifier = Modifier.size(18.dp))
                                Text("${result.ssid.ifBlank { "Wi-Fi" }} (${result.security})", color = qColors.textPrimary, fontSize = 14.sp, fontWeight = FontWeight.Bold)
                            }
                            if (result.password.isNotBlank()) {
                                Text("Password: ${result.password}", color = qColors.textSecondary, fontSize = 12.5.sp)
                            }
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                Box(
                                    modifier = Modifier
                                        .weight(1f)
                                        .glassCard(
                                            shape = RoundedCornerShape(14.dp),
                                            backgroundColor = qColors.spaceAccent.copy(alpha = 0.22f),
                                            borderColor = qColors.spaceAccent,
                                        )
                                        .bounceClick {
                                            clipboard.setText(AnnotatedString(result.password.ifBlank { result.ssid }))
                                            onCopiedNotice("Wi-Fi password copied")
                                            onDismiss()
                                        }
                                        .padding(vertical = 10.dp),
                                    contentAlignment = Alignment.Center,
                                ) {
                                    Text(s.qrCopyPassword, color = qColors.spaceAccent, fontSize = 12.5.sp, fontWeight = FontWeight.Bold)
                                }
                                Box(
                                    modifier = Modifier
                                        .glassCard(shape = RoundedCornerShape(14.dp), backgroundColor = qColors.surfaceCard)
                                        .bounceClick { detectedResult = null }
                                        .padding(horizontal = 14.dp, vertical = 10.dp),
                                ) {
                                    Text("Rescan", color = qColors.textPrimary, fontSize = 12.5.sp)
                                }
                            }
                        }
                        else -> {
                            Text(
                                text = result.raw,
                                color = qColors.textPrimary,
                                fontSize = 13.sp,
                                maxLines = 3,
                                overflow = TextOverflow.Ellipsis,
                            )
                            val primaryLabel = when (result) {
                                is ParsedQrResult.WebLink -> s.qrOpenLink
                                is ParsedQrResult.MagnetLink -> s.qrAddMagnet
                                else -> s.qrSearchText
                            }
                            val primaryIcon = when (result) {
                                is ParsedQrResult.WebLink, is ParsedQrResult.MagnetLink -> Icons.Rounded.OpenInBrowser
                                else -> Icons.Rounded.Search
                            }
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                Row(
                                    modifier = Modifier
                                        .weight(1f)
                                        .glassCard(
                                            shape = RoundedCornerShape(14.dp),
                                            backgroundColor = qColors.spaceAccent.copy(alpha = 0.22f),
                                            borderColor = qColors.spaceAccent,
                                        )
                                        .bounceClick {
                                            onNavigateOrSearch(result.raw)
                                            onDismiss()
                                        }
                                        .padding(vertical = 10.dp),
                                    horizontalArrangement = Arrangement.Center,
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Icon(primaryIcon, contentDescription = null, tint = qColors.spaceAccent, modifier = Modifier.size(16.dp))
                                    Spacer(Modifier.width(6.dp))
                                    Text(primaryLabel, color = qColors.spaceAccent, fontSize = 12.5.sp, fontWeight = FontWeight.Bold)
                                }
                                Box(
                                    modifier = Modifier
                                        .glassCard(shape = RoundedCornerShape(14.dp), backgroundColor = qColors.surfaceCard)
                                        .bounceClick {
                                            clipboard.setText(AnnotatedString(result.raw))
                                            onCopiedNotice("Copied")
                                            onDismiss()
                                        }
                                        .padding(horizontal = 12.dp, vertical = 10.dp),
                                ) {
                                    Icon(Icons.Rounded.ContentCopy, contentDescription = s.qrCopy, tint = qColors.textPrimary, modifier = Modifier.size(16.dp))
                                }
                                Box(
                                    modifier = Modifier
                                        .glassCard(shape = RoundedCornerShape(14.dp), backgroundColor = qColors.surfaceCard)
                                        .bounceClick { detectedResult = null }
                                        .padding(horizontal = 12.dp, vertical = 10.dp),
                                ) {
                                    Text("Rescan", color = qColors.textSecondary, fontSize = 12.sp)
                                }
                            }
                        }
                    }
                }
            } else if (hasCameraPermission) {
                Row(
                    modifier = Modifier
                        .liquidGlassSurface(
                            shape = RoundedCornerShape(999.dp),
                            backgroundColor = qColors.surfaceElevated,
                            borderColor = qColors.uniformBorder,
                        )
                        .bounceClick { galleryLauncher.launch("image/*") }
                        .padding(horizontal = 16.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Icon(Icons.Rounded.PhotoLibrary, contentDescription = null, tint = qColors.spaceAccent, modifier = Modifier.size(17.dp))
                    Text(s.qrPickFromGallery, color = qColors.textPrimary, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                }
            }
        }
    }
}
