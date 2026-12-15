package com.qbrowse.android.data

import android.content.Context
import com.qbrowse.android.model.OfflineArticle
import com.qbrowse.android.model.ReaderContent
import com.qbrowse.android.model.ReaderImageItem
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.File
import java.net.URI
import java.security.MessageDigest
import java.util.concurrent.TimeUnit

class OfflineReadingStore(private val context: Context) {
    private val json = Json { ignoreUnknownKeys = true; isLenient = true; encodeDefaults = true }
    private val rootDir: File by lazy {
        File(context.filesDir, "offline_reading").apply { mkdirs() }
    }
    private val indexFile: File by lazy { File(rootDir, "articles.json") }
    private val client: OkHttpClient by lazy {
        OkHttpClient.Builder()
            .connectTimeout(12, TimeUnit.SECONDS)
            .readTimeout(15, TimeUnit.SECONDS)
            .followRedirects(true)
            .build()
    }

    suspend fun loadArticles(): List<OfflineArticle> = withContext(Dispatchers.IO) {
        runCatching {
            if (!indexFile.exists()) return@runCatching emptyList()
            val raw = indexFile.readText()
            if (raw.isBlank()) emptyList()
            else json.decodeFromString<List<OfflineArticle>>(raw).sortedByDescending { it.savedAtMs }
        }.getOrDefault(emptyList())
    }

    suspend fun deleteArticle(id: String): List<OfflineArticle> = withContext(Dispatchers.IO) {
        val current = loadArticles().filterNot { it.id == id }
        runCatching {
            File(rootDir, id).deleteRecursively()
            writeIndex(current)
        }
        current
    }

    suspend fun saveArticleWithImages(article: ReaderContent): Pair<OfflineArticle, List<OfflineArticle>> =
        withContext(Dispatchers.IO) {
            val id = stableId(article.url.ifBlank { article.title })
            val articleDir = File(rootDir, id).apply {
                if (exists()) deleteRecursively()
                mkdirs()
            }

            var totalBytes = 0L
            var localLeadPath = ""
            val leadUrl = article.leadImageUrl.trim()
            if (isDownloadableImageUrl(leadUrl)) {
                val downloaded = downloadImageToDir(leadUrl, article.url, articleDir, "lead")
                if (downloaded != null) {
                    localLeadPath = downloaded.first.absolutePath
                    totalBytes += downloaded.second
                }
            }

            val cachedImages = mutableListOf<ReaderImageItem>()
            article.images.take(16).forEachIndexed { idx, img ->
                val remote = img.remoteUrl.trim()
                if (!isDownloadableImageUrl(remote)) return@forEachIndexed
                if (remote == leadUrl && localLeadPath.isNotBlank()) {
                    cachedImages.add(img.copy(localPath = localLeadPath))
                    return@forEachIndexed
                }
                val downloaded = downloadImageToDir(remote, article.url, articleDir, "img_$idx")
                if (downloaded != null) {
                    totalBytes += downloaded.second
                    cachedImages.add(img.copy(localPath = downloaded.first.absolutePath))
                } else {
                    cachedImages.add(img)
                }
            }

            val saved = OfflineArticle(
                id = id,
                url = article.url,
                title = article.title,
                byline = article.byline,
                siteName = article.siteName,
                excerpt = article.paragraphs.firstOrNull().orEmpty().take(180),
                readingTimeMinutes = article.readingTimeMinutes.coerceAtLeast(1),
                wordCount = article.wordCount,
                paragraphs = article.paragraphs,
                leadImageUrl = leadUrl,
                leadImageLocalPath = localLeadPath,
                images = cachedImages,
                savedAtMs = System.currentTimeMillis(),
                cachedBytes = totalBytes,
            )

            val next = (listOf(saved) + loadArticles().filterNot { it.id == id })
                .sortedByDescending { it.savedAtMs }
            writeIndex(next)
            saved to next
        }

    private fun writeIndex(articles: List<OfflineArticle>) {
        indexFile.parentFile?.mkdirs()
        indexFile.writeText(json.encodeToString(articles))
    }

    private fun downloadImageToDir(
        imageUrl: String,
        refererUrl: String,
        dir: File,
        baseName: String,
    ): Pair<File, Long>? = runCatching {
        val reqBuilder = Request.Builder()
            .url(imageUrl)
            .header(
                "User-Agent",
                "Mozilla/5.0 (Linux; Android 15; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
            )
        if (refererUrl.startsWith("http://", true) || refererUrl.startsWith("https://", true)) {
            reqBuilder.header("Referer", refererUrl)
        }
        client.newCall(reqBuilder.build()).execute().use { resp ->
            if (!resp.isSuccessful) return@runCatching null
            val contentType = resp.header("Content-Type")?.lowercase().orEmpty()
            val body = resp.body ?: return@runCatching null
            val bytes = body.bytes()
            if (bytes.isEmpty() || bytes.size > 4 * 1024 * 1024) return@runCatching null
            val ext = when {
                contentType.contains("png") -> "png"
                contentType.contains("webp") -> "webp"
                contentType.contains("gif") -> "gif"
                contentType.contains("svg") -> "svg"
                else -> "jpg"
            }
            val out = File(dir, "$baseName.$ext")
            out.writeBytes(bytes)
            out to bytes.size.toLong()
        }
    }.getOrNull()

    private fun stableId(seed: String): String {
        val digest = MessageDigest.getInstance("SHA-256").digest(seed.toByteArray())
        return digest.take(10).joinToString("") { "%02x".format(it) }
    }

    companion object {
        private val IMG_TAG_REGEX = Regex("<img\\b([^>]*)>", RegexOption.IGNORE_CASE)
        private val P_SPLIT_REGEX = Regex("</(p|h1|h2|h3|h4|blockquote|li)>", RegexOption.IGNORE_CASE)

        fun extractImagesFromHtml(
            contentHtml: String,
            baseUrl: String,
            paragraphCount: Int,
            leadImageUrl: String,
        ): Pair<String, List<ReaderImageItem>> {
            val resolvedLead = resolveUrl(leadImageUrl, baseUrl).takeIf { isDownloadableImageUrl(it) }.orEmpty()
            if (contentHtml.isBlank()) return resolvedLead to emptyList()

            val items = mutableListOf<ReaderImageItem>()
            val seen = HashSet<String>()
            if (resolvedLead.isNotBlank()) seen.add(resolvedLead)

            for (match in IMG_TAG_REGEX.findAll(contentHtml)) {
                if (items.size >= 16) break
                val attrs = match.groupValues[1]
                val rawSrc = extractAttr(attrs, "src")
                    .ifBlank { extractAttr(attrs, "data-src") }
                    .ifBlank { extractAttr(attrs, "data-original") }
                    .ifBlank { extractFirstSrcsetUrl(extractAttr(attrs, "srcset")) }
                val resolved = resolveUrl(rawSrc, baseUrl)
                if (!isDownloadableImageUrl(resolved) || !seen.add(resolved)) continue

                val widthAttr = extractAttr(attrs, "width").toIntOrNull()
                val heightAttr = extractAttr(attrs, "height").toIntOrNull()
                if ((widthAttr != null && widthAttr <= 4) || (heightAttr != null && heightAttr <= 4)) continue

                val alt = extractAttr(attrs, "alt").trim()
                val beforeHtml = contentHtml.substring(0, match.range.first)
                val blockCount = P_SPLIT_REGEX.findAll(beforeHtml).count()
                val afterIdx = (blockCount - 1).coerceIn(-1, (paragraphCount - 1).coerceAtLeast(0))

                items.add(
                    ReaderImageItem(
                        remoteUrl = resolved,
                        alt = alt,
                        afterParagraphIndex = afterIdx,
                    ),
                )
            }

            val finalLead = resolvedLead.ifBlank { items.firstOrNull()?.remoteUrl.orEmpty() }
            val filteredItems = if (finalLead.isNotBlank()) {
                items.filterNot { it.remoteUrl == finalLead }
            } else {
                items
            }
            return finalLead to filteredItems
        }

        private fun extractAttr(attrs: String, name: String): String {
            val quoted = Regex("\\b$name\\s*=\\s*[\"']([^\"']+)[\"']", RegexOption.IGNORE_CASE).find(attrs)
            if (quoted != null) return quoted.groupValues[1].trim()
            val unquoted = Regex("\\b$name\\s*=\\s*([^\\s>]+)", RegexOption.IGNORE_CASE).find(attrs)
            return unquoted?.groupValues?.getOrNull(1)?.trim().orEmpty()
        }

        private fun extractFirstSrcsetUrl(srcset: String): String {
            if (srcset.isBlank()) return ""
            return srcset.split(",").firstOrNull()?.trim()?.split(Regex("\\s+"))?.firstOrNull().orEmpty()
        }

        private fun resolveUrl(raw: String, baseUrl: String): String {
            val clean = raw.trim()
            if (clean.isBlank()) return ""
            if (clean.startsWith("http://", true) || clean.startsWith("https://", true)) return clean
            if (clean.startsWith("//")) return "https:$clean"
            return runCatching { URI(baseUrl).resolve(clean).toString() }.getOrDefault("")
        }

        private fun isDownloadableImageUrl(url: String): Boolean {
            if (!url.startsWith("http://", true) && !url.startsWith("https://", true)) return false
            val lower = url.lowercase()
            if (lower.contains("1x1") || lower.contains("pixel.") || lower.contains("spacer.")) return false
            return true
        }
    }
}
