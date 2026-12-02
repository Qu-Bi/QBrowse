package com.qbrowse.android.ui.sheets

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
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.MenuBook
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.DownloadForOffline
import androidx.compose.material.icons.rounded.OpenInBrowser
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import coil.request.ImageRequest
import com.qbrowse.android.i18n.LocalQStrings
import com.qbrowse.android.model.OfflineArticle
import com.qbrowse.android.theme.LocalQBrowseColors
import com.qbrowse.android.theme.bounceClick
import com.qbrowse.android.theme.glassCard
import com.qbrowse.android.ui.components.QBrowseIcons
import java.io.File
import java.util.Locale

@Composable
fun ReadingListSheet(
    articles: List<OfflineArticle>,
    canSaveActivePage: Boolean,
    isSaving: Boolean,
    onSaveActivePage: () -> Unit,
    onOpenOfflineArticle: (OfflineArticle) -> Unit,
    onOpenLiveUrl: (String) -> Unit,
    onDeleteArticle: (String) -> Unit,
    onDismiss: () -> Unit,
) {
    val qColors = LocalQBrowseColors.current
    val s = LocalQStrings.current
    val context = LocalContext.current

    GlassSheetContainer(
        title = s.readingList,
        onDismiss = onDismiss,
        leadingIcon = {
            Icon(Icons.AutoMirrored.Rounded.MenuBook, contentDescription = null, tint = qColors.spaceAccent, modifier = Modifier.size(19.dp))
        },
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            if (canSaveActivePage) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .glassCard(
                            shape = RoundedCornerShape(16.dp),
                            backgroundColor = qColors.spaceAccent.copy(alpha = 0.16f),
                            borderColor = qColors.spaceAccent.copy(alpha = 0.45f),
                        )
                        .bounceClick { if (!isSaving) onSaveActivePage() }
                        .padding(horizontal = 14.dp, vertical = 11.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.DownloadForOffline,
                        contentDescription = null,
                        tint = qColors.spaceAccent,
                        modifier = Modifier.size(19.dp),
                    )
                    Text(
                        text = if (isSaving) "${s.saveOffline}…" else s.saveCurrentPageOffline,
                        color = qColors.spaceAccent,
                        fontSize = 13.sp,
                        fontWeight = FontWeight.SemiBold,
                    )
                }
            }

            if (articles.isEmpty()) {
                Text(
                    text = s.emptyReadingList,
                    color = qColors.textSecondary,
                    fontSize = 13.sp,
                    modifier = Modifier.padding(vertical = 18.dp),
                )
            } else {
                LazyColumn(
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(max = 420.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    itemsIndexed(articles, key = { idx, item -> "${item.id}#$idx" }) { _, article ->
                        val localThumb = article.leadImageLocalPath.takeIf { it.isNotBlank() && File(it).exists() }
                        val thumbModel: Any? = localThumb?.let { File(it) } ?: article.leadImageUrl.takeIf { it.isNotBlank() }
                        val imgCount = article.images.size + if (article.leadImageUrl.isNotBlank()) 1 else 0
                        val sizeLabel = formatBytesCompact(article.cachedBytes)

                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .glassCard(shape = RoundedCornerShape(16.dp), backgroundColor = qColors.surfaceCard)
                                .bounceClick { onOpenOfflineArticle(article) }
                                .padding(horizontal = 12.dp, vertical = 10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            if (thumbModel != null) {
                                AsyncImage(
                                    model = ImageRequest.Builder(context)
                                        .data(thumbModel)
                                        .crossfade(true)
                                        .build(),
                                    contentDescription = article.title,
                                    contentScale = ContentScale.Crop,
                                    modifier = Modifier
                                        .size(54.dp)
                                        .clip(RoundedCornerShape(11.dp))
                                        .background(qColors.surfaceElevated),
                                )
                            } else {
                                Box(
                                    modifier = Modifier
                                        .size(54.dp)
                                        .clip(RoundedCornerShape(11.dp))
                                        .background(qColors.spaceAccent.copy(alpha = 0.14f)),
                                    contentAlignment = Alignment.Center,
                                ) {
                                    Icon(
                                        imageVector = Icons.AutoMirrored.Rounded.MenuBook,
                                        contentDescription = null,
                                        tint = qColors.spaceAccent,
                                        modifier = Modifier.size(22.dp),
                                    )
                                }
                            }
                            Spacer(Modifier.width(12.dp))
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = article.title.ifBlank { article.siteName },
                                    color = qColors.textPrimary,
                                    fontSize = 13.5.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    maxLines = 2,
                                    overflow = TextOverflow.Ellipsis,
                                )
                                Spacer(Modifier.height(2.dp))
                                val meta = buildList {
                                    if (article.siteName.isNotBlank()) add(article.siteName)
                                    add("${article.readingTimeMinutes} min")
                                    if (imgCount > 0) add("$imgCount ${s.offlineImagesLabel}")
                                    if (sizeLabel.isNotBlank()) add(sizeLabel)
                                }.joinToString(" • ")
                                Text(
                                    text = meta,
                                    color = qColors.textSecondary,
                                    fontSize = 11.sp,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }
                            IconButton(
                                onClick = {
                                    onOpenLiveUrl(article.url)
                                    onDismiss()
                                },
                                modifier = Modifier.size(30.dp),
                            ) {
                                Icon(
                                    imageVector = Icons.Rounded.OpenInBrowser,
                                    contentDescription = "Open live",
                                    tint = qColors.textSecondary,
                                    modifier = Modifier.size(16.dp),
                                )
                            }
                            IconButton(
                                onClick = { onDeleteArticle(article.id) },
                                modifier = Modifier.size(30.dp),
                            ) {
                                Icon(
                                    imageVector = Icons.Rounded.DeleteOutline,
                                    contentDescription = "Delete",
                                    tint = qColors.dangerRed,
                                    modifier = Modifier.size(16.dp),
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

private fun formatBytesCompact(bytes: Long): String {
    if (bytes <= 0L) return ""
    val kb = bytes / 1024.0
    if (kb < 1024.0) return String.format(Locale.US, "%.0f KB", kb)
    val mb = kb / 1024.0
    return String.format(Locale.US, "%.1f MB", mb)
}
