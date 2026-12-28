package com.qbrowse.android.data

import android.content.Context
import android.net.Uri
import com.google.mediapipe.tasks.genai.llminference.LlmInference
import com.google.mediapipe.tasks.genai.llminference.LlmInferenceSession
import com.google.mlkit.genai.common.DownloadStatus
import com.google.mlkit.genai.common.FeatureStatus
import com.google.mlkit.genai.common.GenAiException
import com.google.mlkit.genai.prompt.Generation
import com.google.mlkit.genai.prompt.GenerativeModel
import com.qbrowse.android.model.GeminiNanoAvailability
import com.qbrowse.android.model.LocalAiTier
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import okhttp3.Call
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.File
import java.io.FileOutputStream
import java.util.concurrent.TimeUnit

data class LocalAiResult(
    val text: String,
    val engineLabel: String,
)

class LocalAiEngine(
    private val context: Context,
    private val scope: CoroutineScope,
) {
    private val appContext = context.applicationContext
    private val gemmaLock = Any()
    private var gemmaInference: LlmInference? = null
    private var loadedModelPath: String? = null
    private var unloadJob: Job? = null
    private var nanoClient: GenerativeModel? = null
    private var nanoWarmedUp = false
    @Volatile
    private var activeDownloadCall: Call? = null
    private val downloadClient = OkHttpClient.Builder()
        .connectTimeout(20, TimeUnit.SECONDS)
        .readTimeout(60, TimeUnit.SECONDS)
        .followRedirects(true)
        .build()

    companion object {
        const val DEFAULT_LOCAL_LLM_URL =
            "https://huggingface.co/litert-community/Qwen2.5-0.5B-Instruct/resolve/main/Qwen2.5-0.5B-Instruct_multi-prefill-seq_q8_ekv1280.task"
        const val DEFAULT_LOCAL_LLM_FILE = "qbrowse-local-llm.task"
    }

    fun modelsDir(): File = File(appContext.filesDir, "models").apply { mkdirs() }

    fun findGemmaModelFile(): File? {
        val dir = modelsDir()
        return dir.listFiles()?.firstOrNull { f ->
            f.isFile && f.length() > 1_000_000L && (
                f.name.endsWith(".task", ignoreCase = true) ||
                    f.name.endsWith(".litertlm", ignoreCase = true) ||
                    f.name.endsWith(".bin", ignoreCase = true)
                )
        }
    }

    suspend fun downloadLocalModel(
        onProgress: (downloadedBytes: Long, totalBytes: Long) -> Unit,
    ): Result<File> = withContext(Dispatchers.IO) {
        val dir = modelsDir()
        val partFile = File(dir, "$DEFAULT_LOCAL_LLM_FILE.part")
        val finalFile = File(dir, DEFAULT_LOCAL_LLM_FILE)
        runCatching {
            val req = Request.Builder().url(DEFAULT_LOCAL_LLM_URL).get().build()
            val call = downloadClient.newCall(req)
            activeDownloadCall = call
            try {
                call.execute().use { resp ->
                    if (!resp.isSuccessful) error("Download failed (HTTP ${resp.code})")
                    val body = resp.body ?: error("Empty model response")
                    val total = body.contentLength()
                    var downloaded = 0L
                    body.byteStream().use { input ->
                        FileOutputStream(partFile).use { output ->
                            val buf = ByteArray(64 * 1024)
                            while (true) {
                                if (!currentCoroutineContext().isActive) {
                                    throw CancellationException("Model download cancelled")
                                }
                                val read = input.read(buf)
                                if (read <= 0) break
                                output.write(buf, 0, read)
                                downloaded += read
                                onProgress(downloaded, total)
                            }
                        }
                    }
                }
            } finally {
                if (activeDownloadCall === call) activeDownloadCall = null
            }
            unloadGemma()
            if (finalFile.exists()) finalFile.delete()
            if (!partFile.renameTo(finalFile)) {
                error("Failed to finalize downloaded model")
            }
            finalFile
        }.onFailure {
            runCatching { partFile.delete() }
        }
    }

    fun cancelModelDownload() {
        runCatching { activeDownloadCall?.cancel() }
        activeDownloadCall = null
        runCatching { File(modelsDir(), "$DEFAULT_LOCAL_LLM_FILE.part").delete() }
    }

    fun deleteLocalModel() {
        unloadGemma()
        modelsDir().listFiles()?.forEach { f ->
            if (f.isFile) runCatching { f.delete() }
        }
    }

    suspend fun importGemmaModel(uri: Uri): Result<File> = withContext(Dispatchers.IO) {
        runCatching {
            val dest = File(modelsDir(), "gemma-3-1b.task")
            appContext.contentResolver.openInputStream(uri)?.use { input ->
                FileOutputStream(dest).use { output ->
                    input.copyTo(output)
                }
            } ?: error("Unable to open selected model file")
            unloadGemma()
            dest
        }
    }

    fun unloadGemma() {
        synchronized(gemmaLock) {
            unloadJob?.cancel()
            unloadJob = null
            runCatching { gemmaInference?.close() }
            gemmaInference = null
            loadedModelPath = null
        }
    }

    suspend fun checkGeminiNanoAvailability(): GeminiNanoAvailability = withContext(Dispatchers.IO) {
        try {
            val client = nanoClient ?: Generation.getClient().also { nanoClient = it }
            when (client.checkStatus()) {
                FeatureStatus.AVAILABLE -> GeminiNanoAvailability.AVAILABLE
                FeatureStatus.DOWNLOADABLE, FeatureStatus.DOWNLOADING -> GeminiNanoAvailability.DOWNLOADABLE
                else -> GeminiNanoAvailability.UNAVAILABLE
            }
        } catch (ce: CancellationException) {
            throw ce
        } catch (_: Throwable) {
            GeminiNanoAvailability.UNAVAILABLE
        }
    }

    private fun scheduleGemmaAutoUnload() {
        unloadJob?.cancel()
        unloadJob = scope.launch(Dispatchers.IO) {
            delay(45_000L)
            unloadGemma()
        }
    }

    suspend fun generate(
        tier: LocalAiTier,
        userPrompt: String,
        pageTitle: String,
        pageBlocks: List<String>,
        onStatusUpdate: (String) -> Unit = {},
    ): LocalAiResult = withContext(Dispatchers.IO) {
        val cleanPrompt = userPrompt.trim().ifBlank { "Summarize this page concisely with key takeaways." }
        val maxContextChars = if (tier == LocalAiTier.GEMMA_3_1B) 1_100 else 3_200
        val contextExcerpt = pageBlocks
            .joinToString("\n")
            .take(maxContextChars)
        val rawFullPrompt = if (contextExcerpt.isNotBlank()) {
            "Page Title: $pageTitle\n\nPage Content:\n$contextExcerpt\n\nUser Request: $cleanPrompt\n\nAnswer concisely:"
        } else {
            "User Request: $cleanPrompt\n\nAnswer concisely:"
        }
        val fullPrompt = if (tier == LocalAiTier.GEMMA_3_1B) rawFullPrompt.take(1_400) else rawFullPrompt

        when (tier) {
            LocalAiTier.GEMINI_NANO -> {
                val (nanoRes, diagnostic) = tryGeminiNano(fullPrompt, onStatusUpdate)
                if (nanoRes != null) return@withContext nanoRes
                LocalAiResult(
                    text = buildExtractiveFallback(
                        header = diagnostic ?: "Gemini Nano (AICore) unavailable on this device — Extractive Engine",
                        prompt = cleanPrompt,
                        pageTitle = pageTitle,
                        blocks = pageBlocks,
                    ),
                    engineLabel = "Extractive Fallback",
                )
            }
            LocalAiTier.GEMMA_3_1B -> {
                val modelFile = findGemmaModelFile()
                if (modelFile != null) {
                    val gemmaRes = tryGemmaMediaPipe(modelFile, fullPrompt, onStatusUpdate)
                    if (gemmaRes != null) return@withContext gemmaRes
                }
                LocalAiResult(
                    text = if (modelFile == null) {
                        "No local Compact LLM model downloaded yet. Tap \"Download Compact LLM\" above to install the on-device model, or use the local extractive summary below:\n\n" +
                            buildExtractiveFallback("Reader Fast", cleanPrompt, pageTitle, pageBlocks)
                    } else {
                        buildExtractiveFallback("Compact LLM fallback", cleanPrompt, pageTitle, pageBlocks)
                    },
                    engineLabel = if (modelFile == null) "Model Needed" else "Extractive Fallback",
                )
            }
            LocalAiTier.READER_FAST -> {
                LocalAiResult(
                    text = buildExtractiveFallback(
                        header = "Reader Fast (On-Device Rust + Extractive Q&A)",
                        prompt = cleanPrompt,
                        pageTitle = pageTitle,
                        blocks = pageBlocks,
                    ),
                    engineLabel = "Reader Fast",
                )
            }
        }
    }

    private suspend fun tryGeminiNano(
        prompt: String,
        onStatusUpdate: (String) -> Unit,
    ): Pair<LocalAiResult?, String?> {
        return try {
            val client = nanoClient ?: Generation.getClient().also { nanoClient = it }
            when (client.checkStatus()) {
                FeatureStatus.UNAVAILABLE -> {
                    return null to "Gemini Nano via AICore is unavailable on this device or Android build. Switch to Compact LLM for on-device AI."
                }
                FeatureStatus.DOWNLOADABLE, FeatureStatus.DOWNLOADING -> {
                    onStatusUpdate("Downloading Gemini Nano (AICore)…")
                    var totalBytes = 0L
                    var failureMsg: String? = null
                    client.download().collect { dl ->
                        when (dl) {
                            is DownloadStatus.DownloadStarted -> {
                                totalBytes = dl.bytesToDownload
                                if (totalBytes > 0L) {
                                    val totalMb = totalBytes / (1024L * 1024L)
                                    onStatusUpdate("Downloading Gemini Nano (0 / $totalMb MB)…")
                                }
                            }
                            is DownloadStatus.DownloadProgress -> {
                                val doneMb = dl.totalBytesDownloaded / (1024L * 1024L)
                                if (totalBytes > 0L) {
                                    val totalMb = (totalBytes / (1024L * 1024L)).coerceAtLeast(1L)
                                    onStatusUpdate("Downloading Gemini Nano ($doneMb / $totalMb MB)…")
                                } else {
                                    onStatusUpdate("Downloading Gemini Nano ($doneMb MB)…")
                                }
                            }
                            is DownloadStatus.DownloadCompleted -> {
                                onStatusUpdate("Gemini Nano downloaded")
                            }
                            is DownloadStatus.DownloadFailed -> {
                                failureMsg = "AICore download failed (code ${dl.e.errorCode}): ${dl.e.message ?: "unknown"}"
                            }
                        }
                    }
                    if (failureMsg != null) return null to failureMsg
                }
                FeatureStatus.AVAILABLE -> Unit
            }

            if (!nanoWarmedUp) {
                onStatusUpdate("Warming up Gemini Nano…")
                runCatching { client.warmup() }
                nanoWarmedUp = true
            }
            onStatusUpdate("Generating with Gemini Nano…")
            val response = client.generateContent(prompt)
            val text = response.candidates.firstOrNull()?.text?.trim().orEmpty()
            if (text.isBlank()) {
                null to "Gemini Nano returned an empty response."
            } else {
                LocalAiResult(text = text, engineLabel = "Gemini Nano (AICore)") to null
            }
        } catch (ce: CancellationException) {
            throw ce
        } catch (e: GenAiException) {
            null to "Gemini Nano error (code ${e.errorCode}, AICore ${e.aiCoreErrorCode}): ${e.message ?: "failed"}"
        } catch (t: Throwable) {
            null to "Gemini Nano unavailable (${t.message ?: t.javaClass.simpleName})"
        }
    }

    private fun tryGemmaMediaPipe(
        modelFile: File,
        prompt: String,
        onStatusUpdate: (String) -> Unit,
    ): LocalAiResult? = synchronized(gemmaLock) {
        if (!modelFile.exists() || modelFile.length() < 10_000_000L) return@synchronized null
        val safePrompt = prompt.trim().take(1_400)
        if (safePrompt.isBlank()) return@synchronized null

        runCatching {
            val engine = if (gemmaInference != null && loadedModelPath == modelFile.absolutePath) {
                gemmaInference!!
            } else {
                unloadJob?.cancel()
                unloadJob = null
                runCatching { gemmaInference?.close() }
                gemmaInference = null
                loadedModelPath = null
                onStatusUpdate("Loading Compact LLM…")
                val options = LlmInference.LlmInferenceOptions.builder()
                    .setModelPath(modelFile.absolutePath)
                    .setMaxTokens(1024)
                    .setPreferredBackend(LlmInference.Backend.CPU)
                    .build()
                LlmInference.createFromOptions(appContext, options).also {
                    gemmaInference = it
                    loadedModelPath = modelFile.absolutePath
                }
            }
            onStatusUpdate("Generating locally…")
            val sessionOptions = LlmInferenceSession.LlmInferenceSessionOptions.builder()
                .setTopK(40)
                .setTemperature(0.6f)
                .build()
            val output = LlmInferenceSession.createFromOptions(engine, sessionOptions).use { session ->
                session.addQueryChunk(safePrompt)
                session.generateResponse().trim()
            }
            scheduleGemmaAutoUnload()
            if (output.isBlank()) null
            else LocalAiResult(text = output, engineLabel = "Compact LLM (Local)")
        }.getOrNull()
    }

    private fun buildExtractiveFallback(
        header: String,
        prompt: String,
        pageTitle: String,
        blocks: List<String>,
    ): String {
        if (blocks.isEmpty()) {
            return "[$header]\n\nPrompt: \"$prompt\"\n\n" +
                "Open any article or webpage to summarize or ask questions about its content locally."
        }
        val keywords = prompt.lowercase()
            .split(Regex("\\W+"))
            .filter { it.length >= 3 }
            .distinct()

        val scored = blocks.mapIndexed { idx, block ->
            val lower = block.lowercase()
            val hits = keywords.count { lower.contains(it) }
            val positionBonus = if (idx < 3) 1 else 0
            Triple(hits * 3 + positionBonus, idx, block)
        }
        val selected = scored
            .sortedWith(compareByDescending<Triple<Int, Int, String>> { it.first }.thenBy { it.second })
            .take(5)
            .sortedBy { it.second }
            .map { "• ${it.third.trim().take(240)}" }

        return buildString {
            append("[$header]\n")
            if (pageTitle.isNotBlank()) append("$pageTitle\n")
            append("\n")
            append(selected.joinToString("\n\n"))
        }
    }
}
