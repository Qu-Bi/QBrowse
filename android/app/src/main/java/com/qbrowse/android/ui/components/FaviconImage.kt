package com.qbrowse.android.ui.components

import android.graphics.Bitmap
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import coil.request.ImageRequest
import com.qbrowse.android.model.extractHost
import com.qbrowse.android.model.faviconUrlFor
import com.qbrowse.android.theme.LocalQBrowseColors

object TabThumbnailCache {
    private const val MAX_ENTRIES = 12
    private val map = mutableStateMapOf<Long, Bitmap>()
    private val lruOrder = mutableListOf<Long>()

    fun put(tabId: Long, bitmap: Bitmap) {
        if (bitmap.isRecycled) return
        lruOrder.remove(tabId)
        lruOrder.add(tabId)
        map[tabId] = bitmap
        while (lruOrder.size > MAX_ENTRIES) {
            val oldest = lruOrder.removeAt(0)
            map.remove(oldest)
        }
    }

    fun get(tabId: Long): Bitmap? = map[tabId]?.takeUnless { it.isRecycled }

    fun remove(tabId: Long) {
        lruOrder.remove(tabId)
        map.remove(tabId)
    }
}

@Composable
fun FaviconImage(
    url: String,
    title: String = "",
    size: Dp = 28.dp,
    cornerRadius: Dp = 8.dp,
    modifier: Modifier = Modifier,
) {
    val qColors = LocalQBrowseColors.current
    val context = LocalContext.current
    val imageLoader = rememberGifImageLoader()
    val faviconUrl = remember(url) { faviconUrlFor(url) }
    val request = remember(faviconUrl) {
        faviconUrl?.let {
            ImageRequest.Builder(context)
                .data(it)
                .size(96)
                .crossfade(120)
                .build()
        }
    }
    var failed by remember(url) { mutableStateOf(false) }
    var loaded by remember(url) { mutableStateOf(false) }
    val letter = remember(url, title) {
        (title.trim().firstOrNull() ?: extractHost(url).firstOrNull() ?: 'Q').uppercaseChar().toString()
    }

    Box(
        modifier = modifier
            .size(size)
            .clip(RoundedCornerShape(cornerRadius))
            .background(if (!loaded) qColors.spaceAccent.copy(alpha = 0.14f) else Color.Transparent),
        contentAlignment = Alignment.Center,
    ) {
        if (request != null && !failed) {
            AsyncImage(
                model = request,
                imageLoader = imageLoader,
                contentDescription = null,
                contentScale = ContentScale.Crop,
                onSuccess = { loaded = true },
                onError = { failed = true },
                modifier = Modifier.fillMaxSize(),
            )
        } else {
            Text(
                text = letter,
                color = qColors.spaceAccent,
                fontSize = (size.value * 0.45f).sp,
                fontWeight = FontWeight.Bold,
            )
        }
    }
}
