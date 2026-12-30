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

    @Test
    fun formatsNativeExitReasonsSignalsAndBinaryTombstone() {
        assertTrue(CrashReportStore.formatExitReasonName(5).contains("CRASH_NATIVE"))
        assertTrue(CrashReportStore.formatSignalStatus(11).contains("SIGSEGV"))
        assertTrue(CrashReportStore.formatSignalStatus(6).contains("SIGABRT"))

        val binaryPayload = byteArrayOf(0x00, 0x0A, 0x00) +
            "libxul.so".toByteArray() +
            byteArrayOf(0x00, 0x01, 0x02, 0x00) +
            "MOZ_CRASH(Compositor)".toByteArray() +
            byteArrayOf(0x00, 0x00)
        val extracted = CrashReportStore.extractReadableTrace(binaryPayload, maxChars = 500)
        assertTrue(extracted.contains("libxul.so"))
        assertTrue(extracted.contains("MOZ_CRASH(Compositor)"))
    }
}
