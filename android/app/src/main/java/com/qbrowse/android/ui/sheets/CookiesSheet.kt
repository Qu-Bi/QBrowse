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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Cookie
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.LocalFireDepartment
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.qbrowse.android.model.SiteDataSnapshot
import com.qbrowse.android.theme.LocalQBrowseColors
import com.qbrowse.android.theme.bounceClick
import com.qbrowse.android.theme.glassCard

@Composable
fun CookiesSheet(
    host: String,
    siteData: SiteDataSnapshot?,
    onRefreshInspect: () -> Unit,
    onClearCookiesAndStorage: (String) -> Unit,
    onBurnSite: (String) -> Unit,
    onDismiss: () -> Unit,
) {
    val qColors = LocalQBrowseColors.current
    LaunchedEffect(host) {
        onRefreshInspect()
    }

    GlassSheetContainer(
        title = "Cookies & Site Data",
        onDismiss = onDismiss,
        leadingIcon = {
            Icon(Icons.Rounded.Cookie, contentDescription = null, tint = qColors.spaceAccent, modifier = Modifier.size(19.dp))
        },
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState()),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text(
                text = if (host.isNotBlank()) host else "Active Site",
                color = qColors.textSecondary,
                fontSize = 12.sp,
            )

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                StatBadgeCard(
                    label = "Cookies",
                    value = "${siteData?.cookies?.size ?: 0}",
                    modifier = Modifier.weight(1f),
                )
                StatBadgeCard(
                    label = "LocalStorage",
                    value = "${siteData?.localStorageCount ?: 0}",
                    modifier = Modifier.weight(1f),
                )
                StatBadgeCard(
                    label = "Session",
                    value = "${siteData?.sessionStorageCount ?: 0}",
                    modifier = Modifier.weight(1f),
                )
            }

            if (siteData != null && siteData.cookies.isNotEmpty()) {
                Text("ACCESSIBLE COOKIES", color = qColors.textSecondary, fontSize = 10.5.sp, fontWeight = FontWeight.Bold)
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    siteData.cookies.take(15).forEach { ck ->
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .glassCard(shape = RoundedCornerShape(12.dp), backgroundColor = qColors.surfaceCard)
                                .padding(horizontal = 12.dp, vertical = 8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Text(
                                text = ck.name,
                                color = qColors.textPrimary,
                                fontSize = 12.sp,
                                fontWeight = FontWeight.SemiBold,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                modifier = Modifier.weight(0.45f),
                            )
                            Spacer(Modifier.width(8.dp))
                            Text(
                                text = ck.value.ifBlank { "(empty)" },
                                color = qColors.textSecondary,
                                fontSize = 11.sp,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                modifier = Modifier.weight(0.55f),
                            )
                        }
                    }
                }
            } else {
                Text(
                    text = "No accessible JS cookies on this origin (HttpOnly cookies are still cleared by GeckoView).",
                    color = qColors.textSecondary,
                    fontSize = 11.5.sp,
                )
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Row(
                    modifier = Modifier
                        .weight(1f)
                        .glassCard(shape = RoundedCornerShape(14.dp), backgroundColor = qColors.surfaceCard)
                        .bounceClick { onClearCookiesAndStorage(host) }
                        .padding(horizontal = 12.dp, vertical = 11.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.Center,
                ) {
                    Icon(Icons.Rounded.DeleteOutline, contentDescription = null, tint = qColors.textPrimary, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(6.dp))
                    Text("Clear Data", color = qColors.textPrimary, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                }

                Row(
                    modifier = Modifier
                        .weight(1f)
                        .glassCard(
                            shape = RoundedCornerShape(14.dp),
                            backgroundColor = qColors.dangerRed.copy(alpha = 0.18f),
                            borderColor = qColors.dangerRed.copy(alpha = 0.55f),
                        )
                        .bounceClick { onBurnSite(host) }
                        .padding(horizontal = 12.dp, vertical = 11.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.Center,
                ) {
                    Icon(Icons.Rounded.LocalFireDepartment, contentDescription = null, tint = qColors.dangerRed, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(6.dp))
                    Text("Burn Site", color = qColors.dangerRed, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                }
            }
        }
    }
}

@Composable
private fun StatBadgeCard(
    label: String,
    value: String,
    modifier: Modifier = Modifier,
) {
    val qColors = LocalQBrowseColors.current
    Column(
        modifier = modifier
            .glassCard(shape = RoundedCornerShape(12.dp), backgroundColor = qColors.surfaceCard)
            .padding(vertical = 8.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(value, color = qColors.spaceAccent, fontSize = 14.sp, fontWeight = FontWeight.Bold)
        Text(label, color = qColors.textSecondary, fontSize = 10.5.sp)
    }
}
