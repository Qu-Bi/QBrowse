package com.qbrowse.android.nativecore

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

@Serializable
data class AddTorrentResponse(
    val ok: Boolean = false,
    val id: Int? = null,
    val error: String? = null,
)

@Serializable
data class NativeTorrentFile(
    val index: Int = 0,
    val name: String = "",
    val length: Long = 0L,
    val progress_bytes: Long = 0L,
    val included: Boolean = true,
)

@Serializable
data class NativeTorrentItem(
    val id: Int = 0,
    val info_hash: String = "",
    val name: String = "",
    val output_folder: String = "",
    val state: String = "initializing",
    val paused: Boolean = false,
    val finished: Boolean = false,
    val progress_bytes: Long = 0L,
    val total_bytes: Long = 0L,
    val uploaded_bytes: Long = 0L,
    val download_speed_bps: Long = 0L,
    val upload_speed_bps: Long = 0L,
    val eta_seconds: Long? = null,
    val peers_live: Int = 0,
    val peers_seen: Int = 0,
    val total_pieces: Int = 0,
    val downloaded_pieces: Long = 0L,
    val error: String? = null,
    val files: List<NativeTorrentFile> = emptyList(),
)

@Serializable
data class InspectTorrentResponse(
    val ok: Boolean = false,
    val item: NativeTorrentItem? = null,
    val error: String? = null,
)

@Serializable
data class NativeReaderTtsBlock(
    val id: String = "",
    val text: String = "",
    val tag: String = "p",
)

@Serializable
data class NativeReaderArticle(
    val title: String = "",
    val byline: String = "",
    val siteName: String = "",
    val excerpt: String = "",
    val leadImage: String = "",
    val publishedTime: String = "",
    val lang: String = "",
    val wordCount: Int = 0,
    val readingTimeMinutes: Int = 0,
    val contentHtml: String = "",
    val ttsBlocks: List<NativeReaderTtsBlock> = emptyList(),
)

@Serializable
data class SyncEncryptedEnvelope(
    val salt: String = "",
    val iv: String = "",
    val cipher: String = "",
)

/**
 * JNI bridge to QBrowse's shared Rust core (`libqbrowse_mobile_ffi.so`).
 * Safely falls back when running in Android Studio / Compose Preview JVM hosts.
 */
object QBrowseNativeBridge {
    private val json = Json { ignoreUnknownKeys = true; isLenient = true }

    val isLoaded: Boolean = try {
        System.loadLibrary("qbrowse_mobile_ffi")
        true
    } catch (_: Throwable) {
        false
    }

    private external fun nativeCoreVersion(): String
    private external fun nativeShieldSetTabContext(tabId: Long, pageUrl: String, isGhost: Boolean)
    private external fun nativeShieldSetPausedDomains(domainsJson: String)
    private external fun nativeShieldCheckRequest(
        tabId: Long,
        url: String,
        firstPartyUrl: String,
        resourceType: String,
    ): Boolean
    private external fun nativeExtractReaderArticle(html: String, baseUrl: String): String
    private external fun nativeTorrentInit(outputDir: String, persistenceDir: String): Boolean
    private external fun nativeTorrentAddMagnet(magnet: String, outputDir: String): String
    private external fun nativeTorrentInspectMagnet(magnet: String): String
    private external fun nativeTorrentInspectFile(filePath: String): String
    private external fun nativeTorrentAddMagnetWithOptions(
        magnet: String,
        outputDir: String,
        subFolder: String,
        onlyFilesJson: String,
        paused: Boolean,
    ): String
    private external fun nativeTorrentAddFileWithOptions(
        filePath: String,
        outputDir: String,
        subFolder: String,
        onlyFilesJson: String,
        paused: Boolean,
    ): String
    private external fun nativeTorrentUpdateOnlyFiles(id: Int, onlyFilesJson: String): Boolean
    private external fun nativeTorrentListJson(): String
    private external fun nativeTorrentPause(id: Int): Boolean
    private external fun nativeTorrentResume(id: Int): Boolean
    private external fun nativeTorrentDelete(id: Int, deleteFiles: Boolean): Boolean
    private external fun nativeVaultGenerateTotp(secret: String): String
    private external fun nativeVaultUnlockJson(vaultJson: String, masterPassword: String): String
    private external fun nativeSyncDecrypt(
        passphrase: String,
        saltHex: String,
        ivHex: String,
        cipherHex: String,
    ): String
    private external fun nativeSyncEncrypt(passphrase: String, plaintextJson: String): String

    fun coreVersion(): String {
        if (!isLoaded) return "Preview Stub (Rust core loaded on device)"
        return runCatching { nativeCoreVersion() }.getOrDefault("qbrowse-mobile-ffi")
    }

    fun setTabContext(tabId: Long, pageUrl: String, isGhost: Boolean) {
        if (!isLoaded) return
        runCatching { nativeShieldSetTabContext(tabId, pageUrl, isGhost) }
    }

    fun setPausedDomains(domains: List<String>) {
        if (!isLoaded) return
        runCatching {
            val encoded = json.encodeToString(domains)
            nativeShieldSetPausedDomains(encoded)
        }
    }

    fun checkShieldRequest(
        tabId: Long,
        url: String,
        firstPartyUrl: String,
        resourceType: String,
    ): Boolean {
        if (!isLoaded) return false
        return runCatching {
            nativeShieldCheckRequest(tabId, url, firstPartyUrl, resourceType)
        }.getOrDefault(false)
    }

    fun extractReaderArticle(html: String, baseUrl: String): NativeReaderArticle? {
        if (!isLoaded) return null
        return runCatching {
            val raw = nativeExtractReaderArticle(html, baseUrl)
            if (raw.isBlank() || raw == "{}") null
            else json.decodeFromString<NativeReaderArticle>(raw)
        }.getOrNull()
    }

    fun initTorrentEngine(outputDir: String, persistenceDir: String): Boolean {
        if (!isLoaded) return false
        return runCatching { nativeTorrentInit(outputDir, persistenceDir) }.getOrDefault(false)
    }

    fun addMagnet(magnet: String, outputDir: String): AddTorrentResponse {
        if (!isLoaded) {
            return AddTorrentResponse(ok = false, error = "Rust core not loaded")
        }
        return runCatching {
            val raw = nativeTorrentAddMagnet(magnet, outputDir)
            json.decodeFromString<AddTorrentResponse>(raw)
        }.getOrElse { AddTorrentResponse(ok = false, error = it.message ?: "Failed") }
    }

    fun inspectMagnet(magnet: String): InspectTorrentResponse {
        if (!isLoaded) {
            return InspectTorrentResponse(ok = false, error = "Rust core not loaded")
        }
        return runCatching {
            val raw = nativeTorrentInspectMagnet(magnet)
            json.decodeFromString<InspectTorrentResponse>(raw)
        }.getOrElse { InspectTorrentResponse(ok = false, error = it.message ?: "Metadata lookup failed") }
    }

    fun inspectTorrentFile(filePath: String): InspectTorrentResponse {
        if (!isLoaded) {
            return InspectTorrentResponse(ok = false, error = "Rust core not loaded")
        }
        return runCatching {
            val raw = nativeTorrentInspectFile(filePath)
            json.decodeFromString<InspectTorrentResponse>(raw)
        }.getOrElse { InspectTorrentResponse(ok = false, error = it.message ?: "Failed to read .torrent file") }
    }

    fun addMagnetWithOptions(
        magnet: String,
        outputDir: String,
        subFolder: String = "",
        onlyFiles: List<Int>? = null,
        paused: Boolean = false,
    ): AddTorrentResponse {
        if (!isLoaded) {
            return AddTorrentResponse(ok = false, error = "Rust core not loaded")
        }
        return runCatching {
            val filesJson = if (onlyFiles.isNullOrEmpty()) "" else json.encodeToString(onlyFiles)
            val raw = nativeTorrentAddMagnetWithOptions(magnet, outputDir, subFolder, filesJson, paused)
            json.decodeFromString<AddTorrentResponse>(raw)
        }.getOrElse { AddTorrentResponse(ok = false, error = it.message ?: "Failed to add magnet link") }
    }

    fun addTorrentFileWithOptions(
        filePath: String,
        outputDir: String,
        subFolder: String = "",
        onlyFiles: List<Int>? = null,
        paused: Boolean = false,
    ): AddTorrentResponse {
        if (!isLoaded) {
            return AddTorrentResponse(ok = false, error = "Rust core not loaded")
        }
        return runCatching {
            val filesJson = if (onlyFiles.isNullOrEmpty()) "" else json.encodeToString(onlyFiles)
            val raw = nativeTorrentAddFileWithOptions(filePath, outputDir, subFolder, filesJson, paused)
            json.decodeFromString<AddTorrentResponse>(raw)
        }.getOrElse { AddTorrentResponse(ok = false, error = it.message ?: "Failed to add .torrent file") }
    }

    fun updateTorrentOnlyFiles(id: Int, onlyFiles: List<Int>): Boolean {
        if (!isLoaded || onlyFiles.isEmpty()) return false
        return runCatching {
            val filesJson = json.encodeToString(onlyFiles)
            nativeTorrentUpdateOnlyFiles(id, filesJson)
        }.getOrDefault(false)
    }

    fun listTorrents(): List<NativeTorrentItem> {
        if (!isLoaded) return emptyList()
        return runCatching {
            val raw = nativeTorrentListJson()
            json.decodeFromString<List<NativeTorrentItem>>(raw)
        }.getOrDefault(emptyList())
    }

    fun pauseTorrent(id: Int): Boolean =
        isLoaded && runCatching { nativeTorrentPause(id) }.getOrDefault(false)

    fun resumeTorrent(id: Int): Boolean =
        isLoaded && runCatching { nativeTorrentResume(id) }.getOrDefault(false)

    fun deleteTorrent(id: Int, deleteFiles: Boolean): Boolean =
        isLoaded && runCatching { nativeTorrentDelete(id, deleteFiles) }.getOrDefault(false)

    fun generateTotp(secret: String): String {
        if (!isLoaded) return "------"
        return runCatching { nativeVaultGenerateTotp(secret) }.getOrDefault("------")
    }

    fun syncDecrypt(passphrase: String, saltHex: String, ivHex: String, cipherHex: String): String? {
        if (!isLoaded || passphrase.isBlank()) return null
        return runCatching {
            nativeSyncDecrypt(passphrase, saltHex, ivHex, cipherHex).takeIf { it.isNotBlank() }
        }.getOrNull()
    }

    fun syncEncrypt(passphrase: String, plaintextJson: String): SyncEncryptedEnvelope? {
        if (!isLoaded || passphrase.isBlank()) return null
        return runCatching {
            val raw = nativeSyncEncrypt(passphrase, plaintextJson)
            if (raw.isBlank()) null else json.decodeFromString<SyncEncryptedEnvelope>(raw)
        }.getOrNull()
    }
}
