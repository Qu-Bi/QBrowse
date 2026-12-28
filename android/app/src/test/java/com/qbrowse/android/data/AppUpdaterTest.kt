package com.qbrowse.android.data

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class AppUpdaterTest {

    @Test
    fun isNewerVersion_handlesSemverAndPrereleases() {
        assertTrue(isNewerVersion("1.6.1", "1.6.0"))
        assertTrue(isNewerVersion("2.0.0", "1.9.9"))
        assertTrue(isNewerVersion("1.6.0", "1.6.0-test.38"))
        assertTrue(isNewerVersion("1.6.0-test.38", "1.6.0-test.37"))
        assertFalse(isNewerVersion("1.6.0-test.37", "1.6.0-test.38"))
        assertFalse(isNewerVersion("1.6.0", "1.6.0"))
        assertFalse(isNewerVersion("1.5.9", "1.6.0"))
        assertFalse(isNewerVersion("1.6.0-test.99", "1.6.0"))
    }

    @Test
    fun extractVersionFromRelease_supportsTagsAndRollingTestingBody() {
        assertEquals("1.7.0", extractVersionFromRelease("v1.7.0", "Release notes"))
        assertEquals(
            "1.6.0-test.38",
            extractVersionFromRelease(
                "android-testing",
                "Automated R8-minified `arm64-v8a` release APK **v1.6.0-test.38** built from commit `abc`",
            ),
        )
    }

    @Test
    fun selectBestApkAsset_prefersMatchingAbiThenUniversal() {
        val arm64 = ReleaseAsset("QBrowse-Android-arm64-v8a.apk", "https://example/arm64.apk", 100L)
        val x64 = ReleaseAsset("QBrowse-Android-x86_64.apk", "https://example/x64.apk", 100L)
        val universal = ReleaseAsset("QBrowse-Android-universal.apk", "https://example/uni.apk", 200L)
        val sums = ReleaseAsset("SHA256SUMS.txt", "https://example/sums.txt", 10L)

        assertEquals(arm64, selectBestApkAsset(listOf(sums, x64, arm64), arrayOf("arm64-v8a", "armeabi-v7a")))
        assertEquals(x64, selectBestApkAsset(listOf(sums, x64, arm64), arrayOf("x86_64")))
        assertEquals(universal, selectBestApkAsset(listOf(sums, universal, arm64), arrayOf("armeabi-v7a")))
        assertNull(selectBestApkAsset(listOf(sums), arrayOf("arm64-v8a")))
    }

    @Test
    fun parseSha256ForFile_matchesExactFilename() {
        val hash = "a".repeat(64)
        val text = """
            $hash  QBrowse-Android-arm64-v8a.apk
            ${"b".repeat(64)} *QBrowse-Android-x86_64.apk
        """.trimIndent()
        assertEquals(hash, parseSha256ForFile(text, "QBrowse-Android-arm64-v8a.apk"))
        assertEquals("b".repeat(64), parseSha256ForFile(text, "QBrowse-Android-x86_64.apk"))
        assertNull(parseSha256ForFile(text, "missing.apk"))
    }
}
