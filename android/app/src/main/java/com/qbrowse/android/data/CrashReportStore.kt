package com.qbrowse.android.data

import android.content.Context
import android.os.Build
import com.qbrowse.android.BuildConfig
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
}
