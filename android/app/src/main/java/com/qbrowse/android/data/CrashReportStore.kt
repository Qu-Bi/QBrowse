package com.qbrowse.android.data

import android.app.ActivityManager
import android.app.ApplicationExitInfo
import android.content.Context
import android.os.Build
import com.qbrowse.android.BuildConfig
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.PrintWriter
import java.io.StringWriter
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import java.util.concurrent.atomic.AtomicBoolean

/**
 * 100% local, privacy-first crash report store (zero network/telemetry).
 * Stores only the most recent exception report (capped at 24 KB) without
 * recording browsing URLs, cookies, or credentials.
 */
object CrashReportStore {
    const val REPORT_FILE_NAME = "last_crash_report.txt"
    const val MAX_REPORT_CHARS = 24 * 1024

    private val installed = AtomicBoolean(false)

    fun install(context: Context) {
        if (!installed.compareAndSet(false, true)) return
        val appContext = context.applicationContext
        val previousHandler = Thread.getDefaultUncaughtExceptionHandler()
        Thread.setDefaultUncaughtExceptionHandler { thread, throwable ->
            try {
                writeReport(
                    context = appContext,
                    report = formatReport(
                        versionName = BuildConfig.VERSION_NAME,
                        versionCode = BuildConfig.VERSION_CODE,
                        androidSdk = Build.VERSION.SDK_INT,
                        manufacturer = Build.MANUFACTURER.orEmpty(),
                        model = Build.MODEL.orEmpty(),
                        threadName = thread.name,
                        throwable = throwable,
                    ),
                )
            } catch (_: Throwable) {
                // Never interfere with Android crash handling if disk write fails.
            } finally {
                previousHandler?.uncaughtException(thread, throwable)
            }
        }
    }

    fun recordNonFatal(context: Context, tag: String, throwable: Throwable) {
        runCatching {
            val report = formatReport(
                versionName = BuildConfig.VERSION_NAME,
                versionCode = BuildConfig.VERSION_CODE,
                androidSdk = Build.VERSION.SDK_INT,
                manufacturer = Build.MANUFACTURER.orEmpty(),
                model = Build.MODEL.orEmpty(),
                threadName = "non-fatal:$tag",
                throwable = throwable,
            )
            writeReport(context.applicationContext, report)
        }
    }

    fun formatReport(
        versionName: String,
        versionCode: Int,
        androidSdk: Int,
        manufacturer: String,
        model: String,
        threadName: String,
        throwable: Throwable,
        timestampMs: Long = System.currentTimeMillis(),
        maxChars: Int = MAX_REPORT_CHARS,
    ): String {
        val df = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", Locale.US).apply {
            timeZone = TimeZone.getTimeZone("UTC")
        }
        val stack = StringWriter().also { sw ->
            PrintWriter(sw).use { pw -> throwable.printStackTrace(pw) }
        }.toString()
        val device = listOf(manufacturer.trim(), model.trim()).filter { it.isNotBlank() }.joinToString(" ").ifBlank { "Unknown" }
        val raw = buildString {
            appendLine("QBrowse Android Crash Report (Local Only)")
            appendLine("Time (UTC): ${df.format(Date(timestampMs))}")
            appendLine("App: v$versionName (build #$versionCode)")
            appendLine("Device: $device (API $androidSdk)")
            appendLine("Thread: ${threadName.ifBlank { "unknown" }}")
            appendLine("Exception: ${throwable::class.java.name}: ${throwable.message.orEmpty()}")
            appendLine()
            append(stack.trimEnd())
        }
        return if (raw.length <= maxChars) {
            raw
        } else {
            val suffix = "\n… [truncated]"
            raw.take((maxChars - suffix.length).coerceAtLeast(0)) + suffix
        }
    }

    private fun reportFile(context: Context): File = File(context.filesDir, REPORT_FILE_NAME)

    private fun writeReport(context: Context, report: String) {
        val target = reportFile(context)
        val tmp = File(context.filesDir, "$REPORT_FILE_NAME.tmp")
        tmp.writeText(report, Charsets.UTF_8)
        if (!tmp.renameTo(target)) {
            target.writeText(report, Charsets.UTF_8)
            tmp.delete()
        }
    }

    fun hasReport(context: Context): Boolean = runCatching {
        val f = reportFile(context)
        f.exists() && f.length() > 0L
    }.getOrDefault(false)

    fun readLastReport(context: Context): String? = runCatching {
        val f = reportFile(context)
        if (!f.exists() || f.length() == 0L) return@runCatching null
        f.readText(Charsets.UTF_8).takeIf { it.isNotBlank() }
    }.getOrNull()

    fun clearReport(context: Context): Boolean = runCatching {
        val f = reportFile(context)
        !f.exists() || f.delete()
    }.getOrDefault(false)

    private const val PREFS_NAME = "qbrowse_crash_meta"
    private const val KEY_LAST_EXIT_TS = "last_exit_ts"

    /**
     * Queries Android 11+ [ActivityManager.getHistoricalProcessExitReasons] so native
     * crashes (SIGSEGV / SIGABRT / MOZ_CRASH / ANR / LMK) that bypass JVM uncaught
     * exception handlers are captured into the local-only Crash Diagnostics viewer.
     */
    fun captureHistoricalProcessExit(
        context: Context,
        ignoreLastTimestamp: Boolean = false,
    ): String? {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return null
        return runCatching {
            val am = context.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager ?: return null
            val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            val lastTs = prefs.getLong(KEY_LAST_EXIT_TS, 0L)
            val exits = am.getHistoricalProcessExitReasons(context.packageName, 0, 32)
            val candidates = exits.filter { (ignoreLastTimestamp || it.timestamp > lastTs) && isAbnormalExitReason(it.reason, it.status) }
            val abnormal = candidates
                .filter { it.processName == context.packageName }
                .maxByOrNull { it.timestamp }
                ?: candidates.maxByOrNull { it.timestamp }
                ?: return null

            val traceBytes = runCatching {
                abnormal.traceInputStream?.use { input ->
                    val out = ByteArrayOutputStream()
                    val buf = ByteArray(4096)
                    var total = 0
                    val cap = 4 * 1024 * 1024
                    while (total < cap) {
                        val r = input.read(buf, 0, minOf(buf.size, cap - total))
                        if (r <= 0) break
                        out.write(buf, 0, r)
                        total += r
                    }
                    out.toByteArray()
                }
            }.getOrNull()

            val df = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", Locale.US).apply {
                timeZone = TimeZone.getTimeZone("UTC")
            }
            val device = listOf(Build.MANUFACTURER.orEmpty().trim(), Build.MODEL.orEmpty().trim())
                .filter { it.isNotBlank() }
                .joinToString(" ")
                .ifBlank { "Unknown" }

            val extractedTrace = if (traceBytes != null && traceBytes.isNotEmpty()) {
                extractReadableTrace(traceBytes, maxChars = MAX_REPORT_CHARS - 1024)
            } else {
                ""
            }

            val report = buildString {
                appendLine("QBrowse Android Process Exit Report (Local Only)")
                appendLine("Time (UTC): ${df.format(Date(abnormal.timestamp))}")
                appendLine("App: v${BuildConfig.VERSION_NAME} (build #${BuildConfig.VERSION_CODE})")
                appendLine("Device: $device (API ${Build.VERSION.SDK_INT})")
                appendLine("Process: ${abnormal.processName.orEmpty().ifBlank { context.packageName }}")
                appendLine("Reason: ${formatExitReasonName(abnormal.reason)}")
                appendLine("Signal/Status: ${formatSignalStatus(abnormal.status)}")
                appendLine("Memory: PSS ${abnormal.pss / 1024L} MB • RSS ${abnormal.rss / 1024L} MB")
                if (!abnormal.description.isNullOrBlank()) {
                    appendLine("Description: ${abnormal.description}")
                }
                if (extractedTrace.isNotBlank()) {
                    appendLine()
                    appendLine("--- Trace / Tombstone ---")
                    append(extractedTrace)
                }
            }.take(MAX_REPORT_CHARS)

            writeReport(context.applicationContext, report)
            if (abnormal.timestamp > lastTs) {
                prefs.edit().putLong(KEY_LAST_EXIT_TS, abnormal.timestamp).apply()
            }
            report
        }.getOrNull()
    }

    /**
     * Returns a formatted local-only summary of recent OS process exits across the main
     * process and GeckoView child processes so diagnostics remain useful even when no
     * tombstone matched the stored timestamp.
     */
    fun readRecentProcessExits(context: Context, limit: Int = 10): String? {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return null
        return runCatching {
            val am = context.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager ?: return null
            val exits = am.getHistoricalProcessExitReasons(context.packageName, 0, 32)
            if (exits.isEmpty()) return null
            val df = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", Locale.US).apply {
                timeZone = TimeZone.getTimeZone("UTC")
            }
            val device = listOf(Build.MANUFACTURER.orEmpty().trim(), Build.MODEL.orEmpty().trim())
                .filter { it.isNotBlank() }
                .joinToString(" ")
                .ifBlank { "Unknown" }
            buildString {
                appendLine("QBrowse Recent OS Process Exits (Local Only)")
                appendLine("App: v${BuildConfig.VERSION_NAME} (build #${BuildConfig.VERSION_CODE})")
                appendLine("Device: $device (API ${Build.VERSION.SDK_INT})")
                appendLine()
                exits.take(limit.coerceAtLeast(1)).forEach { info ->
                    val hasTrace = runCatching { info.traceInputStream?.use { it.available() > 0 || it.read() >= 0 } == true }.getOrDefault(false)
                    appendLine("${df.format(Date(info.timestamp))}  ${info.processName}")
                    appendLine("  reason=${formatExitReasonName(info.reason)}  status=${formatSignalStatus(info.status)}  rss=${info.rss / 1024L}MB  trace=${if (hasTrace) "yes" else "no"}")
                    if (!info.description.isNullOrBlank()) {
                        appendLine("  desc=${info.description}")
                    }
                }
            }.trimEnd().take(MAX_REPORT_CHARS)
        }.getOrNull()
    }

    internal fun isAbnormalExitReason(reason: Int, status: Int): Boolean = when (reason) {
        ApplicationExitInfo.REASON_CRASH_NATIVE,
        ApplicationExitInfo.REASON_CRASH,
        ApplicationExitInfo.REASON_ANR,
        ApplicationExitInfo.REASON_LOW_MEMORY,
        ApplicationExitInfo.REASON_EXCESSIVE_RESOURCE_USAGE,
        ApplicationExitInfo.REASON_SIGNALED,
        -> true
        ApplicationExitInfo.REASON_OTHER -> status != 0
        else -> false
    }

    internal fun formatExitReasonName(reason: Int): String = when (reason) {
        1 -> "EXIT_SELF (1)"
        2 -> "SIGNALED (2)"
        3 -> "LOW_MEMORY (3)"
        4 -> "CRASH (4)"
        5 -> "CRASH_NATIVE (5)"
        6 -> "ANR (6)"
        7 -> "INITIALIZATION_FAILURE (7)"
        8 -> "PERMISSION_CHANGE (8)"
        9 -> "EXCESSIVE_RESOURCE_USAGE (9)"
        10 -> "USER_REQUESTED (10)"
        11 -> "USER_STOPPED (11)"
        12 -> "DEPENDENCY_DIED (12)"
        13 -> "OTHER (13)"
        14 -> "FREEZER (14)"
        15 -> "PACKAGE_STATE_CHANGE (15)"
        16 -> "PACKAGE_UPDATED (16)"
        else -> "REASON_$reason"
    }

    internal fun formatSignalStatus(status: Int): String = when (status) {
        0 -> "0"
        4 -> "SIGILL (4)"
        6 -> "SIGABRT (6)"
        7 -> "SIGBUS (7)"
        8 -> "SIGFPE (8)"
        9 -> "SIGKILL (9)"
        11 -> "SIGSEGV (11)"
        15 -> "SIGTERM (15)"
        else -> status.toString()
    }

    /**
     * Extracts readable crash diagnostics from either plain UTF-8 ANR/stack traces or
     * Android 12+ binary `tombstone.proto` files. For protobuf tombstones, extracts the
     * crashing thread (`tid`), signal/fault address, abort message, causes, and clean
     * symbolized backtrace frames.
     */
    internal fun extractReadableTrace(bytes: ByteArray, maxChars: Int = MAX_REPORT_CHARS): String {
        if (bytes.isEmpty() || maxChars <= 0) return ""
        val looksBinary = isLikelyBinaryTrace(bytes)
        val text = if (!looksBinary) {
            bytes.toString(Charsets.UTF_8).trim()
        } else {
            parseTombstoneProto(bytes, maxChars)
                ?.takeIf { it.isNotBlank() }
                ?: extractPrintableRuns(bytes, maxChars)
        }
        return if (text.length <= maxChars) text else text.take(maxChars - 14) + "\n… [truncated]"
    }

    private fun isLikelyBinaryTrace(bytes: ByteArray): Boolean {
        val sampleLen = minOf(bytes.size, 2048)
        var nonText = 0
        for (i in 0 until sampleLen) {
            val c = bytes[i].toInt() and 0xFF
            if (c == 0 || c in 1..8 || c in 14..31 || c == 127) {
                nonText++
            }
        }
        return nonText > 2
    }

    private fun extractPrintableRuns(bytes: ByteArray, maxChars: Int): String {
        val sb = StringBuilder()
        val cur = StringBuilder()
        for (b in bytes) {
            val c = b.toInt() and 0xFF
            if (c in 32..126 || c == '\t'.code) {
                cur.append(c.toChar())
            } else {
                if (cur.length >= 4) {
                    sb.append(cur).append('\n')
                    if (sb.length >= maxChars) break
                }
                cur.setLength(0)
            }
        }
        if (cur.length >= 4 && sb.length < maxChars) {
            sb.append(cur)
        }
        return sb.toString().trim()
    }

    private data class ProtoFrame(
        val relPc: Long = 0L,
        val pc: Long = 0L,
        val functionName: String = "",
        val functionOffset: Long = 0L,
        val fileName: String = "",
        val buildId: String = "",
    )

    private data class ProtoThread(
        val id: Int = 0,
        val name: String = "",
        val frames: List<ProtoFrame> = emptyList(),
    )

    private class ProtoReader(private val data: ByteArray, private val end: Int = data.size) {
        var pos: Int = 0
            private set

        fun hasRemaining(): Boolean = pos < end

        fun readVarint(): Long {
            var result = 0L
            var shift = 0
            while (pos < end && shift < 64) {
                val b = data[pos++].toInt() and 0xFF
                result = result or ((b and 0x7F).toLong() shl shift)
                if ((b and 0x80) == 0) return result
                shift += 7
            }
            return result
        }

        fun readBytesSlice(): ByteArray? {
            val len = readVarint().toInt()
            if (len < 0 || pos + len > end) return null
            val slice = data.copyOfRange(pos, pos + len)
            pos += len
            return slice
        }

        fun skipField(wireType: Int): Boolean {
            when (wireType) {
                0 -> readVarint()
                1 -> {
                    if (pos + 8 > end) return false
                    pos += 8
                }
                2 -> {
                    val len = readVarint().toInt()
                    if (len < 0 || pos + len > end) return false
                    pos += len
                }
                5 -> {
                    if (pos + 4 > end) return false
                    pos += 4
                }
                else -> return false
            }
            return true
        }
    }

    private fun parseTombstoneProto(bytes: ByteArray, maxChars: Int): String? {
        return runCatching {
            val reader = ProtoReader(bytes)
            var fingerprint = ""
            var timestamp = ""
            var pid = 0
            var tid = 0
            var sigName = ""
            var sigCode = ""
            var hasFaultAddr = false
            var faultAddr = 0L
            var abortMessage = ""
            val causes = mutableListOf<String>()
            var crashingThread: ProtoThread? = null
            var firstThreadWithFrames: ProtoThread? = null
            var parsedThreadCount = 0

            while (reader.hasRemaining()) {
                val tag = reader.readVarint()
                val field = (tag ushr 3).toInt()
                val wire = (tag and 0x07).toInt()
                if (field <= 0) break
                when (field) {
                    1 -> if (wire == 2) fingerprint = reader.readBytesSlice()?.toString(Charsets.UTF_8).orEmpty() else if (!reader.skipField(wire)) break
                    4 -> if (wire == 2) timestamp = reader.readBytesSlice()?.toString(Charsets.UTF_8).orEmpty() else if (!reader.skipField(wire)) break
                    5 -> if (wire == 0) pid = reader.readVarint().toInt() else if (!reader.skipField(wire)) break
                    6 -> if (wire == 0) tid = reader.readVarint().toInt() else if (!reader.skipField(wire)) break
                    10 -> if (wire == 2) {
                        val sub = reader.readBytesSlice() ?: break
                        val sr = ProtoReader(sub)
                        while (sr.hasRemaining()) {
                            val st = sr.readVarint()
                            val sf = (st ushr 3).toInt()
                            val sw = (st and 0x07).toInt()
                            when (sf) {
                                2 -> if (sw == 2) sigName = sr.readBytesSlice()?.toString(Charsets.UTF_8).orEmpty() else if (!sr.skipField(sw)) break
                                4 -> if (sw == 2) sigCode = sr.readBytesSlice()?.toString(Charsets.UTF_8).orEmpty() else if (!sr.skipField(sw)) break
                                5 -> if (sw == 0) hasFaultAddr = sr.readVarint() != 0L else if (!sr.skipField(sw)) break
                                6 -> if (sw == 0) faultAddr = sr.readVarint() else if (!sr.skipField(sw)) break
                                else -> if (!sr.skipField(sw)) break
                            }
                        }
                    } else if (!reader.skipField(wire)) break
                    14 -> if (wire == 2) abortMessage = reader.readBytesSlice()?.toString(Charsets.UTF_8).orEmpty() else if (!reader.skipField(wire)) break
                    15 -> if (wire == 2) {
                        val sub = reader.readBytesSlice() ?: break
                        val cr = ProtoReader(sub)
                        while (cr.hasRemaining()) {
                            val ct = cr.readVarint()
                            val cf = (ct ushr 3).toInt()
                            val cw = (ct and 0x07).toInt()
                            if (cf == 1 && cw == 2) {
                                val hr = cr.readBytesSlice()?.toString(Charsets.UTF_8).orEmpty()
                                if (hr.isNotBlank()) causes.add(hr)
                            } else if (!cr.skipField(cw)) break
                        }
                    } else if (!reader.skipField(wire)) break
                    16 -> if (wire == 2) {
                        val entry = reader.readBytesSlice() ?: break
                        val er = ProtoReader(entry)
                        var entryKey = 0
                        var threadBytes: ByteArray? = null
                        while (er.hasRemaining()) {
                            val et = er.readVarint()
                            val ef = (et ushr 3).toInt()
                            val ew = (et and 0x07).toInt()
                            when (ef) {
                                1 -> if (ew == 0) entryKey = er.readVarint().toInt() else if (!er.skipField(ew)) break
                                2 -> if (ew == 2) threadBytes = er.readBytesSlice() else if (!er.skipField(ew)) break
                                else -> if (!er.skipField(ew)) break
                            }
                        }
                        if (threadBytes != null) {
                            parsedThreadCount++
                            val parsedThread = parseProtoThread(entryKey, threadBytes)
                            if (tid != 0 && (entryKey == tid || parsedThread.id == tid)) {
                                crashingThread = parsedThread
                            }
                            if (firstThreadWithFrames == null && parsedThread.frames.isNotEmpty()) {
                                firstThreadWithFrames = parsedThread
                            }
                        }
                    } else if (!reader.skipField(wire)) break
                    else -> if (!reader.skipField(wire)) break
                }
            }

            if (sigName.isBlank() && crashingThread == null && causes.isEmpty() && abortMessage.isBlank()) {
                return@runCatching null
            }

            val out = buildString {
                if (fingerprint.isNotBlank()) appendLine("Build: $fingerprint")
                if (timestamp.isNotBlank()) appendLine("Tombstone time: $timestamp")
                if (pid != 0 || tid != 0) appendLine("pid: $pid, tid: $tid")
                if (sigName.isNotBlank()) {
                    val fault = if (hasFaultAddr) " fault addr 0x${faultAddr.toULong().toString(16)}" else ""
                    appendLine("signal: $sigName ($sigCode)$fault")
                }
                if (abortMessage.isNotBlank()) appendLine("Abort message: $abortMessage")
                causes.forEach { appendLine("Cause: $it") }

                val target = crashingThread ?: firstThreadWithFrames
                if (target != null) {
                    appendLine()
                    if (crashingThread == null && tid != 0) {
                        appendLine("Note: tid $tid not found in $parsedThreadCount parsed threads; showing fallback thread.")
                    }
                    val header = if (crashingThread != null) "Crashing thread" else "Thread"
                    appendLine("$header: ${target.name.ifBlank { "unknown" }} (tid ${target.id})")
                    target.frames.take(48).forEachIndexed { idx, f ->
                        val pcVal = if (f.relPc != 0L) f.relPc else f.pc
                        val pcHex = pcVal.toULong().toString(16).padStart(16, '0')
                        val shortFile = f.fileName.substringAfterLast('!').ifBlank { f.fileName }
                        val fnPart = if (f.functionName.isNotBlank()) {
                            if (f.functionOffset > 0L) " (${f.functionName}+${f.functionOffset})" else " (${f.functionName})"
                        } else {
                            ""
                        }
                        appendLine("#${idx.toString().padStart(2, '0')} pc $pcHex  $shortFile$fnPart")
                    }
                }
            }.trim()

            if (out.length <= maxChars) out else out.take(maxChars - 14) + "\n… [truncated]"
        }.getOrNull()
    }

    private fun parseProtoThread(fallbackId: Int, bytes: ByteArray): ProtoThread {
        val tr = ProtoReader(bytes)
        var id = fallbackId
        var name = ""
        val frames = mutableListOf<ProtoFrame>()
        while (tr.hasRemaining()) {
            val tt = tr.readVarint()
            val tf = (tt ushr 3).toInt()
            val tw = (tt and 0x07).toInt()
            when (tf) {
                1 -> if (tw == 0) id = tr.readVarint().toInt() else if (!tr.skipField(tw)) break
                2 -> if (tw == 2) name = tr.readBytesSlice()?.toString(Charsets.UTF_8).orEmpty() else if (!tr.skipField(tw)) break
                4 -> if (tw == 2) {
                    val fb = tr.readBytesSlice() ?: break
                    val fr = ProtoReader(fb)
                    var relPc = 0L
                    var pc = 0L
                    var fn = ""
                    var fnOff = 0L
                    var file = ""
                    var buildId = ""
                    while (fr.hasRemaining()) {
                        val ft = fr.readVarint()
                        val ff = (ft ushr 3).toInt()
                        val fw = (ft and 0x07).toInt()
                        when (ff) {
                            1 -> if (fw == 0) relPc = fr.readVarint() else if (!fr.skipField(fw)) break
                            2 -> if (fw == 0) pc = fr.readVarint() else if (!fr.skipField(fw)) break
                            4 -> if (fw == 2) fn = fr.readBytesSlice()?.toString(Charsets.UTF_8).orEmpty() else if (!fr.skipField(fw)) break
                            5 -> if (fw == 0) fnOff = fr.readVarint() else if (!fr.skipField(fw)) break
                            6 -> if (fw == 2) file = fr.readBytesSlice()?.toString(Charsets.UTF_8).orEmpty() else if (!fr.skipField(fw)) break
                            8 -> if (fw == 2) buildId = fr.readBytesSlice()?.toString(Charsets.UTF_8).orEmpty() else if (!fr.skipField(fw)) break
                            else -> if (!fr.skipField(fw)) break
                        }
                    }
                    frames.add(ProtoFrame(relPc = relPc, pc = pc, functionName = fn, functionOffset = fnOff, fileName = file, buildId = buildId))
                } else if (!tr.skipField(tw)) break
                else -> if (!tr.skipField(tw)) break
            }
        }
        return ProtoThread(id = id, name = name, frames = frames)
    }
}
