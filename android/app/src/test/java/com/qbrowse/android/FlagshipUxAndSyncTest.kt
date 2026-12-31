package com.qbrowse.android

import com.qbrowse.android.data.QSyncClient
import com.qbrowse.android.data.SyncedMobileSettings
import com.qbrowse.android.ui.components.computeChoicePopoverPlacement
import com.qbrowse.android.ui.components.computeScrollFraction
import com.qbrowse.android.ui.components.isFastScrollbarEligible
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

class FlagshipUxAndSyncTest {
    @Test
    fun mobileSettingsRoundTripSerializesAndParsesCleanly() {
        val input = SyncedMobileSettings(
            dockActions = listOf("BACK", "TABS", "AI", "MENU"),
            addressBarPosition = "BOTTOM",
            collapsePillOnScroll = true,
            floatBottomPillOverPages = true,
            swipePillTabs = false,
            surfaceMode = "LIQUID_GLASS",
            preset = "LIQUID_FLAGSHIP",
            hapticsEnabled = true,
            hideStatusBar = false,
            tabSwitcherLayout = "GRID",
            use24HourClock = true,
            restoreTabsOnStartup = true,
            defaultDesktopMode = false,
            pageZoomPercent = 115,
            clipboardLinkSuggestions = true,
            recentSearchesEnabled = false,
            wifiOnlyTorrents = true,
            stopSeedingOnComplete = false,
            updatedAtMs = 1_798_700_000_000L,
        )
        val raw = QSyncClient.serializeMobileSettingsJson(input)
        val parsed = QSyncClient.parseMobileSettingsJson(raw)
        assertNotNull(parsed)
        assertEquals(input, parsed)
    }

    @Test
    fun choicePopoverAnchorsAndFlipsWithinViewport() {
        val upper = computeChoicePopoverPlacement(
            anchorX = 540f,
            anchorY = 300f,
            containerWidthPx = 1080,
            containerHeightPx = 2340,
            popoverWidthPx = 600,
            estimatedHeightPx = 400,
            marginPx = 24,
            topSafePx = 100,
            bottomSafePx = 140,
        )
        assertFalse(upper.openAbove)
        assertEquals(240, upper.xPx)
        assertEquals(324, upper.yPx)

        val lower = computeChoicePopoverPlacement(
            anchorX = 1050f,
            anchorY = 1900f,
            containerWidthPx = 1080,
            containerHeightPx = 2340,
            popoverWidthPx = 600,
            estimatedHeightPx = 400,
            marginPx = 24,
            topSafePx = 100,
            bottomSafePx = 140,
        )
        assertTrue(lower.openAbove)
        assertEquals(456, lower.xPx)
        assertTrue(lower.yPx < 1900)
    }

    @Test
    fun fastScrollbarEligibilityAndFractionBounds() {
        assertFalse(isFastScrollbarEligible(scrollHeight = 1000, viewportHeight = 1000))
        assertFalse(isFastScrollbarEligible(scrollHeight = 1200, viewportHeight = 1000))
        assertTrue(isFastScrollbarEligible(scrollHeight = 2000, viewportHeight = 1000))
        assertEquals(0f, computeScrollFraction(scrollY = -10, scrollHeight = 2000, viewportHeight = 1000), 0.001f)
        assertEquals(0.5f, computeScrollFraction(scrollY = 500, scrollHeight = 2000, viewportHeight = 1000), 0.001f)
        assertEquals(1f, computeScrollFraction(scrollY = 1400, scrollHeight = 2000, viewportHeight = 1000), 0.001f)
    }

    @Test
    fun manifestDeclaresCredentialManagerOriginPermission() {
        val manifest = File("src/main/AndroidManifest.xml")
        assertTrue("Expected AndroidManifest.xml at ${manifest.absolutePath}", manifest.exists())
        val text = manifest.readText()
        assertTrue(text.contains("android.permission.CREDENTIAL_MANAGER_SET_ORIGIN"))
        assertTrue(text.contains("android.permission.CREDENTIAL_MANAGER_SET_ALLOWED_PROVIDERS"))
    }
}
