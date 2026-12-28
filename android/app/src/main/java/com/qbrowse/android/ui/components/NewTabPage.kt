package com.qbrowse.android.ui.components

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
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
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.ui.unit.IntOffset
import kotlin.math.abs
import kotlin.math.roundToInt
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowLeft
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowRight
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.Delete
import androidx.compose.material.icons.rounded.Person
import androidx.compose.material.icons.rounded.Shield
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.PlatformTextStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.qbrowse.android.R
import com.qbrowse.android.model.AddressBarPosition
import com.qbrowse.android.model.PinnedSite
import com.qbrowse.android.model.CustomSpace
import com.qbrowse.android.model.QSyncAccountState
import com.qbrowse.android.model.QSyncProfile
import com.qbrowse.android.model.SpaceCustomization
import com.qbrowse.android.model.SpaceType
import com.qbrowse.android.model.WallpaperConfig
import com.qbrowse.android.model.displayLabel
import com.qbrowse.android.theme.LocalQBrowseColors
import com.qbrowse.android.theme.bounceClick
import com.qbrowse.android.theme.glassCard
import com.qbrowse.android.theme.liquidGlassSurface
import com.qbrowse.android.theme.qStatusBarsPadding
import com.qbrowse.android.ui.rememberQBrowseHaptics
import com.qbrowse.android.ui.sheets.GlassModalDialog
import kotlinx.coroutines.delay
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

@OptIn(ExperimentalLayoutApi::class, ExperimentalFoundationApi::class)
@Composable
fun NewTabPage(
    space: SpaceType,
    torActive: Boolean,
    wallpaper: WallpaperConfig,
    pinnedSites: List<PinnedSite>,
    shieldEnabled: Boolean,
    totalBlockedCount: Long = 0L,
    httpsOnly: Boolean = true,
    use24HourClock: Boolean = true,
    addressBarPosition: AddressBarPosition = AddressBarPosition.BOTTOM,
    qSyncAccount: QSyncAccountState,
    qSyncProfile: QSyncProfile = QSyncProfile(),
    spaceCustomizations: Map<SpaceType, SpaceCustomization> = emptyMap(),
    customSpaces: List<CustomSpace> = CustomSpace.DEFAULT_SPACES,
    activeSpaceId: String = CustomSpace.PERSONAL_ID,
    onOpenUrl: (String) -> Unit,
    onOpenTabSwitcher: () -> Unit,
    onSwitchSpace: (SpaceType) -> Unit = {},
    onSwitchSpaceId: (String) -> Unit = {},
    onOpenQSyncAuth: () -> Unit,
    onToggleClockFormat: () -> Unit = {},
    onToggleShield: () -> Unit = {},
    onOpenShieldSettings: () -> Unit = {},
    onOpenQuickMenu: () -> Unit = {},
    onAddPinnedSite: (title: String, url: String) -> Unit,
    onUpdatePinnedSite: (id: String, title: String, url: String) -> Unit,
    onRemovePinnedSite: (id: String) -> Unit,
    onMovePinnedSite: (id: String, delta: Int) -> Unit,
    modifier: Modifier = Modifier,
) {
    val qColors = LocalQBrowseColors.current
    val haptics = rememberQBrowseHaptics()

    var showAddDialog by remember { mutableStateOf(false) }
    var editingSite by remember { mutableStateOf<PinnedSite?>(null) }
    var entered by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) { entered = true }

    val heroAlpha by animateFloatAsState(
        targetValue = if (entered) 1f else 0f,
        animationSpec = tween(180),
        label = "ntpHeroAlpha",
    )
    val heroOffsetY by animateFloatAsState(
        targetValue = if (entered) 0f else 18f,
        animationSpec = spring(dampingRatio = 0.84f, stiffness = 620f),
        label = "ntpHeroY",
    )

    Box(modifier = modifier.fillMaxSize()) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .qStatusBarsPadding()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 22.dp, vertical = 18.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            if (addressBarPosition == AddressBarPosition.TOP) {
                Spacer(Modifier.height(62.dp))
            }
            // Top bar: Space pill (left, swipeable Personal <-> Work) + QSync Account pill (right)
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                var spaceDragX by remember { mutableFloatStateOf(0f) }
                val animatedSpaceOffset by animateFloatAsState(
                    targetValue = (spaceDragX * 0.45f).coerceIn(-24f, 24f),
                    animationSpec = spring(dampingRatio = 0.82f, stiffness = 540f),
                    label = "spacePillDrag",
                )
                Row(
                    modifier = Modifier
                        .offset { IntOffset(animatedSpaceOffset.roundToInt(), 0) }
                        .liquidGlassSurface(
                            shape = RoundedCornerShape(999.dp),
                            backgroundColor = qColors.wallpaperCard,
                            borderColor = qColors.uniformBorder,
                            blurRadius = 24.dp,
                        )
                        .pointerInput(activeSpaceId, customSpaces) {
                            detectHorizontalDragGestures(
                                onDragStart = { spaceDragX = 0f },
                                onDragCancel = { spaceDragX = 0f },
                                onDragEnd = {
                                    if (abs(spaceDragX) > 36f && customSpaces.isNotEmpty()) {
                                        haptics.segmentSwitch()
                                        val curIdx = customSpaces.indexOfFirst { it.id == activeSpaceId }
                                        val nextIdx = if (curIdx < 0) {
                                            0
                                        } else if (spaceDragX > 0f) {
                                            (curIdx - 1 + customSpaces.size) % customSpaces.size
                                        } else {
                                            (curIdx + 1) % customSpaces.size
                                        }
                                        onSwitchSpaceId(customSpaces[nextIdx].id)
                                    }
                                    spaceDragX = 0f
                                },
                                onHorizontalDrag = { change, dragAmount ->
                                    change.consume()
                                    spaceDragX += dragAmount
                                },
                            )
                        }
                        .bounceClick { onOpenTabSwitcher() }
                        .padding(horizontal = 12.dp, vertical = 7.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    val activeCustom = customSpaces.firstOrNull { it.id == activeSpaceId }
                    val spaceIcon = when {
                        torActive -> QBrowseIcons.TorOnion
                        space == SpaceType.GHOST -> spaceIconVector(SpaceType.GHOST, spaceCustomizations[SpaceType.GHOST]?.iconId)
                        activeCustom != null -> spaceIconForName(activeCustom.icon, activeCustom.id)
                        else -> spaceIconVector(space, spaceCustomizations[space]?.iconId)
                    }
                    val spaceLabel = when {
                        space == SpaceType.GHOST -> space.displayLabel(spaceCustomizations)
                        activeCustom != null -> activeCustom.name
                        else -> space.displayLabel(spaceCustomizations)
                    }
                    Icon(
                        imageVector = spaceIcon,
                        contentDescription = null,
                        tint = if (torActive) qColors.torPurple else qColors.spaceAccent,
                        modifier = Modifier.size(14.dp),
                    )
                    Spacer(Modifier.width(7.dp))
                    AnimatedContent(
                        targetState = if (torActive) "$spaceLabel • Tor" else spaceLabel,
                        transitionSpec = {
                            fadeIn(tween(160)) togetherWith fadeOut(tween(120))
                        },
                        label = "spacePillText",
                    ) { label ->
                        Text(
                            text = label,
                            color = qColors.textPrimary,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold,
                        )
                    }
                }

                Row(
                    modifier = Modifier
                        .liquidGlassSurface(
                            shape = RoundedCornerShape(999.dp),
                            backgroundColor = qColors.wallpaperCard,
                            borderColor = if (qSyncAccount.isSignedIn) qColors.spaceAccent.copy(alpha = 0.5f) else qColors.uniformBorder,
                            blurRadius = 24.dp,
                        )
                        .bounceClick { onOpenQSyncAuth() }
                        .padding(horizontal = 11.dp, vertical = 6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    if (qSyncAccount.isSignedIn) {
                        QSyncAvatar(
                            profile = qSyncProfile,
                            size = 20.dp,
                            displayName = qSyncProfile.resolvedDisplayName(qSyncAccount.email),
                        )
                        Spacer(Modifier.width(7.dp))
                        Text(
                            text = qSyncProfile.resolvedDisplayName(qSyncAccount.email).take(14),
                            color = qColors.textPrimary,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Medium,
                        )
                    } else {
                        Icon(
                            imageVector = QBrowseIcons.User,
                            contentDescription = "QSync Sign In",
                            tint = qColors.spaceAccent,
                            modifier = Modifier.size(15.dp),
                        )
                        Spacer(Modifier.width(6.dp))
                        Text(
                            text = "QSync",
                            color = qColors.textPrimary,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Medium,
                        )
                    }
                }
            }

            Spacer(Modifier.height(42.dp))

            Column(
                horizontalAlignment = Alignment.CenterHorizontally,
                modifier = Modifier.graphicsLayer {
                    alpha = heroAlpha
                    translationY = heroOffsetY
                },
            ) {
                // Desktop QBrowse Hero Clock + Subtle Brand Mark (interactive)
                Row(
                    modifier = Modifier
                        .clip(RoundedCornerShape(999.dp))
                        .bounceClick { onOpenQuickMenu() }
                        .padding(horizontal = 10.dp, vertical = 4.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(7.dp),
                ) {
                    Image(
                        painter = painterResource(id = R.drawable.qbrowse_logo),
                        contentDescription = "QBrowse Logo",
                        modifier = Modifier
                            .size(20.dp)
                            .clip(RoundedCornerShape(6.dp)),
                    )
                    Text(
                        text = "QBrowse",
                        color = qColors.textPrimary.copy(alpha = 0.78f),
                        fontSize = 13.sp,
                        fontWeight = FontWeight.SemiBold,
                        letterSpacing = 0.5.sp,
                    )
                }
                Spacer(Modifier.height(6.dp))
                NewTabClockHero(
                    use24HourClock = use24HourClock,
                    onToggleClockFormat = onToggleClockFormat,
                )
            }

            Spacer(Modifier.height(38.dp))

            // Frosted Glass Customizable Pinned Shortcuts Grid with real favicons (space-scoped + animated on space switch)
            AnimatedContent(
                targetState = activeSpaceId,
                transitionSpec = {
                    val fromIdx = customSpaces.indexOfFirst { it.id == initialState }
                    val toIdx = customSpaces.indexOfFirst { it.id == targetState }
                    val dir = if (toIdx >= fromIdx) 1 else -1
                    val easing = CubicBezierEasing(0.22f, 1f, 0.36f, 1f)
                    (slideInHorizontally(
                        animationSpec = tween(200, easing = easing),
                        initialOffsetX = { fullW -> dir * (fullW / 5) },
                    ) + fadeIn(tween(180))) togetherWith (slideOutHorizontally(
                        animationSpec = tween(150, easing = easing),
                        targetOffsetX = { fullW -> -dir * (fullW / 5) },
                    ) + fadeOut(tween(120)))
                },
                label = "ntpPinnedSpaceSlide",
            ) { targetSpaceId ->
                val spacePinnedSites = remember(pinnedSites, targetSpaceId) {
                    if (targetSpaceId.equals(CustomSpace.GHOST_ID, ignoreCase = true)) {
                        pinnedSites.filter { it.effectiveSpaceId.equals(CustomSpace.PERSONAL_ID, ignoreCase = true) }
                    } else {
                        pinnedSites.filter { it.effectiveSpaceId.equals(targetSpaceId, ignoreCase = true) }
                    }
                }
                FlowRow(
                    modifier = Modifier.fillMaxWidth(),
                    maxItemsInEachRow = 4,
                    horizontalArrangement = Arrangement.spacedBy(12.dp, Alignment.CenterHorizontally),
                    verticalArrangement = Arrangement.spacedBy(16.dp),
                ) {
                    spacePinnedSites.forEach { site ->
                        Column(
                            modifier = Modifier
                                .width(74.dp)
                                .clip(RoundedCornerShape(18.dp))
                                .combinedClickable(
                                    onClick = {
                                        haptics.tap()
                                        onOpenUrl(site.url)
                                    },
                                    onLongClick = {
                                        haptics.longPress()
                                        editingSite = site
                                    },
                                )
                                .padding(vertical = 6.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(56.dp)
                                    .glassCard(
                                        shape = RoundedCornerShape(18.dp),
                                        backgroundColor = qColors.wallpaperCard.copy(alpha = 0.72f),
                                        borderColor = qColors.uniformBorder,
                                    ),
                                contentAlignment = Alignment.Center,
                            ) {
                                FaviconImage(
                                    url = site.url,
                                    title = site.title,
                                    size = 30.dp,
                                    cornerRadius = 8.dp,
                                )
                            }
                            Spacer(Modifier.height(7.dp))
                            Text(
                                text = site.title,
                                color = qColors.textPrimary,
                                fontSize = 11.sp,
                                fontWeight = FontWeight.Medium,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                    }

                    // + Add Shortcut button
                    Column(
                        modifier = Modifier
                            .width(74.dp)
                            .clip(RoundedCornerShape(18.dp))
                            .bounceClick { showAddDialog = true }
                            .padding(vertical = 6.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                    ) {
                        Box(
                            modifier = Modifier
                                .size(56.dp)
                                .glassCard(
                                    shape = RoundedCornerShape(18.dp),
                                    backgroundColor = qColors.wallpaperCard.copy(alpha = 0.72f),
                                    borderColor = qColors.uniformBorder,
                                ),
                            contentAlignment = Alignment.Center,
                        ) {
                            Icon(
                                imageVector = Icons.Rounded.Add,
                                contentDescription = "Add shortcut",
                                tint = qColors.textSecondary,
                                modifier = Modifier.size(22.dp),
                            )
                        }
                        Spacer(Modifier.height(7.dp))
                        Text(
                            text = "Add",
                            color = qColors.textSecondary,
                            fontSize = 11.sp,
                        )
                    }
                }
            }

            Spacer(Modifier.height(110.dp))
        }
    }

    if (showAddDialog) {
        ShortcutEditDialog(
            initialTitle = "",
            initialUrl = "",
            isNew = true,
            onSave = { t, u ->
                onAddPinnedSite(t, u)
                showAddDialog = false
            },
            onDelete = null,
            onMoveLeft = null,
            onMoveRight = null,
            onDismiss = { showAddDialog = false },
        )
    }

    editingSite?.let { site ->
        ShortcutEditDialog(
            initialTitle = site.title,
            initialUrl = site.url,
            isNew = false,
            onSave = { t, u ->
                onUpdatePinnedSite(site.id, t, u)
                editingSite = null
            },
            onDelete = {
                onRemovePinnedSite(site.id)
                editingSite = null
            },
            onMoveLeft = { onMovePinnedSite(site.id, -1) },
            onMoveRight = { onMovePinnedSite(site.id, 1) },
            onDismiss = { editingSite = null },
        )
    }
}

@Composable
private fun ShortcutEditDialog(
    initialTitle: String,
    initialUrl: String,
    isNew: Boolean,
    onSave: (String, String) -> Unit,
    onDelete: (() -> Unit)?,
    onMoveLeft: (() -> Unit)?,
    onMoveRight: (() -> Unit)?,
    onDismiss: () -> Unit,
) {
    val qColors = LocalQBrowseColors.current
    var title by remember(initialTitle) { mutableStateOf(initialTitle) }
    var url by remember(initialUrl) { mutableStateOf(initialUrl) }

    GlassModalDialog(
        title = if (isNew) "Add Shortcut" else "Edit Shortcut",
        onDismiss = onDismiss,
        confirmLabel = "Save",
        confirmEnabled = url.isNotBlank(),
        onConfirm = { if (url.isNotBlank()) onSave(title, url) },
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            DialogTextInput(value = title, onValueChange = { title = it }, placeholder = "Title (e.g. YouTube)")
            DialogTextInput(value = url, onValueChange = { url = it }, placeholder = "URL (e.g. youtube.com)")
            if (!isNew && onMoveLeft != null && onMoveRight != null && onDelete != null) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Box(
                            modifier = Modifier
                                .glassCard(shape = RoundedCornerShape(10.dp), backgroundColor = qColors.surfaceCard)
                                .bounceClick { onMoveLeft() }
                                .padding(8.dp),
                        ) {
                            Icon(Icons.AutoMirrored.Rounded.KeyboardArrowLeft, contentDescription = "Move left", tint = qColors.textPrimary, modifier = Modifier.size(18.dp))
                        }
                        Box(
                            modifier = Modifier
                                .glassCard(shape = RoundedCornerShape(10.dp), backgroundColor = qColors.surfaceCard)
                                .bounceClick { onMoveRight() }
                                .padding(8.dp),
                        ) {
                            Icon(Icons.AutoMirrored.Rounded.KeyboardArrowRight, contentDescription = "Move right", tint = qColors.textPrimary, modifier = Modifier.size(18.dp))
                        }
                    }
                    Box(
                        modifier = Modifier
                            .glassCard(
                                shape = RoundedCornerShape(10.dp),
                                backgroundColor = qColors.dangerRed.copy(alpha = 0.14f),
                                borderColor = qColors.dangerRed.copy(alpha = 0.4f),
                            )
                            .bounceClick { onDelete() }
                            .padding(horizontal = 10.dp, vertical = 7.dp),
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Icon(Icons.Rounded.Delete, contentDescription = "Remove", tint = qColors.dangerRed, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(4.dp))
                            Text("Remove", color = qColors.dangerRed, fontSize = 12.sp)
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun DialogTextInput(value: String, onValueChange: (String) -> Unit, placeholder: String) {
    val qColors = LocalQBrowseColors.current
    val inputStyle = TextStyle(
        color = qColors.textPrimary,
        fontSize = 13.sp,
        lineHeight = 18.sp,
        platformStyle = PlatformTextStyle(includeFontPadding = false),
    )
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .glassCard(
                shape = RoundedCornerShape(14.dp),
                backgroundColor = qColors.surfaceCard,
                borderColor = qColors.uniformBorder,
            )
            .padding(horizontal = 12.dp, vertical = 11.dp),
        contentAlignment = Alignment.CenterStart,
    ) {
        BasicTextField(
            value = value,
            onValueChange = onValueChange,
            singleLine = true,
            textStyle = inputStyle,
            cursorBrush = SolidColor(qColors.spaceAccent),
            modifier = Modifier.fillMaxWidth(),
            decorationBox = { innerTextField ->
                Box(contentAlignment = Alignment.CenterStart) {
                    if (value.isEmpty()) {
                        Text(placeholder, style = inputStyle.copy(color = qColors.textSecondary))
                    }
                    innerTextField()
                }
            },
        )
    }
}


@Composable
private fun NewTabClockHero(
    use24HourClock: Boolean,
    onToggleClockFormat: () -> Unit,
) {
    val qColors = LocalQBrowseColors.current
    var nowMs by remember { mutableLongStateOf(System.currentTimeMillis()) }

    LaunchedEffect(Unit) {
        while (true) {
            val now = System.currentTimeMillis()
            nowMs = now
            val waitMs = (60_000L - (now % 60_000L) + 120L).coerceIn(1_000L, 60_000L)
            delay(waitMs)
        }
    }

    val timeStr = remember(nowMs / 60_000L, use24HourClock) {
        SimpleDateFormat(if (use24HourClock) "HH:mm" else "h:mm a", Locale.getDefault()).format(Date(nowMs))
    }
    val dateStr = remember(nowMs / 60_000L) {
        SimpleDateFormat("EEEE, MMMM d", Locale.getDefault()).format(Date(nowMs))
    }

    Column(
        modifier = Modifier
            .clip(RoundedCornerShape(22.dp))
            .bounceClick(pressedScale = 0.97f) { onToggleClockFormat() }
            .padding(horizontal = 16.dp, vertical = 4.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        val heroShadow = androidx.compose.ui.graphics.Shadow(
            color = Color.Black.copy(alpha = 0.45f),
            offset = androidx.compose.ui.geometry.Offset(0f, 2f),
            blurRadius = 8f,
        )
        Text(
            text = timeStr,
            color = qColors.textPrimary,
            fontSize = 68.sp,
            fontWeight = FontWeight.Black,
            letterSpacing = (-2.4).sp,
            lineHeight = 72.sp,
            style = TextStyle(shadow = heroShadow),
        )
        Text(
            text = dateStr,
            color = qColors.textPrimary.copy(alpha = 0.80f),
            fontSize = 14.sp,
            fontWeight = FontWeight.Medium,
            style = TextStyle(shadow = heroShadow),
        )
    }
}
