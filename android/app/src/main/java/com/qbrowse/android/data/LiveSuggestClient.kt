package com.qbrowse.android.data

import com.qbrowse.android.model.SearchEngine
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.Call
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONArray
import org.json.JSONObject
import java.net.URLEncoder
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.TimeUnit

object LiveSuggestClient {
    private val http = OkHttpClient.Builder()
        .connectTimeout(1500, TimeUnit.MILLISECONDS)
        .readTimeout(1800, TimeUnit.MILLISECONDS)
        .build()

    private val cache = ConcurrentHashMap<String, List<String>>()

    @Volatile
    private var activeCall: Call? = null

    private val TOP_SITES = listOf(
        "youtube.com", "google.com", "github.com", "reddit.com", "wikipedia.org",
        "x.com", "twitter.com", "instagram.com", "facebook.com", "linkedin.com",
        "chatgpt.com", "gemini.google.com", "claude.ai", "perplexity.ai", "openai.com",
        "spotify.com", "discord.com", "twitch.tv", "netflix.com", "amazon.com",
        "proton.me", "gmail.com", "outlook.com", "apple.com", "microsoft.com",
        "linuxmint.com", "ubuntu.com", "archlinux.org", "cloudflare.com", "vercel.com",
        "stackoverflow.com", "news.ycombinator.com", "steampowered.com", "epicgames.com",
        "ebay.com", "aliexpress.com", "booking.com", "airbnb.com", "paypal.com",
        "nytimes.com", "bbc.co.uk", "theguardian.com", "reuters.com", "imdb.com",
        "notion.so", "figma.com", "canva.com", "dropbox.com", "drive.google.com",
        "duckduckgo.com", "brave.com", "rust-lang.org", "developer.android.com",
    )

    /**
     * 0ms instant domain prefix / substring matching against popular sites.
     */
    fun instantTopSiteMatches(query: String): List<String> {
        val q = query.trim().lowercase()
            .removePrefix("https://")
            .removePrefix("http://")
            .removePrefix("www.")
        if (q.length < 2 || q.contains(" ")) return emptyList()
        val starts = TOP_SITES.filter { it.startsWith(q) }
        val contains = TOP_SITES.filter { !it.startsWith(q) && it.contains(q) }
        return (starts + contains).take(3)
    }

    /**
     * Pre-warms TLS/HTTP2 socket when Omnibox opens for near-instant first suggestion.
     */
    suspend fun prewarm(engine: SearchEngine) = withContext(Dispatchers.IO) {
        val template = engine.suggestUrlTemplate ?: return@withContext
        val url = template.replace("%s", "")
        runCatching {
            val req = Request.Builder().url(url).head().build()
            http.newCall(req).execute().close()
        }
    }

    suspend fun fetchSuggestions(query: String, engine: SearchEngine): List<String> = withContext(Dispatchers.IO) {
        val trimmed = query.trim()
        if (trimmed.length < 2) return@withContext emptyList()
        val cacheKey = "${engine.name}:$trimmed"
        cache[cacheKey]?.let { return@withContext it }

        val template = engine.suggestUrlTemplate ?: return@withContext emptyList()
        val encoded = URLEncoder.encode(trimmed, "UTF-8")
        val url = template.replace("%s", encoded)

        activeCall?.cancel()
        runCatching {
            val req = Request.Builder()
                .url(url)
                .header("User-Agent", "Mozilla/5.0 (Linux; Android 15) QBrowse/1.6")
                .build()
            val call = http.newCall(req)
            activeCall = call
            call.execute().use { resp ->
                if (!resp.isSuccessful) return@use emptyList()
                val body = resp.body?.string()?.trim().orEmpty()
                if (body.isEmpty()) return@use emptyList()
                val parsed = parseSuggestPayload(body, engine)
                if (parsed.isNotEmpty()) {
                    if (cache.size > 120) cache.clear()
                    cache[cacheKey] = parsed
                }
                parsed
            }
        }.getOrDefault(emptyList())
    }

    private fun parseSuggestPayload(body: String, engine: SearchEngine): List<String> {
        if (body.startsWith("[")) {
            val arr = JSONArray(body)
            if (arr.length() >= 2 && arr.optJSONArray(1) != null) {
                val list = arr.getJSONArray(1)
                return (0 until list.length())
                    .mapNotNull { list.optString(it).takeIf { s -> s.isNotBlank() } }
                    .distinct()
                    .take(6)
            }
            if (engine == SearchEngine.DUCKDUCKGO) {
                return (0 until arr.length())
                    .mapNotNull { arr.optJSONObject(it)?.optString("phrase")?.takeIf { s -> s.isNotBlank() } }
                    .distinct()
                    .take(6)
            }
        }
        if (body.startsWith("{")) {
            val obj = JSONObject(body)
            val results = obj.optJSONArray("results") ?: return emptyList()
            return (0 until results.length())
                .mapNotNull { results.optString(it).takeIf { s -> s.isNotBlank() } }
                .distinct()
                .take(6)
        }
        return emptyList()
    }

    fun tryEvalMath(raw: String): String? {
        val expr = raw.trim().replace(" ", "")
        if (expr.length < 3 || !expr.any { it in "+-*/" }) return null
        if (!expr.all { it.isDigit() || it in "+-*/.()" }) return null
        return runCatching {
            val value = MathParser(expr).parse()
            if (value.isNaN() || value.isInfinite()) null
            else if (value % 1.0 == 0.0) value.toLong().toString()
            else String.format(java.util.Locale.US, "%.4f", value).trimEnd('0').trimEnd('.')
        }.getOrNull()
    }

    private class MathParser(private val s: String) {
        private var pos = 0

        fun parse(): Double {
            val v = parseExpr()
            if (pos != s.length) error("unexpected char")
            return v
        }

        private fun parseExpr(): Double {
            var v = parseTerm()
            while (pos < s.length) {
                v = when (s[pos]) {
                    '+' -> { pos++; v + parseTerm() }
                    '-' -> { pos++; v - parseTerm() }
                    else -> break
                }
            }
            return v
        }

        private fun parseTerm(): Double {
            var v = parseFactor()
            while (pos < s.length) {
                v = when (s[pos]) {
                    '*' -> { pos++; v * parseFactor() }
                    '/' -> {
                        pos++
                        val d = parseFactor()
                        if (d == 0.0) Double.NaN else v / d
                    }
                    else -> break
                }
            }
            return v
        }

        private fun parseFactor(): Double {
            if (pos < s.length && s[pos] == '(') {
                pos++
                val v = parseExpr()
                if (pos >= s.length || s[pos] != ')') error("missing )")
                pos++
                return v
            }
            val start = pos
            if (pos < s.length && (s[pos] == '+' || s[pos] == '-')) pos++
            while (pos < s.length && (s[pos].isDigit() || s[pos] == '.')) pos++
            if (pos == start) error("expected number")
            return s.substring(start, pos).toDouble()
        }
    }
}
