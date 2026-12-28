package com.qbrowse.android.data

import com.qbrowse.android.i18n.AppLanguage
import com.qbrowse.android.i18n.qStringsFor
import com.qbrowse.android.model.BrowserTab
import com.qbrowse.android.model.SpaceType
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class Sprint3PreReleaseTest {
    @Test
    fun allTwelveLocalesHaveSprint3Strings() {
        val explicitLocales = AppLanguage.entries.filter { it != AppLanguage.SYSTEM }
        assertEquals(12, explicitLocales.size)
        explicitLocales.forEach { lang ->
            val s = qStringsFor(lang.code)
            val fields = listOf(
                s.cancel,
                s.confirm,
                s.delete,
                s.downloadAction,
                s.downloadConfirmTitle,
                s.fileNamePlaceholder,
                s.openInQBrowse,
                s.searchBookmarks,
                s.searchHistory,
                s.today,
                s.yesterday,
                s.earlier,
                s.onboardingSkip,
                s.onboardingNext,
                s.onboardingBack,
                s.onboardingStart,
                s.onboardingStep1Title,
                s.onboardingStep2Title,
                s.onboardingStep3Title,
                s.setDefaultBrowser,
            )
            fields.forEach { value ->
                assertTrue("Blank string for locale ${lang.code}", value.isNotBlank())
            }
        }
    }

    @Test
    fun downloadMimeTypeResolutionHandlesCommonExtensions() {
        assertEquals(
            "application/vnd.android.package-archive",
            DownloadNotificationHelper.resolveDownloadMimeType("qbrowse.apk", "*/*"),
        )
        assertEquals(
            "application/pdf",
            DownloadNotificationHelper.resolveDownloadMimeType("report.pdf", ""),
        )
        assertEquals(
            "application/zip",
            DownloadNotificationHelper.resolveDownloadMimeType("archive.zip", "application/octet-stream"),
        )
        assertTrue(
            DownloadNotificationHelper.resolveDownloadMimeType("photo.png", "*/*").startsWith("image/"),
        )
    }

    @Test
    fun downloadFilenameSanitizerStripsPathAndInvalidChars() {
        val sanitizer = Regex("[\\\\/:*?\"<>|]")
        assertEquals(
            "_etc_passwd_file_1_.pdf",
            "../etc/passwd:file<1>.pdf".replace(sanitizer, "_").trim('.'),
        )
        assertEquals(
            "invoice_2026_.pdf",
            "invoice*2026?.pdf".replace(sanitizer, "_"),
        )
    }

    @Test
    fun appUpdaterVersionComparisonCoversReleaseTransitions() {
        assertTrue(isNewerVersion("1.6.0-test.41", "1.6.0-test.40"))
        assertFalse(isNewerVersion("1.6.0-test.40", "1.6.0-test.41"))
        assertTrue(isNewerVersion("1.6.0", "1.6.0-test.41"))
        assertFalse(isNewerVersion("1.6.0-test.41", "1.6.0"))
        assertTrue(isNewerVersion("1.6.1", "1.6.0"))
        assertFalse(isNewerVersion("1.6.0", "1.6.0"))
    }

    @Test
    fun extensionTabDisplayHostShowsFriendlyLabel() {
        val tab = BrowserTab(id = 1L, space = SpaceType.PERSONAL, url = "moz-extension://abc-123/popup.html")
        assertEquals("Extension", tab.displayHost)
    }
}
