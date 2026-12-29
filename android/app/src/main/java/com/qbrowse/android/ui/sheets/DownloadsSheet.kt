package com.qbrowse.android.ui.sheets

import androidx.compose.foundation.background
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
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Delete
import androidx.compose.material.icons.rounded.Download
import androidx.compose.material.icons.rounded.FolderOpen
import androidx.compose.material.icons.rounded.Pause
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.Security
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.text.PlatformTextStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.qbrowse.android.model.DownloadFileItem
import com.qbrowse.android.model.DownloadsTab
import com.qbrowse.android.model.TorrentSearchEngine
import com.qbrowse.android.model.TorrentUiItem
import com.qbrowse.android.theme.LocalQBrowseColors
import com.qbrowse.android.theme.bounceClick
import com.qbrowse.android.theme.glassCard
import com.qbrowse.android.ui.components.DownloadSpeedGraph
import com.qbrowse.android.ui.components.SlidingPillSwitcher
import com.qbrowse.android.ui.components.formatBytes
import com.qbrowse.android.ui.components.formatSpeed

@Composable
fun DownloadsSheet(
    selectedTab: DownloadsTab,
    downloads: List<DownloadFileItem>,
    torrents: List<TorrentUiItem>,
    torrentError: String?,
    isTorActive: Boolean,
    wifiOnlyTorrents: Boolean,
    stopSeedingOnComplete: Boolean,
    torrentSearchEngine: TorrentSearchEngine = TorrentSearchEngine.DUCKDUCKGO_ONION,
    onSelectTab: (DownloadsTab) -> Unit,
    onSearchTorrent: (String) -> Unit = {},
    onAddMagnet: (String) -> Unit,
    onPickTorrentFile: () -> Unit = {},
    onInspectTorrent: (TorrentUiItem) -> Unit = {},
    onPauseTorrent: (Int) -> Unit,
    onResumeTorrent: (Int) -> Unit,
    onDeleteTorrent: (TorrentUiItem) -> Unit,
    onOpenDownloadedFile: (DownloadFileItem) -> Unit = {},
    onCancelDownload: (Long) -> Unit = {},
    onRetryDownload: (DownloadFileItem) -> Unit = {},
    onDeleteDownload: (Long) -> Unit = {},
    onDismiss: () -> Unit,
) {
    val qColors = LocalQBrowseColors.current
    var magnetInput by remember { mutableStateOf("") }
    var torrentSearchQuery by remember { mutableStateOf("") }

    GlassSheetContainer(
        title = "Downloads",
        expandable = true,
        onDismiss = onDismiss,
        leadingIcon = {
            Icon(Icons.Rounded.Download, contentDescription = null, tint = qColors.spaceAccent, modifier = Modifier.size(20.dp))
        },
    ) {
        SlidingPillSwitcher(
            items = listOf(
                DownloadsTab.FILES to "Files (${downloads.size})",
                DownloadsTab.TORRENTS to "Torrents (${torrents.size})",
            ),
            selected = selectedTab,
            onSelect = onSelectTab,
            modifier = Modifier.fillMaxWidth(),
            heightDp = 38,
        )

        Spacer(Modifier.height(12.dp))

        Box(modifier = Modifier.fillMaxWidth().weight(1f)) {
            if (selectedTab == DownloadsTab.FILES) {
                if (downloads.isEmpty()) {
                    EmptyDownloadsState(
                        title = "No file downloads yet",
                        subtitle = "Files downloaded from websites will appear here with a live speed graph.",
                    )
                } else {
                    LazyColumn(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        items(downloads, key = { it.id }) { item ->
                            val isInProgress = item.status == "downloading" || item.status == "pending" || item.status == "paused"
                            val isCompleted = item.status == "completed"
                            val isFailed = item.status == "failed"
                            val pct: Float? = if (item.totalBytes > 0L) {
                                (item.downloadedBytes.toFloat() / item.totalBytes.toFloat()).coerceIn(0f, 1f)
                            } else {
                                null
                            }
                            Column(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .glassCard(
                                        shape = RoundedCornerShape(18.dp),
                                        backgroundColor = qColors.surfaceCard,
                                        borderColor = qColors.uniformBorder,
                                    )
                                    .then(
                                        if (isCompleted) Modifier.bounceClick { onOpenDownloadedFile(item) }
                                        else Modifier,
                                    )
                                    .padding(12.dp),
                            ) {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                ) {
                                    Text(
                                        text = item.fileName,
                                        color = qColors.textPrimary,
                                        fontSize = 14.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                        modifier = Modifier.weight(1f),
                                    )
                                    Spacer(Modifier.width(8.dp))
                                    val badgeText = when {
                                        isCompleted -> "Done"
                                        isFailed -> "Failed"
                                        pct != null -> "${(pct * 100).toInt()}%"
                                        item.status == "paused" -> "Paused"
                                        else -> "…"
                                    }
                                    val badgeColor = when {
                                        isCompleted -> qColors.shieldGreen
                                        isFailed -> qColors.dangerRed
                                        else -> qColors.spaceAccent
                                    }
                                    Text(
                                        text = badgeText,
                                        color = badgeColor,
                                        fontSize = 12.sp,
                                        fontWeight = FontWeight.Bold,
                                    )
                                }
                                if (isInProgress) {
                                    Spacer(Modifier.height(6.dp))
                                    if (pct != null) {
                                        LinearProgressIndicator(
                                            progress = { pct },
                                            modifier = Modifier.fillMaxWidth().height(4.dp).clip(RoundedCornerShape(999.dp)),
                                            color = qColors.spaceAccent,
                                            trackColor = Color.White.copy(alpha = 0.08f),
                                        )
                                    } else {
                                        LinearProgressIndicator(
                                            modifier = Modifier.fillMaxWidth().height(4.dp).clip(RoundedCornerShape(999.dp)),
                                            color = qColors.spaceAccent,
                                            trackColor = Color.White.copy(alpha = 0.08f),
                                        )
                                    }
                                }
                                Spacer(Modifier.height(6.dp))
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                ) {
                                    val sizeLabel = if (item.totalBytes > 0L) {
                                        "${formatBytes(item.downloadedBytes)} / ${formatBytes(item.totalBytes)}"
                                    } else {
                                        formatBytes(item.downloadedBytes)
                                    }
                                    val speedLabel = if (isInProgress && item.speedBps > 0L) " • ↓ ${formatSpeed(item.speedBps)}" else ""
                                    Text(
                                        text = "$sizeLabel$speedLabel • ${item.status}",
                                        color = qColors.textSecondary,
                                        fontSize = 11.sp,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                        modifier = Modifier.weight(1f),
                                    )
                                    Row(horizontalArrangement = Arrangement.spacedBy(2.dp)) {
                                        if (isInProgress) {
                                            IconButton(
                                                onClick = { onCancelDownload(item.id) },
                                                modifier = Modifier.size(28.dp),
                                            ) {
                                                Icon(
                                                    imageVector = Icons.Rounded.Close,
                                                    contentDescription = "Cancel download",
                                                    tint = qColors.dangerRed,
                                                    modifier = Modifier.size(16.dp),
                                                )
                                            }
                                        }
                                        if (isFailed) {
                                            IconButton(
                                                onClick = { onRetryDownload(item) },
                                                modifier = Modifier.size(28.dp),
                                            ) {
                                                Icon(
                                                    imageVector = Icons.Rounded.Refresh,
                                                    contentDescription = "Retry download",
                                                    tint = qColors.spaceAccent,
                                                    modifier = Modifier.size(16.dp),
                                                )
                                            }
                                        }
                                        if (isCompleted || isFailed) {
                                            IconButton(
                                                onClick = { onDeleteDownload(item.id) },
                                                modifier = Modifier.size(28.dp),
                                            ) {
                                                Icon(
                                                    imageVector = Icons.Rounded.Delete,
                                                    contentDescription = "Remove download",
                                                    tint = qColors.textSecondary,
                                                    modifier = Modifier.size(15.dp),
                                                )
                                            }
                                        }
                                    }
                                }
                                if (item.speedHistory.isNotEmpty() && isInProgress) {
                                    Spacer(Modifier.height(6.dp))
                                    DownloadSpeedGraph(samples = item.speedHistory, accentColor = qColors.spaceAccent)
                                }
                            }
                        }
                    }
                }
            } else {
                Column {
                    if (isTorActive) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .glassCard(
                                    shape = RoundedCornerShape(14.dp),
                                    backgroundColor = qColors.torPurple.copy(alpha = 0.14f),
                                    borderColor = qColors.torPurple.copy(alpha = 0.5f),
                                )
                                .padding(10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Icon(Icons.Rounded.Security, contentDescription = null, tint = qColors.torPurple, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(8.dp))
                            Text(
                                text = "Torrents are blocked while Tor Onion Route is active to prevent IP leaks.",
                                color = qColors.textPrimary,
                                fontSize = 11.sp,
                            )
                        }
                        Spacer(Modifier.height(10.dp))
                    }

                    val searchStyle = TextStyle(
                        color = qColors.textPrimary,
                        fontSize = 13.sp,
                        lineHeight = 18.sp,
                        platformStyle = PlatformTextStyle(includeFontPadding = false),
                    )
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .glassCard(
                                shape = RoundedCornerShape(18.dp),
                                backgroundColor = qColors.surfaceCard,
                                borderColor = qColors.uniformBorder,
                            )
                            .padding(horizontal = 12.dp, vertical = 9.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Icon(Icons.Rounded.Search, contentDescription = null, tint = qColors.spaceAccent, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(8.dp))
                        BasicTextField(
                            value = torrentSearchQuery,
                            onValueChange = { torrentSearchQuery = it },
                            singleLine = true,
                            textStyle = searchStyle,
                            cursorBrush = SolidColor(qColors.spaceAccent),
                            keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
                            keyboardActions = KeyboardActions(
                                onSearch = {
                                    if (torrentSearchQuery.isNotBlank()) {
                                        onSearchTorrent(torrentSearchQuery.trim())
                                        torrentSearchQuery = ""
                                    }
                                },
                            ),
                            modifier = Modifier.weight(1f),
                            decorationBox = { inner ->
                                Box(contentAlignment = Alignment.CenterStart) {
                                    if (torrentSearchQuery.isEmpty()) {
                                        Text(
                                            text = "Search via ${torrentSearchEngine.label}…",
                                            style = searchStyle.copy(color = qColors.textSecondary),
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                        )
                                    }
                                    inner()
                                }
                            },
                        )
                        Spacer(Modifier.width(8.dp))
                        Box(
                            modifier = Modifier
                                .glassCard(
                                    shape = RoundedCornerShape(12.dp),
                                    backgroundColor = qColors.spaceAccent.copy(alpha = 0.20f),
                                    borderColor = qColors.spaceAccent.copy(alpha = 0.52f),
                                )
                                .bounceClick(enabled = torrentSearchQuery.isNotBlank()) {
                                    onSearchTorrent(torrentSearchQuery.trim())
                                    torrentSearchQuery = ""
                                }
                                .padding(horizontal = 11.dp, vertical = 6.dp),
                        ) {
                            Text("Search", color = qColors.spaceAccent, fontSize = 11.5.sp, fontWeight = FontWeight.Bold)
                        }
                    }

                    Spacer(Modifier.height(10.dp))

                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .glassCard(
                                shape = RoundedCornerShape(18.dp),
                                backgroundColor = qColors.surfaceCard,
                                borderColor = qColors.uniformBorder,
                            )
                            .padding(horizontal = 12.dp, vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Box(modifier = Modifier.weight(1f)) {
                            if (magnetInput.isEmpty()) {
                                Text("Paste magnet:?xt=urn:btih:…", color = qColors.textSecondary, fontSize = 13.sp)
                            }
                            BasicTextField(
                                value = magnetInput,
                                onValueChange = { magnetInput = it },
                                singleLine = true,
                                textStyle = TextStyle(color = qColors.textPrimary, fontSize = 13.sp),
                                cursorBrush = SolidColor(qColors.spaceAccent),
                                modifier = Modifier.fillMaxWidth(),
                            )
                        }
                        Spacer(Modifier.width(8.dp))
                        Box(
                            modifier = Modifier
                                .size(32.dp)
                                .glassCard(
                                    shape = CircleShape,
                                    backgroundColor = qColors.surfaceCard,
                                    borderColor = qColors.uniformBorder,
                                )
                                .bounceClick { onPickTorrentFile() },
                            contentAlignment = Alignment.Center,
                        ) {
                            Icon(Icons.Rounded.FolderOpen, contentDescription = "Import .torrent file", tint = qColors.textPrimary, modifier = Modifier.size(16.dp))
                        }
                        Spacer(Modifier.width(6.dp))
                        Box(
                            modifier = Modifier
                                .size(32.dp)
                                .glassCard(
                                    shape = CircleShape,
                                    backgroundColor = qColors.spaceAccent.copy(alpha = 0.20f),
                                    borderColor = qColors.spaceAccent.copy(alpha = 0.52f),
                                )
                                .bounceClick {
                                    if (magnetInput.isNotBlank()) {
                                        onAddMagnet(magnetInput)
                                        magnetInput = ""
                                    }
                                },
                            contentAlignment = Alignment.Center,
                        ) {
                            Icon(Icons.Rounded.Add, contentDescription = "Add magnet", tint = qColors.spaceAccent, modifier = Modifier.size(18.dp))
                        }
                    }

                    Spacer(Modifier.height(8.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        StatusPillBadge(if (wifiOnlyTorrents) "Wi-Fi Only" else "Wi-Fi + Cellular")
                        StatusPillBadge(if (stopSeedingOnComplete) "Auto-Stop Seeding" else "Seeding Allowed")
                    }

                    if (!torrentError.isNullOrBlank()) {
                        Spacer(Modifier.height(8.dp))
                        Text(torrentError, color = qColors.dangerRed, fontSize = 12.sp)
                    }

                    Spacer(Modifier.height(10.dp))

                    if (torrents.isEmpty()) {
                        EmptyDownloadsState(
                            title = "Built-in Rust Torrent Engine Ready",
                            subtitle = "Paste a magnet link or tap any magnet:? link on a website. Zero background drain when idle.",
                        )
                    } else {
                        LazyColumn(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                            items(torrents, key = { it.id }) { t ->
                                val pct = if (t.finished) 1f else if (t.totalBytes > 0L) (t.progressBytes.toFloat() / t.totalBytes.toFloat()).coerceIn(0f, 1f) else 0f
                                val statusLabel = torrentDisplayStatus(t)
                                val statusColor = when (statusLabel) {
                                    "Error" -> qColors.dangerRed
                                    "Completed", "Seeding" -> qColors.shieldGreen
                                    "Paused" -> qColors.textSecondary
                                    else -> qColors.spaceAccent
                                }
                                Column(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .glassCard(
                                            shape = RoundedCornerShape(18.dp),
                                            backgroundColor = qColors.surfaceCard,
                                            borderColor = qColors.uniformBorder,
                                        )
                                        .bounceClick { onInspectTorrent(t) }
                                        .padding(12.dp),
                                ) {
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                    ) {
                                        Text(
                                            text = t.name,
                                            color = qColors.textPrimary,
                                            fontSize = 14.sp,
                                            fontWeight = FontWeight.SemiBold,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                            modifier = Modifier.weight(1f),
                                        )
                                        Spacer(Modifier.width(8.dp))
                                        Text(
                                            text = if (t.finished) "Done" else "${(pct * 100).toInt()}%",
                                            color = statusColor,
                                            fontSize = 12.sp,
                                            fontWeight = FontWeight.Bold,
                                        )
                                    }
                                    Spacer(Modifier.height(5.dp))
                                    Row(
                                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        Box(
                                            modifier = Modifier
                                                .glassCard(
                                                    shape = RoundedCornerShape(999.dp),
                                                    backgroundColor = statusColor.copy(alpha = 0.14f),
                                                    borderColor = statusColor.copy(alpha = 0.42f),
                                                )
                                                .padding(horizontal = 8.dp, vertical = 2.dp),
                                        ) {
                                            Text(statusLabel, color = statusColor, fontSize = 10.sp, fontWeight = FontWeight.Bold)
                                        }
                                        if (t.fileCount > 0) {
                                            val incLabel = if (t.includedFileCount in 1 until t.fileCount) "${t.includedFileCount}/${t.fileCount}" else "${t.fileCount}"
                                            StatusPillBadge("Files ($incLabel)")
                                        }
                                    }
                                    if (!t.error.isNullOrBlank()) {
                                        Spacer(Modifier.height(5.dp))
                                        Text(
                                            text = t.error,
                                            color = qColors.dangerRed,
                                            fontSize = 11.sp,
                                            maxLines = 2,
                                            overflow = TextOverflow.Ellipsis,
                                        )
                                    }
                                    Spacer(Modifier.height(6.dp))
                                    if (!t.finished && !t.paused && t.speedHistory.isNotEmpty()) {
                                        DownloadSpeedGraph(samples = t.speedHistory, accentColor = statusColor)
                                        Spacer(Modifier.height(6.dp))
                                    }
                                    LinearProgressIndicator(
                                        progress = { pct },
                                        modifier = Modifier.fillMaxWidth().height(4.dp).clip(RoundedCornerShape(999.dp)),
                                        color = statusColor,
                                        trackColor = Color.White.copy(alpha = 0.08f),
                                    )
                                    Spacer(Modifier.height(6.dp))
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                    ) {
                                        val peersText = if (t.peersLive > 0) "${t.peersLive} peers" else "${t.peersLive}/${t.peersSeen} peers"
                                        val etaText = if (!t.finished && !t.paused) formatTorrentEta(t.etaSeconds).takeIf { it.isNotBlank() }?.let { " • $it" }.orEmpty() else ""
                                        Text(
                                            text = "${formatBytes(t.progressBytes)} / ${formatBytes(t.totalBytes)} • ↓ ${formatSpeed(t.downloadSpeedBps)} • $peersText$etaText",
                                            color = qColors.textSecondary,
                                            fontSize = 11.sp,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                            modifier = Modifier.weight(1f),
                                        )
                                        Row {
                                            IconButton(
                                                onClick = { if (t.paused) onResumeTorrent(t.id) else onPauseTorrent(t.id) },
                                                modifier = Modifier.size(28.dp),
                                            ) {
                                                Icon(
                                                    imageVector = if (t.paused) Icons.Rounded.PlayArrow else Icons.Rounded.Pause,
                                                    contentDescription = if (t.paused) "Resume" else "Pause",
                                                    tint = qColors.textPrimary,
                                                    modifier = Modifier.size(16.dp),
                                                )
                                            }
                                            IconButton(onClick = { onDeleteTorrent(t) }, modifier = Modifier.size(28.dp)) {
                                                Icon(Icons.Rounded.Delete, contentDescription = "Delete", tint = qColors.dangerRed, modifier = Modifier.size(16.dp))
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun StatusPillBadge(text: String) {
    val qColors = LocalQBrowseColors.current
    Box(
        modifier = Modifier
            .glassCard(
                shape = RoundedCornerShape(999.dp),
                backgroundColor = qColors.surfaceCard,
                borderColor = qColors.uniformBorder,
            )
            .padding(horizontal = 10.dp, vertical = 4.dp),
    ) {
        Text(text = text, color = qColors.textSecondary, fontSize = 10.sp, fontWeight = FontWeight.Medium)
    }
}

@Composable
private fun EmptyDownloadsState(title: String, subtitle: String) {
    val qColors = LocalQBrowseColors.current
    Column(
        modifier = Modifier.fillMaxWidth().padding(vertical = 36.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Icon(Icons.Rounded.Download, contentDescription = null, tint = qColors.spaceAccent, modifier = Modifier.size(36.dp))
        Spacer(Modifier.height(10.dp))
        Text(title, color = qColors.textPrimary, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
        Spacer(Modifier.height(4.dp))
        Text(subtitle, color = qColors.textSecondary, fontSize = 12.sp)
    }
}
