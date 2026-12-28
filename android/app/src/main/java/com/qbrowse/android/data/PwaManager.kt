package com.qbrowse.android.data

import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Typeface
import android.net.Uri
import androidx.core.content.pm.ShortcutInfoCompat
import androidx.core.content.pm.ShortcutManagerCompat
import androidx.core.graphics.drawable.IconCompat
import com.qbrowse.android.WebAppActivity
import com.qbrowse.android.model.InstalledPwa
import com.qbrowse.android.model.WebAppManifestInfo
import com.qbrowse.android.model.extractHost
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.File
import java.io.FileOutputStream
import java.security.MessageDigest
import java.util.concurrent.TimeUnit

object PwaManager {
    private const val ICONS_DIR = "pwa_icons"
    private const val ICON_SIZE_PX = 192

    private val httpClient: OkHttpClient by lazy {
        OkHttpClient.Builder()
            .connectTimeout(8, TimeUnit.SECONDS)
            .readTimeout(10, TimeUnit.SECONDS)
            .followRedirects(true)
            .build()
    }

    fun computePwaId(startUrl: String): String {
        val normalized = startUrl.trim().lowercase().trimEnd('/')
        val digest = MessageDigest.getInstance("SHA-256").digest(normalized.toByteArray(Charsets.UTF_8))
        return "pwa_" + digest.take(8).joinToString("") { "%02x".format(it) }
    }

    suspend fun installPwa(
        context: Context,
        manifest: WebAppManifestInfo,
        customName: String? = null,
    ): Result<InstalledPwa> = withContext(Dispatchers.IO) {
        runCatching {
            val cleanStartUrl = manifest.startUrl.trim()
            require(
                cleanStartUrl.startsWith("https://", ignoreCase = true) ||
                    cleanStartUrl.startsWith("http://", ignoreCase = true),
            ) { "Invalid web app URL" }

            val finalName = customName?.trim()?.takeIf { it.isNotBlank() }
                ?: manifest.shortName.trim().takeIf { it.isNotBlank() }
                ?: manifest.name.trim().takeIf { it.isNotBlank() }
                ?: extractHost(cleanStartUrl).ifBlank { "Web App" }
            val id = computePwaId(cleanStartUrl)
            val iconDir = File(context.filesDir, ICONS_DIR).apply { mkdirs() }
            val iconFile = File(iconDir, "$id.png")

            val bitmap = fetchIconBitmap(manifest.iconUrl, cleanStartUrl)
                ?: createMonogramBitmap(finalName, manifest.themeColor)

            val scaled = if (bitmap.width != ICON_SIZE_PX || bitmap.height != ICON_SIZE_PX) {
                Bitmap.createScaledBitmap(bitmap, ICON_SIZE_PX, ICON_SIZE_PX, true).also {
                    if (it !== bitmap) bitmap.recycle()
                }
            } else {
                bitmap
            }
            FileOutputStream(iconFile).use { out ->
                scaled.compress(Bitmap.CompressFormat.PNG, 100, out)
            }

            val pwa = InstalledPwa(
                id = id,
                name = finalName,
                shortName = finalName.take(18),
                startUrl = cleanStartUrl,
                scope = manifest.scope.ifBlank { cleanStartUrl },
                display = manifest.display.ifBlank { "standalone" },
                themeColor = manifest.themeColor,
                backgroundColor = manifest.backgroundColor,
                iconUrl = manifest.iconUrl,
                iconPath = iconFile.absolutePath,
                installedAtMs = System.currentTimeMillis(),
            )

            val launchIntent = buildLaunchIntent(context, pwa)
            val iconCompat = IconCompat.createWithBitmap(scaled)
            val shortcut = ShortcutInfoCompat.Builder(context, pwa.id)
                .setShortLabel(pwa.shortName.ifBlank { pwa.name })
                .setLongLabel(pwa.name)
                .setIcon(iconCompat)
                .setIntent(launchIntent)
                .build()

            if (ShortcutManagerCompat.isRequestPinShortcutSupported(context)) {
                withContext(Dispatchers.Main) {
                    runCatching {
                        ShortcutManagerCompat.requestPinShortcut(context, shortcut, null)
                    }
                }
            }
            scaled.recycle()
            pwa
        }
    }

    fun buildLaunchIntent(context: Context, pwa: InstalledPwa): Intent =
        Intent(context, WebAppActivity::class.java).apply {
            action = WebAppActivity.ACTION_LAUNCH_PWA
            data = Uri.parse(pwa.startUrl)
            putExtra(WebAppActivity.EXTRA_PWA_ID, pwa.id)
            putExtra(WebAppActivity.EXTRA_PWA_NAME, pwa.name)
            putExtra(WebAppActivity.EXTRA_PWA_START_URL, pwa.startUrl)
            putExtra(WebAppActivity.EXTRA_PWA_SCOPE, pwa.scope)
            putExtra(WebAppActivity.EXTRA_PWA_DISPLAY, pwa.display)
            putExtra(WebAppActivity.EXTRA_PWA_THEME_COLOR, pwa.themeColor)
            putExtra(WebAppActivity.EXTRA_PWA_BG_COLOR, pwa.backgroundColor)
            putExtra(WebAppActivity.EXTRA_PWA_ICON_PATH, pwa.iconPath)
        }

    fun launchPwa(context: Context, pwa: InstalledPwa) {
        val intent = buildLaunchIntent(context, pwa).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_DOCUMENT or Intent.FLAG_ACTIVITY_MULTIPLE_TASK)
        }
        runCatching { context.startActivity(intent) }
    }

    fun deletePwaAssets(context: Context, pwa: InstalledPwa) {
        runCatching {
            if (pwa.iconPath.isNotBlank()) {
                File(pwa.iconPath).delete()
            } else {
                File(File(context.filesDir, ICONS_DIR), "${pwa.id}.png").delete()
            }
        }
    }

    fun isUrlInScope(url: String, scope: String, startUrl: String): Boolean {
        val target = runCatching { Uri.parse(url) }.getOrNull() ?: return false
        val base = runCatching { Uri.parse(scope.ifBlank { startUrl }) }.getOrNull() ?: return false
        val targetScheme = target.scheme?.lowercase().orEmpty()
        val baseScheme = base.scheme?.lowercase().orEmpty()
        if (targetScheme != baseScheme) return false
        val targetHost = target.host?.lowercase()?.removePrefix("www.").orEmpty()
        val baseHost = base.host?.lowercase()?.removePrefix("www.").orEmpty()
        if (targetHost.isBlank() || targetHost != baseHost) return false
        val basePath = base.path?.takeIf { it.isNotBlank() } ?: "/"
        val targetPath = target.path?.takeIf { it.isNotBlank() } ?: "/"
        return targetPath.startsWith(basePath)
    }

    fun parseColorSafe(raw: String, fallback: Int): Int {
        val clean = raw.trim()
        if (clean.isEmpty()) return fallback
        return runCatching { Color.parseColor(clean) }.getOrDefault(fallback)
    }

    private fun fetchIconBitmap(iconUrl: String, startUrl: String): Bitmap? {
        val host = extractHost(startUrl)
        val candidates = buildList {
            if (iconUrl.startsWith("https://", true) || iconUrl.startsWith("http://", true)) {
                add(iconUrl)
            }
            if (host.contains(".")) {
                add("https://www.google.com/s2/favicons?domain=$host&sz=256")
            }
        }
        for (url in candidates) {
            val bmp = runCatching {
                val req = Request.Builder()
                    .url(url)
                    .header("User-Agent", "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36")
                    .build()
                httpClient.newCall(req).execute().use { resp ->
                    if (!resp.isSuccessful) return@use null
                    val bytes = resp.body?.bytes() ?: return@use null
                    BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
                }
            }.getOrNull()
            if (bmp != null && bmp.width >= 32 && bmp.height >= 32) {
                return bmp
            }
            bmp?.recycle()
        }
        return null
    }

    private fun createMonogramBitmap(name: String, themeColorHex: String): Bitmap {
        val bmp = Bitmap.createBitmap(ICON_SIZE_PX, ICON_SIZE_PX, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bmp)
        val bgColor = parseColorSafe(themeColorHex, Color.parseColor("#181C26"))
        val bgPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = bgColor }
        canvas.drawRoundRect(
            RectF(0f, 0f, ICON_SIZE_PX.toFloat(), ICON_SIZE_PX.toFloat()),
            44f,
            44f,
            bgPaint,
        )
        val luma = (0.299 * Color.red(bgColor) + 0.587 * Color.green(bgColor) + 0.114 * Color.blue(bgColor)) / 255.0
        val fgColor = if (luma > 0.6) Color.parseColor("#0B0D14") else Color.parseColor("#F5F6FA")
        val textPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = fgColor
            textSize = 92f
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            textAlign = Paint.Align.CENTER
        }
        val letter = name.trim().firstOrNull()?.uppercaseChar()?.toString() ?: "Q"
        val baseline = ICON_SIZE_PX / 2f - (textPaint.descent() + textPaint.ascent()) / 2f
        canvas.drawText(letter, ICON_SIZE_PX / 2f, baseline, textPaint)
        return bmp
    }
}
