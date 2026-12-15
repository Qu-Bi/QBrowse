package com.qbrowse.android.data

import com.qbrowse.android.model.AddressBarPosition
import com.qbrowse.android.model.BrowserUiState
import com.qbrowse.android.model.DesktopSyncedTab
import com.qbrowse.android.model.QSyncPreferences
import com.qbrowse.android.model.QSyncProfile
import com.qbrowse.android.model.SpaceType
import com.qbrowse.android.model.filterActiveRemoteTabs
import com.qbrowse.android.ui.components.QSYNC_AVATAR_PRESETS
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class Phase4FeaturesTest {

    @Test
    fun filterActiveRemoteTabs_filtersStaleDismissedAndInvalidUrls() {
        val now = 10_000_000_000L
        val twoHoursAgo = now - 2 * 3_600_000L
        val thirtyHoursAgo = now - 30 * 3_600_000L

        val tabs = listOf(
            DesktopSyncedTab("1", "Recent PC", "https://github.com", SpaceType.PERSONAL, "pc1", "My PC", twoHoursAgo),
            DesktopSyncedTab("2", "Recent PC Dup", "https://github.com", SpaceType.PERSONAL, "pc1", "My PC", twoHoursAgo),
            DesktopSyncedTab("3", "Old Laptop", "https://news.ycombinator.com", SpaceType.PERSONAL, "pc2", "Laptop", thirtyHoursAgo),
            DesktopSyncedTab("4", "Dismissed Phone", "https://example.com", SpaceType.WORK, "and2", "Other Phone", twoHoursAgo),
            DesktopSyncedTab("5", "Bad Scheme", "qbrowse://settings", SpaceType.PERSONAL, "pc1", "My PC", twoHoursAgo),
        )

        val active24h = filterActiveRemoteTabs(
            tabs = tabs,
            staleHours = 24,
            dismissedDeviceIds = setOf("and2"),
            nowMs = now,
        )
        assertEquals(1, active24h.size)
        assertEquals("1", active24h.first().id)

        val activeNever = filterActiveRemoteTabs(
            tabs = tabs,
            staleHours = 0,
            dismissedDeviceIds = setOf("and2"),
            nowMs = now,
        )
        assertEquals(2, activeNever.size)
        assertTrue(activeNever.any { it.deviceId == "pc2" })
        assertFalse(activeNever.any { it.url.startsWith("qbrowse://") })
    }

    @Test
    fun qSyncProfileAndAvatarPresets_matchDesktopParity() {
        val profile = QSyncProfile()
        assertEquals("rocket", profile.avatarPreset)
        assertEquals(10, QSYNC_AVATAR_PRESETS.size)
        assertTrue(QSYNC_AVATAR_PRESETS.any { it.id == "dragon" })
        assertTrue(QSYNC_AVATAR_PRESETS.any { it.id == "dna" })
    }

    @Test
    fun uiStateDefaults_includeBottomAddressBarAnd24hStaleTimeout() {
        val state = BrowserUiState()
        assertEquals(AddressBarPosition.BOTTOM, state.addressBarPosition)
        assertEquals(24, QSyncPreferences().staleDeviceTabsHours)
        assertTrue(state.erasedSelectorsByHost.isEmpty())
    }
}
