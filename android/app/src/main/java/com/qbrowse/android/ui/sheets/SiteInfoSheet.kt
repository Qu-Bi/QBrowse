package com.qbrowse.android.ui.sheets

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.Bookmark
import androidx.compose.material.icons.rounded.BookmarkBorder
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.Cookie
import androidx.compose.material.icons.rounded.DarkMode
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.InstallMobile
import androidx.compose.material.icons.rounded.LocalFireDepartment
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material.icons.rounded.Remove
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.Share
import androidx.compose.material.icons.rounded.Shield
import androidx.compose.material.icons.rounded.VerifiedUser
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.qbrowse.android.model.BrowserTab
import com.qbrowse.android.model.SitePermissionType
import com.qbrowse.android.model.SiteTlsInfo
import com.qbrowse.android.model.SmartDarkSettings
import com.qbrowse.android.model.SmartDarkSiteMode
import com.qbrowse.android.model.TorConnectionState
import com.qbrowse.android.model.TorExitCountry
import com.qbrowse.android.model.WebAppManifestInfo
import com.qbrowse.android.model.extractHost
import com.qbrowse.android.theme.LocalQBrowseColors
import com.qbrowse.android.theme.bounceClick
import com.qbrowse.android.theme.glassCard
import com.qbrowse.android.ui.components.QBrowseSwitch
import com.qbrowse.android.ui.components.FaviconImage
import com.qbrowse.android.ui.components.SlidingPillSwitcher

@Composable
fun SiteInfoSheet(
    tab: BrowserTab?,
    shieldEnabled: Boolean,
    pausedDomains: List<String>,
    tempPausedShieldDomains: Map<String, Long> = emptyMap(),
    smartDarkSettings: SmartDarkSettings,
    tlsInfo: SiteTlsInfo?,
    pageZoomPercent: Int,
    isBookmarked: Boolean,
    isTorActive: Boolean = false,
    torState: TorConnectionState = TorConnectionState(),
    pwaManifest: WebAppManifestInfo? = null,
    onInstallPwa: () -> Unit = {},
    onTogglePauseSite: (String) -> Unit,
    onPauseSiteTemporarily: (String, Int?) -> Unit = { _, _ -> },
    onResumeShieldForSite: (String) -> Unit = {},
    onRequestNewTorIdentity: () -> Unit = {},
    onToggleSmartDarkExclusion: (String) -> Unit,
    onSetSmartDarkSiteMode: (String, SmartDarkSiteMode) -> Unit = { _, _ -> },
    onSetPageZoom: (Int) -> Unit,
    onCopyUrl: (String) -> Unit,
    onShareUrl: (String) -> Unit = {},
    onSendToDevice: () -> Unit = {},
    onToggleBookmark: () -> Unit,
    onOpenFindInPage: () -> Unit,
    onClearSiteCookies: () -> Unit = {},
    onOpenCookiesManager: () -> Unit = {},
    onBurnSite: (String) -> Unit = {},
    sitePermissions: Map<String, Boolean> = emptyMap(),
    onToggleSitePermission: (host: String, permKey: String, allowed: Boolean) -> Unit = { _, _, _ -> },
    onClearSitePermissions: (host: String) -> Unit = {},
    onDismiss: () -> Unit,
) {
    val qColors = LocalQBrowseColors.current
    val host = remember(tab?.url) { tab?.url?.let { extractHost(it) }.orEmpty() }
    val isHttps = tab?.url?.startsWith("https://") == true
    val nowMs = remember(tab?.url, pausedDomains, tempPausedShieldDomains) { System.currentTimeMillis() }
    val isPermPaused = pausedDomains.any { it.equals(host, ignoreCase = true) }
    val tempExpMs = tempPausedShieldDomains.entries.firstOrNull { it.key.equals(host, ignoreCase = true) }?.value
    val isTempPaused = tempExpMs != null && (tempExpMs == 0L || tempExpMs > nowMs)
    val isSiteShieldActive = shieldEnabled && !isPermPaused && !isTempPaused
    val siteDarkMode = remember(host, smartDarkSettings) { smartDarkSettings.modeForHost(host) }
    val isSiteSmartDarkActive = when (siteDarkMode) {
        SmartDarkSiteMode.OFF -> false
        SmartDarkSiteMode.DYNAMIC, SmartDarkSiteMode.FILTER -> true
        SmartDarkSiteMode.AUTO -> smartDarkSettings.enabled
    }

    GlassSheetContainer(
        title = if (host.isNotBlank()) host else "QBrowse New Tab",
        onDismiss = onDismiss,
        leadingIcon = {
            if (tab != null && !tab.isNewTab) {
                FaviconImage(url = tab.url, title = tab.title, size = 26.dp, cornerRadius = 7.dp)
            } else {
                Icon(Icons.Rounded.Lock, contentDescription = null, tint = qColors.shieldGreen, modifier = Modifier.size(18.dp))
            }
        },
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(
                    imageVector = Icons.Rounded.Lock,
                    contentDescription = null,
                    tint = if (isHttps || tab?.isNewTab != false) qColors.shieldGreen else qColors.dangerRed,
                    modifier = Modifier.size(13.dp),
                )
                Spacer(Modifier.width(6.dp))
                Text(
                    text = when {
                        tab?.isNewTab != false -> "Internal QBrowse Page"
                        isHttps -> "Connection is secure (HTTPS)"
                        else -> "Not secure (HTTP)"
                    },
                    color = qColors.textSecondary,
                    fontSize = 12.sp,
                )
            }

            if (isHttps && tlsInfo != null && (tlsInfo.issuer.isNotBlank() || tlsInfo.subject.isNotBlank())) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .glassCard(shape = RoundedCornerShape(14.dp), backgroundColor = qColors.surfaceCard)
                        .padding(horizontal = 12.dp, vertical = 9.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Icon(Icons.Rounded.VerifiedUser, contentDescription = null, tint = qColors.shieldGreen, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(9.dp))
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = "Issued by ${tlsInfo.issuer.ifBlank { "Verified CA" }}",
                            color = qColors.textPrimary,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Medium,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                        val subText = buildString {
                            if (tlsInfo.subject.isNotBlank()) append(tlsInfo.subject)
                            if (tlsInfo.validUntil.isNotBlank()) {
                                if (isNotEmpty()) append(" • ")
                                append("Expires ${tlsInfo.validUntil}")
                            }
                        }
                        if (subText.isNotBlank()) {
                            Text(subText, color = qColors.textSecondary, fontSize = 11.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                    }
                }
            }

            if (isTorActive) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .glassCard(
                            shape = RoundedCornerShape(16.dp),
                            backgroundColor = qColors.torPurple.copy(alpha = 0.14f),
                            borderColor = qColors.torPurple.copy(alpha = 0.45f),
                        )
                        .padding(horizontal = 12.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = if (torState.status == "ON") "Tor Connected • ${torState.exitCountry.shortLabel}" else "Tor ${torState.bootstrapPercent}%…",
                            color = qColors.textPrimary,
                            fontSize = 12.5.sp,
                            fontWeight = FontWeight.SemiBold,
                        )
                        Text(
                            text = if (torState.socksPort > 0) "SOCKS5 127.0.0.1:${torState.socksPort}" else "Routing via Onion Circuit",
                            color = qColors.textSecondary,
                            fontSize = 11.sp,
                        )
                    }
                    Box(
                        modifier = Modifier
                            .glassCard(
                                shape = RoundedCornerShape(999.dp),
                                backgroundColor = qColors.torPurple.copy(alpha = 0.22f),
                                borderColor = qColors.torPurple.copy(alpha = 0.6f),
                            )
                            .bounceClick { onRequestNewTorIdentity() }
                            .padding(horizontal = 11.dp, vertical = 6.dp),
                    ) {
                        Text("New Identity", color = qColors.torPurple, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                    }
                }
            }

            if (tab != null && !tab.isNewTab && host.isNotBlank()) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .glassCard(shape = RoundedCornerShape(16.dp), backgroundColor = qColors.surfaceCard)
                        .padding(horizontal = 14.dp, vertical = 10.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.weight(1f)) {
                            Icon(
                                imageVector = Icons.Rounded.Shield,
                                contentDescription = null,
                                tint = if (isSiteShieldActive) qColors.shieldGreen else qColors.textSecondary,
                                modifier = Modifier.size(20.dp),
                            )
                            Spacer(Modifier.width(10.dp))
                            Column {
                                Text("QBrowse Shield", color = qColors.textPrimary, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                                val sub = when {
                                    isTempPaused && tempExpMs == 0L -> "Paused this session on $host"
                                    isTempPaused && tempExpMs != null -> {
                                        val mins = ((tempExpMs - nowMs) / 60_000L).coerceAtLeast(1L)
                                        "Paused for ${mins}m on $host"
                                    }
                                    isPermPaused -> "Always allowed on $host"
                                    else -> "${tab.blockedCount} trackers & ads blocked"
                                }
                                Text(sub, color = qColors.textSecondary, fontSize = 11.sp)
                            }
                        }
                        QBrowseSwitch(
                            checked = isSiteShieldActive,
                            onCheckedChange = { onTogglePauseSite(host) },
                            accentColor = qColors.shieldGreen,
                        )
                    }

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        if (isSiteShieldActive) {
                            listOf(
                                "Pause 15m" to { onPauseSiteTemporarily(host, 15) },
                                "Pause Session" to { onPauseSiteTemporarily(host, null) },
                                "Always Allow" to { onTogglePauseSite(host) },
                            ).forEach { (label, action) ->
                                Box(
                                    modifier = Modifier
                                        .weight(1f)
                                        .glassCard(shape = RoundedCornerShape(10.dp), backgroundColor = qColors.surfaceElevated)
                                        .bounceClick { action() }
                                        .padding(vertical = 6.dp),
                                    contentAlignment = Alignment.Center,
                                ) {
                                    Text(label, color = qColors.textSecondary, fontSize = 10.5.sp, fontWeight = FontWeight.Medium)
                                }
                            }
                        } else {
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .glassCard(
                                        shape = RoundedCornerShape(10.dp),
                                        backgroundColor = qColors.shieldGreen.copy(alpha = 0.16f),
                                        borderColor = qColors.shieldGreen.copy(alpha = 0.45f),
                                    )
                                    .bounceClick { onResumeShieldForSite(host) }
                                    .padding(vertical = 7.dp),
                                contentAlignment = Alignment.Center,
                            ) {
                                Text("Resume Shield on $host", color = qColors.shieldGreen, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
                            }
                        }
                    }
                }

                GroupedGlassCard {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 14.dp, vertical = 10.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Icon(
                                imageVector = Icons.Rounded.DarkMode,
                                contentDescription = null,
                                tint = if (isSiteSmartDarkActive) qColors.spaceAccent else qColors.textSecondary,
                                modifier = Modifier.size(19.dp),
                            )
                            Spacer(Modifier.width(10.dp))
                            Column(modifier = Modifier.weight(1f)) {
                                Text("Smart Dark Mode", color = qColors.textPrimary, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                                Text(
                                    text = when {
                                        siteDarkMode == SmartDarkSiteMode.OFF -> "Off on $host"
                                        siteDarkMode == SmartDarkSiteMode.DYNAMIC -> "Forced Dynamic on $host"
                                        siteDarkMode == SmartDarkSiteMode.FILTER -> "Forced Filter+ on $host"
                                        !smartDarkSettings.enabled -> "Globally disabled"
                                        else -> "Auto • ${smartDarkSettings.engine.label} on $host"
                                    },
                                    color = qColors.textSecondary,
                                    fontSize = 11.sp,
                                )
                            }
                        }
                        SlidingPillSwitcher(
                            items = SmartDarkSiteMode.entries.map { it to it.label },
                            selected = if (!smartDarkSettings.enabled && siteDarkMode == SmartDarkSiteMode.AUTO) SmartDarkSiteMode.OFF else siteDarkMode,
                            onSelect = { mode -> onSetSmartDarkSiteMode(host, mode) },
                            modifier = Modifier.fillMaxWidth(),
                            heightDp = 34,
                            fontSizeSp = 11.5f,
                            compact = true,
                        )
                    }

                    GroupedGlassDivider()

                    // Page Zoom Bar (50% - 200%)
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 14.dp, vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Text("Page Zoom", color = qColors.textPrimary, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Box(
                                modifier = Modifier
                                    .size(30.dp)
                                    .glassCard(shape = RoundedCornerShape(9.dp), backgroundColor = qColors.surfaceElevated)
                                    .bounceClick { onSetPageZoom((pageZoomPercent - 10).coerceAtLeast(50)) },
                                contentAlignment = Alignment.Center,
                            ) {
                                Icon(Icons.Rounded.Remove, contentDescription = "Zoom out", tint = qColors.textPrimary, modifier = Modifier.size(16.dp))
                            }
                            Box(
                                modifier = Modifier
                                    .glassCard(shape = RoundedCornerShape(9.dp), backgroundColor = qColors.surfaceElevated)
                                    .bounceClick { onSetPageZoom(100) }
                                    .padding(horizontal = 10.dp, vertical = 5.dp),
                            ) {
                                Text("${pageZoomPercent}%", color = qColors.spaceAccent, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                            }
                            Box(
                                modifier = Modifier
                                    .size(30.dp)
                                    .glassCard(shape = RoundedCornerShape(9.dp), backgroundColor = qColors.surfaceElevated)
                                    .bounceClick { onSetPageZoom((pageZoomPercent + 10).coerceAtMost(200)) },
                                contentAlignment = Alignment.Center,
                            ) {
                                Icon(Icons.Rounded.Add, contentDescription = "Zoom in", tint = qColors.textPrimary, modifier = Modifier.size(16.dp))
                            }
                        }
                    }
                }

                if (sitePermissions.isNotEmpty()) {
                    GroupedGlassCard {
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = 14.dp, vertical = 10.dp),
                            verticalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween,
                            ) {
                                Text(
                                    text = "Site Permissions",
                                    color = qColors.textPrimary,
                                    fontSize = 13.sp,
                                    fontWeight = FontWeight.SemiBold,
                                )
                                Box(
                                    modifier = Modifier
                                        .glassCard(
                                            shape = RoundedCornerShape(999.dp),
                                            backgroundColor = qColors.spaceAccent.copy(alpha = 0.14f),
                                            borderColor = qColors.spaceAccent.copy(alpha = 0.36f),
                                        )
                                        .bounceClick { onClearSitePermissions(host) }
                                        .padding(horizontal = 10.dp, vertical = 4.dp),
                                ) {
                                    Text(
                                        text = "Reset",
                                        color = qColors.spaceAccent,
                                        fontSize = 10.5.sp,
                                        fontWeight = FontWeight.Bold,
                                    )
                                }
                            }
                            sitePermissions.entries.forEachIndexed { idx, (key, allowed) ->
                                if (idx > 0) GroupedGlassDivider()
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                ) {
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(
                                            text = SitePermissionType.fromKey(key)?.label ?: key,
                                            color = qColors.textPrimary,
                                            fontSize = 12.5.sp,
                                            fontWeight = FontWeight.Medium,
                                        )
                                        Text(
                                            text = if (allowed) "Allowed" else "Blocked",
                                            color = if (allowed) qColors.shieldGreen else qColors.dangerRed,
                                            fontSize = 10.5.sp,
                                        )
                                    }
                                    QBrowseSwitch(
                                        checked = allowed,
                                        onCheckedChange = { onToggleSitePermission(host, key, it) },
                                        accentColor = qColors.spaceAccent,
                                    )
                                }
                            }
                        }
                    }
                }

                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Row(
                        modifier = Modifier
                            .weight(1f)
                            .glassCard(shape = RoundedCornerShape(14.dp), backgroundColor = qColors.surfaceCard)
                            .bounceClick { onToggleBookmark() }
                            .padding(horizontal = 8.dp, vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.Center,
                    ) {
                        Icon(
                            imageVector = if (isBookmarked) Icons.Rounded.Bookmark else Icons.Rounded.BookmarkBorder,
                            contentDescription = null,
                            tint = qColors.spaceAccent,
                            modifier = Modifier.size(16.dp),
                        )
                        Spacer(Modifier.width(5.dp))
                        Text(if (isBookmarked) "Saved" else "Save", color = qColors.textPrimary, fontSize = 12.sp, fontWeight = FontWeight.Medium)
                    }
                    Row(
                        modifier = Modifier
                            .weight(1f)
                            .glassCard(shape = RoundedCornerShape(14.dp), backgroundColor = qColors.surfaceCard)
                            .bounceClick { onOpenFindInPage() }
                            .padding(horizontal = 8.dp, vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.Center,
                    ) {
                        Icon(Icons.Rounded.Search, contentDescription = null, tint = qColors.spaceAccent, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(5.dp))
                        Text("Find", color = qColors.textPrimary, fontSize = 12.sp, fontWeight = FontWeight.Medium)
                    }
                    Row(
                        modifier = Modifier
                            .weight(1f)
                            .glassCard(shape = RoundedCornerShape(14.dp), backgroundColor = qColors.surfaceCard)
                            .bounceClick { onCopyUrl(tab.url) }
                            .padding(horizontal = 8.dp, vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.Center,
                    ) {
                        Icon(Icons.Rounded.ContentCopy, contentDescription = null, tint = qColors.spaceAccent, modifier = Modifier.size(15.dp))
                        Spacer(Modifier.width(5.dp))
                        Text("Copy", color = qColors.textPrimary, fontSize = 12.sp, fontWeight = FontWeight.Medium)
                    }
                    Row(
                        modifier = Modifier
                            .weight(1f)
                            .glassCard(shape = RoundedCornerShape(14.dp), backgroundColor = qColors.surfaceCard)
                            .bounceClick {
                                onShareUrl(tab.url)
                                onDismiss()
                            }
                            .padding(horizontal = 8.dp, vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.Center,
                    ) {
                        Icon(Icons.Rounded.Share, contentDescription = null, tint = qColors.spaceAccent, modifier = Modifier.size(15.dp))
                        Spacer(Modifier.width(5.dp))
                        Text("Share", color = qColors.textPrimary, fontSize = 12.sp, fontWeight = FontWeight.Medium)
                    }
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Row(
                        modifier = Modifier
                            .weight(1f)
                            .glassCard(
                                shape = RoundedCornerShape(14.dp),
                                backgroundColor = qColors.spaceAccent.copy(alpha = 0.12f),
                                borderColor = qColors.spaceAccent.copy(alpha = 0.35f),
                            )
                            .bounceClick {
                                onSendToDevice()
                                onDismiss()
                            }
                            .padding(horizontal = 10.dp, vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.Center,
                    ) {
                        Icon(com.qbrowse.android.ui.components.QBrowseIcons.Laptop, contentDescription = null, tint = qColors.spaceAccent, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(6.dp))
                        Text("Send Tab", color = qColors.spaceAccent, fontSize = 11.5.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }

                    val isPwa = pwaManifest?.isInstallablePwa == true
                    Row(
                        modifier = Modifier
                            .weight(1f)
                            .glassCard(
                                shape = RoundedCornerShape(14.dp),
                                backgroundColor = if (isPwa) qColors.spaceAccent.copy(alpha = 0.18f) else qColors.surfaceCard,
                                borderColor = if (isPwa) qColors.spaceAccent.copy(alpha = 0.48f) else qColors.uniformBorder,
                            )
                            .bounceClick {
                                onInstallPwa()
                                onDismiss()
                            }
                            .padding(horizontal = 10.dp, vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.Center,
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.InstallMobile,
                            contentDescription = null,
                            tint = if (isPwa) qColors.spaceAccent else qColors.textPrimary,
                            modifier = Modifier.size(16.dp),
                        )
                        Spacer(Modifier.width(6.dp))
                        Text(
                            text = if (isPwa) "Install App" else "Add to Home",
                            color = if (isPwa) qColors.spaceAccent else qColors.textPrimary,
                            fontSize = 11.5.sp,
                            fontWeight = FontWeight.SemiBold,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Row(
                        modifier = Modifier
                            .weight(1f)
                            .glassCard(shape = RoundedCornerShape(14.dp), backgroundColor = qColors.surfaceCard)
                            .bounceClick { onOpenCookiesManager() }
                            .padding(horizontal = 10.dp, vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.Center,
                    ) {
                        Icon(Icons.Rounded.Cookie, contentDescription = null, tint = qColors.spaceAccent, modifier = Modifier.size(15.dp))
                        Spacer(Modifier.width(6.dp))
                        Text("Cookies & Data", color = qColors.textPrimary, fontSize = 11.5.sp, fontWeight = FontWeight.SemiBold)
                    }
                    Row(
                        modifier = Modifier
                            .weight(1f)
                            .glassCard(
                                shape = RoundedCornerShape(14.dp),
                                backgroundColor = qColors.dangerRed.copy(alpha = 0.14f),
                                borderColor = qColors.dangerRed.copy(alpha = 0.42f),
                            )
                            .bounceClick { onBurnSite(host) }
                            .padding(horizontal = 10.dp, vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.Center,
                    ) {
                        Icon(Icons.Rounded.LocalFireDepartment, contentDescription = null, tint = qColors.dangerRed, modifier = Modifier.size(15.dp))
                        Spacer(Modifier.width(6.dp))
                        Text("Burn Site", color = qColors.dangerRed, fontSize = 11.5.sp, fontWeight = FontWeight.Bold)
                    }
                }
            }
        }
    }
}
