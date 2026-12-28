package com.qbrowse.android.ui.sheets

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Bookmark
import androidx.compose.material.icons.rounded.BookmarkAdd
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.text.PlatformTextStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.qbrowse.android.i18n.LocalQStrings
import com.qbrowse.android.model.BookmarkEntry
import com.qbrowse.android.theme.LocalQBrowseColors
import com.qbrowse.android.theme.bounceClick
import com.qbrowse.android.theme.glassCard
import com.qbrowse.android.ui.components.FaviconImage

@Composable
fun BookmarksSheet(
    bookmarks: List<BookmarkEntry>,
    canBookmarkCurrent: Boolean,
    isCurrentBookmarked: Boolean,
    onToggleCurrentBookmark: () -> Unit,
    onOpenUrl: (String) -> Unit,
    onDeleteBookmark: (String) -> Unit,
    onDismiss: () -> Unit,
) {
    val qColors = LocalQBrowseColors.current
    val strings = LocalQStrings.current
    val focusManager = LocalFocusManager.current
    var filter by remember { mutableStateOf("") }
    val filtered = remember(filter, bookmarks) {
        val f = filter.trim().lowercase()
        if (f.isEmpty()) bookmarks else bookmarks.filter {
            it.title.lowercase().contains(f) || it.url.lowercase().contains(f)
        }
    }

    GlassSheetContainer(
        title = strings.bookmarks,
        expandable = true,
        onDismiss = onDismiss,
        leadingIcon = {
            Icon(Icons.Rounded.Bookmark, contentDescription = null, tint = qColors.spaceAccent, modifier = Modifier.size(20.dp))
        },
        headerActions = {
            if (canBookmarkCurrent) {
                Row(
                    modifier = Modifier
                        .glassCard(
                            shape = RoundedCornerShape(999.dp),
                            backgroundColor = qColors.spaceAccent.copy(alpha = 0.16f),
                            borderColor = qColors.spaceAccent.copy(alpha = 0.45f),
                        )
                        .bounceClick { onToggleCurrentBookmark() }
                        .padding(horizontal = 10.dp, vertical = 5.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Icon(Icons.Rounded.BookmarkAdd, contentDescription = null, tint = qColors.spaceAccent, modifier = Modifier.size(14.dp))
                    Spacer(Modifier.width(4.dp))
                    Text(
                        text = if (isCurrentBookmarked) "Saved" else "Save Page",
                        color = qColors.spaceAccent,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.SemiBold,
                    )
                }
            }
        },
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .glassCard(shape = RoundedCornerShape(16.dp), backgroundColor = qColors.surfaceCard)
                .padding(horizontal = 12.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Icon(Icons.Rounded.Search, contentDescription = null, tint = qColors.textSecondary, modifier = Modifier.size(17.dp))
            Spacer(Modifier.width(8.dp))
            val inputStyle = TextStyle(
                color = qColors.textPrimary,
                fontSize = 13.sp,
                lineHeight = 17.sp,
                platformStyle = PlatformTextStyle(includeFontPadding = false),
            )
            BasicTextField(
                value = filter,
                onValueChange = { filter = it },
                singleLine = true,
                textStyle = inputStyle,
                cursorBrush = SolidColor(qColors.spaceAccent),
                keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
                keyboardActions = KeyboardActions(onSearch = { focusManager.clearFocus() }),
                modifier = Modifier.weight(1f),
                decorationBox = { inner ->
                    Box(contentAlignment = Alignment.CenterStart) {
                        if (filter.isEmpty()) {
                            Text(strings.searchBookmarks, style = inputStyle.copy(color = qColors.textSecondary))
                        }
                        inner()
                    }
                },
            )
            if (filter.isNotEmpty()) {
                Icon(
                    imageVector = Icons.Rounded.Close,
                    contentDescription = "Clear",
                    tint = qColors.textSecondary,
                    modifier = Modifier
                        .size(18.dp)
                        .clickable { filter = "" },
                )
            }
        }

        Spacer(Modifier.height(10.dp))

        Box(modifier = Modifier.fillMaxWidth().weight(1f)) {
            if (filtered.isEmpty()) {
                Box(modifier = Modifier.fillMaxWidth().padding(top = 60.dp), contentAlignment = Alignment.Center) {
                    Text(
                        text = if (bookmarks.isEmpty()) "No bookmarks saved yet" else "No matching bookmarks",
                        color = qColors.textSecondary,
                        fontSize = 13.sp,
                    )
                }
            } else {
                LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    itemsIndexed(filtered, key = { idx, bm -> "${bm.id}_${bm.url.hashCode()}_$idx" }) { _, bm ->
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .glassCard(shape = RoundedCornerShape(16.dp), backgroundColor = qColors.surfaceCard)
                                .clickable { onOpenUrl(bm.url); onDismiss() }
                                .padding(horizontal = 12.dp, vertical = 10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            FaviconImage(url = bm.url, title = bm.title, size = 28.dp, cornerRadius = 8.dp)
                            Spacer(Modifier.width(10.dp))
                            Column(modifier = Modifier.weight(1f)) {
                                Text(bm.title, color = qColors.textPrimary, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                Text(bm.url, color = qColors.textSecondary, fontSize = 11.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            }
                            IconButton(onClick = { onDeleteBookmark(bm.id) }, modifier = Modifier.size(28.dp)) {
                                Icon(Icons.Rounded.DeleteOutline, contentDescription = "Delete", tint = qColors.textSecondary, modifier = Modifier.size(16.dp))
                            }
                        }
                    }
                }
            }
        }
    }
}
