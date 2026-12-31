package com.qbrowse.android.data

import android.content.Context
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.floatPreferencesKey
import androidx.datastore.preferences.core.intPreferencesKey
import androidx.datastore.preferences.core.longPreferencesKey
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import com.qbrowse.android.model.AddressBarPosition
import com.qbrowse.android.model.AppIconStyle
import com.qbrowse.android.model.BookmarkEntry
import com.qbrowse.android.model.BrowserTab
import com.qbrowse.android.model.BrowserUiState
import com.qbrowse.android.model.DockAction
import com.qbrowse.android.model.ExperiencePreset
import com.qbrowse.android.model.HistoryEntry
import com.qbrowse.android.model.LocalAiTier
import com.qbrowse.android.model.PinnedSite
import com.qbrowse.android.model.QSyncPreferences
import com.qbrowse.android.model.QSyncProfile
import com.qbrowse.android.model.RecentSearchEntry
import com.qbrowse.android.model.SearchEngine
import com.qbrowse.android.model.ShieldSettings
import com.qbrowse.android.model.SmartDarkSettings
import com.qbrowse.android.model.SpaceType
import com.qbrowse.android.model.SurfaceMode
import com.qbrowse.android.model.TabSwitcherLayout
import com.qbrowse.android.model.TorrentSearchEngine
import com.qbrowse.android.model.VaultCredentialItem
import com.qbrowse.android.model.WallpaperConfig
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map
import kotlinx.serialization.json.Json

private val Context.qbrowseDataStore by preferencesDataStore(name = "qbrowse_prefs")

fun resolveRestoredSpaceId(savedSpaceId: String, validNormalSpaceIds: Collection<String>): String {
    val clean = savedSpaceId.trim()
    if (clean.isBlank() || clean == com.qbrowse.android.model.CustomSpace.GHOST_ID) {
        return com.qbrowse.android.model.CustomSpace.PERSONAL_ID
    }
    return if (clean in validNormalSpaceIds) clean else com.qbrowse.android.model.CustomSpace.PERSONAL_ID
}

data class QSyncSession(
    val uid: String = "",
    val email: String = "",
    val refreshToken: String = "",
    val passphrase: String = "",
    val lastSyncLabel: String = "",
)

data class StoredPreferences(
    val preset: ExperiencePreset = ExperiencePreset.LIQUID_FLAGSHIP,
    val surfaceMode: SurfaceMode = SurfaceMode.LIQUID_GLASS,
    val tabSwitcherLayout: TabSwitcherLayout = TabSwitcherLayout.STACK,
    val wallpaperConfig: WallpaperConfig = WallpaperConfig(),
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
    val vaultBiometricEnabled: Boolean = true,
    val vaultPinSalt: String = "",
    val vaultPinHash: String = "",
    val vaultAutoLockMinutes: Int = 15,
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
    val smartDarkSettings: SmartDarkSettings = SmartDarkSettings(),
    val wifiOnlyTorrents: Boolean = true,
    val stopSeedingOnComplete: Boolean = true,
    val hapticsEnabled: Boolean = true,
    val pageZoomPercent: Int = 100,
    val localAiTier: LocalAiTier = LocalAiTier.GEMINI_NANO,
    val pinnedSites: List<PinnedSite> = BrowserUiState.DEFAULT_PINNED_SITES,
    val bookmarks: List<BookmarkEntry> = emptyList(),
    val history: List<HistoryEntry> = emptyList(),
    val savedTabs: List<BrowserTab> = emptyList(),
    val savedDownloads: List<com.qbrowse.android.model.DownloadFileItem> = emptyList(),
    val vaultDeletedIds: Set<String> = emptySet(),
    val localVaultItems: List<VaultCredentialItem> = emptyList(),
    val qSyncSession: QSyncSession = QSyncSession(),
    val qSyncPrefs: QSyncPreferences = QSyncPreferences(),
    val qSyncProfile: QSyncProfile = QSyncProfile(),
    val qSyncDeviceName: String = "",
    val seenPushedTabIds: List<String> = emptyList(),
    val addressBarPosition: AddressBarPosition = AddressBarPosition.BOTTOM,
    val erasedSelectorsByHost: Map<String, List<String>> = emptyMap(),
    val dismissedRemoteDeviceIds: Set<String> = emptySet(),
    val lastNotifiedDesktopTabUrls: Set<String> = emptySet(),
    val globalScratchpad: String = "",
    val siteNotes: Map<String, String> = emptyMap(),
    val spaceCustomizations: Map<SpaceType, com.qbrowse.android.model.SpaceCustomization> = emptyMap(),
    val customSpaces: List<com.qbrowse.android.model.CustomSpace> = com.qbrowse.android.model.CustomSpace.DEFAULT_SPACES,
    val tabFolders: List<com.qbrowse.android.model.TabFolder> = emptyList(),
    val lastActiveSpaceId: String = com.qbrowse.android.model.CustomSpace.PERSONAL_ID,
    val lastActiveTabIdBySpaceId: Map<String, Long> = emptyMap(),
    val sitePermissions: Map<String, Map<String, Boolean>> = emptyMap(),
    val installedPwas: List<com.qbrowse.android.model.InstalledPwa> = emptyList(),
    val clearedLegacyPermsV1: Boolean = false,
    val appLanguage: String = "system",
    val updateChannel: UpdateChannel = if (com.qbrowse.android.BuildConfig.VERSION_NAME.contains("-test.", ignoreCase = true)) {
        UpdateChannel.BETA
    } else {
        UpdateChannel.STABLE
    },
    val lastUpdateCheckMs: Long = 0L,
    val mobileSettingsUpdatedMs: Long = 0L,
    val hasCompletedOnboarding: Boolean = true,
)

class PreferencesRepository(private val context: Context) {
    private val json = Json { ignoreUnknownKeys = true; isLenient = true; encodeDefaults = true }

    private object Keys {
        val PRESET = stringPreferencesKey("preset")
        val SURFACE_MODE = stringPreferencesKey("surface_mode")
        val TAB_LAYOUT = stringPreferencesKey("tab_layout")
        val WALLPAPER_CONFIG = stringPreferencesKey("wallpaper_config_json")
        val USER_ACCENT_HEX = stringPreferencesKey("user_accent_hex")
        val TEXT_HIGHLIGHT_HEX = stringPreferencesKey("text_highlight_hex")
        val GLASS_BLUR_DP = floatPreferencesKey("glass_blur_dp")
        val GLASS_TINT_OPACITY = floatPreferencesKey("glass_tint_opacity")
        val CUSTOM_SPACES = stringPreferencesKey("custom_spaces_json")
        val TAB_FOLDERS = stringPreferencesKey("tab_folders_json")
        val LAST_ACTIVE_SPACE_ID = stringPreferencesKey("last_active_space_id")
        val LAST_ACTIVE_TAB_IDS = stringPreferencesKey("last_active_tab_ids_json")
        val COLLAPSE_PILL_ON_SCROLL = booleanPreferencesKey("collapse_pill_on_scroll")
        val FLOAT_BOTTOM_PILL = booleanPreferencesKey("float_bottom_pill")
        val DEFAULT_DESKTOP_MODE = booleanPreferencesKey("default_desktop_mode")
        val USE_24H_CLOCK = booleanPreferencesKey("use_24h_clock")
        val RESTORE_TABS_STARTUP = booleanPreferencesKey("restore_tabs_startup")
        val SWIPE_PILL_TABS = booleanPreferencesKey("swipe_pill_tabs")
        val CLIPBOARD_LINK_SUGGESTIONS = booleanPreferencesKey("clipboard_link_suggestions")
        val HIDE_STATUS_BAR = booleanPreferencesKey("hide_status_bar")
        val APP_ICON_STYLE = stringPreferencesKey("app_icon_style")
        val RECENT_SEARCHES_ENABLED = booleanPreferencesKey("recent_searches_enabled")
        val RECENT_SEARCHES = stringPreferencesKey("recent_searches_json")
        val TOTAL_BLOCKED_COUNT = longPreferencesKey("total_blocked_count")
        val VAULT_BIOMETRIC_ENABLED = booleanPreferencesKey("vault_biometric_enabled")
        val VAULT_PIN_SALT = stringPreferencesKey("vault_pin_salt")
        val VAULT_PIN_HASH = stringPreferencesKey("vault_pin_hash")
        val VAULT_AUTO_LOCK_MINUTES = intPreferencesKey("vault_auto_lock_minutes")
        val SEARCH_ENGINE = stringPreferencesKey("search_engine")
        val TORRENT_SEARCH_ENGINE = stringPreferencesKey("torrent_search_engine")
        val DOCK_ACTIONS = stringPreferencesKey("dock_actions")
        val SHIELD = booleanPreferencesKey("shield_enabled")
        val SHIELD_SETTINGS = stringPreferencesKey("shield_settings_json")
        val PAUSED_DOMAINS = stringPreferencesKey("paused_shield_domains")
        val SMART_DARK = booleanPreferencesKey("smart_dark")
        val SMART_DARK_SETTINGS = stringPreferencesKey("smart_dark_settings_json")
        val WIFI_TORRENTS = booleanPreferencesKey("wifi_only_torrents")
        val STOP_SEEDING = booleanPreferencesKey("stop_seeding_on_complete")
        val HAPTICS_ENABLED = booleanPreferencesKey("haptics_enabled")
        val PAGE_ZOOM_PERCENT = intPreferencesKey("page_zoom_percent")
        val AI_TIER = stringPreferencesKey("local_ai_tier")
        val PINNED_SITES = stringPreferencesKey("pinned_sites_json")
        val BOOKMARKS = stringPreferencesKey("bookmarks_json")
        val HISTORY = stringPreferencesKey("history_json")
        val SAVED_TABS = stringPreferencesKey("saved_tabs_json")
        val SAVED_DOWNLOADS = stringPreferencesKey("saved_downloads_json")
        val VAULT_DELETED_IDS = stringPreferencesKey("vault_deleted_ids_json")
        val LOCAL_VAULT = stringPreferencesKey("local_vault_json")
        val QSYNC_UID = stringPreferencesKey("qsync_uid")
        val QSYNC_EMAIL = stringPreferencesKey("qsync_email")
        val QSYNC_REFRESH = stringPreferencesKey("qsync_refresh_token")
        val QSYNC_PASS = stringPreferencesKey("qsync_passphrase")
        val QSYNC_LAST = stringPreferencesKey("qsync_last_sync")
        val QSYNC_PREFS = stringPreferencesKey("qsync_prefs_json")
        val QSYNC_PROFILE = stringPreferencesKey("qsync_profile_json")
        val QSYNC_DEVICE_NAME = stringPreferencesKey("qsync_device_name")
        val SEEN_PUSHED_TAB_IDS = stringPreferencesKey("seen_pushed_tab_ids_json")
        val ADDRESS_BAR_POSITION = stringPreferencesKey("address_bar_position")
        val ERASED_SELECTORS_BY_HOST = stringPreferencesKey("erased_selectors_by_host_json")
        val DISMISSED_REMOTE_DEVICES = stringPreferencesKey("dismissed_remote_devices_json")
        val LAST_NOTIFIED_DESKTOP_URLS = stringPreferencesKey("last_notified_desktop_urls_json")
        val GLOBAL_SCRATCHPAD = stringPreferencesKey("global_scratchpad")
        val SITE_NOTES = stringPreferencesKey("site_notes_json")
        val SITE_PERMISSIONS = stringPreferencesKey("site_permissions_json")
        val INSTALLED_PWAS = stringPreferencesKey("installed_pwas_json")
        val CLEARED_LEGACY_PERMS_V1 = booleanPreferencesKey("cleared_legacy_perms_v1")
        val SPACE_CUSTOMIZATIONS = stringPreferencesKey("space_customizations_json")
        val APP_LANGUAGE = stringPreferencesKey("app_language")
        val UPDATE_CHANNEL = stringPreferencesKey("update_channel")
        val LAST_UPDATE_CHECK_MS = longPreferencesKey("last_update_check_ms")
        val MOBILE_SETTINGS_UPDATED_MS = longPreferencesKey("mobile_settings_updated_ms")
        val ONBOARDING_COMPLETED = booleanPreferencesKey("onboarding_completed")
    }

    val preferencesFlow: Flow<StoredPreferences> = context.qbrowseDataStore.data.map { prefs ->
        val preset = prefs[Keys.PRESET]?.let { raw ->
            val normalized = if (raw == "SAMSUNG_POWER") "POWER_GRID" else raw
            runCatching { ExperiencePreset.valueOf(normalized) }.getOrNull()
        } ?: ExperiencePreset.LIQUID_FLAGSHIP
        val surface = prefs[Keys.SURFACE_MODE]?.let { runCatching { SurfaceMode.valueOf(it) }.getOrNull() }
            ?: SurfaceMode.LIQUID_GLASS
        val layout = prefs[Keys.TAB_LAYOUT]?.let { runCatching { TabSwitcherLayout.valueOf(it) }.getOrNull() }
            ?: TabSwitcherLayout.STACK
        val wallpaperConfig = prefs[Keys.WALLPAPER_CONFIG]?.let {
            runCatching { json.decodeFromString<WallpaperConfig>(it) }.getOrNull()
        } ?: WallpaperConfig()
        val userAccentHex = prefs[Keys.USER_ACCENT_HEX]?.takeIf { it.isNotBlank() } ?: "#D4BC94"
        val searchEngine = prefs[Keys.SEARCH_ENGINE]?.let { runCatching { SearchEngine.valueOf(it) }.getOrNull() }
            ?: SearchEngine.GOOGLE
        val torrentSearchEngine = prefs[Keys.TORRENT_SEARCH_ENGINE]?.let { runCatching { TorrentSearchEngine.valueOf(it) }.getOrNull() }
            ?: TorrentSearchEngine.DUCKDUCKGO_ONION

        val dockRaw = prefs[Keys.DOCK_ACTIONS]
        val dock = if (!dockRaw.isNullOrBlank()) {
            dockRaw.split(",")
                .mapNotNull { runCatching { DockAction.valueOf(it) }.getOrNull() }
                .distinct()
                .take(7)
                .ifEmpty { StoredPreferences().dockActions }
        } else {
            StoredPreferences().dockActions
        }

        val aiTier = prefs[Keys.AI_TIER]?.let { runCatching { LocalAiTier.valueOf(it) }.getOrNull() }
            ?: LocalAiTier.GEMINI_NANO

        val pinned = prefs[Keys.PINNED_SITES]?.let {
            runCatching { json.decodeFromString<List<PinnedSite>>(it) }.getOrNull()
        } ?: BrowserUiState.DEFAULT_PINNED_SITES

        val bookmarks = prefs[Keys.BOOKMARKS]?.let {
            runCatching { json.decodeFromString<List<BookmarkEntry>>(it) }.getOrNull()
        } ?: emptyList()

        val history = prefs[Keys.HISTORY]?.let {
            runCatching { json.decodeFromString<List<HistoryEntry>>(it) }.getOrNull()
        } ?: emptyList()

        val savedTabs = prefs[Keys.SAVED_TABS]?.let {
            runCatching { json.decodeFromString<List<BrowserTab>>(it) }.getOrNull()
        } ?: emptyList()

        val savedDownloads = prefs[Keys.SAVED_DOWNLOADS]?.let {
            runCatching { json.decodeFromString<List<com.qbrowse.android.model.DownloadFileItem>>(it) }.getOrNull()
        } ?: emptyList()

        val vaultDeletedIds = prefs[Keys.VAULT_DELETED_IDS]?.let {
            runCatching { json.decodeFromString<List<String>>(it) }.getOrNull()?.toSet()
        } ?: emptySet()

        val localVault = prefs[Keys.LOCAL_VAULT]?.let { raw ->
            val decoded = SecretCrypto.decrypt(raw)
            if (decoded.isBlank()) emptyList()
            else runCatching { json.decodeFromString<List<VaultCredentialItem>>(decoded) }.getOrNull()
        } ?: emptyList()

        val pausedDomains = prefs[Keys.PAUSED_DOMAINS]?.let {
            runCatching { json.decodeFromString<List<String>>(it) }.getOrNull()
        } ?: emptyList()

        val legacyShield = prefs[Keys.SHIELD] ?: true
        val shieldSettings = prefs[Keys.SHIELD_SETTINGS]?.let {
            runCatching { json.decodeFromString<ShieldSettings>(it) }.getOrNull()
        } ?: ShieldSettings(enabled = legacyShield)

        val legacySmartDark = prefs[Keys.SMART_DARK] ?: true
        val rawDarkJson = prefs[Keys.SMART_DARK_SETTINGS]
        val smartDarkSettings = rawDarkJson?.let { raw ->
            runCatching { json.decodeFromString<SmartDarkSettings>(raw) }.getOrNull()?.let { decoded ->
                if (!raw.contains("\"enabled\"")) decoded.copy(enabled = legacySmartDark) else decoded
            }
        } ?: SmartDarkSettings(enabled = legacySmartDark)

        val qSyncPrefs = prefs[Keys.QSYNC_PREFS]?.let {
            runCatching { json.decodeFromString<QSyncPreferences>(it) }.getOrNull()
        } ?: QSyncPreferences()
        val qSyncProfile = prefs[Keys.QSYNC_PROFILE]?.let {
            runCatching { json.decodeFromString<QSyncProfile>(it) }.getOrNull()
        } ?: QSyncProfile()
        val addressBarPosition = prefs[Keys.ADDRESS_BAR_POSITION]?.let {
            runCatching { AddressBarPosition.valueOf(it) }.getOrNull()
        } ?: AddressBarPosition.BOTTOM
        val erasedSelectorsByHost = prefs[Keys.ERASED_SELECTORS_BY_HOST]?.let {
            runCatching { json.decodeFromString<Map<String, List<String>>>(it) }.getOrNull()
        } ?: emptyMap()
        val dismissedRemoteDeviceIds = prefs[Keys.DISMISSED_REMOTE_DEVICES]?.let {
            runCatching { json.decodeFromString<List<String>>(it) }.getOrNull()?.toSet()
        } ?: emptySet()
        val lastNotifiedDesktopUrls = prefs[Keys.LAST_NOTIFIED_DESKTOP_URLS]?.let {
            runCatching { json.decodeFromString<List<String>>(it) }.getOrNull()?.toSet()
        } ?: emptySet()
        val seenPushedTabIds = prefs[Keys.SEEN_PUSHED_TAB_IDS]?.let {
            runCatching { json.decodeFromString<List<String>>(it) }.getOrNull()
        } ?: emptyList()
        val qSyncDeviceName = prefs[Keys.QSYNC_DEVICE_NAME] ?: ""
        val globalScratchpad = prefs[Keys.GLOBAL_SCRATCHPAD] ?: ""
        val siteNotes = prefs[Keys.SITE_NOTES]?.let {
            runCatching { json.decodeFromString<Map<String, String>>(it) }.getOrNull()
        } ?: emptyMap()
        val sitePermissions = prefs[Keys.SITE_PERMISSIONS]?.let {
            runCatching { json.decodeFromString<Map<String, Map<String, Boolean>>>(it) }.getOrNull()
        } ?: emptyMap()
        val installedPwas = prefs[Keys.INSTALLED_PWAS]?.let {
            runCatching { json.decodeFromString<List<com.qbrowse.android.model.InstalledPwa>>(it) }.getOrNull()
        } ?: emptyList()

        val spaceCustomizations = prefs[Keys.SPACE_CUSTOMIZATIONS]?.let {
            runCatching {
                json.decodeFromString<Map<String, com.qbrowse.android.model.SpaceCustomization>>(it)
                    .mapNotNull { (k, v) ->
                        runCatching { SpaceType.valueOf(k) }.getOrNull()?.let { sp -> sp to v }
                    }
                    .toMap()
            }.getOrNull()
        } ?: emptyMap()
        val parsedCustomSpaces = prefs[Keys.CUSTOM_SPACES]?.let {
            runCatching {
                json.decodeFromString<List<com.qbrowse.android.model.CustomSpace>>(it)
            }.getOrNull()
        }
        val customSpaces = if (!parsedCustomSpaces.isNullOrEmpty()) {
            val withPersonal = if (parsedCustomSpaces.any { it.id == com.qbrowse.android.model.CustomSpace.PERSONAL_ID }) {
                parsedCustomSpaces
            } else {
                listOf(com.qbrowse.android.model.CustomSpace.DEFAULT_SPACES.first()) + parsedCustomSpaces
            }
            withPersonal.take(com.qbrowse.android.model.CustomSpace.MAX_SPACES)
        } else {
            com.qbrowse.android.model.CustomSpace.DEFAULT_SPACES.map { def ->
                val sp = if (def.id == com.qbrowse.android.model.CustomSpace.WORK_ID) SpaceType.WORK else SpaceType.PERSONAL
                val legacy = spaceCustomizations[sp]
                if (legacy != null) {
                    def.copy(
                        name = legacy.customLabel.trim().ifBlank { def.name },
                        icon = legacy.iconId.trim().ifBlank { def.icon },
                        accentHex = legacy.accentHex.trim(),
                    )
                } else {
                    def
                }
            }
        }
        val appIconStyle = prefs[Keys.APP_ICON_STYLE]?.let {
            runCatching { AppIconStyle.valueOf(it) }.getOrNull()
        } ?: AppIconStyle.DEFAULT
        val recentSearches = prefs[Keys.RECENT_SEARCHES]?.let {
            runCatching { json.decodeFromString<List<RecentSearchEntry>>(it) }.getOrNull()
        } ?: emptyList()
        val tabFolders = prefs[Keys.TAB_FOLDERS]?.let {
            runCatching { json.decodeFromString<List<com.qbrowse.android.model.TabFolder>>(it) }.getOrNull()
        } ?: emptyList()
        val lastActiveSpaceId = prefs[Keys.LAST_ACTIVE_SPACE_ID]?.trim()?.takeIf {
            it.isNotBlank() && it != com.qbrowse.android.model.CustomSpace.GHOST_ID
        } ?: com.qbrowse.android.model.CustomSpace.PERSONAL_ID
        val lastActiveTabIdBySpaceId = prefs[Keys.LAST_ACTIVE_TAB_IDS]?.let {
            runCatching { json.decodeFromString<Map<String, Long>>(it) }.getOrNull()
        } ?: emptyMap()

        StoredPreferences(
            preset = preset,
            surfaceMode = surface,
            tabSwitcherLayout = layout,
            wallpaperConfig = wallpaperConfig,
            userAccentHex = userAccentHex,
            textHighlightHex = prefs[Keys.TEXT_HIGHLIGHT_HEX]?.takeIf { it.isNotBlank() } ?: "accent",
            glassBlurDp = (prefs[Keys.GLASS_BLUR_DP] ?: 22f).coerceIn(8f, 36f),
            glassTintOpacity = (prefs[Keys.GLASS_TINT_OPACITY] ?: 0.46f).coerceIn(0.22f, 0.85f),
            collapsePillOnScroll = prefs[Keys.COLLAPSE_PILL_ON_SCROLL] ?: true,
            floatBottomPillOverPages = prefs[Keys.FLOAT_BOTTOM_PILL] ?: false,
            defaultDesktopMode = prefs[Keys.DEFAULT_DESKTOP_MODE] ?: false,
            use24HourClock = prefs[Keys.USE_24H_CLOCK] ?: true,
            restoreTabsOnStartup = prefs[Keys.RESTORE_TABS_STARTUP] ?: true,
            swipePillTabs = prefs[Keys.SWIPE_PILL_TABS] ?: true,
            clipboardLinkSuggestions = prefs[Keys.CLIPBOARD_LINK_SUGGESTIONS] ?: true,
            hideStatusBar = prefs[Keys.HIDE_STATUS_BAR] ?: false,
            appIconStyle = appIconStyle,
            recentSearchesEnabled = prefs[Keys.RECENT_SEARCHES_ENABLED] ?: true,
            recentSearches = recentSearches,
            totalBlockedCount = prefs[Keys.TOTAL_BLOCKED_COUNT] ?: 0L,
            vaultBiometricEnabled = prefs[Keys.VAULT_BIOMETRIC_ENABLED] ?: true,
            vaultPinSalt = prefs[Keys.VAULT_PIN_SALT] ?: "",
            vaultPinHash = prefs[Keys.VAULT_PIN_HASH] ?: "",
            vaultAutoLockMinutes = prefs[Keys.VAULT_AUTO_LOCK_MINUTES] ?: 15,
            searchEngine = searchEngine,
            torrentSearchEngine = torrentSearchEngine,
            dockActions = dock,
            shieldSettings = shieldSettings,
            pausedShieldDomains = pausedDomains,
            smartDarkSettings = smartDarkSettings,
            wifiOnlyTorrents = prefs[Keys.WIFI_TORRENTS] ?: true,
            stopSeedingOnComplete = prefs[Keys.STOP_SEEDING] ?: true,
            hapticsEnabled = prefs[Keys.HAPTICS_ENABLED] ?: true,
            pageZoomPercent = (prefs[Keys.PAGE_ZOOM_PERCENT] ?: 100).coerceIn(50, 200),
            localAiTier = aiTier,
            pinnedSites = pinned,
            bookmarks = bookmarks,
            history = history,
            savedTabs = savedTabs,
            savedDownloads = savedDownloads,
            vaultDeletedIds = vaultDeletedIds,
            localVaultItems = localVault,
            qSyncSession = QSyncSession(
                uid = prefs[Keys.QSYNC_UID] ?: "",
                email = prefs[Keys.QSYNC_EMAIL] ?: "",
                refreshToken = prefs[Keys.QSYNC_REFRESH]?.let { SecretCrypto.decrypt(it) } ?: "",
                passphrase = prefs[Keys.QSYNC_PASS]?.let { SecretCrypto.decrypt(it) } ?: "",
                lastSyncLabel = prefs[Keys.QSYNC_LAST] ?: "",
            ),
            qSyncPrefs = qSyncPrefs,
            qSyncProfile = qSyncProfile,
            qSyncDeviceName = qSyncDeviceName,
            seenPushedTabIds = seenPushedTabIds,
            addressBarPosition = addressBarPosition,
            erasedSelectorsByHost = erasedSelectorsByHost,
            dismissedRemoteDeviceIds = dismissedRemoteDeviceIds,
            lastNotifiedDesktopTabUrls = lastNotifiedDesktopUrls,
            globalScratchpad = globalScratchpad,
            siteNotes = siteNotes,
            spaceCustomizations = spaceCustomizations,
            customSpaces = customSpaces,
            tabFolders = tabFolders,
            lastActiveSpaceId = lastActiveSpaceId,
            lastActiveTabIdBySpaceId = lastActiveTabIdBySpaceId,
            sitePermissions = sitePermissions,
            installedPwas = installedPwas,
            clearedLegacyPermsV1 = prefs[Keys.CLEARED_LEGACY_PERMS_V1] ?: false,
            appLanguage = prefs[Keys.APP_LANGUAGE]?.takeIf { it.isNotBlank() } ?: "system",
            updateChannel = prefs[Keys.UPDATE_CHANNEL]?.let {
                runCatching { UpdateChannel.valueOf(it) }.getOrNull()
            } ?: if (com.qbrowse.android.BuildConfig.VERSION_NAME.contains("-test.", ignoreCase = true)) {
                UpdateChannel.BETA
            } else {
                UpdateChannel.STABLE
            },
            lastUpdateCheckMs = prefs[Keys.LAST_UPDATE_CHECK_MS] ?: 0L,
            mobileSettingsUpdatedMs = prefs[Keys.MOBILE_SETTINGS_UPDATED_MS] ?: 0L,
            hasCompletedOnboarding = prefs[Keys.ONBOARDING_COMPLETED] ?: (savedTabs.isNotEmpty() || history.isNotEmpty()),
        )
    }

    suspend fun setPreset(preset: ExperiencePreset) {
        context.qbrowseDataStore.edit { prefs ->
            prefs[Keys.PRESET] = preset.name
            prefs[Keys.SURFACE_MODE] = preset.surfaceMode.name
            prefs[Keys.TAB_LAYOUT] = preset.tabLayout.name
        }
    }

    suspend fun setSurfaceMode(mode: SurfaceMode) {
        context.qbrowseDataStore.edit { it[Keys.SURFACE_MODE] = mode.name }
    }

    suspend fun setTabLayout(layout: TabSwitcherLayout) {
        context.qbrowseDataStore.edit { it[Keys.TAB_LAYOUT] = layout.name }
    }

    suspend fun setWallpaperConfig(config: WallpaperConfig) {
        context.qbrowseDataStore.edit { it[Keys.WALLPAPER_CONFIG] = json.encodeToString(config) }
    }

    suspend fun setUserAccentHex(hex: String) {
        context.qbrowseDataStore.edit { it[Keys.USER_ACCENT_HEX] = hex }
    }

    suspend fun setTextHighlightHex(hex: String) {
        context.qbrowseDataStore.edit { it[Keys.TEXT_HIGHLIGHT_HEX] = hex }
    }

    suspend fun setGlassBlurDp(dp: Float) {
        context.qbrowseDataStore.edit { it[Keys.GLASS_BLUR_DP] = dp.coerceIn(8f, 36f) }
    }

    suspend fun setGlassTintOpacity(opacity: Float) {
        context.qbrowseDataStore.edit { it[Keys.GLASS_TINT_OPACITY] = opacity.coerceIn(0.22f, 0.85f) }
    }

    suspend fun setCollapsePillOnScroll(enabled: Boolean) {
        context.qbrowseDataStore.edit { it[Keys.COLLAPSE_PILL_ON_SCROLL] = enabled }
    }

    suspend fun setFloatBottomPillOverPages(enabled: Boolean) {
        context.qbrowseDataStore.edit { it[Keys.FLOAT_BOTTOM_PILL] = enabled }
    }

    suspend fun setMobileSettingsUpdatedMs(timestampMs: Long) {
        context.qbrowseDataStore.edit { it[Keys.MOBILE_SETTINGS_UPDATED_MS] = timestampMs }
    }

    suspend fun setDefaultDesktopMode(enabled: Boolean) {
        context.qbrowseDataStore.edit { it[Keys.DEFAULT_DESKTOP_MODE] = enabled }
    }

    suspend fun setUse24HourClock(enabled: Boolean) {
        context.qbrowseDataStore.edit { it[Keys.USE_24H_CLOCK] = enabled }
    }

    suspend fun setRestoreTabsOnStartup(enabled: Boolean) {
        context.qbrowseDataStore.edit { it[Keys.RESTORE_TABS_STARTUP] = enabled }
    }

    suspend fun setSwipePillTabs(enabled: Boolean) {
        context.qbrowseDataStore.edit { it[Keys.SWIPE_PILL_TABS] = enabled }
    }

    suspend fun setClipboardLinkSuggestions(enabled: Boolean) {
        context.qbrowseDataStore.edit { it[Keys.CLIPBOARD_LINK_SUGGESTIONS] = enabled }
    }

    suspend fun setHideStatusBar(hidden: Boolean) {
        context.qbrowseDataStore.edit { it[Keys.HIDE_STATUS_BAR] = hidden }
    }

    suspend fun setAppIconStyle(style: AppIconStyle) {
        context.qbrowseDataStore.edit { it[Keys.APP_ICON_STYLE] = style.name }
    }

    suspend fun setRecentSearchesEnabled(enabled: Boolean) {
        context.qbrowseDataStore.edit { it[Keys.RECENT_SEARCHES_ENABLED] = enabled }
    }

    suspend fun setRecentSearches(entries: List<RecentSearchEntry>) {
        context.qbrowseDataStore.edit { it[Keys.RECENT_SEARCHES] = json.encodeToString(entries.take(60)) }
    }

    suspend fun setTotalBlockedCount(count: Long) {
        context.qbrowseDataStore.edit { it[Keys.TOTAL_BLOCKED_COUNT] = count }
    }

    suspend fun setVaultBiometricEnabled(enabled: Boolean) {
        context.qbrowseDataStore.edit { it[Keys.VAULT_BIOMETRIC_ENABLED] = enabled }
    }

    suspend fun setVaultPinCredentials(salt: String, hash: String) {
        context.qbrowseDataStore.edit {
            it[Keys.VAULT_PIN_SALT] = salt
            it[Keys.VAULT_PIN_HASH] = hash
        }
    }

    suspend fun setVaultAutoLockMinutes(minutes: Int) {
        context.qbrowseDataStore.edit { it[Keys.VAULT_AUTO_LOCK_MINUTES] = minutes }
    }

    suspend fun setSearchEngine(engine: SearchEngine) {
        context.qbrowseDataStore.edit { it[Keys.SEARCH_ENGINE] = engine.name }
    }

    suspend fun setTorrentSearchEngine(engine: TorrentSearchEngine) {
        context.qbrowseDataStore.edit { it[Keys.TORRENT_SEARCH_ENGINE] = engine.name }
    }

    suspend fun setDockActions(actions: List<DockAction>) {
        val normalized = actions.distinct().take(7)
        context.qbrowseDataStore.edit { it[Keys.DOCK_ACTIONS] = normalized.joinToString(",") { a -> a.name } }
    }

    suspend fun setShieldSettings(settings: ShieldSettings) {
        context.qbrowseDataStore.edit {
            it[Keys.SHIELD] = settings.enabled
            it[Keys.SHIELD_SETTINGS] = json.encodeToString(settings)
        }
    }

    suspend fun setPausedShieldDomains(domains: List<String>) {
        context.qbrowseDataStore.edit { it[Keys.PAUSED_DOMAINS] = json.encodeToString(domains) }
    }

    suspend fun setSmartDarkSettings(settings: SmartDarkSettings) {
        context.qbrowseDataStore.edit {
            it[Keys.SMART_DARK] = settings.enabled
            it[Keys.SMART_DARK_SETTINGS] = json.encodeToString(settings)
        }
    }

    suspend fun setWifiOnlyTorrents(enabled: Boolean) {
        context.qbrowseDataStore.edit { it[Keys.WIFI_TORRENTS] = enabled }
    }

    suspend fun setStopSeedingOnComplete(enabled: Boolean) {
        context.qbrowseDataStore.edit { it[Keys.STOP_SEEDING] = enabled }
    }

    suspend fun setHapticsEnabled(enabled: Boolean) {
        context.qbrowseDataStore.edit { it[Keys.HAPTICS_ENABLED] = enabled }
    }

    suspend fun setPageZoomPercent(percent: Int) {
        context.qbrowseDataStore.edit { it[Keys.PAGE_ZOOM_PERCENT] = percent.coerceIn(50, 200) }
    }

    suspend fun setLocalAiTier(tier: LocalAiTier) {
        context.qbrowseDataStore.edit { it[Keys.AI_TIER] = tier.name }
    }

    suspend fun setPinnedSites(sites: List<PinnedSite>) {
        context.qbrowseDataStore.edit { it[Keys.PINNED_SITES] = json.encodeToString(sites) }
    }

    suspend fun setBookmarks(bookmarks: List<BookmarkEntry>) {
        context.qbrowseDataStore.edit { it[Keys.BOOKMARKS] = json.encodeToString(bookmarks) }
    }

    suspend fun setHistory(history: List<HistoryEntry>) {
        context.qbrowseDataStore.edit { it[Keys.HISTORY] = json.encodeToString(history.take(500)) }
    }

    suspend fun setSavedTabs(tabs: List<BrowserTab>) {
        context.qbrowseDataStore.edit { it[Keys.SAVED_TABS] = json.encodeToString(tabs) }
    }

    suspend fun setSavedDownloads(items: List<com.qbrowse.android.model.DownloadFileItem>) {
        val compact = items.take(50).map { it.copy(speedHistory = emptyList()) }
        context.qbrowseDataStore.edit { it[Keys.SAVED_DOWNLOADS] = json.encodeToString(compact) }
    }

    suspend fun setVaultDeletedIds(ids: Set<String>) {
        context.qbrowseDataStore.edit { it[Keys.VAULT_DELETED_IDS] = json.encodeToString(ids.toList().takeLast(500)) }
    }

    suspend fun setLocalVaultItems(items: List<VaultCredentialItem>) {
        val encrypted = SecretCrypto.encrypt(json.encodeToString(items))
        context.qbrowseDataStore.edit { it[Keys.LOCAL_VAULT] = encrypted }
    }

    suspend fun saveQSyncSession(session: QSyncSession) {
        context.qbrowseDataStore.edit { prefs ->
            prefs[Keys.QSYNC_UID] = session.uid
            prefs[Keys.QSYNC_EMAIL] = session.email
            prefs[Keys.QSYNC_REFRESH] = SecretCrypto.encrypt(session.refreshToken)
            prefs[Keys.QSYNC_PASS] = SecretCrypto.encrypt(session.passphrase)
            prefs[Keys.QSYNC_LAST] = session.lastSyncLabel
        }
    }

    suspend fun setQSyncPrefs(syncPrefs: QSyncPreferences) {
        context.qbrowseDataStore.edit { it[Keys.QSYNC_PREFS] = json.encodeToString(syncPrefs) }
    }

    suspend fun setQSyncProfile(profile: QSyncProfile) {
        context.qbrowseDataStore.edit { it[Keys.QSYNC_PROFILE] = json.encodeToString(profile) }
    }

    suspend fun setQSyncDeviceName(name: String) {
        context.qbrowseDataStore.edit {
            val cleaned = name.trim().take(60)
            if (cleaned.isNotEmpty()) it[Keys.QSYNC_DEVICE_NAME] = cleaned
            else it.remove(Keys.QSYNC_DEVICE_NAME)
        }
    }

    suspend fun setSeenPushedTabIds(ids: List<String>) {
        context.qbrowseDataStore.edit {
            it[Keys.SEEN_PUSHED_TAB_IDS] = json.encodeToString(ids.distinct().takeLast(50))
        }
    }

    suspend fun setAddressBarPosition(position: AddressBarPosition) {
        context.qbrowseDataStore.edit { it[Keys.ADDRESS_BAR_POSITION] = position.name }
    }

    suspend fun setErasedSelectorsByHost(map: Map<String, List<String>>) {
        context.qbrowseDataStore.edit { it[Keys.ERASED_SELECTORS_BY_HOST] = json.encodeToString(map) }
    }

    suspend fun setDismissedRemoteDeviceIds(ids: Set<String>) {
        context.qbrowseDataStore.edit { it[Keys.DISMISSED_REMOTE_DEVICES] = json.encodeToString(ids.toList()) }
    }

    suspend fun setLastNotifiedDesktopTabUrls(urls: Set<String>) {
        context.qbrowseDataStore.edit {
            it[Keys.LAST_NOTIFIED_DESKTOP_URLS] = json.encodeToString(urls.take(100))
        }
    }

    suspend fun setGlobalScratchpad(text: String) {
        context.qbrowseDataStore.edit { it[Keys.GLOBAL_SCRATCHPAD] = text }
    }

    suspend fun setSiteNotes(notes: Map<String, String>) {
        context.qbrowseDataStore.edit { it[Keys.SITE_NOTES] = json.encodeToString(notes) }
    }

    suspend fun setSitePermissions(map: Map<String, Map<String, Boolean>>) {
        context.qbrowseDataStore.edit { it[Keys.SITE_PERMISSIONS] = json.encodeToString(map) }
    }

    suspend fun setInstalledPwas(pwas: List<com.qbrowse.android.model.InstalledPwa>) {
        context.qbrowseDataStore.edit { it[Keys.INSTALLED_PWAS] = json.encodeToString(pwas) }
    }

    suspend fun markLegacyPermsCleared() {
        context.qbrowseDataStore.edit { it[Keys.CLEARED_LEGACY_PERMS_V1] = true }
    }

    suspend fun setSpaceCustomizations(map: Map<SpaceType, com.qbrowse.android.model.SpaceCustomization>) {
        val raw = map.mapKeys { it.key.name }
        context.qbrowseDataStore.edit { it[Keys.SPACE_CUSTOMIZATIONS] = json.encodeToString(raw) }
    }

    suspend fun setCustomSpaces(spaces: List<com.qbrowse.android.model.CustomSpace>) {
        context.qbrowseDataStore.edit { it[Keys.CUSTOM_SPACES] = json.encodeToString(spaces) }
    }

    suspend fun setTabFolders(folders: List<com.qbrowse.android.model.TabFolder>) {
        context.qbrowseDataStore.edit { it[Keys.TAB_FOLDERS] = json.encodeToString(folders) }
    }

    suspend fun setLastActiveSpaceId(spaceId: String) {
        val clean = spaceId.trim()
        if (clean.isBlank() || clean == com.qbrowse.android.model.CustomSpace.GHOST_ID) return
        context.qbrowseDataStore.edit { it[Keys.LAST_ACTIVE_SPACE_ID] = clean }
    }

    suspend fun setLastActiveTabIdBySpaceId(map: Map<String, Long>) {
        val filtered = map.filterKeys { it != com.qbrowse.android.model.CustomSpace.GHOST_ID }
        context.qbrowseDataStore.edit { it[Keys.LAST_ACTIVE_TAB_IDS] = json.encodeToString(filtered) }
    }

    suspend fun setAppLanguage(code: String) {
        context.qbrowseDataStore.edit { it[Keys.APP_LANGUAGE] = code }
    }

    suspend fun setUpdateChannel(channel: UpdateChannel) {
        context.qbrowseDataStore.edit { it[Keys.UPDATE_CHANNEL] = channel.name }
    }

    suspend fun setLastUpdateCheckMs(ms: Long) {
        context.qbrowseDataStore.edit { it[Keys.LAST_UPDATE_CHECK_MS] = ms }
    }

    suspend fun setOnboardingCompleted(done: Boolean) {
        context.qbrowseDataStore.edit { it[Keys.ONBOARDING_COMPLETED] = done }
    }

    suspend fun clearQSyncSession() {
        context.qbrowseDataStore.edit { prefs ->
            prefs.remove(Keys.QSYNC_UID)
            prefs.remove(Keys.QSYNC_EMAIL)
            prefs.remove(Keys.QSYNC_REFRESH)
            prefs.remove(Keys.QSYNC_PASS)
            prefs.remove(Keys.QSYNC_LAST)
        }
    }
}
