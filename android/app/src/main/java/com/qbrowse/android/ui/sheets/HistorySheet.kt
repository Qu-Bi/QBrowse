package com.qbrowse.android.ui.sheets

import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.History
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
import com.qbrowse.android.model.HistoryEntry
import com.qbrowse.android.theme.LocalQBrowseColors
import com.qbrowse.android.theme.glassCard
import com.qbrowse.android.ui.components.FaviconImage
import dev.chrisbanes.haze.hazeSource
import dev.chrisbanes.haze.rememberHazeState
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale

@Composable
fun HistorySheet(
    history: List<HistoryEntry>,
    onOpenUrl: (String) -> Unit,
    onDeleteEntry: (String) -> Unit,
    onClearAll: () -> Unit,
    onDismiss: () -> Unit,
) {
    val qColors = LocalQBrowseColors.current
    val strings = LocalQStrings.current
    val focusManager = LocalFocusManager.current
    val dialogHazeState = rememberHazeState()
    var filter by remember { mutableStateOf("") }
    var showClearConfirm by remember { mutableStateOf(false) }
    val filtered = remember(filter, history) {
        val f = filter.trim().lowercase()
        if (f.isEmpty()) history else history.filter { it.title.lowercase().contains(f) || it.url.lowercase().contains(f) }
    }
    val grouped = remember(filtered, strings.today, strings.yesterday, strings.earlier) {
        val nowCal = Calendar.getInstance()
        val todayYear = nowCal.get(Calendar.YEAR)
        val todayDay = nowCal.get(Calendar.DAY_OF_YEAR)
        val yestCal = Calendar.getInstance().apply { add(Calendar.DAY_OF_YEAR, -1) }
        val yestYear = yestCal.get(Calendar.YEAR)
        val yestDay = yestCal.get(Calendar.DAY_OF_YEAR)
        val itemCal = Calendar.getInstance()
        val groups = linkedMapOf<String, MutableList<HistoryEntry>>()
        filtered.forEach { entry ->
            itemCal.timeInMillis = entry.visitedAtMs.coerceAtLeast(0L)
            val y = itemCal.get(Calendar.YEAR)
            val d = itemCal.get(Calendar.DAY_OF_YEAR)
            val bucket = when {
                y == todayYear && d == todayDay -> strings.today
                y == yestYear && d == yestDay -> strings.yesterday
                else -> strings.earlier
            }
            groups.getOrPut(bucket) { mutableListOf() }.add(entry)
        }
        groups
    }
    val timeFmt = remember { SimpleDateFormat("MMM d • HH:mm", Locale.getDefault()) }

    Box(modifier = Modifier.fillMaxSize()) {
        Box(modifier = Modifier.fillMaxSize().hazeSource(dialogHazeState)) {
            GlassSheetContainer(
                title = strings.history,
                expandable = true,
                onDismiss = onDismiss,
                leadingIcon = {
                    Icon(Icons.Rounded.History, contentDescription = null, tint = qColors.spaceAccent, modifier = Modifier.size(20.dp))
                },
                headerActions = {
                    if (history.isNotEmpty()) {
                        Text(
                            text = "Clear",
                            color = qColors.dangerRed,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold,
                            modifier = Modifier.clickable { showClearConfirm = true }.padding(horizontal = 8.dp, vertical = 4.dp),
                        )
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
                                    Text(strings.searchHistory, style = inputStyle.copy(color = qColors.textSecondary))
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
                            Text("No browsing history yet", color = qColors.textSecondary, fontSize = 13.sp)
                        }
                    } else {
                        LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            grouped.forEach { (label, entries) ->
                                item(key = "hdr_$label") {
                                    Text(
                                        text = label.uppercase(),
                                        color = qColors.textSecondary,
                                        fontSize = 10.5.sp,
                                        fontWeight = FontWeight.Bold,
                                        letterSpacing = 0.6.sp,
                                        modifier = Modifier.padding(top = 6.dp, bottom = 2.dp, start = 4.dp),
                                    )
                                }
                                itemsIndexed(entries, key = { idx, item -> "${label}_${item.id}_${item.url.hashCode()}_$idx" }) { _, item ->
                                    Row(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .glassCard(shape = RoundedCornerShape(16.dp), backgroundColor = qColors.surfaceCard)
                                            .clickable { onOpenUrl(item.url); onDismiss() }
                                            .padding(horizontal = 12.dp, vertical = 10.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        FaviconImage(url = item.url, title = item.title, size = 28.dp, cornerRadius = 8.dp)
                                        Spacer(Modifier.width(10.dp))
                                        Column(modifier = Modifier.weight(1f)) {
                                            Text(item.title, color = qColors.textPrimary, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                            Text(
                                                text = "${timeFmt.format(Date(item.visitedAtMs.coerceAtLeast(0L)))} • ${item.url}",
                                                color = qColors.textSecondary,
                                                fontSize = 11.sp,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis,
                                            )
                                        }
                                        IconButton(onClick = { onDeleteEntry(item.id) }, modifier = Modifier.size(28.dp)) {
                                            Icon(Icons.Rounded.DeleteOutline, contentDescription = "Delete", tint = qColors.textSecondary, modifier = Modifier.size(16.dp))
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        if (showClearConfirm) {
            GlassModalDialog(
                title = "Clear browsing history?",
                onDismiss = { showClearConfirm = false },
                hazeState = dialogHazeState,
                confirmLabel = "Clear",
                dismissLabel = strings.cancel,
                onConfirm = {
                    showClearConfirm = false
                    onClearAll()
                },
            ) {
                Text(
                    text = "This removes all ${history.size} saved history entries from this device.",
                    color = qColors.textSecondary,
                    fontSize = 13.sp,
                )
            }
        }
    }
}
