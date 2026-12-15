package com.qbrowse.android.ui.components

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.util.Base64
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.Biotech
import androidx.compose.material.icons.rounded.Bolt
import androidx.compose.material.icons.rounded.Diamond
import androidx.compose.material.icons.rounded.Explore
import androidx.compose.material.icons.rounded.LocalFireDepartment
import androidx.compose.material.icons.rounded.RocketLaunch
import androidx.compose.material.icons.rounded.Shield
import androidx.compose.material.icons.rounded.Terminal
import androidx.compose.material.icons.rounded.WorkspacePremium
import androidx.compose.material3.Icon
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import coil.compose.AsyncImage
import coil.request.ImageRequest
import com.qbrowse.android.model.QSyncProfile
import com.qbrowse.android.theme.LocalQBrowseColors
import java.io.ByteArrayOutputStream

data class QSyncAvatarPreset(
    val id: String,
    val label: String,
    val icon: ImageVector,
)

val QSYNC_AVATAR_PRESETS = listOf(
    QSyncAvatarPreset("rocket", "Rocket", QBrowseIcons.Rocket),
    QSyncAvatarPreset("zap", "Energy", QBrowseIcons.Zap),
    QSyncAvatarPreset("fox", "Cyber Fox", QBrowseIcons.Sparkles),
    QSyncAvatarPreset("alien", "Pixel", QBrowseIcons.Terminal),
    QSyncAvatarPreset("galaxy", "Cosmos", QBrowseIcons.Compass),
    QSyncAvatarPreset("gem", "Diamond", QBrowseIcons.Gem),
    QSyncAvatarPreset("dragon", "Dragon", QBrowseIcons.Flame),
    QSyncAvatarPreset("crown", "Royal", QBrowseIcons.Crown),
    QSyncAvatarPreset("shield", "Guardian", QBrowseIcons.Shield),
    QSyncAvatarPreset("dna", "Genesis", QBrowseIcons.Activity),
)

fun iconForAvatarPreset(presetId: String): ImageVector =
    QSYNC_AVATAR_PRESETS.firstOrNull { it.id.equals(presetId, ignoreCase = true) }?.icon
        ?: QBrowseIcons.Rocket

@Composable
fun QSyncAvatar(
    profile: QSyncProfile,
    size: Dp,
    displayName: String = "",
    shape: Shape = CircleShape,
    backgroundColor: Color? = null,
    iconTint: Color? = null,
    modifier: Modifier = Modifier,
) {
    val qColors = LocalQBrowseColors.current
    val context = LocalContext.current
    val customUrl = profile.customAvatarUrl.trim()
    val resolvedName = displayName.ifBlank { profile.username }.ifBlank { "Q" }
    val initials = remember(resolvedName) {
        val parts = resolvedName.trim().split(Regex("\\s+")).filter { it.isNotBlank() }
        when {
            parts.size >= 2 -> "${parts[0].first()}${parts[1].first()}".uppercase()
            parts.isNotEmpty() -> parts[0].take(2).uppercase()
            else -> "Q"
        }
    }

    val decodedBase64Bitmap: ImageBitmap? = remember(customUrl) {
        if (customUrl.startsWith("data:image/", ignoreCase = true) && customUrl.contains("base64,", ignoreCase = true)) {
            runCatching {
                val b64 = customUrl.substringAfter("base64,")
                val bytes = Base64.decode(b64, Base64.DEFAULT)
                BitmapFactory.decodeByteArray(bytes, 0, bytes.size)?.asImageBitmap()
            }.getOrNull()
        } else {
            null
        }
    }

    Box(
        modifier = modifier
            .size(size)
            .clip(shape)
            .background(backgroundColor ?: qColors.spaceAccent.copy(alpha = 0.22f)),
        contentAlignment = Alignment.Center,
    ) {
        when {
            decodedBase64Bitmap != null -> {
                Image(
                    bitmap = decodedBase64Bitmap,
                    contentDescription = "Profile Avatar",
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.fillMaxSize(),
                )
            }
            customUrl.startsWith("http://", ignoreCase = true) || customUrl.startsWith("https://", ignoreCase = true) -> {
                AsyncImage(
                    model = ImageRequest.Builder(context)
                        .data(customUrl)
                        .crossfade(true)
                        .build(),
                    contentDescription = "Profile Avatar",
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.fillMaxSize(),
                )
            }
            profile.avatarPreset.equals("initials", ignoreCase = true) -> {
                androidx.compose.material3.Text(
                    text = initials,
                    color = iconTint ?: qColors.spaceAccent,
                    fontSize = androidx.compose.ui.unit.TextUnit((size.value * 0.42f).coerceIn(9f, 22f), androidx.compose.ui.unit.TextUnitType.Sp),
                    fontWeight = androidx.compose.ui.text.font.FontWeight.Bold,
                )
            }
            else -> {
                Icon(
                    imageVector = iconForAvatarPreset(profile.avatarPreset),
                    contentDescription = "Profile Avatar",
                    tint = iconTint ?: qColors.spaceAccent,
                    modifier = Modifier.size(size * 0.56f),
                )
            }
        }
    }
}

fun encodeAvatarImageToDataUri(context: Context, uri: Uri): String? {
    return runCatching {
        val raw = context.contentResolver.openInputStream(uri)?.use { stream ->
            BitmapFactory.decodeStream(stream)
        } ?: return null
        val side = minOf(raw.width, raw.height)
        val x = (raw.width - side) / 2
        val y = (raw.height - side) / 2
        val cropped = Bitmap.createBitmap(raw, x, y, side, side)
        val scaled = Bitmap.createScaledBitmap(cropped, 192, 192, true)
        if (cropped !== raw) cropped.recycle()
        raw.recycle()
        val out = ByteArrayOutputStream()
        scaled.compress(Bitmap.CompressFormat.JPEG, 82, out)
        scaled.recycle()
        val b64 = Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)
        "data:image/jpeg;base64,$b64"
    }.getOrNull()
}
