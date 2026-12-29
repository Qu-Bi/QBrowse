package com.qbrowse.android

import com.qbrowse.android.data.TorrentForegroundController
import com.qbrowse.android.model.PendingTorrentSetup
import com.qbrowse.android.model.TorrentFileUiItem
import com.qbrowse.android.model.TorrentUiItem
import com.qbrowse.android.nativecore.InspectTorrentResponse
import com.qbrowse.android.nativecore.NativeTorrentItem
import com.qbrowse.android.ui.sheets.TorrentFileCategory
import com.qbrowse.android.ui.sheets.formatTorrentEta
import com.qbrowse.android.ui.sheets.torrentDisplayStatus
import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class TorrentCustomizationTest {
    private val json = Json { ignoreUnknownKeys = true; isLenient = true }

    @Test
    fun deserializesInspectTorrentResponseWithPiecesAndError() {
        val raw = """
            {
              "ok": true,
              "item": {
                "id": 7,
                "info_hash": "abcdef123456",
                "name": "Ubuntu 24.04",
                "output_folder": "/storage/emulated/0/Android/data/com.qbrowse.android/files/Download/Torrents/Ubuntu",
                "state": "downloading",
                "paused": false,
                "finished": false,
                "progress_bytes": 1024,
                "total_bytes": 4096,
                "total_pieces": 16,
                "downloaded_pieces": 4,
                "peers_live": 3,
                "peers_seen": 12,
                "error": null,
                "files": [
                  {"index": 0, "name": "ubuntu.iso", "length": 3096, "progress_bytes": 1024, "included": true},
                  {"index": 1, "name": "README.txt", "length": 1000, "progress_bytes": 0, "included": false}
                ]
              }
            }
        """.trimIndent()
        val parsed = json.decodeFromString<InspectTorrentResponse>(raw)
        assertTrue(parsed.ok)
        val item: NativeTorrentItem = parsed.item!!
        assertEquals(7, item.id)
        assertEquals(16, item.total_pieces)
        assertEquals(4L, item.downloaded_pieces)
        assertEquals(12, item.peers_seen)
        assertEquals(2, item.files.size)
        assertTrue(item.files[0].included)
        assertFalse(item.files[1].included)
    }

    @Test
    fun fileCategoryMatchingWorks() {
        assertTrue(TorrentFileCategory.VIDEO.matches("movie/sample.MKV"))
        assertTrue(TorrentFileCategory.SUBTITLES.matches("subs/en.srt"))
        assertTrue(TorrentFileCategory.ARCHIVES.matches("distro.iso"))
        assertTrue(TorrentFileCategory.DOCS.matches("notes.nfo"))
        assertFalse(TorrentFileCategory.VIDEO.matches("readme.txt"))
    }

    @Test
    fun sanitizeFolderNameStripsIllegalChars() {
        assertEquals("My_Torrent_Pack", TorrentForegroundController.sanitizeFolderName("My/Torrent:Pack"))
        assertEquals("Torrent", TorrentForegroundController.sanitizeFolderName("   ...   "))
    }

    @Test
    fun torrentDisplayStatusAndEtaFormatCorrectly() {
        val base = TorrentUiItem(
            id = 1,
            infoHash = "h",
            name = "Test",
            state = "downloading",
            paused = false,
            finished = false,
            progressBytes = 500,
            totalBytes = 1000,
            downloadSpeedBps = 100,
            uploadSpeedBps = 0,
            etaSeconds = 3665,
            peersLive = 2,
            fileCount = 1,
        )
        assertEquals("Downloading", torrentDisplayStatus(base))
        assertEquals("Completed", torrentDisplayStatus(base.copy(finished = true, paused = true)))
        assertEquals("Seeding", torrentDisplayStatus(base.copy(finished = true, paused = false, state = "seeding")))
        assertEquals("Error", torrentDisplayStatus(base.copy(error = "Disk full")))
        assertEquals("1h 1m", formatTorrentEta(3665))
        assertEquals("2m 5s", formatTorrentEta(125))
        assertEquals("45s", formatTorrentEta(45))
    }

    @Test
    fun pendingTorrentSetupTotalsSelectedBytes() {
        val setup = PendingTorrentSetup(
            files = listOf(
                TorrentFileUiItem(0, "a.mp4", 1000L),
                TorrentFileUiItem(1, "b.srt", 50L),
                TorrentFileUiItem(2, "c.mp4", 2000L),
            ),
            selectedIndices = setOf(0, 2),
        )
        assertEquals(3000L, setup.selectedBytes)
        assertEquals(3050L, setup.totalBytes)
    }
}
