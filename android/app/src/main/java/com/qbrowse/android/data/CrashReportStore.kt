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
    fun captureHistoricalProcessExit(context: Context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return
        runCatching {
            val am = context.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager ?: return
            val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            val lastTs = prefs.getLong(KEY_LAST_EXIT_TS, 0L)
            val exits = am.getHistoricalProcessExitReasons(context.packageName, 0, 5)
            val abnormal = exits
                .filter { it.timestamp > lastTs && isAbnormalExitReason(it.reason, it.status) }
                .maxByOrNull { it.timestamp }
                ?: return

            val traceBytes = runCatching {
                abnormal.traceInputStream?.use { input ->
                    val out = ByteArrayOutputStream()
                    val buf = ByteArray(4096)
                    var total = 0
                    val cap = 256 * 1024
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
            prefs.edit().putLong(KEY_LAST_EXIT_TS, abnormal.timestamp).apply()
        }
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
        5 -> "CRASH_NATIVE (5)"
        4 -> "CRASH (4)"
        6 -> "ANR (6)"
        3 -> "LOW_MEMORY (3)"
        9 -> "EXCESSIVE_RESOURCE_USAGE (9)"
        2 -> "SIGNALED (2)"
        13 -> "OTHER (13)"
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
     * Extracts readable lines from either plain UTF-8 ANR/stack traces or Android 12+
     * binary protobuf tombstones by scanning printable ASCII/UTF-8 runs.
     */
    internal fun extractReadableTrace(bytes: ByteArray, maxChars: Int = MAX_REPORT_CHARS): String {
        if (bytes.isEmpty() || maxChars <= 0) return ""
        val zeroCount = bytes.count { it == 0.toByte() }
        val looksBinary = zeroCount > bytes.size / 16
        val text = if (!looksBinary) {
            bytes.toString(Charsets.UTF_8).trim()
        } else {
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
            sb.toString().trim()
        }
        return if (text.length <= maxChars) text else text.take(maxChars - 14) + "\n… [truncated]"
    }
}
