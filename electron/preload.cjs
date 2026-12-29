const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
    // Platform & Hardware Specs
    platform: process.platform,
    arch: process.arch,
    getHardwareSpecs: () => ipcRenderer.invoke('get-hardware-specs'),
    getDeviceInfoSync: () => ipcRenderer.sendSync('get-device-info-sync'),

    // Window controls
    minimize: () => ipcRenderer.send('window-minimize'),
    maximize: () => ipcRenderer.send('window-maximize'),
    isMaximized: () => ipcRenderer.invoke('window-is-maximized'),
    onMaximizeChanged: (callback) => {
        const handler = (event, isMax) => callback(isMax);
        ipcRenderer.on('window-maximize-state-changed', handler);
        return () => ipcRenderer.removeListener('window-maximize-state-changed', handler);
    },
    setFullscreen: (state) => {
        ipcRenderer.send('window-set-fullscreen', state);
        ipcRenderer.send('set-fullscreen', state);
    },
    onFullscreenChanged: (callback) => {
        const handler = (event, isFullscreen) => callback(isFullscreen);
        ipcRenderer.on('window-fullscreen-changed', handler);
        return () => ipcRenderer.removeListener('window-fullscreen-changed', handler);
    },
    getWindowFocusState: () => ipcRenderer.invoke('window-get-focus-state'),
    onWindowFocusChanged: (callback) => {
        const handler = (event, state) => callback(state);
        ipcRenderer.on('window-focus-state-changed', handler);
        return () => ipcRenderer.removeListener('window-focus-state-changed', handler);
    },
    close: () => ipcRenderer.send('window-close'),
    windowResizeBy: (deltaX, deltaY, edge) => ipcRenderer.send('window-resize-by', { deltaX, deltaY, edge }),
    setWindowCornerPreference: (preference) => ipcRenderer.invoke('window-set-corner-preference', preference),
    openDevTools: () => ipcRenderer.send('open-devtools'),
    fetchSuggestions: (query) => ipcRenderer.invoke('fetch-suggestions', query),

    // Clipboard & External
    readClipboardText: () => ipcRenderer.invoke('read-clipboard-text'),
    writeClipboardText: (text) => ipcRenderer.invoke('write-clipboard-text', text),
    openExternal: (url) => ipcRenderer.invoke('open-external', url),
    openAppProtocol: (protocolUrl, fallbackUrl) => {
        if (typeof protocolUrl === 'object' && protocolUrl !== null) {
            return ipcRenderer.invoke('open-app-protocol', protocolUrl);
        }
        return ipcRenderer.invoke('open-app-protocol', { protocolUrl, fallbackUrl });
    },
    isAppProtocol: (url) => {
        if (!url || typeof url !== 'string' || /[\r\n\0]/.test(url)) return false;
        const match = url.trim().match(/^([a-zA-Z][a-zA-Z0-9+.-]*):/);
        if (!match) return false;
        const proto = match[1].toLowerCase() + ':';
        const internal = [
            'http:', 'https:', 'qbrowse:', 'qbrowse-media:', 'qbrowse-local:', 'qbrowse-thumb:', 'qbrowse-ext-rpc:',
            'about:', 'chrome:', 'chrome-extension:', 'chrome-untrusted:', 'chrome-search:', 'devtools:', 'view-source:',
            'data:', 'blob:', 'javascript:', 'file:', 'ws:', 'wss:'
        ];
        const dangerous = ['file:', 'javascript:', 'data:', 'vbscript:', 'powershell:', 'cmd:', 'ms-msdt:', 'search-ms:', 'shell:', 'disk:', 'con:', 'prn:', 'aux:', 'nul:'];
        return !internal.includes(proto) && !dangerous.includes(proto);
    },
    onAppProtocolLaunched: (callback) => {
        const handler = (event, data) => callback(data);
        ipcRenderer.on('app-protocol-launched', handler);
        return () => ipcRenderer.removeListener('app-protocol-launched', handler);
    },
    openWithDialog: (url) => ipcRenderer.invoke('open-with-dialog', url),
    logToTerminal: (message, data) => {
        try { ipcRenderer.send('debug-terminal-log', message, data); } catch (_) { }
    },

    // Vault
    unlockVault: (password) => ipcRenderer.invoke('vault-unlock', password),
    unlockVaultWindowsHello: () => ipcRenderer.invoke('vault-unlock-windows-hello'),
    addPassword: (title, url, username, password) => ipcRenderer.invoke('vault-add-password', title, url, username, password),
    deletePassword: (id) => ipcRenderer.invoke('vault-delete-password', id),
    updatePassword: (id, title, url, username, password) => ipcRenderer.invoke('vault-update-password', id, title, url, username, password),
    getPasswords: () => ipcRenderer.invoke('vault-get-passwords'),
    getMatchingCredentials: (hostname) => ipcRenderer.invoke('vault-get-matching', hostname),
    changeMasterPassword: (oldPass, newPass) => ipcRenderer.invoke('vault-change-password', oldPass, newPass),
    checkVaultPassword: (password) => ipcRenderer.invoke('vault-check-password', password),
    verifyWindowsHello: (message) => ipcRenderer.invoke('verify-windows-hello', message),
    respondPasskeyVerification: (requestId, verifiedOrOptions) => {
        if (verifiedOrOptions && typeof verifiedOrOptions === 'object') {
            const approved = Boolean(verifiedOrOptions.approved ?? verifiedOrOptions.verified);
            return ipcRenderer.invoke('respond-passkey-verification', {
                requestId,
                approved,
                verified: approved,
                fallbackToNative: Boolean(verifiedOrOptions.fallbackToNative)
            });
        }
        const approved = Boolean(verifiedOrOptions);
        return ipcRenderer.invoke('respond-passkey-verification', {
            requestId,
            approved,
            verified: approved,
            fallbackToNative: false
        });
    },
    getPasskeyConfig: () => ipcRenderer.invoke('vault-get-passkey-config'),
    syncPasskeySettings: (config) => ipcRenderer.send('sync-passkey-settings', config),
    lockVault: () => ipcRenderer.invoke('vault-lock'),
    getVaultStatus: () => ipcRenderer.invoke('vault-get-status'),
    setupVaultPin: (pin, masterPassword) => ipcRenderer.invoke('vault-setup-pin', { pin, masterPassword }),
    unlockVaultWithPin: (pin) => ipcRenderer.invoke('vault-unlock-pin', pin),
    removeVaultPin: () => ipcRenderer.invoke('vault-remove-pin'),
    setupVaultWindowsHello: (enable, masterPassword) => ipcRenderer.invoke('vault-setup-windows-hello', { enable, masterPassword }),
    resetVault: () => ipcRenderer.invoke('vault-reset'),
    wrapSyncSecret: (secret) => ipcRenderer.invoke('vault-wrap-sync-secret', secret),
    unwrapSyncSecret: (wrapped) => ipcRenderer.invoke('vault-unwrap-sync-secret', wrapped),
    onPasskeyPrompt: (callback) => {
        const handler = (event, data) => callback(data);
        ipcRenderer.on('prompt-passkey-verification', handler);
        return () => ipcRenderer.removeListener('prompt-passkey-verification', handler);
    },
    onPasskeyPromptDismiss: (callback) => {
        const handler = (event, data) => callback(data);
        ipcRenderer.on('dismiss-passkey-verification', handler);
        return () => ipcRenderer.removeListener('dismiss-passkey-verification', handler);
    },
    onPasskeySaved: (callback) => {
        const handler = (event, data) => callback(data);
        ipcRenderer.on('qvault-passkey-saved', handler);
        return () => ipcRenderer.removeListener('qvault-passkey-saved', handler);
    },

    // Local AI & llama.cpp
    startLocalAi: () => ipcRenderer.invoke('start-local-ai'),
    startAiServer: (options) => ipcRenderer.invoke('ai-start-server', options),
    stopAiServer: () => ipcRenderer.invoke('ai-stop-server'),
    updateAiEngine: () => ipcRenderer.invoke('ai-update-engine'),
    getAiStatus: () => ipcRenderer.invoke('ai-get-status'),
    getAiAuthToken: () => ipcRenderer.invoke('ai-get-auth-token'),
    getAiLogs: () => ipcRenderer.invoke('ai-get-logs'),
    pickAiModelFile: () => ipcRenderer.invoke('ai-pick-model-file'),
    downloadAiModel: (options) => ipcRenderer.invoke('ai-download-model', options),
    cancelAiDownload: () => ipcRenderer.invoke('ai-cancel-download'),
    sendAiQuery: (options) => ipcRenderer.invoke('ai-generate-completion', options),
    parseFile: (filePath) => ipcRenderer.invoke('ai-parse-file', filePath),
    webSearch: (query) => ipcRenderer.invoke('ai-web-search', query),
    onAiLog: (callback) => {
        const handler = (event, data) => callback(data);
        ipcRenderer.on('ai-log-event', handler);
        return () => ipcRenderer.removeListener('ai-log-event', handler);
    },
    onAiStatus: (callback) => {
        const handler = (event, data) => callback(data);
        ipcRenderer.on('ai-status-event', handler);
        return () => ipcRenderer.removeListener('ai-status-event', handler);
    },
    onAiDownloadProgress: (callback) => {
        const handler = (event, data) => callback(data);
        ipcRenderer.on('ai-download-progress', handler);
        return () => ipcRenderer.removeListener('ai-download-progress', handler);
    },
    onAiStreamToken: (callback) => {
        const handler = (event, data) => callback(data);
        ipcRenderer.on('ai-stream-token', handler);
        return () => ipcRenderer.removeListener('ai-stream-token', handler);
    },
    onAiStreamDone: (callback) => {
        const handler = (event) => callback();
        ipcRenderer.on('ai-stream-done', handler);
        return () => ipcRenderer.removeListener('ai-stream-done', handler);
    },
    setWebviewColorScheme: (webContentsId, colorScheme) => ipcRenderer.send('set-webview-color-scheme', { webContentsId, colorScheme }),
    recoverWebviewFocus: (webContentsId) => ipcRenderer.send('webview-recover-focus', webContentsId),
    syncThemeSource: (theme) => ipcRenderer.send('sync-theme-source', theme),
    getSystemTheme: () => ipcRenderer.invoke('get-system-theme'),
    onSystemThemeUpdated: (callback) => {
        const handler = (e, data) => callback(data);
        ipcRenderer.on('system-theme-updated', handler);
        return () => ipcRenderer.removeListener('system-theme-updated', handler);
    },
    getHistoryUrl: (webContentsId, offset) => ipcRenderer.invoke('get-webview-history-url', { webContentsId, offset }),

    onOpenNewTab: (callback) => {
        ipcRenderer.removeAllListeners('open-new-tab-url');
        ipcRenderer.on('open-new-tab-url', (event, data) => callback(data));
    },

    // HTTP Basic & Proxy Authentication
    onHttpAuthRequest: (callback) => {
        const handler = (event, data) => callback(data);
        ipcRenderer.on('qbrowse-http-auth-request', handler);
        return () => ipcRenderer.removeListener('qbrowse-http-auth-request', handler);
    },
    respondHttpAuth: (data) => ipcRenderer.send('qbrowse-http-auth-response', data),

    // In-Tab JavaScript Dialogs (Alert, Confirm, Prompt)
    onJsDialog: (callback) => {
        const handler = (event, data) => callback(data);
        ipcRenderer.on('qbrowse-js-dialog-open', handler);
        return () => ipcRenderer.removeListener('qbrowse-js-dialog-open', handler);
    },
    onJsDialogDismiss: (callback) => {
        const handler = (event, data) => callback(data);
        ipcRenderer.on('qbrowse-js-dialog-dismiss', handler);
        return () => ipcRenderer.removeListener('qbrowse-js-dialog-dismiss', handler);
    },
    respondJsDialog: (data) => ipcRenderer.send('qbrowse-js-dialog-close', data),

    // Shortcuts
    onGlobalShortcut: (callback) => {
        ipcRenderer.removeAllListeners('global-shortcut');
        ipcRenderer.on('global-shortcut', (event, data) => callback(data));
    },
    onGlobalKeyUp: (callback) => {
        ipcRenderer.removeAllListeners('global-keyup');
        ipcRenderer.on('global-keyup', (event, data) => callback(data));
    },
    onPhysicalCtrl: (callback) => {
        ipcRenderer.removeAllListeners('qbrowse-physical-ctrl');
        ipcRenderer.on('qbrowse-physical-ctrl', (event, pressed) => callback(Boolean(pressed)));
    },
    notifySwitcherClosed: () => ipcRenderer.send('switcher-closed'),

    // Adblocker
    setAdblock: (active) => ipcRenderer.send('set-adblock', active),
    updateAdblockFilters: () => ipcRenderer.invoke('update-adblock-filters'),
    getAdblockStatus: () => ipcRenderer.invoke('get-adblock-status'),
    fetchRemoteBlocklist: (url) => ipcRenderer.invoke('fetch-remote-blocklist', url),
    onTrackerBlocked: (callback) => {
        ipcRenderer.on('tracker-blocked-batch', (event, data) => callback(data));
        ipcRenderer.on('tracker-blocked', (event, url) => callback(url));
    },

    // Downloads
    onDownloadStarted: (callback) => {
        ipcRenderer.removeAllListeners('download-started');
        ipcRenderer.on('download-started', (event, data) => callback(data));
    },
    onDownloadUpdated: (callback) => {
        ipcRenderer.removeAllListeners('download-updated');
        ipcRenderer.on('download-updated', (event, data) => callback(data));
    },
    onDownloadDone: (callback) => {
        ipcRenderer.removeAllListeners('download-done');
        ipcRenderer.on('download-done', (event, data) => callback(data));
    },
    openFile: (path) => ipcRenderer.invoke('open-file', path),
    showItemInFolder: (path) => ipcRenderer.invoke('show-item-in-folder', path),
    cancelDownload: (id) => ipcRenderer.invoke('download-cancel', id),
    pauseDownload: (id) => ipcRenderer.invoke('download-pause', id),
    resumeDownload: (id) => ipcRenderer.invoke('download-resume', id),
    verifyDownloadFile: (filePath) => ipcRenderer.invoke('verify-download-file', filePath),
    compareDownloadChecksum: (data) => ipcRenderer.invoke('compare-download-checksum', data),
    getFileChecksum: (data) => ipcRenderer.invoke('get-file-checksum', data),
    deleteDownloadFile: (filePath) => ipcRenderer.invoke('delete-download-file', filePath),

    // Built-in Torrent Downloader
    torrentList: () => ipcRenderer.invoke('torrent-list'),
    torrentAddMagnet: (uri, outputDir, onlyFiles, paused, extraOpts) => ipcRenderer.invoke('torrent-add-magnet', { uri, outputDir, onlyFiles, paused, extraOpts }),
    torrentAddFile: (filePath, outputDir, onlyFiles, paused, extraOpts) => ipcRenderer.invoke('torrent-add-file', { filePath, outputDir, onlyFiles, paused, extraOpts }),
    torrentPickFile: () => ipcRenderer.invoke('torrent-pick-file'),
    torrentPickFilePath: () => ipcRenderer.invoke('torrent-pick-file-path'),
    torrentPause: (id) => ipcRenderer.invoke('torrent-pause', { id }),
    torrentResume: (id) => ipcRenderer.invoke('torrent-resume', { id }),
    torrentPauseAll: () => ipcRenderer.invoke('torrent-pause-all'),
    torrentResumeAll: () => ipcRenderer.invoke('torrent-resume-all'),
    torrentRemove: (id, deleteFiles) => ipcRenderer.invoke('torrent-remove', { id, deleteFiles }),
    torrentSetFiles: (id, fileIndices) => ipcRenderer.invoke('torrent-set-files', { id, fileIndices }),
    torrentApplyConfig: () => ipcRenderer.invoke('torrent-apply-config'),
    torrentSessionStats: () => ipcRenderer.invoke('torrent-session-stats'),
    torrentPeerStats: (id, includeAll) => ipcRenderer.invoke('torrent-peer-stats', { id, includeAll }),
    onTorrentListUpdated: (callback) => {
        const handler = (event, data) => callback(data);
        ipcRenderer.on('torrent-list-updated', handler);
        return () => ipcRenderer.removeListener('torrent-list-updated', handler);
    },
    onTorrentSessionStatsUpdated: (callback) => {
        const handler = (event, data) => callback(data);
        ipcRenderer.on('torrent-session-stats-updated', handler);
        return () => ipcRenderer.removeListener('torrent-session-stats-updated', handler);
    },
    onTorrentIncoming: (callback) => {
        const handler = (event, data) => callback(data);
        ipcRenderer.on('torrent-incoming', handler);
        return () => ipcRenderer.removeListener('torrent-incoming', handler);
    },
    onTorrentIncomingPrompt: (callback) => {
        const handler = (event, data) => callback(data);
        ipcRenderer.on('torrent-incoming-prompt', handler);
        return () => ipcRenderer.removeListener('torrent-incoming-prompt', handler);
    },
    onTorrentCompleted: (callback) => {
        const handler = (event, data) => callback(data);
        ipcRenderer.on('torrent-completed', handler);
        return () => ipcRenderer.removeListener('torrent-completed', handler);
    },
    onTorrentTorBlocked: (callback) => {
        const handler = (event, data) => callback(data);
        ipcRenderer.on('torrent-tor-blocked', handler);
        return () => ipcRenderer.removeListener('torrent-tor-blocked', handler);
    },

    // Navigation Shortcuts / Mouse 4 and 5
    onGlobalNavigateBack: (callback) => {
        const handler = () => callback();
        ipcRenderer.on('global-navigate-back', handler);
        return () => ipcRenderer.removeListener('global-navigate-back', handler);
    },
    onGlobalNavigateForward: (callback) => {
        const handler = () => callback();
        ipcRenderer.on('global-navigate-forward', handler);
        return () => ipcRenderer.removeListener('global-navigate-forward', handler);
    },

    // Cookies & Site Settings
    getCookies: (filter) => ipcRenderer.invoke('get-cookies', filter),
    removeCookie: (url, name) => ipcRenderer.invoke('remove-cookie', url, name),
    clearSiteCookies: (domain) => ipcRenderer.invoke('clear-site-cookies', domain),
    clearAllData: (options) => ipcRenderer.invoke('clear-all-data', options),
    clearGhostSession: () => ipcRenderer.invoke('clear-ghost-session'),
    clearTorSession: () => ipcRenderer.invoke('clear-tor-session'),
    // Site Permissions (Live Popups & Per-Origin Storage)
    getSitePermissions: (originOrDomain, options) => ipcRenderer.invoke('get-site-permissions', originOrDomain, options),
    setSitePermission: (originOrDomain, permission, value, options) => ipcRenderer.invoke('set-site-permission', originOrDomain, permission, value, options),
    getAllSitePermissions: () => ipcRenderer.invoke('get-all-site-permissions'),
    resetSitePermissions: (originOrDomain, options) => ipcRenderer.invoke('reset-site-permissions', originOrDomain, options),
    onPermissionRequest: (callback) => {
        const handler = (event, data) => callback(data);
        ipcRenderer.on('qbrowse-permission-request', handler);
        return () => ipcRenderer.removeListener('qbrowse-permission-request', handler);
    },
    onPermissionDismiss: (callback) => {
        const handler = (event, data) => callback(data);
        ipcRenderer.on('qbrowse-permission-dismiss', handler);
        return () => ipcRenderer.removeListener('qbrowse-permission-dismiss', handler);
    },
    respondPermissionRequest: (requestId, decision) => {
        ipcRenderer.send('qbrowse-permission-response', { requestId, decision });
    },
    onSitePermissionsChanged: (callback) => {
        const handler = (event, data) => callback(data);
        ipcRenderer.on('qbrowse-site-permissions-changed', handler);
        return () => ipcRenderer.removeListener('qbrowse-site-permissions-changed', handler);
    },
    onDeviceChooserOpen: (callback) => {
        const handler = (event, data) => callback(data);
        ipcRenderer.on('qbrowse-device-chooser-open', handler);
        return () => ipcRenderer.removeListener('qbrowse-device-chooser-open', handler);
    },
    onDeviceChooserUpdate: (callback) => {
        const handler = (event, data) => callback(data);
        ipcRenderer.on('qbrowse-device-chooser-update', handler);
        return () => ipcRenderer.removeListener('qbrowse-device-chooser-update', handler);
    },
    onDeviceChooserClose: (callback) => {
        const handler = (event, data) => callback(data);
        ipcRenderer.on('qbrowse-device-chooser-close', handler);
        return () => ipcRenderer.removeListener('qbrowse-device-chooser-close', handler);
    },
    respondDeviceChooser: (requestId, selectedId, remember = false) => {
        ipcRenderer.send('qbrowse-device-chooser-response', { requestId, selectedId, remember });
    },
    onBluetoothPairingRequest: (callback) => {
        const handler = (event, data) => callback(data);
        ipcRenderer.on('qbrowse-bluetooth-pairing-request', handler);
        return () => ipcRenderer.removeListener('qbrowse-bluetooth-pairing-request', handler);
    },
    respondBluetoothPairing: (requestId, confirmed, pin = '') => {
        ipcRenderer.send('qbrowse-bluetooth-pairing-response', { requestId, confirmed, pin });
    },
    getSiteDevices: (originOrDomain, options) => ipcRenderer.invoke('get-site-devices', originOrDomain, options),
    revokeSiteDevice: (originOrDomain, deviceType, deviceKey, options) => ipcRenderer.invoke('revoke-site-device', originOrDomain, deviceType, deviceKey, options),
    qsyncWipeAllLocalData: () => ipcRenderer.invoke('qsync-wipe-all-local-data'),
    selectFolder: () => ipcRenderer.invoke('select-folder'),
    setDoh: (config) => ipcRenderer.invoke('set-doh', config),
    testDns: (endpoint) => ipcRenderer.invoke('test-dns', endpoint),
    setWebRTC: (enabled) => ipcRenderer.invoke('set-webrtc', enabled),
    getSettings: () => ipcRenderer.invoke('get-settings'),
    saveSetting: (key, value) => ipcRenderer.invoke('save-setting', { key, value }),
    saveSettingsBatch: (batch) => ipcRenderer.invoke('save-setting', { batch }),
    syncSmartDarkState: (state) => ipcRenderer.send('sync-smart-dark-state', state),
    syncTextHighlightState: (state) => ipcRenderer.send('sync-text-highlight-state', state),
    getAppMetrics: () => ipcRenderer.invoke('get-app-metrics'),
    killProcess: (pid) => ipcRenderer.invoke('kill-process', pid),
    openNewWindow: (options) => ipcRenderer.invoke('open-new-window', options),
    closeCurrentWindow: () => ipcRenderer.invoke('close-current-window'),
    getWindowId: () => ipcRenderer.invoke('get-window-id'),
    tabTransferred: (data) => ipcRenderer.invoke('tab-transferred', data),
    onTabRemovedFromWindow: (callback) => {
        const handler = (event, data) => callback(data);
        ipcRenderer.on('tab-removed-from-window', handler);
        return () => ipcRenderer.removeListener('tab-removed-from-window', handler);
    },
    openNewWindowWithTab: (data) => ipcRenderer.invoke('open-new-window-with-tab', data),

    // Tor Engine & HUD
    torGetStatus: () => ipcRenderer.invoke('tor-get-status'),
    torStart: () => ipcRenderer.invoke('tor-start'),
    torStop: () => ipcRenderer.invoke('tor-stop'),
    torNewCircuit: () => ipcRenderer.invoke('tor-new-circuit'),
    torCheckIp: () => ipcRenderer.invoke('tor-check-ip'),
    torGetCircuit: () => ipcRenderer.invoke('tor-get-circuit'),
    torDownloadBinary: () => ipcRenderer.invoke('tor-download-binary'),
    torSetSecurityLevel: (level) => ipcRenderer.invoke('tor-set-security', level),
    onTorStatus: (callback) => {
        const handler = (event, data) => callback(data);
        ipcRenderer.on('tor-status-changed', handler);
        return () => ipcRenderer.removeListener('tor-status-changed', handler);
    },
    onTorBootstrap: (callback) => {
        const handler = (event, data) => callback(data);
        ipcRenderer.on('tor-bootstrap-progress', handler);
        return () => ipcRenderer.removeListener('tor-bootstrap-progress', handler);
    },
    onTorDownloadProgress: (callback) => {
        const handler = (event, data) => callback(data);
        ipcRenderer.on('tor-download-progress', handler);
        return () => ipcRenderer.removeListener('tor-download-progress', handler);
    },

    // Default Browser & External URLs
    checkDefaultBrowser: (options) => ipcRenderer.invoke('system-check-default-browser', options),
    setDefaultBrowser: () => ipcRenderer.invoke('system-set-default-browser'),
    checkDefaultPdfViewer: (options) => ipcRenderer.invoke('system-check-default-pdf', options),
    setDefaultPdfViewer: () => ipcRenderer.invoke('system-set-default-pdf'),
    openDefaultAppsSettings: () => ipcRenderer.invoke('system-open-default-apps-settings'),
    inspectSiteSecurity: (url) => ipcRenderer.invoke('site-security-inspect', url),
    getInitialLaunchUrl: () => ipcRenderer.invoke('get-initial-launch-url'),
    onOpenUrl: (callback) => {
        const handler = (event, data) => callback(data);
        ipcRenderer.on('open-new-tab-url', handler);
        return () => ipcRenderer.removeListener('open-new-tab-url', handler);
    },

    // Windows / OS Accessibility & Motion Sync
    getSystemReducedMotion: () => ipcRenderer.invoke('system-get-reduced-motion'),
    onSystemReducedMotionChanged: (callback) => {
        const handler = (event, data) => callback(data);
        ipcRenderer.on('system-reduced-motion-changed', handler);
        return () => ipcRenderer.removeListener('system-reduced-motion-changed', handler);
    },

    // Experimental Flags & Relaunch
    getFlags: () => ipcRenderer.invoke('flags-get'),
    setFlag: (id, val) => ipcRenderer.invoke('flags-set', { id, val }),
    resetFlags: () => ipcRenderer.invoke('flags-reset'),
    relaunchApp: () => ipcRenderer.invoke('app-relaunch'),

    // PDF Export
    savePdfFile: (opts) => ipcRenderer.invoke('save-pdf-file', opts),

    // Screenshot & Snipping
    captureAndSave: (opts) => ipcRenderer.invoke('capture-and-save', opts),
    captureSliceDataUrl: (opts) => ipcRenderer.invoke('capture-slice-dataurl', opts),
    saveScreenshotDataUrl: (opts) => ipcRenderer.invoke('save-screenshot-dataurl', opts),
    copyImageToClipboard: (filePath) => ipcRenderer.invoke('copy-image-to-clipboard', filePath),
    copyWebviewImage: (opts) => ipcRenderer.invoke('copy-webview-image', opts),
    writeClipboardImageDataUrl: (dataUrl) => ipcRenderer.invoke('write-clipboard-image-dataurl', dataUrl),
    allowInsecureHost: (hostname) => ipcRenderer.invoke('allow-insecure-host', hostname),

    // Performance & Hardware Profiling
    getHardwareProfile: () => ipcRenderer.invoke('system-get-hardware-profile'),
    getPerformanceSettings: () => ipcRenderer.invoke('system-get-performance-settings'),
    setPerformanceSettings: (settings) => ipcRenderer.invoke('system-set-performance-settings', settings),
    onPerformanceProfileChanged: (callback) => {
        const handler = (event, data) => callback(data);
        ipcRenderer.on('performance-profile-changed', handler);
        return () => ipcRenderer.removeListener('performance-profile-changed', handler);
    },
    onMemoryPressure: (callback) => {
        const handler = (event, data) => callback(data);
        ipcRenderer.on('qbrowse-memory-pressure', handler);
        return () => ipcRenderer.removeListener('qbrowse-memory-pressure', handler);
    },
    onDisplayMetricsChanged: (callback) => {
        const handler = (event, data) => callback(data);
        ipcRenderer.on('display-metrics-changed', handler);
        return () => ipcRenderer.removeListener('display-metrics-changed', handler);
    },

    // Custom Wallpaper & Background
    importWallpaperFile: () => ipcRenderer.invoke('wallpaper-import-file'),
    importWallpaperUrl: (url) => ipcRenderer.invoke('wallpaper-import-url', url),
    getActiveWallpaper: () => ipcRenderer.invoke('wallpaper-get-active'),
    resetWallpaper: () => ipcRenderer.invoke('wallpaper-reset'),
    getGifDuration: (url) => ipcRenderer.invoke('wallpaper-get-gif-duration', url),
    getGifData: (url) => ipcRenderer.invoke('wallpaper-get-gif-data', url),

    // Runtime Firebase Configuration (for production packaged installations like .deb / .exe)
    getFirebaseConfig: () => ipcRenderer.invoke('get-firebase-config'),
    getFirebaseConfigSync: () => ipcRenderer.sendSync('get-firebase-config-sync'),
    saveFirebaseConfig: (config) => ipcRenderer.invoke('save-firebase-config', config),

    // Local Files & Directory Browsing (file:// support)
    getPathForFile: (file) => {
        try {
            return webUtils?.getPathForFile ? webUtils.getPathForFile(file) : (file?.path || '');
        } catch {
            return file?.path || '';
        }
    },
    openFileDialog: (opts) => ipcRenderer.invoke('open-file-dialog', opts),
    listLocalDirectory: (path) => ipcRenderer.invoke('list-local-directory', path),
    autocompleteLocalPath: (query) => ipcRenderer.invoke('autocomplete-local-path', query),
    readLocalFileData: (path) => ipcRenderer.invoke('read-local-file-data', path),
    showInFolder: (path) => ipcRenderer.invoke('show-in-folder', path),
    openPath: (path) => ipcRenderer.invoke('open-path', path),

    // Browser Data & Bookmarks Migration
    detectBrowsersForImport: () => ipcRenderer.invoke('import-detect-browsers'),
    importBrowserBookmarks: (browserId) => ipcRenderer.invoke('import-browser-bookmarks', browserId),
    pickAndParseHtmlBookmarks: () => ipcRenderer.invoke('import-pick-html-bookmarks'),

    // Auto-Updater
    getUpdaterState: () => ipcRenderer.invoke('updater-get-state'),
    checkForUpdates: () => ipcRenderer.invoke('updater-check'),
    downloadUpdate: () => ipcRenderer.invoke('updater-download'),
    quitAndInstallUpdate: () => ipcRenderer.invoke('updater-quit-and-install'),
    onUpdaterEvent: (callback) => {
        const handler = (event, data) => callback(data);
        ipcRenderer.on('updater-event', handler);
        return () => ipcRenderer.removeListener('updater-event', handler);
    },

    // GitHub Work Mode Integration
    githubGetData: (profileId, force = false) => ipcRenderer.invoke('github-get-data', { profileId, force }),
    githubUpdateConfig: (config, profileId) => ipcRenderer.invoke('github-update-config', { config, profileId }),
    githubTestSync: (config, profileId) => ipcRenderer.invoke('github-test-sync', { config, profileId }),
    githubStop: () => ipcRenderer.invoke('github-stop'),
    onGitHubDataUpdated: (callback) => {
        const handler = (event, data) => callback(data);
        ipcRenderer.on('github-data-updated', handler);
        return () => ipcRenderer.removeListener('github-data-updated', handler);
    },

    // Rust In-Process Core Fast Paths & Streaming Thumbnails
    saveTabThumbnail: (tabId, dataUrl) => ipcRenderer.invoke('save-tab-thumbnail', { tabId, dataUrl }),
    rustExtractPdfText: (filePath, maxPages) => ipcRenderer.invoke('rust-extract-pdf-text', { filePath, maxPages }),
    rustEncryptSync: (jsonStr, passphrase) => ipcRenderer.invoke('rust-encrypt-sync', { jsonStr, passphrase }),
    rustDecryptSync: (envelope, passphrase) => ipcRenderer.invoke('rust-decrypt-sync', { envelope, passphrase }),
    rustSearchHistory: (query, cleanQuery, historySource) => ipcRenderer.sendSync('rust-search-history', { query, cleanQuery, historySource }),
    rustSearchHistoryAsync: (query, cleanQuery) => ipcRenderer.invoke('rust-search-history-async', { query, cleanQuery }),
    rustMergeHistory: (localHistory, remoteHistory) => ipcRenderer.sendSync('rust-merge-history', { localHistory, remoteHistory }),
    rustParseGifInfo: (buffer) => ipcRenderer.sendSync('rust-parse-gif-info', buffer),
    rustExtractArticle: (html, url) => ipcRenderer.sendSync('rust-extract-article', { html, url }),
    rustParseVault: (text, filename) => ipcRenderer.sendSync('rust-parse-vault', { text, filename }),

    // Extensions Engine
    extList: (profileId) => ipcRenderer.invoke('ext-list', { profileId }),
    extPreviewCws: (extId, profileId) => ipcRenderer.invoke('ext-preview-cws', { extId, profileId }),
    extConfirmInstallCws: (extId, stagedPath, profileId) => ipcRenderer.invoke('ext-confirm-install-cws', { extId, stagedPath, profileId }),
    extInstallCwsDirect: (extId, opts, profileId) => ipcRenderer.invoke('ext-install-cws-direct', { extId, opts, profileId }),
    extPickUnpackedFolder: () => ipcRenderer.invoke('ext-pick-unpacked-folder'),
    extInstallUnpacked: (dirPath, profileId) => ipcRenderer.invoke('ext-install-unpacked', { dirPath, profileId }),
    extSetEnabled: (extId, enabled, profileId) => ipcRenderer.invoke('ext-set-enabled', { extId, enabled, profileId }),
    extSetPinned: (extId, pinned, profileId) => ipcRenderer.invoke('ext-set-pinned', { extId, pinned, profileId }),
    extReload: (extId, profileId) => ipcRenderer.invoke('ext-reload', { extId, profileId }),
    extRemove: (extId, profileId) => ipcRenderer.invoke('ext-remove', { extId, profileId }),
    extTriggerActionClick: (extId, tabInfo, profileId) => ipcRenderer.invoke('ext-trigger-action-click', { extId, tabInfo, profileId }),
    extTriggerContextMenu: (extId, menuItemId, info, profileId) => ipcRenderer.invoke('ext-trigger-context-menu', { extId, menuItemId, info, profileId }),
    extOpenOptions: (extId, profileId) => ipcRenderer.invoke('ext-open-options', { extId, profileId }),
    extSyncTabs: (windowId, tabs) => ipcRenderer.invoke('ext-sync-tabs', { windowId, tabs }),
    onExtListChanged: (callback) => {
        const handler = (event, data) => callback(data);
        ipcRenderer.on('ext-list-changed', handler);
        return () => ipcRenderer.removeListener('ext-list-changed', handler);
    },
    onExtActionStateChanged: (callback) => {
        const handler = (event, data) => callback(data);
        ipcRenderer.on('ext-action-state-changed', handler);
        return () => ipcRenderer.removeListener('ext-action-state-changed', handler);
    },
    onExtContextMenusChanged: (callback) => {
        const handler = (event, data) => callback(data);
        ipcRenderer.on('ext-context-menus-changed', handler);
        return () => ipcRenderer.removeListener('ext-context-menus-changed', handler);
    },
    onExtTabCommand: (callback) => {
        const handler = (event, data) => callback(data);
        ipcRenderer.on('ext-tab-command', handler);
        return () => ipcRenderer.removeListener('ext-tab-command', handler);
    },
    extPopoutReady: (winId, webContentsId) => ipcRenderer.invoke('ext-popout-ready', { winId, webContentsId }),
    extPopoutClosed: (winId) => ipcRenderer.invoke('ext-popout-closed', { winId }),
    onExtPopoutOpen: (callback) => {
        const handler = (event, data) => callback(data);
        ipcRenderer.on('ext-popout-open', handler);
        return () => ipcRenderer.removeListener('ext-popout-open', handler);
    },
    onExtPopoutClose: (callback) => {
        const handler = (event, data) => callback(data);
        ipcRenderer.on('ext-popout-close', handler);
        return () => ipcRenderer.removeListener('ext-popout-close', handler);
    },
    onExtPopoutUpdate: (callback) => {
        const handler = (event, data) => callback(data);
        ipcRenderer.on('ext-popout-update', handler);
        return () => ipcRenderer.removeListener('ext-popout-update', handler);
    },
    onExtWebviewEscape: (callback) => {
        const handler = (event, data) => callback(data);
        ipcRenderer.on('ext-webview-escape', handler);
        return () => ipcRenderer.removeListener('ext-webview-escape', handler);
    },
    extGetDevMode: () => ipcRenderer.invoke('ext-get-dev-mode'),
    extSetDevMode: (enabled) => ipcRenderer.invoke('ext-set-dev-mode', { enabled }),
    extSetAllowUserScripts: (extId, allow, profileId) => ipcRenderer.invoke('ext-set-allow-userscripts', { extId, allow, profileId }),
    extInspectSw: (extId, profileId) => ipcRenderer.invoke('ext-inspect-sw', { extId, profileId }),
    onExtDevModeChanged: (callback) => {
        const handler = (event, data) => callback(data);
        ipcRenderer.on('ext-dev-mode-changed', handler);
        return () => ipcRenderer.removeListener('ext-dev-mode-changed', handler);
    },

    // Built-in Userscripts Engine
    userscriptsList: () => ipcRenderer.invoke('userscripts-list'),
    userscriptsGetForUrl: (url) => ipcRenderer.invoke('userscripts-get-for-url', url),
    userscriptsGetConfig: () => ipcRenderer.invoke('userscripts-get-config'),
    userscriptsSetConfig: (patch) => ipcRenderer.invoke('userscripts-set-config', patch),
    userscriptsFetchUrl: (url) => ipcRenderer.invoke('userscripts-fetch-url', url),
    userscriptsSave: (payload) => ipcRenderer.invoke('userscripts-save', payload),
    userscriptsUpdateScript: (id) => ipcRenderer.invoke('userscripts-update-script', id),
    userscriptsUpdateSettings: (payload) => ipcRenderer.invoke('userscripts-update-settings', payload),
    userscriptsGetStorage: (id) => ipcRenderer.invoke('userscripts-get-storage', id),
    userscriptsClearStorage: (id) => ipcRenderer.invoke('userscripts-clear-storage', id),
    userscriptsToggle: (id, enabled) => ipcRenderer.invoke('userscripts-toggle', { id, enabled }),
    userscriptsDelete: (id) => ipcRenderer.invoke('userscripts-delete', id),
    userscriptsImportFile: () => ipcRenderer.invoke('userscripts-import-file'),
    userscriptsExportFile: (id) => ipcRenderer.invoke('userscripts-export-file', id),
    userscriptsDownloadRaw: (url) => ipcRenderer.invoke('userscripts-download-raw', url),
    userscriptsOpenInTab: (url) => ipcRenderer.invoke('userscripts-open-in-tab', url),
    onUserscriptsChanged: (callback) => {
        const handler = (event, data) => callback(data);
        ipcRenderer.on('userscripts-changed', handler);
        return () => ipcRenderer.removeListener('userscripts-changed', handler);
    },
    onUserscriptsConfigChanged: (callback) => {
        const handler = (event, data) => callback(data);
        ipcRenderer.on('userscripts-config-changed', handler);
        return () => ipcRenderer.removeListener('userscripts-config-changed', handler);
    },
    onUserscriptInstallPrompt: (callback) => {
        const handler = (event, data) => callback(data);
        ipcRenderer.on('userscript-install-prompt', handler);
        return () => ipcRenderer.removeListener('userscript-install-prompt', handler);
    },

    // Desktop PWA Engine
    pwaList: () => ipcRenderer.invoke('pwa-list'),
    pwaInstall: (payload) => ipcRenderer.invoke('pwa-install', payload),
    pwaUpdate: (pwaId, patch) => ipcRenderer.invoke('pwa-update', { pwaId, patch }),
    pwaClearData: (pwaId) => ipcRenderer.invoke('pwa-clear-data', pwaId),
    pwaUninstall: (pwaId) => ipcRenderer.invoke('pwa-uninstall', pwaId),
    pwaLaunch: (pwaId) => ipcRenderer.invoke('pwa-launch', pwaId),

    // Local Storage Hygiene & Auto-Cleanup
    getStorageHygieneStats: () => ipcRenderer.invoke('storage-hygiene-stats'),
    runStorageHygieneCleanup: () => ipcRenderer.invoke('storage-hygiene-clean'),

    // Opt-in Performance Diagnostics Profiler
    perfDebugGetStatus: () => ipcRenderer.invoke('perf-debug-get-status'),
    perfDebugPushBatch: (batch) => ipcRenderer.invoke('perf-debug-push-renderer-batch', batch),
    perfDebugMarkLag: (payload) => ipcRenderer.invoke('perf-debug-mark-lag', payload),
    perfDebugExportReport: (opts) => ipcRenderer.invoke('perf-debug-export-report', opts),
    perfDebugOpenLogsDir: () => ipcRenderer.invoke('perf-debug-open-logs-dir'),
    onPwaListChanged: (callback) => {
        const handler = (event, data) => callback(data);
        ipcRenderer.on('pwa-list-changed', handler);
        return () => ipcRenderer.removeListener('pwa-list-changed', handler);
    }
});

