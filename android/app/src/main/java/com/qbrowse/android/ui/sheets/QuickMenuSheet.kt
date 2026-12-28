package com.qbrowse.android.ui.sheets

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.horizontalScroll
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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.MenuBook
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.AutoFixHigh
import androidx.compose.material.icons.rounded.Bookmark
import androidx.compose.material.icons.rounded.BookmarkBorder
import androidx.compose.material.icons.rounded.CameraAlt
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.DarkMode
import androidx.compose.material.icons.rounded.DesktopWindows
import androidx.compose.material.icons.rounded.Download
import androidx.compose.material.icons.rounded.DownloadForOffline
import androidx.compose.material.icons.rounded.Extension
import androidx.compose.material.icons.rounded.FindInPage
import androidx.compose.material.icons.rounded.History
import androidx.compose.material.icons.rounded.InstallMobile
import androidx.compose.material.icons.rounded.Key
import androidx.compose.material.icons.rounded.Palette
import androidx.compose.material.icons.rounded.Pause
import androidx.compose.material.icons.rounded.PictureInPictureAlt
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Remove
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material.icons.rounded.Share
import androidx.compose.material.icons.rounded.Shield
import androidx.compose.material.icons.rounded.Sync
import androidx.compose.material.icons.rounded.Translate
import androidx.compose.material.icons.rounded.VolumeOff
import androidx.compose.material.icons.rounded.VolumeUp
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.qbrowse.android.i18n.LocalQStrings
import com.qbrowse.android.media.MediaPlaybackController
import com.qbrowse.android.model.ActiveSheet
import com.qbrowse.android.model.WebAppManifestInfo
import com.qbrowse.android.model.extractHost
import com.qbrowse.android.theme.LocalQBrowseColors
import com.qbrowse.android.theme.bounceClick
import com.qbrowse.android.theme.glassCard
import com.qbrowse.android.ui.components.FaviconImage
import com.qbrowse.android.ui.components.QBrowseIcons
import com.qbrowse.android.ui.rememberQBrowseHaptics
import kotlinx.coroutines.delay

private data class QuickTile(
    val label: String,
    val icon: ImageVector,
    val active: Boolean = false,
    val onClick: () -> Unit,
)

@Composable
fun QuickMenuSheet(
    shieldEnabled: Boolean,
    smartDarkEnabled: Boolean,
    isDesktopMode: Boolean,
    isGhostActive: Boolean,
    isQSyncSignedIn: Boolean,
    activeTabTitle: String = "New Tab",
    activeTabUrl: String = "",
    blockedCount: Int = 0,
    pageZoomPercent: Int = 100,
    isBookmarked: Boolean = false,
    pwaManifest: WebAppManifestInfo? = null,
    installedExtensions: List<com.qbrowse.android.engine.InstalledAddonInfo> = emptyList(),
    onOpenExtension: (com.qbrowse.android.engine.InstalledAddonInfo) -> Unit = {},
    onInstallPwa: () -> Unit = {},
    onNewTab: () -> Unit,
    onToggleShield: () -> Unit,
    onToggleSmartDark: () -> Unit,
    onOpenReader: () -> Unit,
    onOpenFindInPage: () -> Unit,
    onToggleDesktopUa: () -> Unit,
    onToggleGhost: () -> Unit,
    onToggleBookmark: () -> Unit = {},
    onSaveOffline: () -> Unit = {},
    onChangeZoom: (Int) -> Unit = {},
    onCopiedNotice: (String) -> Unit = {},
    onToggleElementEraser: () -> Unit = {},
    onCaptureScreenshot: () -> Unit = {},
    onTranslatePage: () -> Unit = {},
    onSendToDevice: () -> Unit = {},
    onOpenShieldHub: () -> Unit = {},
    onOpenSmartDarkHub: () -> Unit = {},
    onOpenSheet: (ActiveSheet) -> Unit,
    onShare: () -> Unit,
    onEnterPip: () -> Unit = {},
    onDismiss: () -> Unit,
) {
    val qColors = LocalQBrowseColors.current
    val s = LocalQStrings.current
    val clipboard = LocalClipboardManager.current
    val mediaState by MediaPlaybackController.state.collectAsState()
    val hasPage = activeTabUrl.isNotBlank() && activeTabUrl != "qbrowse://newtab"

    val coreTools = listOf(
        QuickTile(s.newTab, com.qbrowse.android.ui.components.QBrowseIcons.Plus) { onNewTab(); onDismiss() },
        QuickTile(s.bookmarks, Icons.Rounded.Bookmark) { onOpenSheet(ActiveSheet.BOOKMARKS) },
        QuickTile(s.readingList, Icons.AutoMirrored.Rounded.MenuBook) { onOpenSheet(ActiveSheet.READING_LIST) },
        QuickTile(s.history, Icons.Rounded.History) { onOpenSheet(ActiveSheet.HISTORY) },
        QuickTile(s.downloads, com.qbrowse.android.ui.components.QBrowseIcons.Download) { onOpenSheet(ActiveSheet.DOWNLOADS) },
        QuickTile(s.qVault, com.qbrowse.android.ui.components.QBrowseIcons.Key) { onOpenSheet(ActiveSheet.QVAULT) },
        QuickTile(s.localAi, com.qbrowse.android.ui.components.QBrowseIcons.Sparkles) { onOpenSheet(ActiveSheet.LOCAL_AI) },
        QuickTile(s.extensions, Icons.Rounded.Extension) { onOpenSheet(ActiveSheet.EXTENSIONS) },
        QuickTile(s.studio, Icons.Rounded.Palette) { onOpenSheet(ActiveSheet.PRESET_STUDIO) },
        QuickTile(s.settings, Icons.Rounded.Settings) { onOpenSheet(ActiveSheet.SETTINGS) },
    )

    GlassSheetContainer(
        title = "",
        showHeader = false,
        onDismiss = onDismiss,
    ) {
        var entered by remember { mutableStateOf(false) }
        LaunchedEffect(Unit) { entered = true }

        val heroAlpha by animateFloatAsState(
            targetValue = if (entered) 1f else 0f,
            animationSpec = tween(140),
            label = "qmHeroAlpha",
        )
        val heroOffset by animateFloatAsState(
            targetValue = if (entered) 0f else 12f,
            animationSpec = spring(dampingRatio = 0.84f, stiffness = 700f),
            label = "qmHeroOffset",
        )

        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            if (mediaState.isActive) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .glassCard(
                            shape = RoundedCornerShape(16.dp),
                            backgroundColor = qColors.spaceAccent.copy(alpha = 0.12f),
                            borderColor = qColors.spaceAccent.copy(alpha = 0.35f),
                        )
                        .padding(horizontal = 12.dp, vertical = 9.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = mediaState.title.ifBlank { "Playing Media" },
                            color = qColors.textPrimary,
                            fontSize = 12.5.sp,
                            fontWeight = FontWeight.SemiBold,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                        Text(
                            text = mediaState.artist.ifBlank { if (mediaState.isPlaying) "Playing in background" else "Paused" },
                            color = qColors.textSecondary,
                            fontSize = 10.5.sp,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                    Box(
                        modifier = Modifier
                            .size(32.dp)
                            .glassCard(shape = CircleShape, backgroundColor = qColors.surfaceElevated)
                            .bounceClick { MediaPlaybackController.togglePlayPause() },
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(
                            imageVector = if (mediaState.isPlaying) Icons.Rounded.Pause else Icons.Rounded.PlayArrow,
                            contentDescription = if (mediaState.isPlaying) "Pause" else "Play",
                            tint = qColors.spaceAccent,
                            modifier = Modifier.size(18.dp),
                        )
                    }
                    Box(
                        modifier = Modifier
                            .size(32.dp)
                            .glassCard(shape = CircleShape, backgroundColor = qColors.surfaceElevated)
                            .bounceClick { MediaPlaybackController.toggleMute() },
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(
                            imageVector = if (mediaState.isMuted) Icons.Rounded.VolumeOff else Icons.Rounded.VolumeUp,
                            contentDescription = "Mute",
                            tint = if (mediaState.isMuted) qColors.dangerRed else qColors.textPrimary,
                            modifier = Modifier.size(16.dp),
                        )
                    }
                    Box(
                        modifier = Modifier
                            .size(32.dp)
                            .glassCard(shape = CircleShape, backgroundColor = qColors.surfaceElevated)
                            .bounceClick {
                                onDismiss()
                                onEnterPip()
                            },
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.PictureInPictureAlt,
                            contentDescription = "Picture in Picture",
                            tint = qColors.textPrimary,
                            modifier = Modifier.size(16.dp),
                        )
                    }
                }
            }

            // 1. Current Page Hero Card (when browsing a webpage)
            if (hasPage) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .graphicsLayer {
                            alpha = heroAlpha
                            translationY = heroOffset
                        }
                        .glassCard(
                            shape = RoundedCornerShape(16.dp),
                            backgroundColor = qColors.surfaceCard,
                            borderColor = qColors.uniformBorder,
                        )
                        .padding(horizontal = 10.dp, vertical = 9.dp),
                    verticalArrangement = Arrangement.spacedBy(7.dp),
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        FaviconImage(url = activeTabUrl, title = activeTabTitle, size = 24.dp, cornerRadius = 7.dp)
                        Spacer(Modifier.width(8.dp))
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = activeTabTitle.ifBlank { extractHost(activeTabUrl) },
                                color = qColors.textPrimary,
                                fontSize = 13.sp,
                                fontWeight = FontWeight.SemiBold,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                            Text(
                                text = extractHost(activeTabUrl),
                                color = qColors.textSecondary,
                                fontSize = 11.sp,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                        Spacer(Modifier.width(6.dp))
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            HeroCircleAction(
                                icon = QBrowseIcons.Laptop,
                                contentDescription = "Send to Device",
                                tint = qColors.spaceAccent,
                                active = false,
                                onClick = {
                                    onSendToDevice()
                                    onDismiss()
                                },
                            )
                            HeroCircleAction(
                                icon = if (isBookmarked) Icons.Rounded.Bookmark else Icons.Rounded.BookmarkBorder,
                                contentDescription = "Bookmark",
                                tint = if (isBookmarked) qColors.spaceAccent else qColors.textPrimary,
                                active = isBookmarked,
                                onClick = onToggleBookmark,
                            )
                            HeroCircleAction(
                                icon = Icons.Rounded.ContentCopy,
                                contentDescription = "Copy URL",
                                tint = qColors.textPrimary,
                                active = false,
                                onClick = {
                                    clipboard.setText(AnnotatedString(activeTabUrl))
                                    onCopiedNotice("URL copied")
                                },
                            )
                            HeroCircleAction(
                                icon = Icons.Rounded.Share,
                                contentDescription = "Share",
                                tint = qColors.textPrimary,
                                active = false,
                                onClick = {
                                    onShare()
                                    onDismiss()
                                },
                            )
                        }
                    }

                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(0.5.dp)
                            .background(Color.White.copy(alpha = 0.08f)),
                    )

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Row(
                            modifier = Modifier
                                .glassCard(
                                    shape = RoundedCornerShape(999.dp),
                                    backgroundColor = qColors.shieldGreen.copy(alpha = 0.12f),
                                    borderColor = qColors.shieldGreen.copy(alpha = 0.35f),
                                )
                                .bounceClick { onOpenSheet(ActiveSheet.SITE_INFO) }
                                .padding(horizontal = 9.dp, vertical = 4.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Icon(Icons.Rounded.Shield, contentDescription = null, tint = qColors.shieldGreen, modifier = Modifier.size(11.dp))
                            Spacer(Modifier.width(4.dp))
                            Text(
                                text = "$blockedCount ${s.blockedSuffix}",
                                color = qColors.shieldGreen,
                                fontSize = 10.5.sp,
                                fontWeight = FontWeight.SemiBold,
                            )
                        }

                        Row(
                            modifier = Modifier
                                .glassCard(
                                    shape = RoundedCornerShape(999.dp),
                                    backgroundColor = Color.White.copy(alpha = 0.04f),
                                    borderColor = qColors.uniformBorder,
                                )
                                .padding(horizontal = 4.dp, vertical = 2.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(24.dp)
                                    .clip(CircleShape)
                                    .bounceClick { onChangeZoom((pageZoomPercent - 10).coerceAtLeast(50)) },
                                contentAlignment = Alignment.Center,
                            ) {
                                Icon(Icons.Rounded.Remove, contentDescription = "Zoom out", tint = qColors.textSecondary, modifier = Modifier.size(14.dp))
                            }
                            Text(
                                text = "$pageZoomPercent%",
                                color = qColors.textPrimary,
                                fontSize = 11.sp,
                                fontWeight = FontWeight.SemiBold,
                                modifier = Modifier
                                    .clip(RoundedCornerShape(999.dp))
                                    .bounceClick { onChangeZoom(100) }
                                    .padding(horizontal = 6.dp, vertical = 2.dp),
                            )
                            Box(
                                modifier = Modifier
                                    .size(24.dp)
                                    .clip(CircleShape)
                                    .bounceClick { onChangeZoom((pageZoomPercent + 10).coerceAtMost(200)) },
                                contentAlignment = Alignment.Center,
                            ) {
                                Icon(Icons.Rounded.Add, contentDescription = "Zoom in", tint = qColors.textSecondary, modifier = Modifier.size(14.dp))
                            }
                        }
                    }

                    if (pwaManifest?.isInstallablePwa == true) {
                        val pwaLabel = pwaManifest.shortName.ifBlank { pwaManifest.name }.ifBlank { "App" }
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .glassCard(
                                    shape = RoundedCornerShape(12.dp),
                                    backgroundColor = qColors.spaceAccent.copy(alpha = 0.14f),
                                    borderColor = qColors.spaceAccent.copy(alpha = 0.42f),
                                )
                                .bounceClick {
                                    onInstallPwa()
                                    onDismiss()
                                }
                                .padding(horizontal = 11.dp, vertical = 8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.Center,
                        ) {
                            Icon(
                                imageVector = Icons.Rounded.InstallMobile,
                                contentDescription = null,
                                tint = qColors.spaceAccent,
                                modifier = Modifier.size(15.dp),
                            )
                            Spacer(Modifier.width(6.dp))
                            Text(
                                text = "Install $pwaLabel",
                                color = qColors.spaceAccent,
                                fontSize = 12.sp,
                                fontWeight = FontWeight.SemiBold,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                    }
                }
            }

            // 2. Clean Desktop-parity Frosted Quick Toggle Pills (no glowing dots or subtitle clutter)
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .graphicsLayer {
                        alpha = heroAlpha
                        translationY = heroOffset
                    },
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                QuickStatusTogglePill(
                    label = s.shield,
                    icon = com.qbrowse.android.ui.components.QBrowseIcons.Shield,
                    active = shieldEnabled,
                    activeColor = qColors.shieldGreen,
                    onClick = onToggleShield,
                    onLongClick = onOpenShieldHub,
                    modifier = Modifier.weight(1f),
                )
                QuickStatusTogglePill(
                    label = s.smartDark,
                    icon = Icons.Rounded.DarkMode,
                    active = smartDarkEnabled,
                    activeColor = qColors.spaceAccent,
                    onClick = onToggleSmartDark,
                    onLongClick = onOpenSmartDarkHub,
                    modifier = Modifier.weight(1f),
                )
                QuickStatusTogglePill(
                    label = s.desktop,
                    icon = Icons.Rounded.DesktopWindows,
                    active = isDesktopMode,
                    activeColor = qColors.spaceAccent,
                    onClick = onToggleDesktopUa,
                    modifier = Modifier.weight(1f),
                )
            }

            // 3. Compact 5x2 Core Tools Grid with staggered spring entrance
            val rows = coreTools.chunked(5)
            Column(
                modifier = Modifier.fillMaxWidth(),
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                rows.forEachIndexed { rowIdx, rowTiles ->
                    var rowEntered by remember { mutableStateOf(false) }
                    LaunchedEffect(Unit) {
                        delay(rowIdx * 24L)
                        rowEntered = true
                    }
                    val rowAlpha by animateFloatAsState(
                        targetValue = if (rowEntered) 1f else 0f,
                        animationSpec = tween(130),
                        label = "qmRowAlpha_$rowIdx",
                    )
                    val rowScale by animateFloatAsState(
                        targetValue = if (rowEntered) 1f else 0.94f,
                        animationSpec = spring(dampingRatio = 0.84f, stiffness = 700f),
                        label = "qmRowScale_$rowIdx",
                    )
                    val rowOffset by animateFloatAsState(
                        targetValue = if (rowEntered) 0f else 10f,
                        animationSpec = spring(dampingRatio = 0.84f, stiffness = 700f),
                        label = "qmRowOffset_$rowIdx",
                    )

                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .graphicsLayer {
                                alpha = rowAlpha
                                scaleX = rowScale
                                scaleY = rowScale
                                translationY = rowOffset
                            },
                        horizontalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        rowTiles.forEach { tile ->
                            val tileBg by animateColorAsState(
                                targetValue = if (tile.active) qColors.spaceAccent.copy(alpha = 0.16f) else qColors.surfaceCard,
                                animationSpec = tween(160),
                                label = "tileBg_${tile.label}",
                            )
                            val tileBorder by animateColorAsState(
                                targetValue = if (tile.active) qColors.spaceAccent.copy(alpha = 0.50f) else qColors.uniformBorder,
                                animationSpec = tween(160),
                                label = "tileBorder_${tile.label}",
                            )
                            Column(
                                modifier = Modifier
                                    .weight(1f)
                                    .clip(RoundedCornerShape(14.dp))
                                    .bounceClick { tile.onClick() }
                                    .padding(vertical = 2.dp),
                                horizontalAlignment = Alignment.CenterHorizontally,
                            ) {
                                Box(
                                    modifier = Modifier
                                        .size(40.dp)
                                        .glassCard(
                                            shape = RoundedCornerShape(13.dp),
                                            backgroundColor = tileBg,
                                            borderColor = tileBorder,
                                        ),
                                    contentAlignment = Alignment.Center,
                                ) {
                                    Icon(
                                        imageVector = tile.icon,
                                        contentDescription = tile.label,
                                        tint = if (tile.active) qColors.spaceAccent else qColors.textPrimary,
                                        modifier = Modifier.size(18.dp),
                                    )
                                }
                                Spacer(Modifier.height(3.dp))
                                Text(
                                    text = tile.label,
                                    color = if (tile.active) qColors.spaceAccent else qColors.textPrimary.copy(alpha = 0.92f),
                                    fontSize = 9.5.sp,
                                    fontWeight = FontWeight.Medium,
                                    textAlign = TextAlign.Center,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }
                        }
                    }
                }
            }

            // 3b. Quick Access row for enabled Extensions
            val enabledExtensions = installedExtensions.filter { it.enabled }
            if (enabledExtensions.isNotEmpty()) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    enabledExtensions.forEach { addon ->
                        Row(
                            modifier = Modifier
                                .glassCard(
                                    shape = RoundedCornerShape(999.dp),
                                    backgroundColor = qColors.surfaceCard,
                                    borderColor = qColors.uniformBorder,
                                )
                                .bounceClick {
                                    onOpenExtension(addon)
                                    onDismiss()
                                }
                                .padding(horizontal = 10.dp, vertical = 6.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(5.dp),
                        ) {
                            Icon(
                                imageVector = Icons.Rounded.Extension,
                                contentDescription = addon.name,
                                tint = qColors.spaceAccent,
                                modifier = Modifier.size(13.dp),
                            )
                            Text(
                                text = addon.name,
                                color = qColors.textPrimary,
                                fontSize = 11.sp,
                                fontWeight = FontWeight.Medium,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                            if (addon.badgeText.isNotBlank()) {
                                Text(
                                    text = addon.badgeText,
                                    color = qColors.spaceAccent,
                                    fontSize = 9.5.sp,
                                    fontWeight = FontWeight.Bold,
                                )
                            }
                        }
                    }
                }
            }

            // 4. Compact Page (3-col) & Space Tools (4-col) Grid
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(bottom = 2.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                if (hasPage) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        QuickStripPill(
                            label = s.reader,
                            icon = Icons.AutoMirrored.Rounded.MenuBook,
                            active = false,
                            activeColor = qColors.spaceAccent,
                            onClick = onOpenReader,
                            modifier = Modifier.weight(1f),
                        )
                        QuickStripPill(
                            label = s.find,
                            icon = Icons.Rounded.FindInPage,
                            active = false,
                            activeColor = qColors.spaceAccent,
                            onClick = onOpenFindInPage,
                            modifier = Modifier.weight(1f),
                        )
                        QuickStripPill(
                            label = "Offline",
                            icon = Icons.Rounded.DownloadForOffline,
                            active = false,
                            activeColor = qColors.spaceAccent,
                            onClick = {
                                onSaveOffline()
                                onDismiss()
                            },
                            modifier = Modifier.weight(1f),
                        )
                        QuickStripPill(
                            label = s.capture,
                            icon = Icons.Rounded.CameraAlt,
                            active = false,
                            activeColor = qColors.spaceAccent,
                            onClick = onCaptureScreenshot,
                            modifier = Modifier.weight(1f),
                        )
                    }
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    if (hasPage) {
                        QuickStripPill(
                            label = s.erase,
                            icon = Icons.Rounded.AutoFixHigh,
                            active = false,
                            activeColor = qColors.spaceAccent,
                            onClick = onToggleElementEraser,
                            modifier = Modifier.weight(1f),
                        )
                    } else {
                        QuickStripPill(
                            label = s.reader,
                            icon = Icons.AutoMirrored.Rounded.MenuBook,
                            active = false,
                            activeColor = qColors.spaceAccent,
                            onClick = onOpenReader,
                            modifier = Modifier.weight(1f),
                        )
                    }
                    QuickStripPill(
                        label = s.notes,
                        icon = QBrowseIcons.StickyNote,
                        active = false,
                        activeColor = qColors.spaceAccent,
                        onClick = { onOpenSheet(ActiveSheet.NOTES) },
                        modifier = Modifier.weight(1f),
                    )
                    QuickStripPill(
                        label = s.qSync,
                        icon = QBrowseIcons.RefreshCw,
                        active = isQSyncSignedIn,
                        activeColor = qColors.spaceAccent,
                        onClick = { onOpenSheet(ActiveSheet.QSYNC_AUTH) },
                        modifier = Modifier.weight(1f),
                    )
                    QuickStripPill(
                        label = s.ghost,
                        icon = QBrowseIcons.Ghost,
                        active = isGhostActive,
                        activeColor = qColors.torPurple,
                        onClick = onToggleGhost,
                        modifier = Modifier.weight(1f),
                    )
                }
            }
        }
    }
}

@Composable
private fun HeroCircleAction(
    icon: ImageVector,
    contentDescription: String,
    tint: Color,
    active: Boolean,
    onClick: () -> Unit,
) {
    val qColors = LocalQBrowseColors.current
    Box(
        modifier = Modifier
            .size(32.dp)
            .glassCard(
                shape = CircleShape,
                backgroundColor = if (active) qColors.spaceAccent.copy(alpha = 0.16f) else Color.White.copy(alpha = 0.05f),
                borderColor = if (active) qColors.spaceAccent.copy(alpha = 0.50f) else qColors.uniformBorder,
            )
            .bounceClick { onClick() },
        contentAlignment = Alignment.Center,
    ) {
        Icon(icon, contentDescription = contentDescription, tint = tint, modifier = Modifier.size(16.dp))
    }
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun QuickStatusTogglePill(
    label: String,
    icon: ImageVector,
    active: Boolean,
    activeColor: Color,
    onClick: () -> Unit,
    onLongClick: (() -> Unit)? = null,
    modifier: Modifier = Modifier,
) {
    val qColors = LocalQBrowseColors.current
    val haptics = rememberQBrowseHaptics()
    val bg by animateColorAsState(
        targetValue = if (active) activeColor.copy(alpha = 0.14f) else qColors.surfaceCard,
        animationSpec = tween(160),
        label = "statusBg_$label",
    )
    val border by animateColorAsState(
        targetValue = if (active) activeColor.copy(alpha = 0.45f) else qColors.uniformBorder,
        animationSpec = tween(160),
        label = "statusBorder_$label",
    )
    Row(
        modifier = modifier
            .glassCard(
                shape = RoundedCornerShape(14.dp),
                backgroundColor = bg,
                borderColor = border,
            )
            .clip(RoundedCornerShape(14.dp))
            .combinedClickable(
                onClick = {
                    haptics.tap()
                    onClick()
                },
                onLongClick = if (onLongClick != null) {
                    {
                        haptics.longPress()
                        onLongClick()
                    }
                } else {
                    null
                },
            )
            .padding(horizontal = 8.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.Center,
    ) {
        Icon(
            imageVector = icon,
            contentDescription = label,
            tint = if (active) activeColor else qColors.textSecondary,
            modifier = Modifier.size(15.dp),
        )
        Spacer(Modifier.width(5.dp))
        Text(
            text = label,
            color = if (active) activeColor else qColors.textPrimary,
            fontSize = 11.sp,
            fontWeight = if (active) FontWeight.SemiBold else FontWeight.Medium,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

@Composable
private fun QuickStripPill(
    label: String,
    icon: ImageVector,
    active: Boolean,
    activeColor: Color,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val qColors = LocalQBrowseColors.current
    Row(
        modifier = modifier
            .glassCard(
                shape = RoundedCornerShape(14.dp),
                backgroundColor = if (active) activeColor.copy(alpha = 0.16f) else qColors.surfaceCard,
                borderColor = if (active) activeColor.copy(alpha = 0.48f) else qColors.uniformBorder,
            )
            .bounceClick { onClick() }
            .padding(horizontal = 4.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.Center,
    ) {
        Icon(
            imageVector = icon,
            contentDescription = label,
            tint = if (active) activeColor else qColors.textSecondary,
            modifier = Modifier.size(14.dp),
        )
        Spacer(Modifier.width(3.5.dp))
        Text(
            text = label,
            color = if (active) activeColor else qColors.textPrimary,
            fontSize = 10.5.sp,
            fontWeight = FontWeight.Medium,
            maxLines = 1,
            softWrap = false,
            overflow = TextOverflow.Ellipsis,
        )
    }
}
