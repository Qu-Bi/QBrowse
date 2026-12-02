package com.qbrowse.android.ui.sheets

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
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
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.qbrowse.android.model.TorConnectionState
import com.qbrowse.android.model.TorExitCountry
import com.qbrowse.android.theme.LocalQBrowseColors
import com.qbrowse.android.theme.bounceClick
import com.qbrowse.android.theme.glassCard
import com.qbrowse.android.ui.components.QBrowseIcons
import com.qbrowse.android.ui.components.QBrowseSwitch

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun TorControlSheet(
    torEnabled: Boolean,
    torState: TorConnectionState,
    onToggleTor: () -> Unit,
    onRequestNewIdentity: () -> Unit,
    onSetExitCountry: (TorExitCountry) -> Unit,
    onDismiss: () -> Unit,
) {
    val qColors = LocalQBrowseColors.current
    val isConnected = torEnabled && torState.status == "ON"

    GlassSheetContainer(
        title = "Tor Network",
        onDismiss = onDismiss,
        leadingIcon = {
            Icon(
                imageVector = QBrowseIcons.TorOnion,
                contentDescription = null,
                tint = qColors.torPurple,
                modifier = Modifier.size(20.dp),
            )
        },
        headerActions = {
            QBrowseSwitch(
                checked = torEnabled,
                onCheckedChange = { onToggleTor() },
                accentColor = qColors.torPurple,
            )
        },
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState()),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .glassCard(
                        shape = RoundedCornerShape(18.dp),
                        backgroundColor = if (torEnabled) qColors.torPurple.copy(alpha = 0.14f) else qColors.surfaceCard,
                        borderColor = if (torEnabled) qColors.torPurple.copy(alpha = 0.45f) else qColors.uniformBorder,
                    )
                    .padding(14.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = when {
                                !torEnabled -> "Onion Routing Offline"
                                isConnected -> "3-Hop Encrypted Circuit Active"
                                else -> "Bootstrapping Circuit (${torState.bootstrapPercent}%)…"
                            },
                            color = qColors.textPrimary,
                            fontSize = 13.5.sp,
                            fontWeight = FontWeight.SemiBold,
                        )
                        Spacer(Modifier.height(2.dp))
                        Text(
                            text = when {
                                !torEnabled -> "Ephemeral Ghost session • Never persisted"
                                torState.error != null -> torState.error
                                isConnected -> "SOCKS5 127.0.0.1:${torState.socksPort} • Exit: ${torState.exitCountry.label}"
                                else -> "Connecting to decentralized Tor relays…"
                            },
                            color = qColors.textSecondary,
                            fontSize = 11.5.sp,
                        )
                    }
                    if (torEnabled) {
                        Row(
                            modifier = Modifier
                                .glassCard(
                                    shape = RoundedCornerShape(999.dp),
                                    backgroundColor = qColors.torPurple.copy(alpha = 0.22f),
                                    borderColor = qColors.torPurple.copy(alpha = 0.55f),
                                )
                                .bounceClick { onRequestNewIdentity() }
                                .padding(horizontal = 11.dp, vertical = 7.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Icon(Icons.Rounded.Refresh, contentDescription = null, tint = qColors.torPurple, modifier = Modifier.size(13.dp))
                            Spacer(Modifier.width(4.dp))
                            Text("New Identity", color = qColors.torPurple, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                        }
                    }
                }

                if (torEnabled && !isConnected) {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(5.dp)
                            .clip(CircleShape)
                            .background(Color.White.copy(alpha = 0.08f)),
                    ) {
                        Box(
                            modifier = Modifier
                                .fillMaxWidth((torState.bootstrapPercent / 100f).coerceIn(0.05f, 1f))
                                .height(5.dp)
                                .clip(CircleShape)
                                .background(qColors.torPurple),
                        )
                    }
                }

                if (isConnected) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        CircuitHopChip("Device")
                        Text("→", color = qColors.torPurple.copy(alpha = 0.7f), fontSize = 11.sp)
                        CircuitHopChip("Guard")
                        Text("→", color = qColors.torPurple.copy(alpha = 0.7f), fontSize = 11.sp)
                        CircuitHopChip("Relay")
                        Text("→", color = qColors.torPurple.copy(alpha = 0.7f), fontSize = 11.sp)
                        CircuitHopChip(torState.exitCountry.shortLabel, highlight = true)
                    }
                }
            }

            Text(
                text = "EXIT NODE COUNTRY",
                color = qColors.textSecondary,
                fontSize = 10.sp,
                fontWeight = FontWeight.Bold,
                letterSpacing = 0.8.sp,
            )

            FlowRow(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                TorExitCountry.entries.forEach { country ->
                    val selected = torState.exitCountry == country
                    Row(
                        modifier = Modifier
                            .glassCard(
                                shape = RoundedCornerShape(14.dp),
                                backgroundColor = if (selected) qColors.torPurple.copy(alpha = 0.22f) else qColors.surfaceCard,
                                borderColor = if (selected) qColors.torPurple.copy(alpha = 0.65f) else qColors.uniformBorder,
                            )
                            .bounceClick { onSetExitCountry(country) }
                            .padding(horizontal = 12.dp, vertical = 9.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            text = if (country.code != null) "${country.label} • ${country.shortLabel}" else country.label,
                            color = if (selected) qColors.torPurple else qColors.textPrimary,
                            fontSize = 12.sp,
                            fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun CircuitHopChip(label: String, highlight: Boolean = false) {
    val qColors = LocalQBrowseColors.current
    Box(
        modifier = Modifier
            .glassCard(
                shape = RoundedCornerShape(999.dp),
                backgroundColor = if (highlight) qColors.torPurple.copy(alpha = 0.20f) else Color.White.copy(alpha = 0.04f),
                borderColor = if (highlight) qColors.torPurple.copy(alpha = 0.52f) else qColors.uniformBorder,
            )
            .padding(horizontal = 9.dp, vertical = 4.dp),
    ) {
        Text(
            text = label,
            color = if (highlight) qColors.torPurple else qColors.textSecondary,
            fontSize = 10.5.sp,
            fontWeight = FontWeight.SemiBold,
        )
    }
}
