package com.qbrowse.android.ui.sheets

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.horizontalScroll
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
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.OpenInNew
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Download
import androidx.compose.material.icons.rounded.Folder
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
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
import com.qbrowse.android.model.PendingTorrentSetup
import com.qbrowse.android.model.TorrentFileUiItem
import com.qbrowse.android.model.TorrentUiItem
import com.qbrowse.android.theme.LocalQBrowseColors
import com.qbrowse.android.theme.bounceClick
import com.qbrowse.android.theme.glassCard
import com.qbrowse.android.ui.components.formatBytes
import com.qbrowse.android.ui.components.formatSpeed
import dev.chrisbanes.haze.HazeState

enum class TorrentFileCategory(val label: String, val extensions: Set<String>) {
    VIDEO("Video", setOf("mp4", "mkv", "avi", "mov", "wmv", "flv", "webm", "m4v", "ts")),
    AUDIO("Audio", setOf("mp3", "flac", "wav", "aac", "ogg", "m4a", "opus", "wma")),
    IMAGES("Images", setOf("jpg", "jpeg", "png", "webp", "gif", "bmp", "svg", "heic")),
    DOCS("Docs", setOf("pdf", "epub", "mobi", "txt", "md", "doc", "docx", "rtf", "nfo", "csv")),
    ARCHIVES("Archives", setOf("zip", "rar", "7z", "tar", "gz", "bz2", "xz", "iso")),
    SUBTITLES("Subs", setOf("srt", "ass", "ssa", "vtt", "sub")),
    ;

    fun matches(fileName: String): Boolean {
        val ext = fileName.substringAfterLast('.', "").lowercase()
        return ext.isNotBlank() && ext in extensions
    }
}

fun formatTorrentEta(seconds: Long?): String {
    val s = seconds ?: return ""
    if (s <= 0L) return ""
    val h = s / 3600L
    val m = (s % 3600L) / 60L
    val sec = s % 60L
    return when {
        h > 0 -> "${h}h ${m}m"
        m > 0 -> "${m}m ${sec}s"
        else -> "${sec}s"
    }
}

fun torrentDisplayStatus(t: TorrentUiItem): String = when {
    !t.error.isNullOrBlank() || t.state == "error" -> "Error"
    t.finished && t.paused -> "Completed"
    t.finished -> "Seeding"
    t.paused -> "Paused"
    t.state == "initializing" -> "Initializing"
    else -> "Downloading"
}

@Composable
fun TorrentSetupDialog(
    setup: PendingTorrentSetup,
    hazeState: HazeState?,
    onToggleFile: (Int) -> Unit,
    onSetSelectedFiles: (Set<Int>) -> Unit,
    onSubFolderChanged: (String) -> Unit,
    onToggleStartPaused: (Boolean) -> Unit,
    onConfirm: (downloadAllFallback: Boolean) -> Unit,
    onDismiss: () -> Unit,
) {
    val qColors = LocalQBrowseColors.current
    var searchQuery by remember(setup.infoHash, setup.displaySource) { mutableStateOf("") }

    val presentCategories = remember(setup.files) {
        TorrentFileCategory.entries.filter { cat -> setup.files.any { cat.matches(it.name) } }
    }
    val filteredFiles = remember(setup.files, searchQuery) {
        val q = searchQuery.trim().lowercase()
        if (q.isEmpty()) setup.files
        else setup.files.filter { it.name.lowercase().contains(q) }
    }

    val confirmLabel = when {
        setup.isLoadingMetadata -> "Download All"
        setup.files.isEmpty() -> "Download All"
        setup.selectedIndices.isEmpty() -> "Select Files"
        else -> "Download (${setup.selectedIndices.size})"
    }

    GlassModalDialog(
        title = if (setup.isLoadingMetadata) "Preparing Torrent" else "Customize Torrent",
        confirmLabel = confirmLabel,
        dismissLabel = "Cancel",
        showConfirmButton = true,
        confirmEnabled = setup.isLoadingMetadata || setup.files.isEmpty() || setup.selectedIndices.isNotEmpty(),
        hazeState = hazeState,
        onDismiss = onDismiss,
        onConfirm = {
            val useFallback = setup.isLoadingMetadata || setup.files.isEmpty()
            onConfirm(useFallback)
        },
    ) {
        Column(
            modifier = Modifier.fillMaxWidth(),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            if (setup.torrentName.isNotBlank()) {
                Text(
                    text = setup.torrentName,
                    color = qColors.textPrimary,
                    fontSize = 13.5.sp,
                    fontWeight = FontWeight.SemiBold,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
            }

            if (setup.isLoadingMetadata) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .glassCard(shape = RoundedCornerShape(14.dp), backgroundColor = qColors.surfaceCard, borderColor = qColors.uniformBorder)
                        .padding(14.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    CircularProgressIndicator(
                        color = qColors.spaceAccent,
                        strokeWidth = 2.5.dp,
                        modifier = Modifier.size(22.dp),
                    )
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = "Fetching metadata & file list…",
                            color = qColors.textPrimary,
                            fontSize = 12.5.sp,
                            fontWeight = FontWeight.Medium,
                        )
                        Text(
                            text = "Tap Download All to start right away if peers are slow.",
                            color = qColors.textSecondary,
                            fontSize = 11.sp,
                        )
                    }
                }
            } else {
                if (!setup.error.isNullOrBlank()) {
                    Text(
                        text = setup.error,
                        color = qColors.dangerRed,
                        fontSize = 11.5.sp,
                        lineHeight = 16.sp,
                    )
                }

                // Editable subfolder input
                val inputStyle = TextStyle(
                    color = qColors.textPrimary,
                    fontSize = 12.5.sp,
                    lineHeight = 17.sp,
                    platformStyle = PlatformTextStyle(includeFontPadding = false),
                )
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .glassCard(shape = RoundedCornerShape(12.dp), backgroundColor = qColors.surfaceCard, borderColor = qColors.uniformBorder)
                        .padding(horizontal = 10.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Icon(Icons.Rounded.Folder, contentDescription = null, tint = qColors.spaceAccent, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(8.dp))
                    BasicTextField(
                        value = setup.subFolder,
                        onValueChange = onSubFolderChanged,
                        singleLine = true,
                        textStyle = inputStyle,
                        cursorBrush = SolidColor(qColors.spaceAccent),
                        keyboardOptions = KeyboardOptions(imeAction = ImeAction.Done),
                        modifier = Modifier.weight(1f),
                        decorationBox = { inner ->
                            Box(contentAlignment = Alignment.CenterStart) {
                                if (setup.subFolder.isEmpty()) {
                                    Text(
                                        text = "Subfolder name (optional)",
                                        style = inputStyle.copy(color = qColors.textSecondary),
                                    )
                                }
                                inner()
                            }
                        },
                    )
                }

                // Start paused toggle chip
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Text(
                        text = if (setup.files.isNotEmpty()) {
                            "${setup.selectedIndices.size}/${setup.files.size} files • ${formatBytes(setup.selectedBytes)} / ${formatBytes(setup.totalBytes)}"
                        } else {
                            "Download all files when metadata arrives"
                        },
                        color = qColors.textSecondary,
                        fontSize = 11.sp,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f),
                    )
                    Spacer(Modifier.width(8.dp))
                    TorrentChipPill(
                        label = if (setup.startPaused) "Start Paused" else "Start Now",
                        selected = setup.startPaused,
                        onClick = { onToggleStartPaused(!setup.startPaused) },
                    )
                }

                if (setup.files.isNotEmpty()) {
                    // Quick selection & category chips
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        TorrentChipPill(
                            label = "All",
                            selected = setup.selectedIndices.size == setup.files.size,
                            onClick = { onSetSelectedFiles(setup.files.map { it.index }.toSet()) },
                        )
                        TorrentChipPill(
                            label = "None",
                            selected = setup.selectedIndices.isEmpty(),
                            onClick = { onSetSelectedFiles(emptySet()) },
                        )
                        presentCategories.forEach { cat ->
                            val catIds = setup.files.filter { cat.matches(it.name) }.map { it.index }.toSet()
                            TorrentChipPill(
                                label = "${cat.label} (${catIds.size})",
                                selected = catIds.isNotEmpty() && setup.selectedIndices == catIds,
                                onClick = { onSetSelectedFiles(catIds) },
                            )
                        }
                    }

                    if (setup.files.size > 5) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .glassCard(shape = RoundedCornerShape(12.dp), backgroundColor = qColors.surfaceCard, borderColor = qColors.uniformBorder)
                                .padding(horizontal = 10.dp, vertical = 7.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Icon(Icons.Rounded.Search, contentDescription = null, tint = qColors.textSecondary, modifier = Modifier.size(15.dp))
                            Spacer(Modifier.width(8.dp))
                            BasicTextField(
                                value = searchQuery,
                                onValueChange = { searchQuery = it },
                                singleLine = true,
                                textStyle = inputStyle,
                                cursorBrush = SolidColor(qColors.spaceAccent),
                                modifier = Modifier.weight(1f),
                                decorationBox = { inner ->
                                    Box(contentAlignment = Alignment.CenterStart) {
                                        if (searchQuery.isEmpty()) {
                                            Text("Filter files…", style = inputStyle.copy(color = qColors.textSecondary))
                                        }
                                        inner()
                                    }
                                },
                            )
                        }
                    }

                    LazyColumn(
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(max = 260.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        items(filteredFiles, key = { it.index }) { file ->
                            val checked = file.index in setup.selectedIndices
                            TorrentFileSelectRow(
                                file = file,
                                checked = checked,
                                showProgress = false,
                                onToggle = { onToggleFile(file.index) },
                                onOpen = null,
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun TorrentFilesDialog(
    torrent: TorrentUiItem,
    hazeState: HazeState?,
    onSaveOnlyFiles: (Set<Int>) -> Unit,
    onOpenFile: (TorrentFileUiItem) -> Unit,
    onExportToDownloads: () -> Unit,
    onDismiss: () -> Unit,
) {
    val qColors = LocalQBrowseColors.current
    val initialIncluded = remember(torrent.id, torrent.files) {
        torrent.files.filter { it.included }.map { it.index }.toSet()
    }
    var selected by remember(torrent.id, initialIncluded) { mutableStateOf(initialIncluded) }
    val hasChanges = selected != initialIncluded && selected.isNotEmpty()
    val statusLabel = torrentDisplayStatus(torrent)
    val statusColor = when (statusLabel) {
        "Error" -> qColors.dangerRed
        "Completed", "Seeding" -> qColors.shieldGreen
        "Paused" -> qColors.textSecondary
        else -> qColors.spaceAccent
    }

    GlassModalDialog(
        title = "Torrent Files",
        confirmLabel = "Apply Changes",
        dismissLabel = "Close",
        showConfirmButton = hasChanges,
        confirmEnabled = selected.isNotEmpty(),
        hazeState = hazeState,
        onDismiss = onDismiss,
        onConfirm = {
            onSaveOnlyFiles(selected)
            onDismiss()
        },
    ) {
        Column(
            modifier = Modifier.fillMaxWidth(),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Text(
                text = torrent.name,
                color = qColors.textPrimary,
                fontSize = 13.5.sp,
                fontWeight = FontWeight.SemiBold,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )

            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Box(
                    modifier = Modifier
                        .glassCard(shape = RoundedCornerShape(999.dp), backgroundColor = statusColor.copy(alpha = 0.16f), borderColor = statusColor.copy(alpha = 0.45f))
                        .padding(horizontal = 8.dp, vertical = 3.dp),
                ) {
                    Text(statusLabel, color = statusColor, fontSize = 10.5.sp, fontWeight = FontWeight.Bold)
                }
                val piecesStr = if (torrent.totalPieces > 0) " • ${torrent.downloadedPieces}/${torrent.totalPieces} pcs" else ""
                Text(
                    text = "${torrent.peersLive}/${torrent.peersSeen} peers$piecesStr",
                    color = qColors.textSecondary,
                    fontSize = 11.sp,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f),
                )
            }

            if (torrent.downloadSpeedBps > 0L || torrent.etaSeconds != null) {
                val etaStr = formatTorrentEta(torrent.etaSeconds).takeIf { it.isNotBlank() }?.let { " • ETA $it" }.orEmpty()
                Text(
                    text = "↓ ${formatSpeed(torrent.downloadSpeedBps)} • ↑ ${formatSpeed(torrent.uploadSpeedBps)}$etaStr",
                    color = qColors.textSecondary,
                    fontSize = 11.sp,
                )
            }

            if (!torrent.error.isNullOrBlank()) {
                Text(
                    text = torrent.error,
                    color = qColors.dangerRed,
                    fontSize = 11.5.sp,
                    lineHeight = 16.sp,
                )
            }

            if (torrent.finished) {
                Row(
                    modifier = Modifier
                        .glassCard(shape = RoundedCornerShape(12.dp), backgroundColor = qColors.spaceAccent.copy(alpha = 0.18f), borderColor = qColors.spaceAccent.copy(alpha = 0.5f))
                        .bounceClick { onExportToDownloads() }
                        .padding(horizontal = 12.dp, vertical = 7.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Icon(Icons.Rounded.Download, contentDescription = null, tint = qColors.spaceAccent, modifier = Modifier.size(15.dp))
                    Text("Export to Downloads/QBrowse", color = qColors.spaceAccent, fontSize = 11.5.sp, fontWeight = FontWeight.SemiBold)
                }
            }

            if (torrent.files.isEmpty()) {
                Text(
                    text = "Waiting for torrent metadata to list files…",
                    color = qColors.textSecondary,
                    fontSize = 12.sp,
                    modifier = Modifier.padding(vertical = 12.dp),
                )
            } else {
                LazyColumn(
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(max = 280.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    items(torrent.files, key = { it.index }) { file ->
                        val checked = file.index in selected
                        TorrentFileSelectRow(
                            file = file,
                            checked = checked,
                            showProgress = true,
                            onToggle = {
                                val next = selected.toMutableSet()
                                if (!next.add(file.index)) next.remove(file.index)
                                selected = next
                            },
                            onOpen = if (torrent.finished || file.isComplete) ({ onOpenFile(file) }) else null,
                        )
                    }
                }
            }
        }
    }
}

@Composable
fun TorrentDeleteDialog(
    torrent: TorrentUiItem,
    hazeState: HazeState?,
    onRemoveOnly: () -> Unit,
    onDeleteWithFiles: () -> Unit,
    onDismiss: () -> Unit,
) {
    val qColors = LocalQBrowseColors.current
    GlassModalDialog(
        title = "Remove Torrent?",
        confirmLabel = "Delete Files",
        dismissLabel = "Cancel",
        showConfirmButton = true,
        hazeState = hazeState,
        onDismiss = onDismiss,
        onConfirm = {
            onDeleteWithFiles()
            onDismiss()
        },
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text(
                text = torrent.name,
                color = qColors.textPrimary,
                fontSize = 13.sp,
                fontWeight = FontWeight.SemiBold,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            Text(
                text = "Remove from the list while keeping downloaded files, or delete all downloaded data from disk.",
                color = qColors.textSecondary,
                fontSize = 12.sp,
                lineHeight = 17.sp,
            )
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .glassCard(shape = RoundedCornerShape(12.dp), backgroundColor = qColors.surfaceCard, borderColor = qColors.uniformBorder)
                    .bounceClick {
                        onRemoveOnly()
                        onDismiss()
                    }
                    .padding(vertical = 10.dp),
                contentAlignment = Alignment.Center,
            ) {
                Text("Keep Files (Remove Only)", color = qColors.textPrimary, fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold)
            }
        }
    }
}

@Composable
private fun TorrentFileSelectRow(
    file: TorrentFileUiItem,
    checked: Boolean,
    showProgress: Boolean,
    onToggle: () -> Unit,
    onOpen: (() -> Unit)?,
) {
    val qColors = LocalQBrowseColors.current
    val baseName = remember(file.name) { file.name.substringAfterLast('/').substringAfterLast('\\') }
    val folderHint = remember(file.name) {
        val norm = file.name.replace('\\', '/')
        if ('/' in norm) norm.substringBeforeLast('/') else ""
    }

    Row(
        modifier = Modifier
            .fillMaxWidth()
            .glassCard(
                shape = RoundedCornerShape(12.dp),
                backgroundColor = if (checked) qColors.spaceAccent.copy(alpha = 0.12f) else qColors.surfaceCard,
                borderColor = if (checked) qColors.spaceAccent.copy(alpha = 0.45f) else qColors.uniformBorder,
            )
            .bounceClick { onToggle() }
            .padding(horizontal = 10.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(
            modifier = Modifier
                .size(20.dp)
                .clip(RoundedCornerShape(6.dp))
                .background(if (checked) qColors.spaceAccent else Color.Transparent)
                .border(
                    width = 1.5.dp,
                    color = if (checked) qColors.spaceAccent else qColors.textSecondary.copy(alpha = 0.6f),
                    shape = RoundedCornerShape(6.dp),
                ),
            contentAlignment = Alignment.Center,
        ) {
            if (checked) {
                Icon(Icons.Rounded.Check, contentDescription = null, tint = Color.White, modifier = Modifier.size(13.dp))
            }
        }
        Spacer(Modifier.width(10.dp))
        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = baseName,
                color = if (checked) qColors.textPrimary else qColors.textSecondary,
                fontSize = 12.sp,
                fontWeight = if (checked) FontWeight.Medium else FontWeight.Normal,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            val meta = buildString {
                if (folderHint.isNotBlank()) append("$folderHint • ")
                if (showProgress && file.length > 0L) {
                    append("${formatBytes(file.progressBytes)} / ${formatBytes(file.length)} (${(file.progressFraction * 100).toInt()}%)")
                } else {
                    append(formatBytes(file.length))
                }
            }
            Text(
                text = meta,
                color = qColors.textSecondary,
                fontSize = 10.5.sp,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            if (showProgress && file.included) {
                Spacer(Modifier.height(4.dp))
                LinearProgressIndicator(
                    progress = { file.progressFraction },
                    modifier = Modifier.fillMaxWidth().height(3.dp).clip(RoundedCornerShape(999.dp)),
                    color = if (file.isComplete) qColors.shieldGreen else qColors.spaceAccent,
                    trackColor = Color.White.copy(alpha = 0.08f),
                )
            }
        }
        if (onOpen != null) {
            Spacer(Modifier.width(6.dp))
            Box(
                modifier = Modifier
                    .size(28.dp)
                    .glassCard(shape = CircleShape, backgroundColor = qColors.spaceAccent.copy(alpha = 0.16f), borderColor = qColors.spaceAccent.copy(alpha = 0.45f))
                    .bounceClick { onOpen() },
                contentAlignment = Alignment.Center,
            ) {
                Icon(Icons.AutoMirrored.Rounded.OpenInNew, contentDescription = "Open file", tint = qColors.spaceAccent, modifier = Modifier.size(14.dp))
            }
        }
    }
}

@Composable
private fun TorrentChipPill(
    label: String,
    selected: Boolean,
    onClick: () -> Unit,
) {
    val qColors = LocalQBrowseColors.current
    Box(
        modifier = Modifier
            .glassCard(
                shape = RoundedCornerShape(999.dp),
                backgroundColor = if (selected) qColors.spaceAccent.copy(alpha = 0.22f) else qColors.surfaceCard,
                borderColor = if (selected) qColors.spaceAccent else qColors.uniformBorder,
            )
            .bounceClick { onClick() }
            .padding(horizontal = 10.dp, vertical = 5.dp),
    ) {
        Text(
            text = label,
            color = if (selected) qColors.spaceAccent else qColors.textSecondary,
            fontSize = 11.sp,
            fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
        )
    }
}
