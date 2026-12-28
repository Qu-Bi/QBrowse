package com.qbrowse.android.ui.sheets

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateContentSize
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.CameraAlt
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.CloudDone
import androidx.compose.material.icons.rounded.Computer
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.Edit
import androidx.compose.material.icons.rounded.LaptopMac
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material.icons.rounded.Security
import androidx.compose.material.icons.rounded.Send
import androidx.compose.material.icons.rounded.Smartphone
import androidx.compose.material.icons.rounded.Sync
import androidx.compose.material.icons.rounded.Terminal
import androidx.compose.material.icons.rounded.Upload
import androidx.compose.material.icons.rounded.UploadFile
import androidx.compose.material.icons.rounded.Visibility
import androidx.compose.material.icons.rounded.VisibilityOff
import androidx.compose.material3.CircularProgressIndicator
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.text.PlatformTextStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.qbrowse.android.model.QSyncAccountState
import com.qbrowse.android.model.QSyncPreferences
import com.qbrowse.android.model.QSyncProfile
import com.qbrowse.android.model.SyncedDeviceInfo
import com.qbrowse.android.data.QSyncClient
import com.qbrowse.android.theme.LocalQBrowseColors
import com.qbrowse.android.theme.bounceClick
import com.qbrowse.android.theme.glassCard
import com.qbrowse.android.ui.components.QBrowseSwitch
import com.qbrowse.android.ui.components.QSYNC_AVATAR_PRESETS
import com.qbrowse.android.ui.components.QSyncAvatar
import com.qbrowse.android.ui.components.SlidingPillSwitcher
import dev.chrisbanes.haze.hazeSource
import dev.chrisbanes.haze.rememberHazeState

private enum class QSyncSheetTab(val label: String) {
    OVERVIEW("Overview"),
    DEVICES("Devices"),
    SETTINGS("Settings"),
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun QSyncAuthSheet(
    account: QSyncAccountState,
    syncPrefs: QSyncPreferences = QSyncPreferences(),
    profile: QSyncProfile = QSyncProfile(),
    currentDeviceName: String = "",
    syncedDevices: List<SyncedDeviceInfo> = emptyList(),
    onSetCurrentDeviceName: (String) -> Unit = {},
    onRenameRemoteDevice: (String, String) -> Unit = { _, _ -> },
    onRemoveRemoteDevice: (String) -> Unit = {},
    onSendCurrentTabToDevice: (SyncedDeviceInfo?) -> Unit = {},
    onUpdateSyncPrefs: ((QSyncPreferences) -> QSyncPreferences) -> Unit = {},
    onSaveProfile: (QSyncProfile) -> Unit = {},
    onPickAvatarImage: () -> Unit = {},
    onPushPinnedSites: () -> Unit = {},
    onSignIn: (email: String, password: String, passphrase: String, isSignUp: Boolean) -> Unit,
    onSyncNow: () -> Unit,
    onSignOut: () -> Unit,
    onOpenDesktopTabs: () -> Unit = {},
    onOpenPinnedApps: () -> Unit = {},
    onOpenQVault: () -> Unit = {},
    onOpenHistory: () -> Unit = {},
    onTogglePushNotifications: (Boolean) -> Unit = {},
    hasNotificationPermission: Boolean = true,
    notificationBlockMessage: String? = null,
    onRequestNotificationPermission: () -> Unit = {},
    onSendTestNotification: () -> Unit = {},
    onDismiss: () -> Unit,
) {
    val qColors = LocalQBrowseColors.current
    var email by remember { mutableStateOf(account.email) }
    var password by remember { mutableStateOf("") }
    var passphrase by remember { mutableStateOf("") }
    var isSignUp by remember { mutableStateOf(false) }
    var activeTab by remember { mutableStateOf(QSyncSheetTab.OVERVIEW) }
    var showProfileEditor by remember { mutableStateOf(false) }
    var editUsername by remember(profile.username, account.email) {
        mutableStateOf(profile.resolvedDisplayName(account.email))
    }
    var editPreset by remember(profile.avatarPreset) { mutableStateOf(profile.avatarPreset) }
    var editAvatarUrl by remember(profile.customAvatarUrl) { mutableStateOf(profile.sanitizedCustomAvatarUrl()) }
    var showSignOutConfirm by remember { mutableStateOf(false) }
    val dialogHazeState = rememberHazeState()

    Box(modifier = Modifier.fillMaxSize()) {
    Box(modifier = Modifier.fillMaxSize().hazeSource(dialogHazeState)) {
    GlassSheetContainer(
        title = "QSync Cloud",
        onDismiss = onDismiss,
        leadingIcon = {
            Icon(com.qbrowse.android.ui.components.QBrowseIcons.RefreshCw, contentDescription = null, tint = qColors.spaceAccent, modifier = Modifier.size(19.dp))
        },
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .animateContentSize(animationSpec = spring(dampingRatio = 0.86f, stiffness = 420f))
                .verticalScroll(rememberScrollState()),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            if (account.isSignedIn) {
                SlidingPillSwitcher(
                    items = QSyncSheetTab.entries.map { it to it.label },
                    selected = activeTab,
                    onSelect = { activeTab = it },
                    modifier = Modifier.fillMaxWidth(),
                    heightDp = 36,
                    fontSizeSp = 11.5f,
                )

                AnimatedContent(
                    targetState = activeTab,
                    transitionSpec = {
                        fadeIn(tween(180)) togetherWith fadeOut(tween(120))
                    },
                    label = "qsyncTabSwitch",
                ) { tab ->
                Column(
                    modifier = Modifier.fillMaxWidth(),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                when (tab) {
                    QSyncSheetTab.OVERVIEW -> {
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .glassCard(
                                    shape = RoundedCornerShape(18.dp),
                                    backgroundColor = qColors.surfaceCard,
                                    borderColor = qColors.uniformBorder,
                                )
                                .padding(14.dp),
                            verticalArrangement = Arrangement.spacedBy(12.dp),
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                QSyncAvatar(
                                    profile = profile.copy(
                                        avatarPreset = editPreset,
                                        customAvatarUrl = editAvatarUrl,
                                    ),
                                    size = 46.dp,
                                    displayName = profile.resolvedDisplayName(account.email),
                                )
                                Spacer(Modifier.width(12.dp))
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(
                                        text = profile.resolvedDisplayName(account.email),
                                        color = qColors.textPrimary,
                                        fontSize = 14.5.sp,
                                        fontWeight = FontWeight.SemiBold,
                                    )
                                    Spacer(Modifier.height(2.dp))
                                    Text(
                                        text = buildString {
                                            append(account.email)
                                            if (account.lastSyncLabel.isNotBlank()) append(" • ${account.lastSyncLabel}")
                                        },
                                        color = qColors.textSecondary,
                                        fontSize = 11.sp,
                                    )
                                }
                                Row(
                                    modifier = Modifier
                                        .glassCard(
                                            shape = RoundedCornerShape(999.dp),
                                            backgroundColor = if (showProfileEditor) qColors.spaceAccent.copy(alpha = 0.20f) else qColors.surfaceElevated,
                                            borderColor = if (showProfileEditor) qColors.spaceAccent.copy(alpha = 0.52f) else qColors.uniformBorder,
                                        )
                                        .bounceClick { showProfileEditor = !showProfileEditor }
                                        .padding(horizontal = 10.dp, vertical = 6.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Icon(
                                        imageVector = com.qbrowse.android.ui.components.QBrowseIcons.Camera,
                                        contentDescription = "Edit profile",
                                        tint = qColors.spaceAccent,
                                        modifier = Modifier.size(13.dp),
                                    )
                                    Spacer(Modifier.width(4.dp))
                                    Text(
                                        text = if (showProfileEditor) "Close" else "Edit",
                                        color = qColors.spaceAccent,
                                        fontSize = 11.sp,
                                        fontWeight = FontWeight.SemiBold,
                                    )
                                }
                            }

                            AnimatedVisibility(
                                visible = showProfileEditor,
                                enter = expandVertically(spring(dampingRatio = 0.86f, stiffness = 420f)) + fadeIn(),
                                exit = shrinkVertically(spring(dampingRatio = 0.86f, stiffness = 420f)) + fadeOut(),
                            ) {
                                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                    QSyncField(
                                        value = editUsername,
                                        onValueChange = { editUsername = it },
                                        placeholder = "Display Name",
                                    )
                                    FlowRow(
                                        modifier = Modifier.fillMaxWidth(),
                                        maxItemsInEachRow = 6,
                                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                                        verticalArrangement = Arrangement.spacedBy(8.dp),
                                    ) {
                                        val initialsSelected = editPreset.equals("initials", ignoreCase = true) && editAvatarUrl.isBlank()
                                        val previewInitials = profile.resolvedDisplayName(account.email).take(2).uppercase().ifBlank { "QU" }
                                        Box(
                                            modifier = Modifier
                                                .size(40.dp)
                                                .glassCard(
                                                    shape = RoundedCornerShape(12.dp),
                                                    backgroundColor = if (initialsSelected) qColors.spaceAccent.copy(alpha = 0.22f) else qColors.surfaceElevated,
                                                    borderColor = if (initialsSelected) qColors.spaceAccent else qColors.uniformBorder,
                                                )
                                                .bounceClick {
                                                    editPreset = "initials"
                                                    editAvatarUrl = ""
                                                },
                                            contentAlignment = Alignment.Center,
                                        ) {
                                            Text(
                                                text = previewInitials,
                                                color = if (initialsSelected) qColors.spaceAccent else qColors.textSecondary,
                                                fontSize = 12.sp,
                                                fontWeight = FontWeight.Bold,
                                            )
                                        }
                                        QSYNC_AVATAR_PRESETS.forEach { preset ->
                                            val selected = editPreset.equals(preset.id, ignoreCase = true) && editAvatarUrl.isBlank()
                                            Box(
                                                modifier = Modifier
                                                    .size(40.dp)
                                                    .glassCard(
                                                        shape = RoundedCornerShape(12.dp),
                                                        backgroundColor = if (selected) qColors.spaceAccent.copy(alpha = 0.22f) else qColors.surfaceElevated,
                                                        borderColor = if (selected) qColors.spaceAccent else qColors.uniformBorder,
                                                    )
                                                    .bounceClick {
                                                        editPreset = preset.id
                                                        editAvatarUrl = ""
                                                    },
                                                contentAlignment = Alignment.Center,
                                            ) {
                                                Icon(
                                                    imageVector = preset.icon,
                                                    contentDescription = preset.label,
                                                    tint = if (selected) qColors.spaceAccent else qColors.textSecondary,
                                                    modifier = Modifier.size(18.dp),
                                                )
                                            }
                                        }
                                    }
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        Box(
                                            modifier = Modifier
                                                .size(36.dp)
                                                .glassCard(
                                                    shape = RoundedCornerShape(10.dp),
                                                    backgroundColor = qColors.spaceAccent.copy(alpha = 0.16f),
                                                    borderColor = qColors.spaceAccent.copy(alpha = 0.42f),
                                                )
                                                .bounceClick { onPickAvatarImage() },
                                            contentAlignment = Alignment.Center,
                                        ) {
                                            Icon(
                                                imageVector = Icons.Rounded.Upload,
                                                contentDescription = "Pick avatar from gallery",
                                                tint = qColors.spaceAccent,
                                                modifier = Modifier.size(16.dp),
                                            )
                                        }
                                        Box(modifier = Modifier.weight(1f)) {
                                            QSyncField(
                                                value = editAvatarUrl,
                                                onValueChange = { editAvatarUrl = it },
                                                placeholder = "Custom PFP image URL (https://…)",
                                            )
                                        }
                                        if (editAvatarUrl.isNotBlank()) {
                                            Box(
                                                modifier = Modifier
                                                    .size(36.dp)
                                                    .glassCard(
                                                        shape = RoundedCornerShape(10.dp),
                                                        backgroundColor = qColors.surfaceElevated,
                                                        borderColor = qColors.uniformBorder,
                                                    )
                                                    .bounceClick { editAvatarUrl = "" },
                                                contentAlignment = Alignment.Center,
                                            ) {
                                                Icon(
                                                    imageVector = com.qbrowse.android.ui.components.QBrowseIcons.X,
                                                    contentDescription = "Clear URL",
                                                    tint = qColors.textSecondary,
                                                    modifier = Modifier.size(14.dp),
                                                )
                                            }
                                        }
                                    }
                                    Box(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .glassCard(
                                                shape = RoundedCornerShape(12.dp),
                                                backgroundColor = qColors.spaceAccent.copy(alpha = 0.20f),
                                                borderColor = qColors.spaceAccent.copy(alpha = 0.52f),
                                            )
                                            .bounceClick {
                                                val cleanUrl = editAvatarUrl.trim()
                                                val validUrl = cleanUrl.takeIf {
                                                    it.startsWith("http://", ignoreCase = true) ||
                                                        it.startsWith("https://", ignoreCase = true)
                                                }.orEmpty()
                                                onSaveProfile(
                                                    profile.copy(
                                                        username = editUsername.trim().ifBlank { profile.resolvedDisplayName(account.email) },
                                                        avatarPreset = editPreset,
                                                        customAvatarUrl = validUrl,
                                                        updatedAt = java.time.Instant.now().toString(),
                                                    ),
                                                )
                                                showProfileEditor = false
                                            }
                                            .padding(vertical = 10.dp),
                                        contentAlignment = Alignment.Center,
                                    ) {
                                        Text("Save & Sync Profile", color = qColors.spaceAccent, fontSize = 12.5.sp, fontWeight = FontWeight.Bold)
                                    }
                                }
                            }
                        }

                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            SyncStatTile("Tabs", account.syncedDesktopTabCount.toString(), Modifier.weight(1f)) {
                                onOpenDesktopTabs()
                            }
                            SyncStatTile("Pinned", account.syncedPinnedCount.toString(), Modifier.weight(1f)) {
                                onOpenPinnedApps()
                            }
                            SyncStatTile("QVault", account.syncedVaultCount.toString(), Modifier.weight(1f)) {
                                onOpenQVault()
                            }
                            SyncStatTile("History", account.syncedHistoryCount.toString(), Modifier.weight(1f)) {
                                onOpenHistory()
                            }
                        }

                        if (!account.error.isNullOrBlank()) {
                            Text(account.error, color = qColors.dangerRed, fontSize = 12.sp)
                        }

                        if (!hasNotificationPermission && syncPrefs.pushNotificationsEnabled) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .glassCard(
                                        shape = RoundedCornerShape(14.dp),
                                        backgroundColor = qColors.dangerRed.copy(alpha = 0.12f),
                                        borderColor = qColors.dangerRed.copy(alpha = 0.35f),
                                    )
                                    .padding(horizontal = 12.dp, vertical = 10.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(10.dp),
                            ) {
                                Text(
                                    text = notificationBlockMessage ?: "Notifications blocked by Android — allow to get QSync tab alerts",
                                    color = qColors.textPrimary,
                                    fontSize = 11.sp,
                                    lineHeight = 14.sp,
                                    modifier = Modifier.weight(1f),
                                )
                                Box(
                                    modifier = Modifier
                                        .glassCard(
                                            shape = RoundedCornerShape(999.dp),
                                            backgroundColor = qColors.spaceAccent.copy(alpha = 0.22f),
                                            borderColor = qColors.spaceAccent.copy(alpha = 0.50f),
                                        )
                                        .bounceClick { onRequestNotificationPermission() }
                                        .padding(horizontal = 10.dp, vertical = 6.dp),
                                ) {
                                    Text("Allow", color = qColors.spaceAccent, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                                }
                            }
                        }

                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Box(
                                modifier = Modifier
                                    .weight(1f)
                                    .glassCard(
                                        shape = RoundedCornerShape(14.dp),
                                        backgroundColor = qColors.spaceAccent.copy(alpha = 0.20f),
                                        borderColor = qColors.spaceAccent.copy(alpha = 0.52f),
                                    )
                                    .bounceClick(enabled = !account.isSyncing) { onSyncNow() }
                                    .padding(vertical = 12.dp),
                                contentAlignment = Alignment.Center,
                            ) {
                                if (account.isSyncing) {
                                    CircularProgressIndicator(modifier = Modifier.size(16.dp), strokeWidth = 2.dp, color = qColors.spaceAccent)
                                } else {
                                    Text("Sync Now", color = qColors.spaceAccent, fontSize = 13.sp, fontWeight = FontWeight.Bold)
                                }
                            }
                            Row(
                                modifier = Modifier
                                    .glassCard(
                                        shape = RoundedCornerShape(14.dp),
                                        backgroundColor = qColors.surfaceCard,
                                        borderColor = qColors.uniformBorder,
                                    )
                                    .bounceClick(enabled = !account.isSyncing) { onPushPinnedSites() }
                                    .padding(horizontal = 14.dp, vertical = 12.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Icon(Icons.Rounded.Upload, contentDescription = null, tint = qColors.spaceAccent, modifier = Modifier.size(15.dp))
                                Spacer(Modifier.width(5.dp))
                                Text("Push Pins", color = qColors.textPrimary, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                            }
                        }

                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .glassCard(
                                    shape = RoundedCornerShape(14.dp),
                                    backgroundColor = qColors.dangerRed.copy(alpha = 0.12f),
                                    borderColor = qColors.dangerRed.copy(alpha = 0.35f),
                                )
                                .bounceClick { showSignOutConfirm = true }
                                .padding(vertical = 11.dp),
                            contentAlignment = Alignment.Center,
                        ) {
                            Text("Sign Out", color = qColors.dangerRed, fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold)
                        }
                    }

                    QSyncSheetTab.DEVICES -> {
                        val effectiveSelfName = currentDeviceName.trim().ifBlank { QSyncClient.defaultAndroidDeviceName() }
                        var editingSelf by remember { mutableStateOf(false) }
                        var selfDraft by remember(effectiveSelfName) { mutableStateOf(effectiveSelfName) }
                        var editingDevId by remember { mutableStateOf<String?>(null) }
                        var devDraft by remember { mutableStateOf("") }

                        SyncCategoryHeader("THIS DEVICE")
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .glassCard(
                                    shape = RoundedCornerShape(16.dp),
                                    backgroundColor = qColors.surfaceCard,
                                    borderColor = qColors.uniformBorder,
                                )
                                .padding(12.dp),
                            verticalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(10.dp),
                            ) {
                                Box(
                                    modifier = Modifier
                                        .size(34.dp)
                                        .glassCard(
                                            shape = RoundedCornerShape(10.dp),
                                            backgroundColor = qColors.spaceAccent.copy(alpha = 0.16f),
                                            borderColor = qColors.spaceAccent.copy(alpha = 0.40f),
                                        ),
                                    contentAlignment = Alignment.Center,
                                ) {
                                    Icon(Icons.Rounded.Smartphone, contentDescription = null, tint = qColors.spaceAccent, modifier = Modifier.size(18.dp))
                                }
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(
                                        text = effectiveSelfName,
                                        color = qColors.textPrimary,
                                        fontSize = 13.5.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        maxLines = 1,
                                    )
                                    Text(
                                        text = "Android • Active now",
                                        color = qColors.textSecondary,
                                        fontSize = 11.sp,
                                    )
                                }
                                Box(
                                    modifier = Modifier
                                        .glassCard(
                                            shape = RoundedCornerShape(999.dp),
                                            backgroundColor = qColors.surfaceElevated,
                                            borderColor = qColors.uniformBorder,
                                        )
                                        .bounceClick {
                                            editingSelf = !editingSelf
                                            selfDraft = effectiveSelfName
                                        }
                                        .padding(horizontal = 10.dp, vertical = 6.dp),
                                ) {
                                    Text(if (editingSelf) "Cancel" else "Rename", color = qColors.spaceAccent, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
                                }
                            }
                            AnimatedVisibility(visible = editingSelf) {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Box(modifier = Modifier.weight(1f)) {
                                        QSyncField(value = selfDraft, onValueChange = { selfDraft = it }, placeholder = "Device name")
                                    }
                                    Box(
                                        modifier = Modifier
                                            .size(38.dp)
                                            .glassCard(
                                                shape = RoundedCornerShape(12.dp),
                                                backgroundColor = qColors.spaceAccent.copy(alpha = 0.22f),
                                                borderColor = qColors.spaceAccent.copy(alpha = 0.52f),
                                            )
                                            .bounceClick {
                                                onSetCurrentDeviceName(selfDraft)
                                                editingSelf = false
                                            },
                                        contentAlignment = Alignment.Center,
                                    ) {
                                        Icon(Icons.Rounded.Check, contentDescription = "Save", tint = qColors.spaceAccent, modifier = Modifier.size(16.dp))
                                    }
                                }
                            }
                        }

                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            SyncCategoryHeader("CONNECTED DEVICES (${syncedDevices.size})")
                            Box(
                                modifier = Modifier
                                    .glassCard(
                                        shape = RoundedCornerShape(999.dp),
                                        backgroundColor = qColors.spaceAccent.copy(alpha = 0.16f),
                                        borderColor = qColors.spaceAccent.copy(alpha = 0.42f),
                                    )
                                    .bounceClick { onSendCurrentTabToDevice(null) }
                                    .padding(horizontal = 10.dp, vertical = 5.dp),
                            ) {
                                Text("Send to All", color = qColors.spaceAccent, fontSize = 10.5.sp, fontWeight = FontWeight.SemiBold)
                            }
                        }

                        if (syncedDevices.isEmpty()) {
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .glassCard(
                                        shape = RoundedCornerShape(16.dp),
                                        backgroundColor = qColors.surfaceCard,
                                        borderColor = qColors.uniformBorder,
                                    )
                                    .padding(16.dp),
                                contentAlignment = Alignment.Center,
                            ) {
                                Text(
                                    text = "No other devices found yet. Sync QBrowse on Windows, Linux, or macOS to manage and send tabs.",
                                    color = qColors.textSecondary,
                                    fontSize = 11.5.sp,
                                    lineHeight = 16.sp,
                                )
                            }
                        } else {
                            syncedDevices.forEach { dev ->
                                val devIcon = when (dev.platform.lowercase()) {
                                    "android", "ios" -> Icons.Rounded.Smartphone
                                    "linux" -> Icons.Rounded.Terminal
                                    "macos" -> Icons.Rounded.LaptopMac
                                    else -> Icons.Rounded.Computer
                                }
                                val isEditingThis = editingDevId == dev.deviceId
                                val diffMin = ((System.currentTimeMillis() - dev.lastSyncedMs) / 60_000L).coerceAtLeast(0L)
                                val relTime = when {
                                    dev.lastSyncedMs <= 0L -> "Never"
                                    diffMin < 1L -> "Just now"
                                    diffMin < 60L -> "${diffMin}m ago"
                                    diffMin < 1440L -> "${diffMin / 60L}h ago"
                                    else -> "${diffMin / 1440L}d ago"
                                }

                                Column(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .glassCard(
                                            shape = RoundedCornerShape(16.dp),
                                            backgroundColor = qColors.surfaceCard,
                                            borderColor = qColors.uniformBorder,
                                        )
                                        .padding(12.dp),
                                    verticalArrangement = Arrangement.spacedBy(8.dp),
                                ) {
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                                    ) {
                                        Box(
                                            modifier = Modifier
                                                .size(34.dp)
                                                .glassCard(
                                                    shape = RoundedCornerShape(10.dp),
                                                    backgroundColor = qColors.surfaceElevated,
                                                    borderColor = qColors.uniformBorder,
                                                ),
                                            contentAlignment = Alignment.Center,
                                        ) {
                                            Icon(devIcon, contentDescription = null, tint = qColors.spaceAccent, modifier = Modifier.size(18.dp))
                                        }
                                        Column(modifier = Modifier.weight(1f)) {
                                            Text(
                                                text = dev.deviceName,
                                                color = qColors.textPrimary,
                                                fontSize = 13.sp,
                                                fontWeight = FontWeight.SemiBold,
                                                maxLines = 1,
                                            )
                                            Text(
                                                text = "${dev.osLabel} • $relTime • ${dev.tabCount} tabs",
                                                color = qColors.textSecondary,
                                                fontSize = 10.5.sp,
                                                maxLines = 1,
                                            )
                                        }
                                    }
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                                    ) {
                                        Row(
                                            modifier = Modifier
                                                .weight(1f)
                                                .glassCard(
                                                    shape = RoundedCornerShape(10.dp),
                                                    backgroundColor = qColors.spaceAccent.copy(alpha = 0.16f),
                                                    borderColor = qColors.spaceAccent.copy(alpha = 0.40f),
                                                )
                                                .bounceClick { onSendCurrentTabToDevice(dev) }
                                                .padding(vertical = 7.dp),
                                            horizontalArrangement = Arrangement.Center,
                                            verticalAlignment = Alignment.CenterVertically,
                                        ) {
                                            Icon(Icons.Rounded.Send, contentDescription = null, tint = qColors.spaceAccent, modifier = Modifier.size(13.dp))
                                            Spacer(Modifier.width(4.dp))
                                            Text("Send Tab", color = qColors.spaceAccent, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
                                        }
                                        Box(
                                            modifier = Modifier
                                                .glassCard(
                                                    shape = RoundedCornerShape(10.dp),
                                                    backgroundColor = qColors.surfaceElevated,
                                                    borderColor = qColors.uniformBorder,
                                                )
                                                .bounceClick {
                                                    if (isEditingThis) {
                                                        editingDevId = null
                                                    } else {
                                                        editingDevId = dev.deviceId
                                                        devDraft = dev.deviceName
                                                    }
                                                }
                                                .padding(horizontal = 10.dp, vertical = 7.dp),
                                            contentAlignment = Alignment.Center,
                                        ) {
                                            Icon(
                                                imageVector = if (isEditingThis) Icons.Rounded.Close else Icons.Rounded.Edit,
                                                contentDescription = "Rename",
                                                tint = qColors.textSecondary,
                                                modifier = Modifier.size(14.dp),
                                            )
                                        }
                                        Box(
                                            modifier = Modifier
                                                .glassCard(
                                                    shape = RoundedCornerShape(10.dp),
                                                    backgroundColor = qColors.dangerRed.copy(alpha = 0.12f),
                                                    borderColor = qColors.dangerRed.copy(alpha = 0.30f),
                                                )
                                                .bounceClick { onRemoveRemoteDevice(dev.deviceId) }
                                                .padding(horizontal = 10.dp, vertical = 7.dp),
                                            contentAlignment = Alignment.Center,
                                        ) {
                                            Icon(Icons.Rounded.DeleteOutline, contentDescription = "Remove", tint = qColors.dangerRed, modifier = Modifier.size(14.dp))
                                        }
                                    }
                                    AnimatedVisibility(visible = isEditingThis) {
                                        Row(
                                            modifier = Modifier.fillMaxWidth(),
                                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                                            verticalAlignment = Alignment.CenterVertically,
                                        ) {
                                            Box(modifier = Modifier.weight(1f)) {
                                                QSyncField(value = devDraft, onValueChange = { devDraft = it }, placeholder = "Device name")
                                            }
                                            Box(
                                                modifier = Modifier
                                                    .size(38.dp)
                                                    .glassCard(
                                                        shape = RoundedCornerShape(12.dp),
                                                        backgroundColor = qColors.spaceAccent.copy(alpha = 0.22f),
                                                        borderColor = qColors.spaceAccent.copy(alpha = 0.52f),
                                                    )
                                                    .bounceClick {
                                                        onRenameRemoteDevice(dev.deviceId, devDraft)
                                                        editingDevId = null
                                                    },
                                                contentAlignment = Alignment.Center,
                                            ) {
                                                Icon(Icons.Rounded.Check, contentDescription = "Save", tint = qColors.spaceAccent, modifier = Modifier.size(16.dp))
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }

                    QSyncSheetTab.SETTINGS -> {
                        SyncCategoryHeader("DATA CATEGORIES")
                        SyncToggleRow("Open Tabs (Desktop ↔ Mobile)", syncPrefs.syncTabs) { v ->
                            onUpdateSyncPrefs { it.copy(syncTabs = v) }
                        }
                        SyncToggleRow("Pinned Apps & Shortcuts", syncPrefs.syncPinnedApps) { v ->
                            onUpdateSyncPrefs { it.copy(syncPinnedApps = v) }
                        }
                        SyncToggleRow("QVault (Logins, 2FA & Passkeys)", syncPrefs.syncVault) { v ->
                            onUpdateSyncPrefs { it.copy(syncVault = v) }
                        }
                        SyncToggleRow("Browsing History", syncPrefs.syncHistory) { v ->
                            onUpdateSyncPrefs { it.copy(syncHistory = v) }
                        }

                        Spacer(Modifier.height(2.dp))
                        SyncCategoryHeader("SETTINGS & THEME")
                        SyncToggleRow("Appearance (Accent & Wallpapers)", syncPrefs.syncAppearance) { v ->
                            onUpdateSyncPrefs { it.copy(syncAppearance = v) }
                        }
                        SyncToggleRow("Shield Rules", syncPrefs.syncShieldAndDark) { v ->
                            onUpdateSyncPrefs { it.copy(syncShieldAndDark = v) }
                        }
                        SyncToggleRow("Smart Dark Mode Sync", syncPrefs.syncSmartDark) { v ->
                            onUpdateSyncPrefs { it.copy(syncSmartDark = v) }
                        }
                        SyncToggleRow("Search Engine", syncPrefs.syncSearchEngine) { v ->
                            onUpdateSyncPrefs { it.copy(syncSearchEngine = v) }
                        }

                        Spacer(Modifier.height(2.dp))
                        SyncCategoryHeader("AUTOMATION")
                        SyncToggleRow("Auto-Sync on App Launch", syncPrefs.autoSyncOnLaunch) { v ->
                            onUpdateSyncPrefs { it.copy(autoSyncOnLaunch = v) }
                        }
                        SyncToggleRow("Share Mobile Tabs to Desktop", syncPrefs.pushMobileTabs) { v ->
                            onUpdateSyncPrefs { it.copy(pushMobileTabs = v) }
                        }
                        SyncToggleRow("Mobile Push Notifications", syncPrefs.pushNotificationsEnabled) { v ->
                            onTogglePushNotifications(v)
                        }
                        if (!hasNotificationPermission && syncPrefs.pushNotificationsEnabled) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .glassCard(
                                        shape = RoundedCornerShape(14.dp),
                                        backgroundColor = qColors.dangerRed.copy(alpha = 0.12f),
                                        borderColor = qColors.dangerRed.copy(alpha = 0.35f),
                                    )
                                    .padding(horizontal = 12.dp, vertical = 10.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(10.dp),
                            ) {
                                Text(
                                    text = notificationBlockMessage ?: "Notifications blocked by Android — allow to get QSync tab alerts",
                                    color = qColors.textPrimary,
                                    fontSize = 11.sp,
                                    lineHeight = 14.sp,
                                    modifier = Modifier.weight(1f),
                                )
                                Box(
                                    modifier = Modifier
                                        .glassCard(
                                            shape = RoundedCornerShape(999.dp),
                                            backgroundColor = qColors.spaceAccent.copy(alpha = 0.22f),
                                            borderColor = qColors.spaceAccent.copy(alpha = 0.50f),
                                        )
                                        .bounceClick { onRequestNotificationPermission() }
                                        .padding(horizontal = 10.dp, vertical = 6.dp),
                                ) {
                                    Text("Allow", color = qColors.spaceAccent, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                                }
                            }
                        }
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .glassCard(
                                    shape = RoundedCornerShape(14.dp),
                                    backgroundColor = qColors.surfaceCard,
                                    borderColor = qColors.uniformBorder,
                                )
                                .bounceClick { onSendTestNotification() }
                                .padding(vertical = 10.dp),
                            contentAlignment = Alignment.Center,
                        ) {
                            Text(
                                text = "Send Test Notification",
                                color = qColors.spaceAccent,
                                fontSize = 12.sp,
                                fontWeight = FontWeight.SemiBold,
                            )
                        }

                        Spacer(Modifier.height(2.dp))
                        SyncCategoryHeader("AUTO-CLEAR INACTIVE DEVICE TABS")
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            listOf(1 to "1h", 6 to "6h", 24 to "24h", 168 to "7d", 0 to "Never").forEach { (hours, label) ->
                                val selected = syncPrefs.staleDeviceTabsHours == hours
                                Box(
                                    modifier = Modifier
                                        .weight(1f)
                                        .glassCard(
                                            shape = RoundedCornerShape(12.dp),
                                            backgroundColor = if (selected) qColors.spaceAccent.copy(alpha = 0.22f) else qColors.surfaceCard,
                                            borderColor = if (selected) qColors.spaceAccent else qColors.uniformBorder,
                                        )
                                        .bounceClick {
                                            onUpdateSyncPrefs { it.copy(staleDeviceTabsHours = hours) }
                                        }
                                        .padding(vertical = 8.dp),
                                    contentAlignment = Alignment.Center,
                                ) {
                                    Text(
                                        text = label,
                                        color = if (selected) qColors.spaceAccent else qColors.textPrimary,
                                        fontSize = 11.5.sp,
                                        fontWeight = FontWeight.SemiBold,
                                    )
                                }
                            }
                        }
                    }
                }
                }
                }
            } else {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .glassCard(
                            shape = RoundedCornerShape(16.dp),
                            backgroundColor = qColors.surfaceCard,
                            borderColor = qColors.uniformBorder,
                        )
                        .padding(12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Icon(Icons.Rounded.Security, contentDescription = null, tint = qColors.spaceAccent, modifier = Modifier.size(20.dp))
                    Spacer(Modifier.width(10.dp))
                    Text(
                        text = "Sign in with your QBrowse Desktop account to sync tabs, pinned apps, QVault, wallpapers, and settings encrypted with AES-256-GCM.",
                        color = qColors.textSecondary,
                        fontSize = 11.5.sp,
                        lineHeight = 16.sp,
                    )
                }

                SlidingPillSwitcher(
                    items = listOf(false to "Sign In", true to "Create Account"),
                    selected = isSignUp,
                    onSelect = { isSignUp = it },
                    modifier = Modifier.fillMaxWidth(),
                    heightDp = 36,
                )

                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    QSyncField(value = email, onValueChange = { email = it }, placeholder = "Email")
                    QSyncField(value = password, onValueChange = { password = it }, placeholder = "Account Password", isPassword = true)
                    QSyncField(
                        value = passphrase,
                        onValueChange = { passphrase = it },
                        placeholder = "Encryption Passphrase (optional, defaults to password)",
                        isPassword = true,
                    )
                }

                if (!account.error.isNullOrBlank()) {
                    Text(account.error, color = qColors.dangerRed, fontSize = 12.sp)
                }

                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .glassCard(
                            shape = RoundedCornerShape(16.dp),
                            backgroundColor = qColors.spaceAccent.copy(alpha = 0.20f),
                            borderColor = qColors.spaceAccent.copy(alpha = 0.52f),
                        )
                        .bounceClick(enabled = !account.isSyncing && email.isNotBlank() && password.isNotBlank()) {
                            onSignIn(email, password, passphrase, isSignUp)
                        }
                        .padding(vertical = 13.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    if (account.isSyncing) {
                        CircularProgressIndicator(modifier = Modifier.size(18.dp), strokeWidth = 2.dp, color = qColors.spaceAccent)
                    } else {
                        Text(
                            text = if (isSignUp) "Create QSync Account" else "Sign In & Sync",
                            color = qColors.spaceAccent,
                            fontSize = 14.sp,
                            fontWeight = FontWeight.Bold,
                        )
                    }
                }
            }
        }
    }
    }
    if (showSignOutConfirm) {
        GlassModalDialog(
            title = "Sign out of QSync?",
            onDismiss = { showSignOutConfirm = false },
            hazeState = dialogHazeState,
            confirmLabel = "Sign Out",
            dismissLabel = com.qbrowse.android.i18n.LocalQStrings.current.cancel,
            onConfirm = {
                showSignOutConfirm = false
                onSignOut()
            },
        ) {
            Text(
                text = "Your local tabs and bookmarks stay on this device, but cloud sync will pause until you sign in again.",
                color = qColors.textSecondary,
                fontSize = 13.sp,
            )
        }
    }
    }
}

@Composable
private fun SyncCategoryHeader(title: String) {
    val qColors = LocalQBrowseColors.current
    Text(
        text = title,
        color = qColors.textSecondary,
        fontSize = 10.sp,
        fontWeight = FontWeight.Bold,
        letterSpacing = 0.8.sp,
    )
}

@Composable
private fun SyncToggleRow(label: String, checked: Boolean, onCheckedChange: (Boolean) -> Unit) {
    val qColors = LocalQBrowseColors.current
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .glassCard(
                shape = RoundedCornerShape(14.dp),
                backgroundColor = qColors.surfaceCard,
                borderColor = qColors.uniformBorder,
            )
            .padding(horizontal = 12.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        Text(label, color = qColors.textPrimary, fontSize = 12.5.sp, modifier = Modifier.weight(1f))
        QBrowseSwitch(checked = checked, onCheckedChange = onCheckedChange)
    }
}

@Composable
private fun SyncStatTile(
    label: String,
    value: String,
    modifier: Modifier = Modifier,
    onClick: () -> Unit = {},
) {
    val qColors = LocalQBrowseColors.current
    Column(
        modifier = modifier
            .glassCard(
                shape = RoundedCornerShape(14.dp),
                backgroundColor = qColors.surfaceCard,
                borderColor = qColors.uniformBorder,
            )
            .bounceClick { onClick() }
            .padding(vertical = 10.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(value, color = qColors.spaceAccent, fontSize = 15.sp, fontWeight = FontWeight.Bold)
        Text(label, color = qColors.textSecondary, fontSize = 10.5.sp)
    }
}

@Composable
private fun QSyncField(
    value: String,
    onValueChange: (String) -> Unit,
    placeholder: String,
    isPassword: Boolean = false,
) {
    val qColors = LocalQBrowseColors.current
    var showSecret by remember { mutableStateOf(false) }
    val fieldTextStyle = TextStyle(
        color = qColors.textPrimary,
        fontSize = 13.sp,
        lineHeight = 18.sp,
        platformStyle = PlatformTextStyle(includeFontPadding = false),
    )
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .glassCard(
                shape = RoundedCornerShape(14.dp),
                backgroundColor = qColors.surfaceCard,
                borderColor = qColors.uniformBorder,
            )
            .padding(horizontal = 14.dp, vertical = 11.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        BasicTextField(
            value = value,
            onValueChange = onValueChange,
            singleLine = true,
            visualTransformation = if (isPassword && !showSecret) PasswordVisualTransformation() else VisualTransformation.None,
            textStyle = fieldTextStyle,
            cursorBrush = SolidColor(qColors.spaceAccent),
            modifier = Modifier.weight(1f),
            decorationBox = { innerTextField ->
                Box(
                    modifier = Modifier.fillMaxWidth(),
                    contentAlignment = Alignment.CenterStart,
                ) {
                    if (value.isEmpty()) {
                        Text(
                            text = placeholder,
                            style = fieldTextStyle.copy(color = qColors.textSecondary),
                            maxLines = 1,
                        )
                    }
                    innerTextField()
                }
            },
        )
        if (isPassword) {
            IconButton(onClick = { showSecret = !showSecret }, modifier = Modifier.size(22.dp)) {
                Icon(
                    imageVector = if (showSecret) Icons.Rounded.VisibilityOff else Icons.Rounded.Visibility,
                    contentDescription = "Toggle visibility",
                    tint = qColors.textSecondary,
                    modifier = Modifier.size(16.dp),
                )
            }
        }
    }
}
