package com.qbrowse.android.data

import com.qbrowse.android.model.BookmarkEntry
import com.qbrowse.android.model.BrowserUiState
import com.qbrowse.android.model.HistoryEntry
import com.qbrowse.android.model.PinnedSite
import com.qbrowse.android.model.RecentSearchEntry
import com.qbrowse.android.model.ShieldSettings
import com.qbrowse.android.model.SpaceType
import com.qbrowse.android.model.TorrentSearchEngine
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class WorkspaceAndPrivacyTest {

    @Test
    fun workspaceScoping_separatesPersonalWorkAndGhost() {
        val state = BrowserUiState(
            activeSpace = SpaceType.WORK,
            bookmarks = listOf(
                BookmarkEntry("b1", "https://personal.test", "Personal", 1L, SpaceType.PERSONAL),
                BookmarkEntry("b2", "https://work.test", "Work", 2L, SpaceType.WORK),
            ),
            history = listOf(
                HistoryEntry("h1", "https://personal.test", "Personal", 1L, SpaceType.PERSONAL),
                HistoryEntry("h2", "https://work.test", "Work", 2L, SpaceType.WORK),
            ),
            recentSearches = listOf(
                RecentSearchEntry("r1", "personal query", SpaceType.PERSONAL, 1L),
                RecentSearchEntry("r2", "work query", SpaceType.WORK, 2L),
            ),
            pinnedSites = listOf(
                PinnedSite("p1", "Personal Pin", "https://p.test", SpaceType.PERSONAL),
                PinnedSite("w1", "Work Pin", "https://w.test", SpaceType.WORK),
            ),
        )

        // Match Desktop: non-Ghost spaces share history, bookmarks, and recent searches,
        // while pinned sites remain scoped per space and Ghost stays isolated.
        assertEquals(listOf("b1", "b2"), state.bookmarksInActiveSpace.map { it.id })
        assertEquals(listOf("h1", "h2"), state.historyInActiveSpace.map { it.id })
        assertEquals(listOf("r1", "r2"), state.recentSearchesInActiveSpace.map { it.id })
        assertEquals(listOf("w1"), state.pinnedSitesInActiveSpace.map { it.id })

        val ghostState = state.copy(activeSpace = SpaceType.GHOST)
        assertTrue(ghostState.bookmarksInActiveSpace.isEmpty())
        assertTrue(ghostState.historyInActiveSpace.isEmpty())
        assertTrue(ghostState.recentSearchesInActiveSpace.isEmpty())
    }

    @Test
    fun effectivePausedShieldDomains_handlesPermanentSessionAndExpiredTemp() {
        val now = 1_000_000L
        val state = BrowserUiState(
            pausedShieldDomains = listOf("perm.example"),
            tempPausedShieldDomains = mapOf(
                "session.example" to 0L,
                "active.example" to now + 60_000L,
                "expired.example" to now - 1_000L,
            ),
        )

        val effective = state.effectivePausedShieldDomains(now)
        assertTrue(effective.contains("perm.example"))
        assertTrue(effective.contains("session.example"))
        assertTrue(effective.contains("active.example"))
        assertFalse(effective.contains("expired.example"))
    }

    @Test
    fun defaultTorrentSearchEngine_isDuckDuckGoOnion() {
        val state = BrowserUiState()
        assertEquals(TorrentSearchEngine.DUCKDUCKGO_ONION, state.torrentSearchEngine)
        assertTrue(state.torrentSearchEngine.isOnion)
        assertTrue(state.torrentSearchEngine.searchUrlTemplate.contains(".onion"))
    }

    @Test
    fun shieldSettings_gpcAndDntDefaultOnAndToggleIndependently() {
        val defaults = ShieldSettings()
        assertTrue(defaults.sendGpc)
        assertTrue(defaults.sendDnt)

        val gpcOff = defaults.copy(sendGpc = false)
        assertFalse(gpcOff.sendGpc)
        assertTrue(gpcOff.sendDnt)

        val dntOff = defaults.copy(sendDnt = false)
        assertTrue(dntOff.sendGpc)
        assertFalse(dntOff.sendDnt)
    }

    @Test
    fun resolveRestoredSpaceId_restoresValidSpacesAndRejectsGhostOrDeleted() {
        val valid = listOf("personal", "work", "space_123")
        assertEquals("work", resolveRestoredSpaceId("work", valid))
        assertEquals("space_123", resolveRestoredSpaceId("space_123", valid))
        assertEquals("personal", resolveRestoredSpaceId("ghost", valid))
        assertEquals("personal", resolveRestoredSpaceId("", valid))
        assertEquals("personal", resolveRestoredSpaceId("deleted_space", valid))
    }
}
