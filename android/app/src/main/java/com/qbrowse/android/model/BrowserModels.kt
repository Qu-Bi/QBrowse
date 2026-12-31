package com.qbrowse.android.model

import androidx.compose.runtime.Immutable
import kotlinx.serialization.Serializable

enum class SpaceType(val label: String) {
    PERSONAL("Personal"),
    WORK("Work"),
    GHOST("Ghost"),
}

fun SpaceType.toSpaceId(): String = when (this) {
    SpaceType.PERSONAL -> CustomSpace.PERSONAL_ID
    SpaceType.WORK -> CustomSpace.WORK_ID
    SpaceType.GHOST -> CustomSpace.GHOST_ID
}

fun spaceTypeFromId(spaceId: String): SpaceType = when (spaceId.trim().lowercase()) {
    CustomSpace.GHOST_ID -> SpaceType.GHOST
    CustomSpace.WORK_ID -> SpaceType.WORK
    else -> SpaceType.PERSONAL
}

@Immutable
@Serializable
data class CustomSpace(
    val id: String,
    val name: String,
    val icon: String = "Layers",
    val showGitHub: Boolean = false,
    val isBuiltIn: Boolean = false,
    val accentHex: String = "",
) {
    companion object {
        const val PERSONAL_ID = "personal"
        const val WORK_ID = "work"
        const val GHOST_ID = "ghost"
        const val MAX_SPACES = 8

        val DEFAULT_SPACES = listOf(
            CustomSpace(id = PERSONAL_ID, name = "Personal", icon = "User", showGitHub = false, isBuiltIn = true),
            CustomSpace(id = WORK_ID, name = "Work", icon = "Layers", showGitHub = true, isBuiltIn = false),
        )
    }
}

@Immutable
@Serializable
data class SpaceCustomization(
    val customLabel: String = "",
    val accentHex: String = "",
    val iconId: String = "",
)

fun SpaceType.displayLabel(customs: Map<SpaceType, SpaceCustomization>): String =
    customs[this]?.customLabel?.trim()?.takeIf { it.isNotBlank() } ?: label

enum class PillState {
    COLLAPSED,
    MINIMAL,
    DOCK_EXPANDED,
}

enum class AddressBarPosition(val label: String) {
    BOTTOM("Bottom"),
    TOP("Top"),
}

enum class TabSwitcherLayout(val label: String, val shortLabel: String, val subtitle: String) {
    STACK("Card Stack", "Stack", "Overlapping perspective cards"),
    GRID("2-Column Grid", "Grid", "Compact visual previews"),
    LIST("Compact List", "List", "High-density tab rows"),
}

enum class SurfaceMode(val label: String, val subtitle: String) {
    LIQUID_GLASS("Liquid Glass", "Translucent blur & frosted glass"),
    ECO("Eco Battery", "Zero blur, solid tinted surfaces"),
    AMOLED("AMOLED Stealth", "Pure #000000 OLED power saver"),
}

enum class AppIconStyle(val label: String, val aliasClass: String) {
    DEFAULT("QBrowse Gold", ".MainActivityDefault"),
    DARK_GLASS("Dark Glass", ".MainActivityDarkGlass"),
}

@Immutable
data class BackdropSnapshot(
    val bitmap: androidx.compose.ui.graphics.ImageBitmap,
    val version: Long,
    val webOriginX: Float = 0f,
    val webOriginY: Float = 0f,
    val webWidthPx: Int = 1,
    val webHeightPx: Int = 1,
    val capturedScrollY: Int = 0,
    val averageLuminance: Float = 0.25f,
    val bottomBarLuminance: Float = 0.25f,
)

enum class ExperiencePreset(
    val label: String,
    val subtitle: String,
    val surfaceMode: SurfaceMode,
    val tabLayout: TabSwitcherLayout,
) {
    LIQUID_FLAGSHIP("Liquid Flagship", "Floating pill + quick dock + Liquid Glass", SurfaceMode.LIQUID_GLASS, TabSwitcherLayout.STACK),
    ZEN_MINIMAL("Zen Minimal", "Distraction-free ultra-clean floating bar", SurfaceMode.LIQUID_GLASS, TabSwitcherLayout.LIST),
    POWER_GRID("Power Grid", "2-column grid + quick tool access", SurfaceMode.LIQUID_GLASS, TabSwitcherLayout.GRID),
    ECO_BATTERY("Eco Battery", "Zero-blur surfaces for max endurance", SurfaceMode.ECO, TabSwitcherLayout.LIST),
    AMOLED_STEALTH("AMOLED Stealth", "Pure black OLED contrast", SurfaceMode.AMOLED, TabSwitcherLayout.GRID),
}

enum class WallpaperPreset(
    val id: String,
    val label: String,
    val topHex: Long,
    val midHex: Long,
    val bottomHex: Long,
    val imageUrl: String?,
) {
    QBROWSE_GOLD(
        "qbrowse_gold",
        "QBrowse Gold",
        0xFF101420,
        0xFF1A1F2E,
        0xFF090B12,
        "android.resource://com.qbrowse.android/drawable/default_wallpaper",
    ),
    MIDNIGHT_AURORA(
        "midnight_aurora",
        "Midnight Aurora",
        0xFF09111F,
        0xFF0E2235,
        0xFF06080E,
        null,
    ),
    DEEP_AMETHYST(
        "deep_amethyst",
        "Deep Amethyst",
        0xFF140B24,
        0xFF23133D,
        0xFF08060F,
        null,
    ),
    OBSIDIAN_GLASS(
        "obsidian_glass",
        "Obsidian",
        0xFF07080D,
        0xFF0F121B,
        0xFF040508,
        null,
    ),
    PURE_BLACK(
        "pure_black",
        "Pure Black",
        0xFF000000,
        0xFF000000,
        0xFF000000,
        null,
    ),
}

enum class WallpaperSource {
    PRESET,
    QSYNC_URL,
    CUSTOM_URL,
    LOCAL_FILE,
}

@Immutable
@Serializable
data class WallpaperConfig(
    val source: WallpaperSource = WallpaperSource.PRESET,
    val presetId: String = "qbrowse_gold",
    val customUri: String? = null,
    val isVideo: Boolean = false,
    val dimming: Float = 0.25f,
    val blurEnabled: Boolean = false,
    val blurRadiusDp: Float = 16f,
    val pcUsesLocalFileWallpaper: Boolean = false,
) {
    fun resolvedPreset(): WallpaperPreset =
        WallpaperPreset.entries.firstOrNull { it.id == presetId } ?: WallpaperPreset.QBROWSE_GOLD

    companion object {
        fun isVideoUri(uri: String?): Boolean {
            if (uri.isNullOrBlank()) return false
            val clean = uri.substringBefore("?").substringBefore("#").lowercase()
            return clean.endsWith(".mp4") ||
                clean.endsWith(".webm") ||
                clean.endsWith(".mov") ||
                clean.endsWith(".m4v") ||
                clean.endsWith(".mkv")
        }
    }
}

enum class ShieldLevel(val label: String) {
    STANDARD("Standard"),
    STRICT("Strict"),
    CUSTOM("Custom"),
}

@Immutable
@Serializable
data class ShieldSettings(
    val enabled: Boolean = true,
    val level: ShieldLevel = ShieldLevel.STANDARD,
    val cosmeticHiding: Boolean = true,
    val blockAnnoyances: Boolean = true,
    val blockTelemetry: Boolean = false,
    val blockMalware: Boolean = true,
    val blockYoutubeAds: Boolean = true,
    val httpsOnly: Boolean = true,
    val blockThirdPartyCookies: Boolean = false,
    val sendDnt: Boolean = true,
    val sendGpc: Boolean = true,
    val blockPopups: Boolean = true,
    val stripTrackingParams: Boolean = true,
    val javaScriptEnabled: Boolean = true,
    val customBlockedDomains: List<String> = emptyList(),
)

enum class SmartDarkEngine(val label: String) {
    SMART_CSS("Dynamic"),
    NATIVE("Filter+"),
}

enum class SmartDarkSiteMode(val label: String) {
    AUTO("Auto"),
    DYNAMIC("Dynamic"),
    FILTER("Filter+"),
    OFF("Off"),
}

@Immutable
@Serializable
data class SmartDarkSettings(
    val enabled: Boolean = true,
    val engine: SmartDarkEngine = SmartDarkEngine.SMART_CSS,
    val excludeMedia: Boolean = true,
    val oledTrueBlack: Boolean = false,
    val brightness: Float = 1.0f,
    val contrast: Float = 1.0f,
    val excludedDomains: List<String> = emptyList(),
    val siteModeOverrides: Map<String, SmartDarkSiteMode> = emptyMap(),
) {
    fun modeForHost(host: String): SmartDarkSiteMode {
        val clean = host.lowercase().removePrefix("www.")
        if (clean.isBlank()) return SmartDarkSiteMode.AUTO
        if (excludedDomains.any { d ->
                val nd = d.lowercase().removePrefix("www.")
                clean == nd || clean.endsWith(".$nd")
            }
        ) return SmartDarkSiteMode.OFF
        return siteModeOverrides[clean] ?: SmartDarkSiteMode.AUTO
    }
}

enum class SearchEngine(
    val label: String,
    val searchUrlTemplate: String,
    val suggestUrlTemplate: String?,
) {
    GOOGLE(
        "Google",
        "https://www.google.com/search?q=%s",
        "https://suggestqueries.google.com/complete/search?client=chrome&q=%s",
    ),
    DUCKDUCKGO(
        "DuckDuckGo",
        "https://duckduckgo.com/?q=%s",
        "https://duckduckgo.com/ac/?q=%s&type=list",
    ),
    BRAVE(
        "Brave Search",
        "https://search.brave.com/search?q=%s",
        "https://search.brave.com/api/suggest?q=%s",
    ),
    BING(
        "Bing",
        "https://www.bing.com/search?q=%s",
        "https://api.bing.com/osjson.aspx?query=%s",
    ),
    STARTPAGE(
        "Startpage",
        "https://www.startpage.com/sp/search?query=%s",
        null,
    ),
    PERPLEXITY(
        "Perplexity",
        "https://www.perplexity.ai/search?q=%s",
        null,
    ),
}

enum class TorrentSearchEngine(
    val label: String,
    val searchUrlTemplate: String,
    val isOnion: Boolean = false,
) {
    DUCKDUCKGO_ONION(
        "DuckDuckGo Onion",
        "https://duckduckgogg42xjoc72x3sjasowoarfbgcmvfimaftt6twagswzczad.onion/?q=%s",
        isOnion = true,
    ),
    BITSEARCH(
        "Bitsearch",
        "https://bitsearch.to/search?q=%s",
    ),
    X1337(
        "1337x",
        "https://1337x.to/search/%s/1/",
    ),
    NYAA(
        "Nyaa",
        "https://nyaa.si/?f=0&c=0_0&q=%s",
    ),
    SOLIDTORRENTS(
        "SolidTorrents",
        "https://solidtorrents.to/search?q=%s",
    ),
    DUCKDUCKGO(
        "DuckDuckGo",
        "https://duckduckgo.com/?q=%s+torrent",
    ),
}

enum class TorExitCountry(val label: String, val shortLabel: String, val code: String?) {
    AUTO("Auto (Fastest)", "Auto", null),
    SWITZERLAND("Switzerland", "CH", "ch"),
    GERMANY("Germany", "DE", "de"),
    NETHERLANDS("Netherlands", "NL", "nl"),
    SWEDEN("Sweden", "SE", "se"),
    UNITED_STATES("United States", "US", "us"),
    JAPAN("Japan", "JP", "jp"),
}

@Immutable
data class TorConnectionState(
    val status: String = "OFF",
    val bootstrapPercent: Int = 0,
    val socksPort: Int = 0,
    val exitCountry: TorExitCountry = TorExitCountry.AUTO,
    val error: String? = null,
)

enum class DockAction(val label: String) {
    BACK("Back"),
    FORWARD("Forward"),
    TABS("Tabs"),
    AI("Local AI"),
    DOWNLOADS("Downloads"),
    READER("Reader"),
    VAULT("QVault"),
    SHARE("Share"),
    MENU("Menu"),
}

enum class SitePermissionType(val key: String, val label: String) {
    CAMERA("camera", "Camera"),
    MICROPHONE("microphone", "Microphone"),
    SCREEN_CAPTURE("screen", "Screen Sharing"),
    NOTIFICATIONS("notifications", "Notifications"),
    LOCATION("location", "Location"),
    STORAGE_ACCESS("storage_access", "Cross-Site Cookies"),
    LOCAL_NETWORK("local_network", "Local Devices & Network"),
    XR("xr", "VR / AR"),
    ;

    companion object {
        fun fromKey(key: String): SitePermissionType? = entries.firstOrNull { it.key == key }
    }
}

data class WebChoiceItem(
    val id: String,
    val label: String,
    val selected: Boolean = false,
    val disabled: Boolean = false,
    val isSeparator: Boolean = false,
)

sealed class WebPromptRequest {
    data class Alert(
        val title: String,
        val message: String,
        val onDismiss: () -> Unit,
    ) : WebPromptRequest()

    data class Confirm(
        val title: String,
        val message: String,
        val positiveLabel: String = "OK",
        val negativeLabel: String = "Cancel",
        val onResult: (Boolean) -> Unit,
    ) : WebPromptRequest()

    data class TextInput(
        val title: String,
        val message: String,
        val defaultValue: String,
        val onResult: (String?) -> Unit,
    ) : WebPromptRequest()

    data class Choice(
        val title: String,
        val message: String,
        val isMultiple: Boolean,
        val items: List<WebChoiceItem>,
        val onConfirm: (List<String>) -> Unit,
        val onDismiss: () -> Unit,
        val anchorX: Float = -1f,
        val anchorY: Float = -1f,
    ) : WebPromptRequest()

    data class DateTime(
        val title: String,
        val defaultValue: String,
        val typeHint: String,
        val onResult: (String?) -> Unit,
    ) : WebPromptRequest()

    data class Auth(
        val title: String,
        val message: String,
        val defaultUsername: String,
        val onlyPassword: Boolean,
        val onResult: (String?, String?) -> Unit,
    ) : WebPromptRequest()
}

data class WebPermissionPromptRequest(
    val host: String,
    val uri: String,
    val permissions: List<SitePermissionType>,
    val isPrivate: Boolean,
    val videoSources: List<Pair<String, String>> = emptyList(),
    val audioSources: List<Pair<String, String>> = emptyList(),
    val onResolve: (allowed: Boolean, remember: Boolean, selectedVideoId: String?, selectedAudioId: String?) -> Unit,
)

enum class LocalAiTier(val label: String, val subtitle: String, val footprint: String) {
    GEMINI_NANO("Gemini Nano (AICore)", "System-managed NPU, zero app storage", "0 MB"),
    GEMMA_3_1B("Compact LLM (Local)", "Opt-in Q8 model, auto-unloads after 45s", "~500 MB"),
    READER_FAST("Reader Pre-Extract", "Ultra-fast Rust extraction + lightweight summary", "0 MB"),
}

enum class GeminiNanoAvailability {
    CHECKING,
    AVAILABLE,
    DOWNLOADABLE,
    UNAVAILABLE,
}

enum class ActiveSheet {
    NONE,
    QUICK_MENU,
    DOWNLOADS,
    SETTINGS,
    LOCAL_AI,
    QVAULT,
    QSYNC_AUTH,
    HISTORY,
    BOOKMARKS,
    SITE_INFO,
    NOTES,
    TOR_PANEL,
    EXTENSIONS,
    PRESET_STUDIO,
    SITE_DATA,
    READING_LIST,
}

enum class DownloadsTab {
    FILES,
    TORRENTS,
}

@Immutable
@Serializable
data class TabFolder(
    val id: String,
    val name: String,
    val spaceId: String = CustomSpace.PERSONAL_ID,
    val colorHex: String = "#D4BC94",
    val isOpen: Boolean = true,
)

@Immutable
@Serializable
data class BrowserTab(
    val id: Long,
    val space: SpaceType,
    val spaceId: String = "",
    val url: String = "",
    val title: String = "New Tab",
    val isLoading: Boolean = false,
    val progress: Float = 0f,
    val canGoBack: Boolean = false,
    val canGoForward: Boolean = false,
    val blockedCount: Int = 0,
    val isDesktopMode: Boolean = false,
    val lastVisitedMs: Long = System.currentTimeMillis(),
    val folderId: String? = null,
    val isPinned: Boolean = false,
    val isHibernated: Boolean = false,
    val lastActiveAt: Long = 0L,
) {
    val effectiveSpaceId: String get() = spaceId.ifBlank { space.toSpaceId() }
    val isNewTab: Boolean get() = url.isBlank() || url == "qbrowse://newtab"
    val isGhostGamePage: Boolean
        get() = url.trim().lowercase().let {
            it == "qbrowse://ghost" || it.startsWith("qbrowse://ghost/") || it.startsWith("qbrowse://ghost?")
        }
    val displayHost: String
        get() {
            if (isNewTab) return "Search or enter URL"
            if (isGhostGamePage) return "qbrowse://ghost"
            if (url.startsWith("moz-extension://", ignoreCase = true)) return "Extension"
            return url
                .removePrefix("https://")
                .removePrefix("http://")
                .removePrefix("www.")
                .substringBefore("/")
                .ifBlank { url }
        }
}

@Immutable
@Serializable
data class PinnedSite(
    val id: String,
    val title: String,
    val url: String,
    val space: SpaceType = SpaceType.PERSONAL,
    val spaceId: String = "",
) {
    val effectiveSpaceId: String get() = spaceId.ifBlank { space.toSpaceId() }
}

@Immutable
@Serializable
data class HistoryEntry(
    val id: String,
    val url: String,
    val title: String,
    val visitedAtMs: Long,
    val space: SpaceType = SpaceType.PERSONAL,
    val spaceId: String = "",
) {
    val effectiveSpaceId: String get() = spaceId.ifBlank { space.toSpaceId() }
}

@Immutable
@Serializable
data class BookmarkEntry(
    val id: String,
    val url: String,
    val title: String,
    val createdAtMs: Long,
    val space: SpaceType = SpaceType.PERSONAL,
    val spaceId: String = "",
) {
    val effectiveSpaceId: String get() = spaceId.ifBlank { space.toSpaceId() }
}

@Immutable
@Serializable
data class RecentSearchEntry(
    val id: String,
    val query: String,
    val space: SpaceType = SpaceType.PERSONAL,
    val timestampMs: Long = System.currentTimeMillis(),
    val spaceId: String = "",
) {
    val effectiveSpaceId: String get() = spaceId.ifBlank { space.toSpaceId() }
}

@Immutable
@Serializable
data class VaultCredentialItem(
    val id: String,
    val title: String,
    val username: String,
    val password: String = "",
    val domain: String,
    val totpSecret: String? = null,
    val notes: String = "",
    val itemType: String = "login", // "login" | "totp" | "passkey" | "card" | "address"
    val passkeyRpId: String? = null,
    val passkeyCredentialId: String? = null,
    val passkeyPrivateKeyJson: String? = null,
    val passkeyPublicKeyJson: String? = null,
    val passkeyUserHandle: String? = null,
    val passkeyBackupEligible: Boolean = true,
    val cardholderName: String? = null,
    val cardNumber: String? = null,
    val cardExpiry: String? = null,
    val cardCvv: String? = null,
    val cardBrand: String? = null,
    val addressSummary: String? = null,
)

@Immutable
data class WebPageError(
    val url: String,
    val category: Int,
    val code: Int,
    val title: String,
    val message: String,
    val badge: String,
    val errorCodeLabel: String,
    val isSecurityError: Boolean = false,
)

@Immutable
data class PasskeyPromptRequest(
    val requestId: String,
    val mode: String, // "get" | "create"
    val rpId: String,
    val rpName: String = "",
    val username: String = "",
    val displayName: String = "",
    val matchingPasskeys: List<VaultCredentialItem> = emptyList(),
    val selectedPasskeyId: String? = null,
    val onResolve: (PasskeyPromptDecision) -> Unit,
)

sealed class PasskeyPromptDecision {
    data class UseQVaultPasskey(val item: VaultCredentialItem) : PasskeyPromptDecision()
    data object CreateInQVault : PasskeyPromptDecision()
    data object FallbackToSystem : PasskeyPromptDecision()
    data object Cancel : PasskeyPromptDecision()
}

@Immutable
@Serializable
data class DownloadFileItem(
    val id: Long,
    val fileName: String,
    val url: String,
    val totalBytes: Long,
    val downloadedBytes: Long,
    val speedBps: Long,
    val status: String,
    val localUri: String? = null,
    val speedHistory: List<Long> = emptyList(),
)

@Immutable
data class TorrentFileUiItem(
    val index: Int,
    val name: String,
    val length: Long,
    val progressBytes: Long = 0L,
    val included: Boolean = true,
) {
    val isComplete: Boolean get() = length > 0L && progressBytes >= length
    val progressFraction: Float get() = if (length > 0L) (progressBytes.toFloat() / length.toFloat()).coerceIn(0f, 1f) else 0f
}

@Immutable
data class TorrentUiItem(
    val id: Int,
    val infoHash: String,
    val name: String,
    val state: String,
    val paused: Boolean,
    val finished: Boolean,
    val progressBytes: Long,
    val totalBytes: Long,
    val downloadSpeedBps: Long,
    val uploadSpeedBps: Long,
    val etaSeconds: Long?,
    val peersLive: Int,
    val fileCount: Int,
    val speedHistory: List<Long> = emptyList(),
    val outputFolder: String = "",
    val uploadedBytes: Long = 0L,
    val peersSeen: Int = 0,
    val totalPieces: Int = 0,
    val downloadedPieces: Long = 0L,
    val error: String? = null,
    val files: List<TorrentFileUiItem> = emptyList(),
    val includedFileCount: Int = 0,
)

@Immutable
data class PendingTorrentSetup(
    val magnetUri: String? = null,
    val torrentFilePath: String? = null,
    val displaySource: String = "",
    val isLoadingMetadata: Boolean = true,
    val torrentName: String = "",
    val infoHash: String = "",
    val files: List<TorrentFileUiItem> = emptyList(),
    val selectedIndices: Set<Int> = emptySet(),
    val subFolder: String = "",
    val startPaused: Boolean = false,
    val error: String? = null,
) {
    val selectedBytes: Long get() = files.filter { it.index in selectedIndices }.sumOf { it.length }
    val totalBytes: Long get() = files.sumOf { it.length }
}

@Immutable
data class SyncedDeviceInfo(
    val deviceId: String,
    val deviceName: String,
    val platform: String = "unknown",
    val osLabel: String = "Desktop",
    val hostname: String = "",
    val lastSyncedMs: Long = 0L,
    val tabCount: Int = 0,
)

@Immutable
data class PushedTabItem(
    val id: String,
    val title: String,
    val url: String,
    val spaceId: String = CustomSpace.PERSONAL_ID,
    val fromDeviceId: String = "",
    val fromDeviceName: String = "QBrowse Device",
    val targetDeviceId: String? = null,
    val timestampMs: Long = 0L,
)

@Immutable
data class DesktopSyncedTab(
    val id: String,
    val title: String,
    val url: String,
    val space: SpaceType,
    val deviceId: String = "desktop",
    val deviceName: String = "Desktop",
    val lastSyncedMs: Long = System.currentTimeMillis(),
    val spaceId: String = "",
) {
    val effectiveSpaceId: String get() = spaceId.ifBlank { space.toSpaceId() }
}

@Immutable
@Serializable
data class QSyncProfile(
    val username: String = "",
    val statusQuote: String = "",
    val avatarPreset: String = "rocket",
    val customAvatarUrl: String = "",
    val updatedAt: String = "",
) {
    fun resolvedDisplayName(email: String): String {
        val clean = username.trim()
        val generic = setOf("", "personal", "work", "ghost", "default", "zen explorer", "new profile")
        if (clean.lowercase() !in generic) return clean
        return email.substringBefore("@").trim().ifBlank { clean.ifBlank { "QSync" } }
    }

    fun sanitizedCustomAvatarUrl(): String =
        customAvatarUrl.trim().takeIf {
            it.startsWith("http://", ignoreCase = true) || it.startsWith("https://", ignoreCase = true)
        }.orEmpty()
}

@Immutable
@Serializable
data class QSyncPreferences(
    val syncTabs: Boolean = true,
    val syncPinnedApps: Boolean = true,
    val syncVault: Boolean = true,
    val syncHistory: Boolean = true,
    val syncAppearance: Boolean = true,
    val syncShieldAndDark: Boolean = true,
    val syncSmartDark: Boolean = false,
    val syncSearchEngine: Boolean = true,
    val autoSyncOnLaunch: Boolean = true,
    val pushMobileTabs: Boolean = true,
    val pushNotificationsEnabled: Boolean = true,
    val staleDeviceTabsHours: Int = 24,
)

@Immutable
data class QSyncAccountState(
    val isSignedIn: Boolean = false,
    val uid: String = "",
    val email: String = "",
    val hasPassphrase: Boolean = false,
    val isSyncing: Boolean = false,
    val lastSyncLabel: String = "",
    val error: String? = null,
    val syncedDesktopTabCount: Int = 0,
    val syncedPinnedCount: Int = 0,
    val syncedVaultCount: Int = 0,
    val syncedHistoryCount: Int = 0,
    val syncedAccentFromPc: Boolean = false,
)

@Immutable
@Serializable
data class ReaderImageItem(
    val remoteUrl: String,
    val localPath: String = "",
    val alt: String = "",
    val afterParagraphIndex: Int = -1,
)

@Immutable
data class ReaderContent(
    val title: String,
    val byline: String,
    val siteName: String,
    val readingTimeMinutes: Int,
    val wordCount: Int,
    val paragraphs: List<String>,
    val url: String = "",
    val leadImageUrl: String = "",
    val leadImageLocalPath: String = "",
    val images: List<ReaderImageItem> = emptyList(),
    val isSavedOffline: Boolean = false,
)

@Immutable
@Serializable
data class OfflineArticle(
    val id: String,
    val url: String,
    val title: String,
    val byline: String = "",
    val siteName: String = "",
    val excerpt: String = "",
    val readingTimeMinutes: Int = 1,
    val wordCount: Int = 0,
    val paragraphs: List<String> = emptyList(),
    val leadImageUrl: String = "",
    val leadImageLocalPath: String = "",
    val images: List<ReaderImageItem> = emptyList(),
    val savedAtMs: Long = System.currentTimeMillis(),
    val cachedBytes: Long = 0L,
)

sealed interface OmniboxSuggestion {
    data class MathResult(val expression: String, val result: String) : OmniboxSuggestion
    data class OpenTabMatch(val tab: BrowserTab) : OmniboxSuggestion
    data class BookmarkMatch(val bookmark: BookmarkEntry) : OmniboxSuggestion
    data class HistoryMatch(val entry: HistoryEntry) : OmniboxSuggestion
    data class SearchQuery(val query: String, val engineName: String) : OmniboxSuggestion
    data class DirectUrl(val url: String) : OmniboxSuggestion
    data class BangMatch(val trigger: String, val name: String, val template: String) : OmniboxSuggestion
}

@Immutable
data class SiteTlsInfo(
    val issuer: String = "",
    val subject: String = "",
    val validUntil: String = "",
)

@Immutable
data class WebContextMenuRequest(
    val url: String,
    val imageUrl: String? = null,
    val isImage: Boolean = false,
)

@Immutable
data class PendingSaveCredential(
    val host: String,
    val url: String,
    val title: String,
    val username: String,
    val password: String,
)

@Immutable
data class SiteCookieItem(
    val name: String,
    val value: String,
)

@Immutable
data class SiteDataSnapshot(
    val host: String,
    val cookies: List<SiteCookieItem> = emptyList(),
    val localStorageCount: Int = 0,
    val sessionStorageCount: Int = 0,
)

@Immutable
@Serializable
data class WebAppManifestInfo(
    val startUrl: String,
    val scope: String,
    val name: String,
    val shortName: String = "",
    val display: String = "standalone",
    val themeColor: String = "",
    val backgroundColor: String = "",
    val iconUrl: String = "",
    val manifestUrl: String = "",
    val isInstallablePwa: Boolean = false,
)

@Immutable
@Serializable
data class InstalledPwa(
    val id: String,
    val name: String,
    val shortName: String = "",
    val startUrl: String,
    val scope: String,
    val display: String = "standalone",
    val themeColor: String = "",
    val backgroundColor: String = "",
    val iconUrl: String = "",
    val iconPath: String = "",
    val installedAtMs: Long = System.currentTimeMillis(),
)

data class PendingDownloadRequest(
    val fileName: String,
    val url: String,
    val userAgent: String = "",
    val mimeType: String = "*/*",
)

@Immutable
data class BrowserUiState(
    val showOnboarding: Boolean = false,
    val pendingDownload: PendingDownloadRequest? = null,
    val activeSpace: SpaceType = SpaceType.PERSONAL,
    val lastNormalSpace: SpaceType = SpaceType.PERSONAL,
    val activeSpaceId: String = activeSpace.toSpaceId(),
    val lastNormalSpaceId: String = lastNormalSpace.toSpaceId(),
    val customSpaces: List<CustomSpace> = CustomSpace.DEFAULT_SPACES,
    val torEnabledInGhost: Boolean = false,
    val pillState: PillState = PillState.DOCK_EXPANDED,
    val isTabSwitcherOpen: Boolean = false,
    val isOmniboxOpen: Boolean = false,
    val isQrScannerOpen: Boolean = false,
    val appLanguage: String = "system",
    val offlineArticles: List<OfflineArticle> = emptyList(),
    val isSavingOfflineArticle: Boolean = false,
    val activeSheet: ActiveSheet = ActiveSheet.NONE,
    val downloadsTab: DownloadsTab = DownloadsTab.FILES,
    val tabs: List<BrowserTab> = emptyList(),
    val activeTabIdBySpace: Map<SpaceType, Long> = emptyMap(),
    val activeTabIdBySpaceId: Map<String, Long> = emptyMap(),
    val preset: ExperiencePreset = ExperiencePreset.LIQUID_FLAGSHIP,
    val surfaceMode: SurfaceMode = SurfaceMode.LIQUID_GLASS,
    val tabSwitcherLayout: TabSwitcherLayout = TabSwitcherLayout.STACK,
    val wallpaper: WallpaperConfig = WallpaperConfig(),
    val userAccentHex: String = "#D4BC94",
    val textHighlightHex: String = "accent",
    val glassBlurDp: Float = 22f,
    val glassTintOpacity: Float = 0.46f,
    val collapsePillOnScroll: Boolean = true,
    val floatBottomPillOverPages: Boolean = false,
    val defaultDesktopMode: Boolean = false,
    val use24HourClock: Boolean = true,
    val restoreTabsOnStartup: Boolean = true,
    val swipePillTabs: Boolean = true,
    val clipboardLinkSuggestions: Boolean = true,
    val hideStatusBar: Boolean = false,
    val appIconStyle: AppIconStyle = AppIconStyle.DEFAULT,
    val recentSearchesEnabled: Boolean = true,
    val recentSearches: List<RecentSearchEntry> = emptyList(),
    val totalBlockedCount: Long = 0L,
    val addressBarPosition: AddressBarPosition = AddressBarPosition.BOTTOM,
    val erasedSelectorsByHost: Map<String, List<String>> = emptyMap(),
    val isElementEraserActive: Boolean = false,
    val isScreenshotBarOpen: Boolean = false,
    val isSnippingMode: Boolean = false,
    val lastScreenshotUri: String? = null,
    val isTranslateBarOpen: Boolean = false,
    val translateTargetLang: String = "en",
    val translatedOriginalUrls: Map<Long, String> = emptyMap(),
    val searchEngine: SearchEngine = SearchEngine.GOOGLE,
    val torrentSearchEngine: TorrentSearchEngine = TorrentSearchEngine.DUCKDUCKGO_ONION,
    val dockActions: List<DockAction> = listOf(
        DockAction.BACK,
        DockAction.FORWARD,
        DockAction.TABS,
        DockAction.AI,
        DockAction.MENU,
    ),
    val shieldSettings: ShieldSettings = ShieldSettings(),
    val pausedShieldDomains: List<String> = emptyList(),
    val tempPausedShieldDomains: Map<String, Long> = emptyMap(),
    val torState: TorConnectionState = TorConnectionState(),
    val smartDarkSettings: SmartDarkSettings = SmartDarkSettings(),
    val wifiOnlyTorrents: Boolean = true,
    val stopSeedingOnComplete: Boolean = true,
    val hapticsEnabled: Boolean = true,
    val pageZoomPercent: Int = 100,
    val recentlyClosedTabs: List<BrowserTab> = emptyList(),
    val activeTlsInfo: SiteTlsInfo? = null,
    val webContextMenu: WebContextMenuRequest? = null,
    val localAiTier: LocalAiTier = LocalAiTier.GEMINI_NANO,
    val downloads: List<DownloadFileItem> = emptyList(),
    val torrents: List<TorrentUiItem> = emptyList(),
    val torrentError: String? = null,
    val pendingTorrentSetup: PendingTorrentSetup? = null,
    val readerContent: ReaderContent? = null,
    val isReaderOpen: Boolean = false,
    val aiResponseText: String = "",
    val aiEngineStatusLabel: String = "",
    val geminiNanoAvailability: GeminiNanoAvailability = GeminiNanoAvailability.CHECKING,
    val gemmaModelLoaded: Boolean = false,
    val isAiDownloading: Boolean = false,
    val aiDownloadProgress: Float = 0f,
    val aiDownloadDetail: String = "",
    val isAiGenerating: Boolean = false,
    val passkeyChallengeUrl: String? = null,
    val vaultUnlocked: Boolean = false,
    val vaultBiometricEnabled: Boolean = true,
    val vaultHasPin: Boolean = false,
    val vaultAutoLockMinutes: Int = 15,
    val vaultItems: List<VaultCredentialItem> = emptyList(),
    val pinnedSites: List<PinnedSite> = DEFAULT_PINNED_SITES,
    val history: List<HistoryEntry> = emptyList(),
    val bookmarks: List<BookmarkEntry> = emptyList(),
    val syncedDesktopTabs: List<DesktopSyncedTab> = emptyList(),
    val syncedDevices: List<SyncedDeviceInfo> = emptyList(),
    val qSyncDeviceName: String = "",
    val dismissedRemoteDeviceIds: Set<String> = emptySet(),
    val qSyncAccount: QSyncAccountState = QSyncAccountState(),
    val qSyncPrefs: QSyncPreferences = QSyncPreferences(),
    val qSyncProfile: QSyncProfile = QSyncProfile(),
    val globalScratchpad: String = "",
    val siteNotes: Map<String, String> = emptyMap(),
    val spaceCustomizations: Map<SpaceType, SpaceCustomization> = emptyMap(),
    val pageErrorsByTabId: Map<Long, WebPageError> = emptyMap(),
    val liveSuggestions: List<String> = emptyList(),
    val isFindInPageOpen: Boolean = false,
    val findQuery: String = "",
    val findMatchCount: Int = 0,
    val findActiveOrdinal: Int = 0,
    val isLoginFormFocused: Boolean = false,
    val loginFormHost: String = "",
    val pendingSaveCredential: PendingSaveCredential? = null,
    val tabFolders: List<TabFolder> = emptyList(),
    val sitePermissions: Map<String, Map<String, Boolean>> = emptyMap(),
    val pwaManifestByTabId: Map<Long, WebAppManifestInfo> = emptyMap(),
    val installedPwas: List<InstalledPwa> = emptyList(),
    val activeSiteData: SiteDataSnapshot? = null,
    val burningSiteHost: String? = null,
    val statusBanner: String? = null,
    val updateChannel: com.qbrowse.android.data.UpdateChannel = if (com.qbrowse.android.BuildConfig.VERSION_NAME.contains("-test.", ignoreCase = true)) {
        com.qbrowse.android.data.UpdateChannel.BETA
    } else {
        com.qbrowse.android.data.UpdateChannel.STABLE
    },
    val appUpdateState: com.qbrowse.android.data.AppUpdateState = com.qbrowse.android.data.AppUpdateState(),
) {
    val foldersInActiveSpace: List<TabFolder>
        get() = if (activeSpace == SpaceType.GHOST) emptyList() else tabFolders.filter { it.spaceId == activeSpaceId }
    val activeCustomSpace: CustomSpace?
        get() = customSpaces.firstOrNull { it.id == activeSpaceId }

    val activeSpaceDisplayName: String
        get() = if (activeSpace == SpaceType.GHOST) {
            SpaceType.GHOST.displayLabel(spaceCustomizations)
        } else {
            activeCustomSpace?.name?.takeIf { it.isNotBlank() } ?: activeSpace.displayLabel(spaceCustomizations)
        }

    val activeTabsInSpace: List<BrowserTab>
        get() = tabs.filter { it.effectiveSpaceId == activeSpaceId }

    val activeTab: BrowserTab?
        get() {
            val id = activeTabIdBySpaceId[activeSpaceId] ?: activeTabIdBySpace[activeSpace]
            return activeTabsInSpace.firstOrNull { it.id == id } ?: activeTabsInSpace.firstOrNull()
        }

    val isTorActive: Boolean
        get() = activeSpace == SpaceType.GHOST && torEnabledInGhost

    val shieldEnabled: Boolean
        get() = shieldSettings.enabled

    val smartDarkEnabled: Boolean
        get() = smartDarkSettings.enabled

    val bookmarksInActiveSpace: List<BookmarkEntry>
        get() = if (activeSpace == SpaceType.GHOST) emptyList() else bookmarks

    val historyInActiveSpace: List<HistoryEntry>
        get() = if (activeSpace == SpaceType.GHOST) emptyList() else history

    val recentSearchesInActiveSpace: List<RecentSearchEntry>
        get() = if (activeSpace == SpaceType.GHOST) emptyList() else recentSearches

    val pinnedSitesInActiveSpace: List<PinnedSite>
        get() = if (activeSpace == SpaceType.GHOST) {
            pinnedSites.filter { it.effectiveSpaceId == CustomSpace.PERSONAL_ID }
        } else {
            pinnedSites.filter { it.effectiveSpaceId == activeSpaceId }
        }

    fun effectivePausedShieldDomains(nowMs: Long = System.currentTimeMillis()): List<String> {
        val activeTemp = tempPausedShieldDomains.filterValues { exp -> exp == 0L || exp > nowMs }.keys
        return (pausedShieldDomains + activeTemp).distinct()
    }

    val activeRemoteTabs: List<DesktopSyncedTab>
        get() = filterActiveRemoteTabs(
            tabs = syncedDesktopTabs,
            staleHours = qSyncPrefs.staleDeviceTabsHours,
            dismissedDeviceIds = dismissedRemoteDeviceIds,
        )

    companion object {
        val DEFAULT_PINNED_SITES = listOf(
            PinnedSite("p_gh", "GitHub", "https://github.com", SpaceType.PERSONAL),
            PinnedSite("p_yt", "YouTube", "https://m.youtube.com", SpaceType.PERSONAL),
            PinnedSite("p_wk", "Wikipedia", "https://en.m.wikipedia.org", SpaceType.PERSONAL),
            PinnedSite("p_ddg", "DuckDuckGo", "https://duckduckgo.com", SpaceType.PERSONAL),
            PinnedSite("p_hn", "Hacker News", "https://news.ycombinator.com", SpaceType.PERSONAL),
            PinnedSite("p_pr", "Proton", "https://proton.me", SpaceType.PERSONAL),
            PinnedSite("p_rd", "Reddit", "https://www.reddit.com", SpaceType.PERSONAL),
            PinnedSite("p_lm", "Linux Mint", "https://linuxmint.com", SpaceType.PERSONAL),
            PinnedSite("w_gh", "GitHub", "https://github.com", SpaceType.WORK),
            PinnedSite("w_gm", "Gmail", "https://mail.google.com", SpaceType.WORK),
            PinnedSite("w_cal", "Calendar", "https://calendar.google.com", SpaceType.WORK),
            PinnedSite("w_nt", "Notion", "https://www.notion.so", SpaceType.WORK),
        )
    }
}

fun extractHost(url: String): String = url
    .removePrefix("https://")
    .removePrefix("http://")
    .removePrefix("www.")
    .substringBefore("/")
    .substringBefore("?")
    .trim()

fun faviconUrlFor(url: String): String? {
    val host = extractHost(url)
    if (host.isBlank() || !host.contains(".")) return null
    return "https://www.google.com/s2/favicons?domain=$host&sz=128"
}

fun filterActiveRemoteTabs(
    tabs: List<DesktopSyncedTab>,
    staleHours: Int,
    dismissedDeviceIds: Set<String> = emptySet(),
    nowMs: Long = System.currentTimeMillis(),
): List<DesktopSyncedTab> {
    val cutoffMs = if (staleHours > 0) nowMs - staleHours * 3_600_000L else 0L
    return tabs
        .filter { tab ->
            tab.url.startsWith("http://", ignoreCase = true) ||
                tab.url.startsWith("https://", ignoreCase = true)
        }
        .filterNot { dismissedDeviceIds.contains(it.deviceId) }
        .filter { cutoffMs == 0L || it.lastSyncedMs >= cutoffMs }
        .distinctBy { "${it.deviceId}|${it.url}" }
}
