package com.qbrowse.android.ui.sheets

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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.AddLink
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.qbrowse.android.theme.LocalQBrowseColors
import com.qbrowse.android.theme.bounceClick
import com.qbrowse.android.theme.glassCard
import com.qbrowse.android.ui.components.QBrowseIcons
import com.qbrowse.android.ui.components.SlidingPillSwitcher
import com.qbrowse.android.ui.rememberQBrowseHaptics

private enum class NotesTab(val label: String) {
    THIS_SITE("This Site"),
    SCRATCHPAD("Scratchpad"),
}

@Composable
fun NotesSheet(
    activeHost: String,
    activeUrl: String,
    siteNote: String,
    globalScratchpad: String,
    onUpdateSiteNote: (String) -> Unit,
    onUpdateGlobalScratchpad: (String) -> Unit,
    onCopiedNotice: (String) -> Unit,
    onDismiss: () -> Unit,
) {
    val qColors = LocalQBrowseColors.current
    val haptics = rememberQBrowseHaptics()
    val clipboard = LocalClipboardManager.current
    val hasSite = activeHost.isNotBlank() && !activeUrl.startsWith("qbrowse://")
    var selectedTab by remember(hasSite) {
        mutableStateOf(if (hasSite) NotesTab.THIS_SITE else NotesTab.SCRATCHPAD)
    }

    val currentText = if (selectedTab == NotesTab.THIS_SITE && hasSite) siteNote else globalScratchpad
    val onTextChange: (String) -> Unit = { next ->
        if (selectedTab == NotesTab.THIS_SITE && hasSite) onUpdateSiteNote(next)
        else onUpdateGlobalScratchpad(next)
    }

    GlassSheetContainer(
        title = "Web Notes",
        onDismiss = onDismiss,
        leadingIcon = {
            Icon(QBrowseIcons.StickyNote, contentDescription = null, tint = qColors.spaceAccent, modifier = Modifier.size(19.dp))
        },
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            if (hasSite) {
                SlidingPillSwitcher(
                    items = NotesTab.entries.map { it to it.label },
                    selected = selectedTab,
                    onSelect = { selectedTab = it },
                    modifier = Modifier.fillMaxWidth(),
                    heightDp = 36,
                    fontSizeSp = 11.5f,
                )
            }

            Text(
                text = if (selectedTab == NotesTab.THIS_SITE && hasSite) "SITE NOTE • $activeHost" else "GLOBAL SCRATCHPAD",
                color = qColors.textSecondary,
                fontSize = 10.sp,
                fontWeight = FontWeight.Bold,
                letterSpacing = 0.8.sp,
            )

            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(230.dp)
                    .glassCard(shape = RoundedCornerShape(16.dp), backgroundColor = qColors.surfaceCard)
                    .padding(14.dp)
                    .verticalScroll(rememberScrollState()),
            ) {
                if (currentText.isEmpty()) {
                    Text(
                        text = if (selectedTab == NotesTab.THIS_SITE && hasSite) {
                            "Jot down notes for $activeHost…"
                        } else {
                            "Quick scratchpad synced locally across tabs…"
                        },
                        color = qColors.textSecondary,
                        fontSize = 13.sp,
                    )
                }
                BasicTextField(
                    value = currentText,
                    onValueChange = onTextChange,
                    textStyle = TextStyle(color = qColors.textPrimary, fontSize = 13.sp, lineHeight = 20.sp),
                    cursorBrush = SolidColor(qColors.spaceAccent),
                    modifier = Modifier.fillMaxWidth(),
                )
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                val words = remember(currentText) {
                    currentText.trim().split(Regex("\\s+")).count { it.isNotBlank() }
                }
                Text(
                    text = "${currentText.length} chars • $words words",
                    color = qColors.textSecondary,
                    fontSize = 11.sp,
                )

                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    if (hasSite && activeUrl.isNotBlank()) {
                        NoteActionPill("+ URL", Icons.Rounded.AddLink) {
                            haptics.tap()
                            val sep = if (currentText.isBlank() || currentText.endsWith("\n")) "" else "\n"
                            onTextChange("$currentText$sep$activeUrl")
                        }
                    }
                    NoteActionPill("Copy", Icons.Rounded.ContentCopy) {
                        if (currentText.isNotBlank()) {
                            clipboard.setText(AnnotatedString(currentText))
                            haptics.confirm()
                            onCopiedNotice("Note copied")
                        }
                    }
                    NoteActionPill("Clear", Icons.Rounded.DeleteOutline) {
                        if (currentText.isNotBlank()) {
                            haptics.reject()
                            onTextChange("")
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun NoteActionPill(
    label: String,
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    onClick: () -> Unit,
) {
    val qColors = LocalQBrowseColors.current
    Row(
        modifier = Modifier
            .glassCard(shape = RoundedCornerShape(999.dp), backgroundColor = qColors.surfaceCard)
            .bounceClick { onClick() }
            .padding(horizontal = 9.dp, vertical = 5.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(icon, contentDescription = null, tint = qColors.spaceAccent, modifier = Modifier.size(13.dp))
        Spacer(Modifier.width(4.dp))
        Text(label, color = qColors.textPrimary, fontSize = 11.sp, fontWeight = FontWeight.Medium)
    }
}
