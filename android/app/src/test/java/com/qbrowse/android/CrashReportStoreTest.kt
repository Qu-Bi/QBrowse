package com.qbrowse.android

import com.qbrowse.android.data.CrashReportStore
import org.junit.Assert.assertTrue
import org.junit.Test

class CrashReportStoreTest {
    @Test
    fun formatReportIncludesDeviceAppAndException() {
        val err = IllegalStateException("Boom test")
        val report = CrashReportStore.formatReport(
            versionName = "1.6.7",
            versionCode = 148,
            androidSdk = 36,
            manufacturer = "Samsung",
            model = "SM-S928B",
            threadName = "main",
            throwable = err,
            timestampMs = 0L,
        )
        assertTrue(report.contains("v1.6.7 (build #148)"))
        assertTrue(report.contains("Samsung SM-S928B (API 36)"))
        assertTrue(report.contains("Thread: main"))
        assertTrue(report.contains("IllegalStateException: Boom test"))
        assertTrue(report.contains("1970-01-01T00:00:00Z"))
    }

    @Test
    fun formatReportTruncatesOverMaxChars() {
        val longMsg = "x".repeat(500)
        val report = CrashReportStore.formatReport(
            versionName = "1.6.7",
            versionCode = 148,
            androidSdk = 35,
            manufacturer = "Google",
            model = "Pixel 9",
            threadName = "worker",
            throwable = RuntimeException(longMsg),
            timestampMs = 0L,
            maxChars = 220,
        )
        assertTrue(report.length <= 220)
        assertTrue(report.endsWith("[truncated]"))
    }
}
