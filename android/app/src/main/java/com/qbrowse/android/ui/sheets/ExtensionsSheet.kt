package com.qbrowse.android.ui.sheets

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.OpenInNew
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.Extension
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.PlatformTextStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.qbrowse.android.engine.GeckoEngine
import com.qbrowse.android.engine.InstalledAddonInfo
import com.qbrowse.android.theme.LocalQBrowseColors
import com.qbrowse.android.theme.bounceClick
import com.qbrowse.android.theme.glassCard
import com.qbrowse.android.ui.components.QBrowseSwitch

private data class FeaturedAddon(
    val id: String,
    val name: String,
    val subtitle: String,
    val xpiUrl: String,
)

private val FEATURED_ADDONS = listOf(
    FeaturedAddon(
        id = "uBlock0@raymondhill.net",
        name = "uBlock Origin",
        subtitle = "Wide-spectrum content & ad blocker",
        xpiUrl = "https://addons.mozilla.org/firefox/downloads/latest/ublock-origin/latest.xpi",
    ),
    FeaturedAddon(
        id = "sponsorBlocker@ajay.app",
        name = "SponsorBlock",
        subtitle = "Skip sponsored segments on YouTube",
        xpiUrl = "https://addons.mozilla.org/firefox/downloads/latest/sponsorblock/latest.xpi",
    ),
    FeaturedAddon(
        id = "{762f9885-5a13-4abd-9c77-433dcd38b8fd}",
        name = "Return YouTube Dislike",
        subtitle = "Restore dislike counts on YouTube",
        xpiUrl = "https://addons.mozilla.org/firefox/downloads/latest/return-youtube-dislikes/latest.xpi",
    ),
    FeaturedAddon(
        id = "{446900e4-71c2-419f-a6a7-df9c091e268b}",
        name = "Bitwarden",
        subtitle = "Open-source password manager",
        xpiUrl = "https://addons.mozilla.org/firefox/downloads/latest/bitwarden-password-manager/latest.xpi",
    ),
    FeaturedAddon(
        id = "gdpr@cavi.au.dk",
        name = "Consent-O-Matic",
        subtitle = "Automatic GDPR cookie banner handler",
        xpiUrl = "https://addons.mozilla.org/firefox/downloads/latest/consent-o-matic/latest.xpi",
    ),
)

@Composable
fun ExtensionsSheet(
    onOpenUrl: (String) -> Unit = {},
    onToast: (String) -> Unit,
    onDismiss: () -> Unit,
) {
    val qColors = LocalQBrowseColors.current
    val context = LocalContext.current
    var addons by remember { mutableStateOf<List<InstalledAddonInfo>>(emptyList()) }
    var xpiUrlInput by remember { mutableStateOf("") }
    var busyMessage by remember { mutableStateOf<String?>(null) }

    fun reloadAddons() {
        GeckoEngine.listUserExtensions(context) { addons = it }
    }

    LaunchedEffect(Unit) { reloadAddons() }

    fun installFromUrl(url: String, displayName: String? = null) {
        val clean = url.trim()
        if (!clean.startsWith("http://") && !clean.startsWith("https://") && !clean.startsWith("file://")) {
            onToast("Enter a valid https:// .xpi URL")
            return
        }
        busyMessage = "Installing ${displayName ?: "extension"}…"
        GeckoEngine.installExtension(context, clean) { res ->
            busyMessage = null
            res.onSuccess { name ->
                onToast("Installed $name")
                xpiUrlInput = ""
                reloadAddons()
            }.onFailure { err ->
                onToast(err.message ?: "Failed to install extension")
            }
        }
    }

    GlassSheetContainer(
        title = "Extensions",
        onDismiss = onDismiss,
        leadingIcon = {
            Icon(Icons.Rounded.Extension, contentDescription = null, tint = qColors.spaceAccent, modifier = Modifier.size(19.dp))
        },
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .imePadding()
                .verticalScroll(rememberScrollState()),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            if (!busyMessage.isNullOrBlank()) {
                Text(
                    text = busyMessage.orEmpty(),
                    color = qColors.spaceAccent,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.SemiBold,
                )
            }

            // Install from custom .xpi URL
            val inputStyle = TextStyle(
                color = qColors.textPrimary,
                fontSize = 12.5.sp,
                lineHeight = 17.sp,
                platformStyle = PlatformTextStyle(includeFontPadding = false),
            )
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Box(
                    modifier = Modifier
                        .weight(1f)
                        .glassCard(shape = RoundedCornerShape(12.dp), backgroundColor = qColors.surfaceCard)
                        .padding(horizontal = 12.dp, vertical = 10.dp),
                    contentAlignment = Alignment.CenterStart,
                ) {
                    BasicTextField(
                        value = xpiUrlInput,
                        onValueChange = { xpiUrlInput = it },
                        singleLine = true,
                        textStyle = inputStyle,
                        cursorBrush = SolidColor(qColors.spaceAccent),
                        keyboardOptions = KeyboardOptions(imeAction = ImeAction.Done),
                        keyboardActions = KeyboardActions(onDone = { installFromUrl(xpiUrlInput) }),
                        modifier = Modifier.fillMaxWidth(),
                        decorationBox = { inner ->
                            Box(contentAlignment = Alignment.CenterStart) {
                                if (xpiUrlInput.isEmpty()) {
                                    Text(
                                        text = "Paste Mozilla AMO or .xpi URL…",
                                        style = inputStyle.copy(color = qColors.textSecondary),
                                    )
                                }
                                inner()
                            }
                        },
                    )
                }
                Box(
                    modifier = Modifier
                        .glassCard(
                            shape = RoundedCornerShape(12.dp),
                            backgroundColor = qColors.spaceAccent.copy(alpha = 0.18f),
                            borderColor = qColors.spaceAccent.copy(alpha = 0.45f),
                        )
                        .bounceClick { installFromUrl(xpiUrlInput) }
                        .padding(horizontal = 13.dp, vertical = 10.dp),
                ) {
                    Text("Install", color = qColors.spaceAccent, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                }
            }

            Text(
                text = "INSTALLED ADD-ONS (${addons.size})",
                color = qColors.textSecondary,
                fontSize = 10.5.sp,
                fontWeight = FontWeight.Bold,
            )
            if (addons.isEmpty()) {
                Text(
                    text = "No add-ons installed yet. Tap any featured add-on below or paste a .xpi link.",
                    color = qColors.textSecondary,
                    fontSize = 11.5.sp,
                )
            } else {
                addons.forEach { addon ->
                    val openAddon: () -> Unit = {
                        GeckoEngine.openExtension(
                            context = context,
                            addon = addon,
                            onOpenUrl = { url -> onOpenUrl(url) },
                            onStatusMessage = { msg -> onToast(msg) },
                        )
                    }
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .glassCard(shape = RoundedCornerShape(16.dp), backgroundColor = qColors.surfaceCard)
                            .bounceClick(enabled = addon.enabled) { openAddon() }
                            .padding(horizontal = 13.dp, vertical = 10.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = "${addon.name} ${if (addon.version.isNotBlank()) "v${addon.version}" else ""}".trim(),
                                    color = qColors.textPrimary,
                                    fontSize = 13.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                                if (addon.description.isNotBlank()) {
                                    Text(
                                        text = addon.description,
                                        color = qColors.textSecondary,
                                        fontSize = 11.sp,
                                        maxLines = 2,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                }
                            }
                            Spacer(Modifier.width(8.dp))
                            QBrowseSwitch(
                                checked = addon.enabled,
                                onCheckedChange = { next ->
                                    GeckoEngine.setExtensionEnabled(context, addon.extension, next) { reloadAddons() }
                                },
                            )
                        }
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            if (addon.enabled) {
                                Box(
                                    modifier = Modifier
                                        .glassCard(
                                            shape = RoundedCornerShape(999.dp),
                                            backgroundColor = qColors.spaceAccent.copy(alpha = 0.18f),
                                            borderColor = qColors.spaceAccent.copy(alpha = 0.45f),
                                        )
                                        .bounceClick { openAddon() }
                                        .padding(horizontal = 10.dp, vertical = 5.dp),
                                ) {
                                    Text(
                                        text = if (addon.badgeText.isNotBlank()) "Open (${addon.badgeText})" else "Open",
                                        color = qColors.spaceAccent,
                                        fontSize = 10.5.sp,
                                        fontWeight = FontWeight.SemiBold,
                                    )
                                }
                                if (addon.optionsPageUrl.isNotBlank()) {
                                    Box(
                                        modifier = Modifier
                                            .glassCard(
                                                shape = RoundedCornerShape(999.dp),
                                                backgroundColor = qColors.surfaceElevated,
                                                borderColor = qColors.uniformBorder,
                                            )
                                            .bounceClick { onOpenUrl(addon.optionsPageUrl) }
                                            .padding(horizontal = 9.dp, vertical = 5.dp),
                                    ) {
                                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                                            Icon(Icons.Rounded.Settings, contentDescription = null, tint = qColors.textSecondary, modifier = Modifier.size(12.dp))
                                            Text("Options", color = qColors.textPrimary, fontSize = 10.5.sp, fontWeight = FontWeight.SemiBold)
                                        }
                                    }
                                }
                            }
                            Spacer(Modifier.weight(1f))
                        }
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Box(
                                modifier = Modifier
                                    .glassCard(
                                        shape = RoundedCornerShape(999.dp),
                                        backgroundColor = if (addon.allowedInPrivate) qColors.torPurple.copy(alpha = 0.18f) else qColors.surfaceElevated,
                                        borderColor = if (addon.allowedInPrivate) qColors.torPurple.copy(alpha = 0.45f) else qColors.uniformBorder,
                                    )
                                    .bounceClick {
                                        GeckoEngine.setExtensionPrivateAllowed(context, addon.extension, !addon.allowedInPrivate) {
                                            reloadAddons()
                                        }
                                    }
                                    .padding(horizontal = 10.dp, vertical = 5.dp),
                            ) {
                                Text(
                                    text = if (addon.allowedInPrivate) "Allowed in Ghost" else "Allow in Ghost",
                                    color = if (addon.allowedInPrivate) qColors.torPurple else qColors.textSecondary,
                                    fontSize = 10.5.sp,
                                    fontWeight = FontWeight.SemiBold,
                                )
                            }
                            Box(
                                modifier = Modifier
                                    .glassCard(
                                        shape = RoundedCornerShape(999.dp),
                                        backgroundColor = qColors.dangerRed.copy(alpha = 0.14f),
                                        borderColor = qColors.dangerRed.copy(alpha = 0.35f),
                                    )
                                    .bounceClick {
                                        GeckoEngine.uninstallExtension(context, addon.extension) { ok ->
                                            if (ok) onToast("Removed ${addon.name}")
                                            reloadAddons()
                                        }
                                    }
                                    .padding(horizontal = 10.dp, vertical = 5.dp),
                            ) {
                                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                                    Icon(Icons.Rounded.DeleteOutline, contentDescription = null, tint = qColors.dangerRed, modifier = Modifier.size(13.dp))
                                    Text("Remove", color = qColors.dangerRed, fontSize = 10.5.sp, fontWeight = FontWeight.SemiBold)
                                }
                            }
                        }
                    }
                }
            }

            Text(
                text = "FEATURED FIREFOX ADD-ONS (AMO)",
                color = qColors.textSecondary,
                fontSize = 10.5.sp,
                fontWeight = FontWeight.Bold,
            )
            FEATURED_ADDONS.forEach { feat ->
                val isInstalled = addons.any { it.id.equals(feat.id, ignoreCase = true) || it.name.equals(feat.name, ignoreCase = true) }
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .glassCard(shape = RoundedCornerShape(14.dp), backgroundColor = qColors.surfaceCard)
                        .padding(horizontal = 13.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(feat.name, color = qColors.textPrimary, fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold)
                        Text(feat.subtitle, color = qColors.textSecondary, fontSize = 11.sp)
                    }
                    Box(
                        modifier = Modifier
                            .glassCard(
                                shape = RoundedCornerShape(999.dp),
                                backgroundColor = if (isInstalled) qColors.shieldGreen.copy(alpha = 0.16f) else qColors.spaceAccent.copy(alpha = 0.18f),
                                borderColor = if (isInstalled) qColors.shieldGreen.copy(alpha = 0.45f) else qColors.spaceAccent.copy(alpha = 0.45f),
                            )
                            .bounceClick {
                                if (!isInstalled) installFromUrl(feat.xpiUrl, feat.name)
                            }
                            .padding(horizontal = 11.dp, vertical = 6.dp),
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                            if (!isInstalled) {
                                Icon(Icons.Rounded.Add, contentDescription = null, tint = qColors.spaceAccent, modifier = Modifier.size(13.dp))
                            }
                            Text(
                                text = if (isInstalled) "Installed" else "Add",
                                color = if (isInstalled) qColors.shieldGreen else qColors.spaceAccent,
                                fontSize = 11.sp,
                                fontWeight = FontWeight.Bold,
                            )
                        }
                    }
                }
            }

            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .glassCard(
                        shape = RoundedCornerShape(14.dp),
                        backgroundColor = qColors.spaceAccent.copy(alpha = 0.14f),
                        borderColor = qColors.spaceAccent.copy(alpha = 0.40f),
                    )
                    .bounceClick { onOpenUrl("https://addons.mozilla.org/android/") }
                    .padding(horizontal = 14.dp, vertical = 11.dp),
                contentAlignment = Alignment.Center,
            ) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    Icon(Icons.AutoMirrored.Rounded.OpenInNew, contentDescription = null, tint = qColors.spaceAccent, modifier = Modifier.size(15.dp))
                    Text("Browse Firefox Add-ons (AMO)", color = qColors.spaceAccent, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                }
            }
        }
    }
}
