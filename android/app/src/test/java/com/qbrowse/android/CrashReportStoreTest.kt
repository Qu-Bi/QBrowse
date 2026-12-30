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
        assertTrue(CrashReportStore.formatExitReasonName(10).contains("USER_REQUESTED"))
        assertTrue(CrashReportStore.formatExitReasonName(12).contains("DEPENDENCY_DIED"))
        assertTrue(CrashReportStore.isAbnormalExitReason(5, 11))
        assertTrue(CrashReportStore.isAbnormalExitReason(13, 1))
        assertTrue(!CrashReportStore.isAbnormalExitReason(10, 0))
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

    @Test
    fun parsesTombstoneProtoAndSelectsCrashingThread() {
        fun varint(v: Int): ByteArray {
            var x = v
            val out = mutableListOf<Byte>()
            while (true) {
                if ((x and 0x7F.inv()) == 0) {
                    out.add(x.toByte())
                    return out.toByteArray()
                }
                out.add(((x and 0x7F) or 0x80).toByte())
                x = x ushr 7
            }
        }
        fun fieldVarint(field: Int, v: Int): ByteArray = varint(field shl 3) + varint(v)
        fun fieldStr(field: Int, s: String): ByteArray {
            val b = s.toByteArray(Charsets.UTF_8)
            return varint((field shl 3) or 2) + varint(b.size) + b
        }
        fun fieldMsg(field: Int, payload: ByteArray): ByteArray =
            varint((field shl 3) or 2) + varint(payload.size) + payload

        val sigMsg = fieldStr(2, "SIGSEGV") + fieldStr(4, "SEGV_MAPERR") + fieldVarint(5, 1) + fieldVarint(6, 0x10)
        val causeMsg = fieldStr(1, "null pointer dereference")
        val idleFrame = fieldVarint(1, 0x1234) + fieldStr(4, "syscall") + fieldStr(6, "/apex/libc.so")
        val idleThread = fieldVarint(1, 100) + fieldStr(2, "AudioIPC") + fieldMsg(4, idleFrame)
        val crashFrame = fieldVarint(1, 0xABCD) + fieldStr(4, "GeckoCompositorCrash") + fieldStr(6, "/data/base.apk!libxul.so")
        val crashThread = fieldVarint(1, 200) + fieldStr(2, "Compositor") + fieldMsg(4, crashFrame)

        // Real AOSP tombstone.proto field numbers: 4 = timestamp (string), 5 = pid (varint), 6 = tid (varint)
        val proto = fieldStr(4, "2026-12-30 19:07:59+0100") +
            fieldVarint(5, 100) +
            fieldVarint(6, 200) +
            fieldMsg(10, sigMsg) +
            fieldMsg(15, causeMsg) +
            fieldMsg(16, fieldVarint(1, 100) + fieldMsg(2, idleThread)) +
            fieldMsg(16, fieldVarint(1, 200) + fieldMsg(2, crashThread))

        val out = CrashReportStore.extractReadableTrace(proto, maxChars = 4000)
        assertTrue(out.contains("Tombstone time: 2026-12-30 19:07:59+0100"))
        assertTrue(out.contains("pid: 100, tid: 200"))
        assertTrue(out.contains("SIGSEGV (SEGV_MAPERR)"))
        assertTrue(out.contains("null pointer dereference"))
        assertTrue(out.contains("Crashing thread: Compositor (tid 200)"))
        assertTrue(out.contains("libxul.so (GeckoCompositorCrash)"))
        assertTrue(!out.contains("AudioIPC"))
    }
}
