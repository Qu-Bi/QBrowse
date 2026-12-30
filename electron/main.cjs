const { app, BrowserWindow, ipcMain, session, crashReporter, shell, clipboard, dialog, webContents, nativeImage, powerMonitor, components, protocol, net, nativeTheme, screen, Menu, MenuItem, safeStorage, desktopCapturer, systemPreferences } = require('electron');
const path = require('path');
const crypto = require('crypto');
const fs = require('fs/promises');
const fsSync = require('fs');
const os = require('os');
const http = require('http');
const tls = require('tls');
const { pathToFileURL, fileURLToPath } = require('url');
const performanceEngine = require('./performanceEngine.cjs');
const rustBridge = require('./rustBridge.cjs');
const { createPerfDebugProfiler, isPerfDebugEnabled } = require('./main/perfDebugProfiler.cjs');
const isPerfDebugMode = isPerfDebugEnabled();
const perfProfiler = createPerfDebugProfiler({
    app,
    screen,
    powerMonitor,
    shell,
    performanceEngine,
    rustBridge,
    getSettingsSnapshot: () => {
        try {
            return {
                theme: settingsStore?.theme || 'system',
                performanceMode: performanceEngine?.getSettings?.()?.mode || 'auto',
                strictOfflineMode: Boolean(settingsStore?.strictOfflineMode),
            };
        } catch (_) {
            return null;
        }
    }
});
perfProfiler.installIpcProfiler(ipcMain);
const githubEngine = require('./githubEngine.cjs');
const { PermissionManager } = require('./permissionEngine.cjs');
const extensionEngine = require('./extensionEngine.cjs');
const extensionDnrEngine = require('./extensionDnrEngine.cjs');
const userscriptEngine = require('./userscriptEngine.cjs');
const {
    DEFAULT_DARK_EXCLUSIONS,
    normalizeWhitelist,
    isUrlExcludedFromDarkMode
} = require('./darkModeWhitelist.cjs');
const {
    normalizeSemver,
    compareSemver,
    normalizeLinuxArch,
    getLinuxMetadataFileName,
    sanitizeUpdateFileName,
    detectLinuxInstallType,
    selectLinuxReleaseAsset,
    selectWindowsReleaseAsset,
    buildLinuxInstallCommand,
    replaceAppImageAtomically,
    resolveLinuxDesktopEntryState
} = require('./linuxUpdateHelper.cjs');

const APP_EDITION = 'rust';

function resolveWebviewPreloadPath() {
    const minPreloadPath = path.join(__dirname, 'webview_preload.min.cjs');
    if (fsSync.existsSync(minPreloadPath)) {
        return minPreloadPath;
    }
    return path.join(__dirname, 'webview_preload.cjs');
}

function syncPhysicalCtrlToWindowWebviews(targetWin, isPressed) {
    if (!targetWin || targetWin.isDestroyed()) return;
    const pressed = Boolean(isPressed);
    try {
        if (targetWin.webContents && !targetWin.webContents.isDestroyed()) {
            targetWin.webContents.send('qbrowse-physical-ctrl', pressed);
        }
        const hostId = targetWin.webContents.id;
        for (const wc of webContents.getAllWebContents()) {
            if (!wc.isDestroyed() && wc.getType() === 'webview' && wc.hostWebContents && wc.hostWebContents.id === hostId) {
                wc.send('qbrowse-physical-ctrl', pressed);
                const frames = wc.mainFrame && Array.isArray(wc.mainFrame.framesInSubtree)
                    ? wc.mainFrame.framesInSubtree
                    : [];
                for (const frame of frames) {
                    if (frame && frame !== wc.mainFrame) {
                        try { frame.send('qbrowse-physical-ctrl', pressed); } catch (_) {}
                    }
                }
            }
        }
    } catch (_) {}
}

function stopSwitcherCtrlReleaseWatchdog(targetWin) {
    if (!targetWin) return;
    if (targetWin.__qbrowseSwitcherWatchdogTimer) {
        clearInterval(targetWin.__qbrowseSwitcherWatchdogTimer);
        targetWin.__qbrowseSwitcherWatchdogTimer = null;
    }
}

function emitCtrlReleasedForWindow(targetWin, { key = 'Control', code = 'ControlLeft' } = {}) {
    if (!targetWin || targetWin.isDestroyed()) return;
    targetWin.__qbrowsePhysicalCtrlDown = false;
    stopSwitcherCtrlReleaseWatchdog(targetWin);
    syncPhysicalCtrlToWindowWebviews(targetWin, false);
    try {
        if (targetWin.webContents && !targetWin.webContents.isDestroyed()) {
            targetWin.webContents.send('global-keyup', {
                key,
                code,
                control: false,
                meta: false
            });
        }
    } catch (_) {}
}

function startSwitcherCtrlReleaseWatchdog(targetWin) {
    if (process.platform !== 'win32' || !targetWin || targetWin.isDestroyed()) return;
    let checkFn = null;
    try {
        if (typeof rustBridge?.sysIsCtrlOrMetaPressed === 'function') {
            checkFn = rustBridge.sysIsCtrlOrMetaPressed;
        }
    } catch (_) {}
    if (!checkFn) return;

    stopSwitcherCtrlReleaseWatchdog(targetWin);
    const startedAt = Date.now();
    targetWin.__qbrowseSwitcherWatchdogTimer = setInterval(() => {
        if (!targetWin || targetWin.isDestroyed() || Date.now() - startedAt > 20000) {
            stopSwitcherCtrlReleaseWatchdog(targetWin);
            return;
        }
        let stillDown = true;
        try {
            stillDown = Boolean(checkFn());
        } catch (_) {
            stopSwitcherCtrlReleaseWatchdog(targetWin);
            return;
        }
        if (!stillDown) {
            emitCtrlReleasedForWindow(targetWin);
        }
    }, 30);
}

function attachWindowsCtrlReleaseHook(targetWin) {
    if (
        process.platform !== 'win32' ||
        !targetWin ||
        targetWin.isDestroyed() ||
        typeof targetWin.hookWindowMessage !== 'function' ||
        targetWin.__qbrowseWinCtrlHookAttached
    ) {
        return;
    }
    targetWin.__qbrowseWinCtrlHookAttached = true;
    const handleWinKeyUp = (wParam) => {
        try {
            if (!wParam || wParam.length < 4 || targetWin.isDestroyed()) return;
            const vk = wParam.readUInt32LE(0) & 0xFFFF;
            if (vk === 0x11 || vk === 0xA2 || vk === 0xA3 || vk === 0x5B || vk === 0x5C) {
                const key = (vk === 0x5B || vk === 0x5C) ? 'Meta' : 'Control';
                const code = vk === 0xA3
                    ? 'ControlRight'
                    : vk === 0x5B
                        ? 'MetaLeft'
                        : vk === 0x5C
                            ? 'MetaRight'
                            : 'ControlLeft';
                emitCtrlReleasedForWindow(targetWin, { key, code });
            }
        } catch (_) {}
    };
    try {
        targetWin.hookWindowMessage(0x0101, handleWinKeyUp); // WM_KEYUP
        targetWin.hookWindowMessage(0x0105, handleWinKeyUp); // WM_SYSKEYUP
    } catch (_) {}
}

const DEBUG_LOGS = process.env.QBROWSE_DEBUG_LOGS === '1';
const debugLog = (...args) => { if (DEBUG_LOGS) console.log(...args); };

let autoUpdater = null;
try {
    autoUpdater = require('electron-updater').autoUpdater;
} catch (e) {
    console.warn('[AutoUpdater] Module load warning:', e.message);
}

function resolveAppIconPath() {
    const candidates = [
        path.join(__dirname, '../icon.png'),
        path.join(__dirname, '../dist/icon.png'),
        path.join(__dirname, '../public/icon.png'),
        path.join(process.resourcesPath || '', 'icon.png')
    ];
    for (const candidate of candidates) {
        try {
            if (candidate && fsSync.existsSync(candidate)) return candidate;
        } catch (_) {}
    }
    return path.join(__dirname, '../icon.png');
}

// Set application identity for Windows Task Manager, Taskbar, and OS shell
app.name = 'QBrowse';
app.setName('QBrowse');
if (process.platform === 'win32') {
    app.setAppUserModelId('com.qbrowse.app');
}
process.title = 'QBrowse';

let currentAppTheme = 'system';
try {
    const initialSettingsPath = path.join(app.getPath('userData'), 'settings.json');
    if (fsSync.existsSync(initialSettingsPath)) {
        const initialStore = JSON.parse(fsSync.readFileSync(initialSettingsPath, 'utf8'));
        if (initialStore?.theme === 'light' || initialStore?.theme === 'dark' || initialStore?.theme === 'system') {
            currentAppTheme = initialStore.theme;
        }
    }
} catch (_) {}

let _cachedOsDarkMode = null;
let _lastOsDarkModeCheck = 0;
let _osDarkModeProbeInFlight = false;

function refreshWindowsDarkModeAsync() {
    if (process.platform !== 'win32' || _osDarkModeProbeInFlight) return;
    _osDarkModeProbeInFlight = true;
    try {
        const { execFile } = require('child_process');
        execFile(
            'reg.exe',
            ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize', '/v', 'AppsUseLightTheme'],
            { encoding: 'utf8', timeout: 1000, windowsHide: true },
            (err, stdout) => {
                _osDarkModeProbeInFlight = false;
                _lastOsDarkModeCheck = Date.now();
                if (!err && typeof stdout === 'string') {
                    const match = stdout.match(/AppsUseLightTheme\s+REG_DWORD\s+0x([0-9a-fA-F]+)/i);
                    if (match) {
                        _cachedOsDarkMode = parseInt(match[1], 16) === 0;
                    }
                }
            }
        );
    } catch (_) {
        _osDarkModeProbeInFlight = false;
    }
}

try {
    nativeTheme.on('updated', () => {
        if (process.platform === 'win32') {
            refreshWindowsDarkModeAsync();
        }
    });
} catch (_) {}

function isOsDarkModeEnabled() {
    if (process.platform === 'win32') {
        const now = Date.now();
        if (_cachedOsDarkMode !== null) {
            if (now - _lastOsDarkModeCheck > 30000) {
                refreshWindowsDarkModeAsync();
            }
            return _cachedOsDarkMode;
        }
        refreshWindowsDarkModeAsync();
    }
    try {
        return Boolean(nativeTheme.shouldUseDarkColors);
    } catch (_) {
        return false;
    }
}

function getEffectiveColorScheme() {
    if (currentAppTheme === 'dark') return 'dark';
    // Always prompt websites to be dark when Windows/OS dark mode is enabled
    if (isOsDarkModeEnabled()) return 'dark';
    if (currentAppTheme === 'light') return 'light';
    return nativeTheme.shouldUseDarkColors ? 'dark' : 'light';
}

function syncNativeThemeSource() {
    try {
        // When Windows/OS dark mode is enabled while QBrowse is in Light mode, keep themeSource = 'system'
        // so Chromium prompts websites with prefers-color-scheme: dark AND still fires nativeTheme 'updated'.
        nativeTheme.themeSource = currentAppTheme === 'dark'
            ? 'dark'
            : (isOsDarkModeEnabled() ? 'system' : (currentAppTheme === 'light' ? 'light' : 'system'));
    } catch (_) {}
}

syncNativeThemeSource();

// In-Tab JavaScript Dialog state collections
const activeWebviewDialogs = new Map();
const pendingPromptResponses = new Map();
let localDialogPort = 0;
const localDialogAuthToken = crypto.randomBytes(32).toString('hex');
let latestActiveWebviewUrl = '';

// Active OAuth popup windows registry & settings synchronization
const activeOAuthWindows = new Set();
let liveSmartDarkState = {
    isForceDark: null,
    darkExclusions: [...DEFAULT_DARK_EXCLUSIONS],
    darkExcludeMedia: true
};
let liveTextHighlightState = {
    style: 'tinted',
    color: 'accent',
    accentColor: '#d4bc94',
    applyToWeb: true
};
let livePasskeyState = {
    passkeyProviderMode: null,
    passkeyHardwareFallback: null,
    vaultProvider: null
};

const VALID_VAULT_PROVIDER_RE = /^(qvault|ext:[a-zA-Z0-9_-]{1,64})$/;

function normalizeVaultProvider(val) {
    return (typeof val === 'string' && VALID_VAULT_PROVIDER_RE.test(val)) ? val : 'qvault';
}

function resolvePasskeyConfig(sender) {
    const providerMode = (livePasskeyState.passkeyProviderMode === 'hardware' || livePasskeyState.passkeyProviderMode === 'qvault')
        ? livePasskeyState.passkeyProviderMode
        : (settingsStore?.passkeyProviderMode === 'hardware' ? 'hardware' : 'qvault');
    const hardwareFallback = typeof livePasskeyState.passkeyHardwareFallback === 'boolean'
        ? livePasskeyState.passkeyHardwareFallback
        : (settingsStore?.passkeyHardwareFallback !== false);
    let isEphemeral = false;
    try {
        if (sender && sender.session && typeof sender.session.isPersistent === 'function') {
            isEphemeral = !sender.session.isPersistent();
        }
    } catch (_) {}
    const vaultProvider = isEphemeral
        ? 'qvault'
        : (livePasskeyState.vaultProvider
            ? normalizeVaultProvider(livePasskeyState.vaultProvider)
            : normalizeVaultProvider(settingsStore?.vaultProvider));
    return {
        passkeyProviderMode: providerMode,
        passkeyHardwareFallback: hardwareFallback,
        vaultProvider,
        isEphemeral
    };
}

// Clean browser User-Agent: Standard desktop Chrome matching Chromium runtime & host OS
const chromePlatformToken =
    process.platform === 'linux'
        ? 'X11; Linux x86_64'
        : process.platform === 'darwin'
            ? 'Macintosh; Intel Mac OS X 10_15_7'
            : 'Windows NT 10.0; Win64; x64';
const CHROME_VERSION = (process.versions && process.versions.chrome) || '134.0.0.0';
const CHROME_USER_AGENT = `Mozilla/5.0 (${chromePlatformToken}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${CHROME_VERSION} Safari/537.36`;
const cleanChromeUA = CHROME_USER_AGENT;
app.userAgentFallback = CHROME_USER_AGENT;

function isGoogleAuthUrl(targetUrl) {
    if (!targetUrl || typeof targetUrl !== 'string') return false;
    try {
        const u = new URL(targetUrl);
        const h = u.hostname.toLowerCase();
        return h === 'mail.google.com' ||
               h === 'gmail.com' ||
               h.endsWith('.google.com') ||
               h === 'google.com' ||
               h.endsWith('.googleusercontent.com') ||
               h === 'googleusercontent.com' ||
               h.endsWith('.gstatic.com') ||
               h === 'gstatic.com' ||
               h.endsWith('.googleapis.com') ||
               h.startsWith('accounts.google.') ||
               h === 'oauth2.googleapis.com' ||
               h.startsWith('accounts.youtube.') ||
               h === 'myaccount.google.com' ||
               h.startsWith('smartlock.google.') ||
               h.startsWith('consent.google.') ||
               h.startsWith('consent.youtube.') ||
               (h.includes('google.') && (u.pathname.startsWith('/signin') || u.pathname.startsWith('/ServiceLogin') || u.pathname.includes('/gsi'))) ||
               (h === 'apis.google.com' && (u.pathname.includes('/auth') || u.pathname.includes('/oauth') || u.pathname.includes('/gsi')));
    } catch (_) {
        const s = targetUrl.toLowerCase();
        return s.includes('mail.google.com') || s.includes('gmail.') || s.includes('googleusercontent.') || s.includes('accounts.google.') || s.includes('smartlock.google.') || s.includes('oauth2.googleapis.com');
    }
}

function isTrueOAuthUrl(targetUrl, frameName) {
    if (!targetUrl || targetUrl === 'about:blank') {
        const fn = (frameName || '').toLowerCase();
        return fn.includes('google') || fn.includes('gsi') || fn.includes('auth') || fn.includes('oauth') || fn.includes('credential');
    }
    try {
        const u = new URL(targetUrl);
        const host = u.hostname.toLowerCase();
        const path = u.pathname.toLowerCase();

        // Never treat webmail or Google productivity apps as OAuth popups
        if (host === 'mail.google.com' || host === 'gmail.com' || host === 'drive.google.com' || host === 'docs.google.com' || host === 'calendar.google.com' || host === 'meet.google.com') {
            return false;
        }

        // Google Identity / Sign-In
        if (host.startsWith('accounts.google.') || host === 'oauth2.googleapis.com' || host === 'smartlock.google.com' || host.startsWith('consent.google.') || (host.includes('google.com') && (path.includes('/oauth') || path.includes('/signin') || path.includes('/gsi')))) {
            return true;
        }

        // Major OAuth providers
        if (host.includes('github.com') && path.includes('/login/oauth')) return true;
        if (host.includes('facebook.com') && (path.includes('/dialog/oauth') || path.includes('/v'))) return true;
        if (host.includes('appleid.apple.com')) return true;
        if ((host.includes('twitter.com') || host.includes('x.com')) && path.includes('/oauth')) return true;
        if (host.includes('discord.com') && (path.includes('/oauth') || path.includes('/api/oauth2'))) return true;
        if (host.includes('slack.com') && path.includes('/oauth')) return true;
        if (host.includes('linkedin.com') && path.includes('/oauth')) return true;
        if (host.includes('firebaseapp.com') && path.includes('/__/auth')) return true;
        if (path.includes('/oauth/authorize') || path.includes('/oauth2/authorize') || path.includes('/auth/callback') || path.includes('/auth/handler')) return true;
    } catch (_) {}
    return false;
}

let settingsStoreLoaded = false;

function getSettingsStore(forceReload = false) {
    if (settingsStoreLoaded && !forceReload) {
        return settingsStore || {};
    }
    try {
        const p = path.join(app.getPath('userData'), 'settings.json');
        if (fsSync.existsSync(p)) {
            settingsStore = JSON.parse(fsSync.readFileSync(p, 'utf8')) || {};
        }
    } catch (_) {}
    settingsStoreLoaded = true;
    return settingsStore || {};
}

function injectOAuthSmartDarkCSS(childWindow) {
    if (!childWindow || childWindow.isDestroyed()) return;
    try {
        childWindow.webContents.insertCSS(`
            @media screen {
                :root, html.qbrowse-smart-dark-active {
                    color-scheme: dark !important;
                    scrollbar-color: #4b5263 #14171d;
                    background-color: #121418 !important;
                    color: #e4e6eb !important;
                }
                html.qbrowse-smart-dark-active body {
                    background-color: #121418;
                    color: #e4e6eb;
                }
            }
            @media print {
                html.qbrowse-smart-dark-active {
                    color-scheme: light !important;
                    background-color: #ffffff !important;
                    color: #000000 !important;
                }
            }
        `, { cssOrigin: 'user' });
    } catch (_) {}
}

function resolveSmartDarkConfig() {
    const store = getSettingsStore();
    const isForceDark = (store && typeof store.isForceDark === 'boolean')
        ? store.isForceDark
        : (liveSmartDarkState.isForceDark !== null ? liveSmartDarkState.isForceDark : false);
    const rawExclusions = Array.isArray(store?.darkExclusions)
        ? store.darkExclusions
        : liveSmartDarkState.darkExclusions;
    const exclusions = normalizeWhitelist(rawExclusions);
    const excludeMedia = (store && typeof store.darkExcludeMedia === 'boolean')
        ? store.darkExcludeMedia
        : (typeof liveSmartDarkState.darkExcludeMedia === 'boolean' ? liveSmartDarkState.darkExcludeMedia : true);
    return { isForceDark, exclusions, excludeMedia };
}

function syncOAuthWindowSmartDark(childWindow) {
    if (!childWindow || childWindow.isDestroyed()) return;
    try {
        const { isForceDark, exclusions, excludeMedia } = resolveSmartDarkConfig();
        let url = '';
        try { url = childWindow.webContents.getURL() || ''; } catch (_) {}
        const isExcluded = isUrlExcludedFromDarkMode(url, exclusions);

        debugLog('[Electron Main] syncOAuthWindowSmartDark -> url:', url, 'isForceDark:', isForceDark, 'isExcluded:', isExcluded);
        childWindow.webContents.send('apply-smart-dark', { isForceDark, isExcluded, excludeMedia });
    } catch (e) {
        console.error('[Electron Main] syncOAuthWindowSmartDark error:', e);
    }
}

function broadcastSmartDarkToAllWebviews() {
    try {
        const { isForceDark, exclusions, excludeMedia } = resolveSmartDarkConfig();
        const fallbackScheme = getEffectiveColorScheme();
        for (const wc of webContents.getAllWebContents()) {
            if (!wc || wc.isDestroyed() || wc.getType() !== 'webview') continue;
            try {
                const url = wc.getURL() || '';
                const isExcluded = isUrlExcludedFromDarkMode(url, exclusions);
                const scheme = (isForceDark && !isExcluded) ? 'dark' : fallbackScheme;
                try {
                    wc.setBackgroundColor(scheme === 'dark' ? '#121212' : '#ffffff');
                } catch (_) {}
                wc.send('apply-smart-dark', { isForceDark, isExcluded, excludeMedia });
            } catch (_) {}
        }
    } catch (_) {}
}

function broadcastSmartDarkToOAuthWindows() {
    for (const win of activeOAuthWindows) {
        if (win && !win.isDestroyed()) {
            syncOAuthWindowSmartDark(win);
        } else {
            activeOAuthWindows.delete(win);
        }
    }
    broadcastSmartDarkToAllWebviews();
}

// Internal dialog bridge server for synchronous window.alert, confirm, and prompt calls
const localDialogServer = http.createServer((req, res) => {
    const reqOrigin = req.headers.origin;
    if (reqOrigin) {
        res.setHeader('Access-Control-Allow-Origin', reqOrigin);
        res.setHeader('Vary', 'Origin');
    }
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', '*');
    res.setHeader('Access-Control-Allow-Private-Network', 'true');

    if (req.method === 'OPTIONS') {
        res.writeHead(200);
        res.end();
        return;
    }

    // Security: Require cryptographic token (via query parameter or header) to block local port scanning & cross-origin abuse
    let parsedPathname = req.url || '';
    let queryToken = '';
    try {
        const reqUrlObj = new URL(req.url || '/', 'http://127.0.0.1');
        parsedPathname = reqUrlObj.pathname;
        queryToken = reqUrlObj.searchParams.get('token') || '';
    } catch (_) {}
    const clientToken = req.headers['x-qbrowse-dialog-token'] || queryToken;
    if (!clientToken || clientToken !== localDialogAuthToken) {
        res.writeHead(403, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Forbidden: Unauthorized dialog request' }));
        return;
    }

    if (req.method === 'POST' && (parsedPathname === '/dialog' || parsedPathname === '/prompt')) {
        const MAX_DIALOG_BODY_BYTES = 64 * 1024;
        let body = '';
        let bodyBytes = 0;
        let aborted = false;
        req.on('data', chunk => {
            if (aborted) return;
            bodyBytes += Buffer.byteLength(chunk);
            if (bodyBytes > MAX_DIALOG_BODY_BYTES) {
                aborted = true;
                res.writeHead(413, { 'Content-Type': 'text/plain' });
                res.end('Payload Too Large');
                req.destroy();
                return;
            }
            body += chunk;
        });
        req.on('end', () => {
            if (aborted) return;
            try {
                const data = JSON.parse(body || '{}');
                const dialogId = 'dlg_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6);
                pendingPromptResponses.set(dialogId, res);

                const resolveDialogTargetWin = () => {
                    const focused = BrowserWindow.getFocusedWindow();
                    if (focused && !focused.isDestroyed() && !activeOAuthWindows.has(focused)) {
                        return focused;
                    }
                    if (mainWindow && !mainWindow.isDestroyed()) return mainWindow;
                    return Array.from(browserWindows).find(w => w && !w.isDestroyed()) || null;
                };

                const targetWin = resolveDialogTargetWin();

                // Safety timeout: never allow a synchronous dialog XHR to block a webview forever
                const safetyTimer = setTimeout(() => {
                    if (pendingPromptResponses.has(dialogId)) {
                        pendingPromptResponses.delete(dialogId);
                        if (!res.writableEnded) {
                            try {
                                res.writeHead(200, { 'Content-Type': 'application/json' });
                                res.end(JSON.stringify({ cancelled: true, value: null }));
                            } catch (_) {}
                        }
                        if (targetWin && !targetWin.isDestroyed()) {
                            try { targetWin.webContents.send('qbrowse-js-dialog-dismiss', { dialogId }); } catch (_) {}
                        }
                    }
                }, 60000);

                res.on('close', () => {
                    clearTimeout(safetyTimer);
                    if (!res.writableEnded && pendingPromptResponses.has(dialogId)) {
                        pendingPromptResponses.delete(dialogId);
                        if (targetWin && !targetWin.isDestroyed()) {
                            try { targetWin.webContents.send('qbrowse-js-dialog-dismiss', { dialogId }); } catch (_) {}
                        }
                    }
                });

                let hostname = '';
                const parseHttpHostname = (rawUrl) => {
                    if (!rawUrl || typeof rawUrl !== 'string' || rawUrl === 'about:blank') return '';
                    try {
                        const parsed = new URL(rawUrl);
                        if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
                            return parsed.hostname || '';
                        }
                    } catch (_) {}
                    return '';
                };
                hostname = parseHttpHostname(req.headers.origin)
                    || parseHttpHostname(latestActiveWebviewUrl)
                    || ((data.hostname && data.hostname !== 'about:blank') ? String(data.hostname) : '');
                if (!hostname) hostname = 'Website';

                const dialogType = data.type || (parsedPathname === '/prompt' ? 'prompt' : 'alert');

                if (targetWin && !targetWin.isDestroyed()) {
                    targetWin.webContents.send('qbrowse-js-dialog-open', {
                        dialogId,
                        dialogType,
                        message: data.message || '',
                        hostname,
                        origin: data.origin || latestActiveWebviewUrl || '',
                        defaultValue: data.defaultValue || ''
                    });
                } else {
                    clearTimeout(safetyTimer);
                    pendingPromptResponses.delete(dialogId);
                    res.writeHead(200, { 'Content-Type': 'application/json' });
                    res.end(JSON.stringify({ cancelled: true, value: null }));
                }
            } catch (e) {
                res.writeHead(400);
                res.end();
            }
        });
    } else {
        res.writeHead(404);
        res.end();
    }
});

localDialogServer.listen(0, '127.0.0.1', () => {
    localDialogPort = localDialogServer.address().port;
    debugLog('[Electron Main] Local dialog server listening on port:', localDialogPort);
});

ipcMain.on('get-dialog-port', (event) => {
    event.returnValue = { port: localDialogPort, token: localDialogAuthToken };
});

ipcMain.on('get-privacy-signals-sync', (event) => {
    event.returnValue = {
        gpc: settingsStore?.gpc !== false,
        dnt: settingsStore?.dnt !== false
    };
});

// Suppress internal native OS message boxes and route alerts/confirms through in-tab custom sheets
const originalShowMessageBoxSync = dialog.showMessageBoxSync;
const originalShowMessageBox = dialog.showMessageBox;

dialog.showMessageBoxSync = function(targetWindow, options) {
    const opts = (options && typeof options === 'object') ? options : (targetWindow && typeof targetWindow === 'object' ? targetWindow : {});
    debugLog('[Electron Main] Suppressed native message box sync:', opts.message || opts.title || opts);
    return 0; // Return OK index without opening native OS dialog
};

dialog.showMessageBox = function(targetWindow, options) {
    const opts = (options && typeof options === 'object') ? options : (targetWindow && typeof targetWindow === 'object' ? targetWindow : {});
    debugLog('[Electron Main] showMessageBox intercepted, awaiting in-tab user response:', opts.message || opts.title || opts);

    return new Promise((resolve) => {
        const dialogId = 'msgbox_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6);
        const isConfirm = Array.isArray(opts.buttons) && opts.buttons.length > 1;
        const dialogType = isConfirm ? 'confirm' : 'alert';

        let hostname = '';
        try {
            if (latestActiveWebviewUrl) {
                hostname = new URL(latestActiveWebviewUrl).hostname;
            }
        } catch (_) {}
        if (!hostname) hostname = 'Website';

        const focused = BrowserWindow.getFocusedWindow();
        const targetWin = (focused && !focused.isDestroyed() && !activeOAuthWindows.has(focused))
            ? focused
            : ((mainWindow && !mainWindow.isDestroyed()) ? mainWindow : Array.from(browserWindows).find(w => w && !w.isDestroyed()) || null);

        activeWebviewDialogs.set(dialogId, {
            resolve,
            type: dialogType
        });

        if (targetWin && !targetWin.isDestroyed()) {
            targetWin.webContents.send('qbrowse-js-dialog-open', {
                dialogId,
                dialogType,
                message: opts.message || opts.detail || '',
                hostname,
                origin: latestActiveWebviewUrl || '',
                defaultValue: ''
            });
        } else {
            activeWebviewDialogs.delete(dialogId);
            resolve({ response: 0, checkboxChecked: false });
        }
    });
};

// Disable Blink automation features so navigator.webdriver is false and automation flags are suppressed
app.commandLine.appendSwitch('disable-blink-features', 'AutomationControlled');

// Register custom privileged scheme for streaming local media, files, thumbnails, and wallpapers safely
protocol.registerSchemesAsPrivileged([
    { scheme: 'qbrowse', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } },
    { scheme: 'qbrowse-media', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } },
    { scheme: 'qbrowse-local', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } },
    { scheme: 'qbrowse-thumb', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } },
    { scheme: 'qbrowse-ext-rpc', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, bypassCSP: true } }
]);

function stripWindowsExtendedPrefix(p) {
    if (!p || typeof p !== 'string') return '';
    if (p.startsWith('\\\\?\\UNC\\')) return '\\\\' + p.slice(8);
    if (p.startsWith('\\\\?\\')) return p.slice(4);
    return p;
}

const authorizedLocalPaths = new Set();
function authorizeLocalPath(p) {
    if (!p || typeof p !== 'string') return;
    try {
        authorizedLocalPaths.add(path.resolve(stripWindowsExtendedPrefix(p)));
    } catch (_) {}
}
function isAuthorizedLocalPath(p) {
    if (!p || typeof p !== 'string') return false;
    try {
        const resolved = path.resolve(stripWindowsExtendedPrefix(p));
        if (authorizedLocalPaths.has(resolved)) return true;
        const dir = path.dirname(resolved);
        return authorizedLocalPaths.has(dir);
    } catch {
        return false;
    }
}

ipcMain.handle('read-clipboard-text', (event) => {
    assertTrustedAppShell(event, 'read-clipboard-text');
    try {
        return clipboard.readText();
    } catch {
        return '';
    }
});

ipcMain.handle('write-clipboard-text', (event, text) => {
    assertTrustedAppShell(event, 'write-clipboard-text');
    try {
        clipboard.writeText(text || '');
        return true;
    } catch {
        return false;
    }
});

// Runtime Firebase Configuration Provider (for production installations like .deb / .exe)
function getStoredFirebaseConfig() {
    try {
        // 1. Process environment variables (e.g. launched via command line: VITE_FIREBASE_API_KEY="..." qbrowse)
        const envKey = process.env.VITE_FIREBASE_API_KEY || process.env.FIREBASE_API_KEY;
        if (envKey && envKey !== 'placeholder_api_key' && !envKey.includes('placeholder')) {
            return {
                apiKey: envKey,
                authDomain: process.env.VITE_FIREBASE_AUTH_DOMAIN || process.env.FIREBASE_AUTH_DOMAIN,
                projectId: process.env.VITE_FIREBASE_PROJECT_ID || process.env.FIREBASE_PROJECT_ID,
                storageBucket: process.env.VITE_FIREBASE_STORAGE_BUCKET || process.env.FIREBASE_STORAGE_BUCKET,
                messagingSenderId: process.env.VITE_FIREBASE_MESSAGING_SENDER_ID || process.env.FIREBASE_MESSAGING_SENDER_ID,
                appId: process.env.VITE_FIREBASE_APP_ID || process.env.FIREBASE_APP_ID,
                measurementId: process.env.VITE_FIREBASE_MEASUREMENT_ID || process.env.FIREBASE_MEASUREMENT_ID
            };
        }

        // 2. User data directory: ~/.config/QBrowse/firebase.json (or %APPDATA%/QBrowse/firebase.json)
        const userConfigPath = path.join(app.getPath('userData'), 'firebase.json');
        if (fsSync.existsSync(userConfigPath)) {
            const raw = fsSync.readFileSync(userConfigPath, 'utf8');
            const parsed = JSON.parse(raw);
            if (parsed && parsed.apiKey && !parsed.apiKey.includes('placeholder')) {
                return parsed;
            }
        }

        // 3. User data directory .env: ~/.config/QBrowse/.env
        const userEnvPath = path.join(app.getPath('userData'), '.env');
        if (fsSync.existsSync(userEnvPath)) {
            const raw = fsSync.readFileSync(userEnvPath, 'utf8');
            const parsed = {};
            raw.split(/\r?\n/).forEach(line => {
                const match = line.match(/^\s*([\w.-]+)\s*=\s*(.*)?\s*$/);
                if (match) {
                    let val = (match[2] || '').trim();
                    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
                        val = val.slice(1, -1);
                    }
                    parsed[match[1]] = val;
                }
            });
            const key = parsed.VITE_FIREBASE_API_KEY || parsed.FIREBASE_API_KEY;
            if (key && key !== 'placeholder_api_key' && !key.includes('placeholder')) {
                return {
                    apiKey: key,
                    authDomain: parsed.VITE_FIREBASE_AUTH_DOMAIN || parsed.FIREBASE_AUTH_DOMAIN,
                    projectId: parsed.VITE_FIREBASE_PROJECT_ID || parsed.FIREBASE_PROJECT_ID,
                    storageBucket: parsed.VITE_FIREBASE_STORAGE_BUCKET || parsed.FIREBASE_STORAGE_BUCKET,
                    messagingSenderId: parsed.VITE_FIREBASE_MESSAGING_SENDER_ID || parsed.FIREBASE_MESSAGING_SENDER_ID,
                    appId: parsed.VITE_FIREBASE_APP_ID || parsed.FIREBASE_APP_ID,
                    measurementId: parsed.VITE_FIREBASE_MEASUREMENT_ID || parsed.FIREBASE_MEASUREMENT_ID
                };
            }
        }
    } catch (e) {
        console.warn('[Main] Error reading stored Firebase config:', e);
    }
    return null;
}

ipcMain.handle('get-firebase-config', () => getStoredFirebaseConfig());
ipcMain.on('get-firebase-config-sync', (event) => {
    event.returnValue = getStoredFirebaseConfig();
});

ipcMain.handle('save-firebase-config', async (event, config) => {
    try {
        if (!config || typeof config !== 'object') return false;
        const userConfigPath = path.join(app.getPath('userData'), 'firebase.json');
        await fs.writeFile(userConfigPath, JSON.stringify(config, null, 2), 'utf8');
        debugLog('[Main] Saved Firebase config to:', userConfigPath);
        return true;
    } catch (e) {
        console.error('[Main] Failed to save Firebase config:', e);
        return false;
    }
});

// Helper to safely convert file:// or string path to clean OS filesystem path
function toLocalFsPath(input) {
    if (!input || typeof input !== 'string') return '';
    let target = input.trim();
    if (target.startsWith('file://')) {
        const cleanUrl = target.split(/[?#]/)[0];
        try {
            target = fileURLToPath(cleanUrl);
        } catch (_) {
            target = cleanUrl.replace(/^file:\/\/\/?/, '');
            try { target = decodeURIComponent(target); } catch (_) {}
            if (process.platform === 'win32' && /^[a-zA-Z]:/.test(target)) {
                // Keep Windows drive letter
            } else if (process.platform !== 'win32' && !target.startsWith('/')) {
                target = '/' + target;
            }
        }
    }
    if (target.startsWith('~/') || target === '~') {
        target = path.join(os.homedir(), target.slice(1));
    }
    return path.normalize(stripWindowsExtendedPrefix(target));
}

// Native Open File / Folder Dialog (Ctrl+O)
ipcMain.handle('open-file-dialog', async (event, options = {}) => {
    try {
        const win = BrowserWindow.fromWebContents(event.sender) || mainWindow;
        const properties = options.directory ? ['openDirectory'] : ['openFile', 'multiSelections'];
        const result = await dialog.showOpenDialog(win, {
            title: options.title || 'Open File in QBrowse',
            properties,
            filters: options.filters || [
                { name: 'All Supported Formats', extensions: ['pdf', 'html', 'htm', 'md', 'txt', 'json', 'png', 'jpg', 'jpeg', 'webp', 'svg', 'gif', 'mp4', 'webm', 'mp3', 'wav', 'js', 'css', 'py', 'ts'] },
                { name: 'PDF Documents (*.pdf)', extensions: ['pdf'] },
                { name: 'Web Documents (*.html, *.htm)', extensions: ['html', 'htm'] },
                { name: 'Markdown & Text (*.md, *.txt, *.json)', extensions: ['md', 'txt', 'json', 'js', 'py', 'css'] },
                { name: 'Images & Media', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'mp4', 'webm', 'mp3'] },
                { name: 'All Files (*.*)', extensions: ['*'] }
            ]
        });
        if (result.canceled || !result.filePaths || result.filePaths.length === 0) return null;
        return result.filePaths.map(p => pathToFileURL(p).href);
    } catch (e) {
        console.error('[Main] open-file-dialog error:', e);
        return null;
    }
});

// List Directory contents for QBrowse Local Glass Explorer
ipcMain.handle('list-local-directory', async (event, dirUrlOrPath) => {
    try {
        const targetPath = toLocalFsPath(dirUrlOrPath);
        if (!targetPath || !fsSync.existsSync(targetPath)) {
            return { error: 'Folder does not exist or access is restricted' };
        }
        authorizeLocalPath(targetPath);
        const stat = await fs.stat(targetPath);
        if (!stat.isDirectory()) {
            return { error: 'Path is a file, not a directory', isFile: true, path: targetPath, url: pathToFileURL(targetPath).href };
        }

        const entries = await fs.readdir(targetPath, { withFileTypes: true });
        const items = [];

        for (const entry of entries) {
            try {
                // Ignore broken symlinks or hidden system files if they throw
                const fullItemPath = path.join(targetPath, entry.name);
                let itemStat = null;
                try {
                    itemStat = await fs.stat(fullItemPath);
                } catch (_) {}

                const isDir = entry.isDirectory();
                items.push({
                    name: entry.name,
                    path: fullItemPath,
                    url: pathToFileURL(fullItemPath).href,
                    isDirectory: isDir,
                    size: itemStat && !isDir ? itemStat.size : 0,
                    modified: itemStat ? itemStat.mtimeMs : 0,
                    extension: isDir ? '' : path.extname(entry.name).toLowerCase().replace('.', '')
                });
            } catch (_) {}
        }

        // Sort: directories first alphabetically, then files alphabetically
        items.sort((a, b) => {
            if (a.isDirectory && !b.isDirectory) return -1;
            if (!a.isDirectory && b.isDirectory) return 1;
            return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
        });

        // Determine parent path
        const parentPath = path.dirname(targetPath);
        const hasParent = parentPath && parentPath !== targetPath;

        return {
            success: true,
            currentPath: targetPath,
            currentUrl: pathToFileURL(targetPath).href,
            parentPath: hasParent ? parentPath : null,
            parentUrl: hasParent ? pathToFileURL(parentPath).href : null,
            items,
            totalItems: items.length
        };
    } catch (err) {
        console.error('[Main] list-local-directory error:', err);
        return { error: err.message || 'Failed to list directory' };
    }
});

// Autocomplete Local Paths for Omnibox
ipcMain.handle('autocomplete-local-path', async (event, query) => {
    try {
        if (!query || typeof query !== 'string') return [];
        let raw = query.trim();
        if (raw.startsWith('file://')) {
            try { raw = fileURLToPath(raw); } catch (_) { raw = raw.replace(/^file:\/\/\/?/, ''); }
        }
        if (raw.startsWith('~/') || raw === '~') {
            raw = path.join(os.homedir(), raw.slice(1));
        }

        let searchDir = '';
        let prefix = '';

        if (raw.endsWith('/') || raw.endsWith('\\')) {
            searchDir = path.normalize(raw);
            prefix = '';
        } else {
            searchDir = path.dirname(path.normalize(raw));
            prefix = path.basename(raw).toLowerCase();
        }

        if (!searchDir || !fsSync.existsSync(searchDir)) return [];
        const dirStat = fsSync.statSync(searchDir);
        if (!dirStat.isDirectory()) return [];

        const entries = await fs.readdir(searchDir, { withFileTypes: true });
        const matches = [];

        for (const entry of entries) {
            if (prefix && !entry.name.toLowerCase().startsWith(prefix)) continue;
            const fullP = path.join(searchDir, entry.name);
            const isDir = entry.isDirectory();
            matches.push({
                name: entry.name,
                path: fullP,
                url: pathToFileURL(fullP).href,
                isDirectory: isDir,
                extension: isDir ? '' : path.extname(entry.name).toLowerCase().replace('.', '')
            });
            if (matches.length >= 25) break;
        }
        return matches;
    } catch {
        return [];
    }
});

// Read Local File Content / Binary for In-Tab Glass Viewers
const LOCAL_MEDIA_MIME_MAP = {
    'png': 'image/png',
    'jpg': 'image/jpeg',
    'jpeg': 'image/jpeg',
    'webp': 'image/webp',
    'gif': 'image/gif',
    'svg': 'image/svg+xml',
    'bmp': 'image/bmp',
    'ico': 'image/x-icon',
    'mp3': 'audio/mpeg',
    'wav': 'audio/wav',
    'ogg': 'audio/ogg',
    'm4a': 'audio/mp4',
    'flac': 'audio/flac',
    'aac': 'audio/aac',
    'opus': 'audio/opus',
    'mp4': 'video/mp4',
    'webm': 'video/webm',
    'mov': 'video/quicktime',
    'mkv': 'video/x-matroska',
    'pdf': 'application/pdf'
};

ipcMain.handle('read-local-file-data', async (event, fileUrlOrPath) => {
    try {
        const targetPath = toLocalFsPath(fileUrlOrPath);
        if (!targetPath || !fsSync.existsSync(targetPath)) {
            return { error: 'File does not exist or has been moved' };
        }
        authorizeLocalPath(targetPath);
        const stat = await fs.stat(targetPath);
        if (stat.isDirectory()) {
            return { isDirectory: true, path: targetPath, url: pathToFileURL(targetPath).href };
        }
        const probe = await rustBridge.mediaProbeLocalFile(targetPath);
        if (probe) {
            return {
                success: true,
                path: targetPath,
                url: pathToFileURL(targetPath).href,
                streamUrl: probe.streamUrl,
                name: probe.name || path.basename(targetPath),
                size: probe.size ?? stat.size,
                modified: probe.mtime ?? stat.mtimeMs,
                extension: path.extname(targetPath).toLowerCase().replace(/^\./, ''),
                mime: probe.mime,
                isText: Boolean(probe.isText),
                content: probe.textContent ?? null,
                base64: null
            };
        }
        return { error: 'Failed to probe file' };
    } catch (err) {
        console.error('[Main] read-local-file-data error:', err);
        return { error: err.message || 'Failed to read file' };
    }
});

// Reveal file in Explorer / Nautilus / Finder
ipcMain.handle('show-in-folder', async (event, fileUrlOrPath) => {
    try {
        const targetPath = toLocalFsPath(fileUrlOrPath);
        if (targetPath && fsSync.existsSync(targetPath)) {
            shell.showItemInFolder(targetPath);
            return true;
        }
        return false;
    } catch {
        return false;
    }
});

// Open folder with system file manager
ipcMain.handle('open-path', async (event, dirUrlOrPath) => {
    try {
        const targetPath = toLocalFsPath(dirUrlOrPath);
        if (targetPath && fsSync.existsSync(targetPath)) {
            await shell.openPath(targetPath);
            return true;
        }
        return false;
    } catch {
        return false;
    }
});

const INTERNAL_BROWSER_SCHEMES = new Set([
    'http:', 'https:', 'qbrowse:', 'qbrowse-media:', 'qbrowse-local:', 'qbrowse-thumb:', 'qbrowse-ext-rpc:',
    'about:', 'chrome:', 'chrome-extension:', 'chrome-untrusted:', 'chrome-search:', 'devtools:', 'view-source:',
    'data:', 'blob:', 'javascript:', 'file:', 'ws:', 'wss:'
]);

const DANGEROUS_EXTERNAL_SCHEMES = new Set([
    'file:', 'javascript:', 'data:', 'vbscript:', 'powershell:', 'cmd:', 'ms-msdt:', 'search-ms:', 'shell:', 'disk:', 'con:', 'prn:', 'aux:', 'nul:'
]);

const SAFE_EXTERNAL_PROTOCOLS = new Set(['http:', 'https:', 'mailto:', 'tel:']);

const APP_PROTOCOL_NAMES = {
    'zoommtg:': 'Zoom Meetings',
    'zoomus:': 'Zoom Meetings',
    'slack:': 'Slack',
    'discord:': 'Discord',
    'discord-canary:': 'Discord Canary',
    'discord-ptb:': 'Discord PTB',
    'spotify:': 'Spotify',
    'tg:': 'Telegram',
    'telegram:': 'Telegram',
    'whatsapp:': 'WhatsApp',
    'signal:': 'Signal',
    'steam:': 'Steam',
    'epicgames:': 'Epic Games Launcher',
    'battlenet:': 'Battle.net',
    'vscode:': 'Visual Studio Code',
    'vscode-insiders:': 'VS Code Insiders',
    'cursor:': 'Cursor',
    'vscodium:': 'VSCodium',
    'figma:': 'Figma',
    'notion:': 'Notion',
    'linear:': 'Linear',
    'obsidian:': 'Obsidian',
    'msteams:': 'Microsoft Teams',
    'teams:': 'Microsoft Teams',
    'skype:': 'Skype',
    'webex:': 'Cisco Webex',
    'magnet:': 'BitTorrent Client',
    'mailto:': 'Default Email Client',
    'tel:': 'Default Phone App',
    'facetime:': 'FaceTime',
    'ms-windows-store:': 'Microsoft Store',
    'itms-apps:': 'App Store'
};

function getAppProtocol(urlStr) {
    if (!urlStr || typeof urlStr !== 'string' || /[\r\n\0]/.test(urlStr)) return null;
    const match = urlStr.trim().match(/^([a-zA-Z][a-zA-Z0-9+.-]*):/);
    if (!match) return null;
    return match[1].toLowerCase() + ':';
}

function isAppProtocolUrl(urlStr) {
    const proto = getAppProtocol(urlStr);
    if (!proto) return false;
    if (INTERNAL_BROWSER_SCHEMES.has(proto)) return false;
    if (DANGEROUS_EXTERNAL_SCHEMES.has(proto)) return false;
    return true;
}

function getAppProtocolDisplayName(urlStr) {
    const proto = getAppProtocol(urlStr);
    if (!proto) return 'External Application';
    return APP_PROTOCOL_NAMES[proto] || `${proto.replace(':', '').toUpperCase()} App`;
}

function notifyAppProtocolLaunched(urlStr) {
    if (mainWindow && !mainWindow.isDestroyed()) {
        const name = getAppProtocolDisplayName(urlStr);
        mainWindow.webContents.send('app-protocol-launched', {
            url: urlStr,
            protocol: getAppProtocol(urlStr),
            name
        });
    }
}

function isSafeExternalUrl(urlStr) {
    if (!urlStr || typeof urlStr !== 'string') return false;
    if (/[\r\n\0]/.test(urlStr)) return false;
    const proto = getAppProtocol(urlStr);
    if (!proto) return false;
    if (DANGEROUS_EXTERNAL_SCHEMES.has(proto)) return false;
    if (SAFE_EXTERNAL_PROTOCOLS.has(proto)) return true;
    return isAppProtocolUrl(urlStr);
}

ipcMain.handle('open-external', async (event, url) => {
    assertTrustedAppShell(event, 'open-external');
    try {
        if (!isSafeExternalUrl(url)) {
            console.warn('[Security] Blocked unsafe external URL launch:', url);
            return false;
        }
        await shell.openExternal(url);
        if (isAppProtocolUrl(url)) {
            notifyAppProtocolLaunched(url);
        }
        return true;
    } catch (e) {
        console.warn('[Main] Failed to open external URL:', e.message);
        return false;
    }
});

ipcMain.handle('open-app-protocol', async (event, args = {}) => {
    const protocolUrl = typeof args === 'string' ? args : args?.protocolUrl;
    const fallbackUrl = typeof args === 'object' ? args?.fallbackUrl : undefined;

    if (protocolUrl && isAppProtocolUrl(protocolUrl)) {
        if (protocolUrl.toLowerCase().startsWith('magnet:')) {
            return await handleIncomingMagnet(protocolUrl, event?.sender);
        }
        try {
            await shell.openExternal(protocolUrl);
            notifyAppProtocolLaunched(protocolUrl);
            return true;
        } catch (e) {
            console.warn('[Main] App protocol launch failed:', e.message);
        }
    }
    if (fallbackUrl && isSafeExternalUrl(fallbackUrl)) {
        try {
            await shell.openExternal(fallbackUrl);
            return true;
        } catch (e) {
            console.warn('[Main] Failed to open fallback URL:', e.message);
        }
    }
    return false;
});

ipcMain.handle('open-with-dialog', async (event, url) => {
    assertTrustedAppShell(event, 'open-with-dialog');
    if (!isSafeExternalUrl(url)) {
        console.warn('[Security] Blocked unsafe URL in open-with-dialog:', url);
        return false;
    }
    try {
        if (process.platform === 'win32') {
            const sanitizedUrl = url.replace(/[\r\n\0]/g, '');
            const tempUrlFile = path.join(os.tmpdir(), `qbrowse_open_${Date.now()}_${Math.random().toString(36).slice(2, 6)}.url`);
            await fs.writeFile(tempUrlFile, `[InternetShortcut]\r\nURL=${sanitizedUrl}\r\n`, 'utf8');
            const openWithPath = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'OpenWith.exe');
            const child = spawn(openWithPath, [tempUrlFile], { detached: true, stdio: 'ignore' });
            child.unref();

            // Clean up temporary shortcut file after a brief delay
            setTimeout(() => {
                fs.unlink(tempUrlFile).catch(() => {});
            }, 60000);

            return true;
        }
    } catch (e) {
        console.warn('[Main] Failed to invoke OpenWith.exe, falling back:', e.message);
    }
    try {
        await shell.openExternal(url);
        return true;
    } catch (_) {
        return false;
    }
});
const { spawn, execFile } = require('child_process');
const { adblockEngine } = require('./adblockEngine.cjs');
const torEngine = require('./torEngine.cjs');

crashReporter.start({
  uploadToServer: false,
});

process.on('uncaughtException', (err) => {
    const msg = String(err?.message || '');
    if (msg.includes('assert(!this.paused)') || msg.includes('ECONNRESET') || msg.includes('EPIPE')) {
        console.warn('[Electron Main] Handled internal stream/socket exception:', msg);
        return;
    }
    console.error('[Electron Main] Uncaught Exception:', err);
});

process.on('unhandledRejection', (reason) => {
    console.warn('[Electron Main] Unhandled Rejection:', reason?.message || reason);
});

let mainWindow;
const isDev = !app.isPackaged && (process.env.NODE_ENV === 'development' || !fsSync.existsSync(path.join(__dirname, '../dist/index.html')));
app.setName('QBrowse');
if (process.platform === 'win32') {
    app.setAppUserModelId('com.qbrowse.app');
}

// Single Instance Lock for Default Browser link routing
const isSmokeTestMode = process.env.QBROWSE_SMOKE_TEST === '1';
const isShowcaseCaptureMode = process.env.QBROWSE_SHOWCASE_CAPTURE === '1';
const smokeTestErrors = [];
if (isSmokeTestMode && process.env.QBROWSE_SMOKE_USER_DATA) {
    try { app.setPath('userData', process.env.QBROWSE_SMOKE_USER_DATA); } catch (_) {}
}
if (isShowcaseCaptureMode && process.env.QBROWSE_SHOWCASE_USER_DATA) {
    try { app.setPath('userData', process.env.QBROWSE_SHOWCASE_USER_DATA); } catch (_) {}
}
if (isSmokeTestMode) {
    app.on('render-process-gone', (_event, wc, details) => {
        if (details?.reason && details.reason !== 'clean-exit') {
            smokeTestErrors.push(`render-process-gone (${wc?.getType?.() || 'unknown'}): ${details.reason}`);
        }
    });
}
const gotTheLock = (isSmokeTestMode || isShowcaseCaptureMode) ? true : app.requestSingleInstanceLock();
let initialUrlToOpen = null;

const extractUrlFromArgs = (argv, workingDirectory = null) => {
    if (!Array.isArray(argv)) return null;
    const appPath = (() => { try { return path.resolve(app.getAppPath()); } catch { return ''; } })();
    const execPath = (() => { try { return path.resolve(process.execPath); } catch { return ''; } })();
    for (const rawArg of argv) {
        if (!rawArg || typeof rawArg !== 'string') continue;
        const arg = rawArg.trim().replace(/^["']|["']$/g, '');
        if (!arg || arg.startsWith('--') || arg.startsWith('-')) continue;
        if (arg === '.' || arg.endsWith('main.cjs') || /electron(\.exe)?$/i.test(arg) || /qbrowse(\.exe)?$/i.test(arg)) continue;

        if (arg.startsWith('http://') || arg.startsWith('https://') || arg.startsWith('qbrowse://') || arg.startsWith('file://')) {
            return arg;
        }

        try {
            const resolved = path.isAbsolute(arg) ? path.normalize(arg) : path.resolve(workingDirectory || process.cwd(), arg);
            if ((appPath && resolved === appPath) || (execPath && resolved === execPath) || resolved.includes('app.asar')) {
                continue;
            }
            if (fsSync.existsSync(resolved)) {
                return pathToFileURL(resolved).href;
            }
        } catch (_) {}
    }
    return null;
};

if (!gotTheLock) {
    app.quit();
} else {
    initialUrlToOpen = extractUrlFromArgs(process.argv);

    app.on('second-instance', (event, commandLine, workingDirectory) => {
        const pwaArg = pwaEngine?.extractPwaArg?.(commandLine);
        if (pwaArg) {
            pwaEngine.launchPwaWindow(pwaArg);
            return;
        }
        const targetWin = (BrowserWindow.getFocusedWindow() && browserWindows.has(BrowserWindow.getFocusedWindow()))
            ? BrowserWindow.getFocusedWindow()
            : (mainWindow && !mainWindow.isDestroyed() ? mainWindow : Array.from(browserWindows)[0]);
        if (targetWin && !targetWin.isDestroyed()) {
            if (targetWin.isMinimized()) targetWin.restore();
            targetWin.focus();
            const incomingUrl = extractUrlFromArgs(commandLine, workingDirectory);
            if (incomingUrl) {
                targetWin.webContents.send('open-new-tab-url', { url: incomingUrl, disposition: 'default' });
            }
        }
    });
}

app.on('open-url', (event, url) => {
    event.preventDefault();
    const targetWin = (BrowserWindow.getFocusedWindow() && browserWindows.has(BrowserWindow.getFocusedWindow()))
        ? BrowserWindow.getFocusedWindow()
        : (mainWindow && !mainWindow.isDestroyed() ? mainWindow : Array.from(browserWindows)[0]);
    if (targetWin && !targetWin.isDestroyed()) {
        targetWin.webContents.send('open-new-tab-url', { url, disposition: 'default' });
    } else {
        initialUrlToOpen = url;
    }
});

app.on('open-file', (event, filePath) => {
    event.preventDefault();
    if (!filePath || typeof filePath !== 'string') return;
    let fileUrl = filePath;
    try {
        fileUrl = filePath.startsWith('file://') ? filePath : pathToFileURL(path.resolve(filePath)).href;
    } catch (_) {}
    const targetWin = (BrowserWindow.getFocusedWindow() && browserWindows.has(BrowserWindow.getFocusedWindow()))
        ? BrowserWindow.getFocusedWindow()
        : (mainWindow && !mainWindow.isDestroyed() ? mainWindow : Array.from(browserWindows)[0]);
    if (targetWin && !targetWin.isDestroyed()) {
        if (targetWin.isMinimized()) targetWin.restore();
        targetWin.focus();
        targetWin.webContents.send('open-new-tab-url', { url: fileUrl, disposition: 'default' });
    } else {
        initialUrlToOpen = fileUrl;
    }
});

// Hardware Acceleration & Performance Optimizations
if (process.platform === 'linux' && process.env.WAYLAND_DISPLAY && !process.argv.some(a => a.startsWith('--ozone-platform'))) {
    app.commandLine.appendSwitch('ozone-platform-hint', 'auto');
}
app.commandLine.appendSwitch('enable-gpu-rasterization');
app.commandLine.appendSwitch('canvas-oop-rasterization');
app.commandLine.appendSwitch('enable-blink-features', 'MiddleClickAutoscroll');
app.commandLine.appendSwitch('enable-picture-in-picture');
app.commandLine.appendSwitch('enable-fast-unload');
app.commandLine.appendSwitch('enable-tcp-fastopen');
// Load performance mode & host RAM before composing Chromium disable-features
let perfMode = 'auto';
try {
    const perfPath = path.join(app.getPath('userData'), 'performance_settings.json');
    if (fsSync.existsSync(perfPath)) {
        const perfData = JSON.parse(fsSync.readFileSync(perfPath, 'utf8'));
        perfMode = perfData?.mode || 'auto';
    }
} catch (_) {}
const hostTotalMemGB = os.totalmem() / (1024 * 1024 * 1024);

// Prevent Windows 10/11 EcoQoS downclocking and occlusion throttling on child renderers
// (on <= 8.5 GiB laptops or Eco mode, keep EcoQoS enabled so background tabs schedule onto E-cores)
const disabledChromiumFeatures = new Set([
    'BlockInsecurePrivateNetworkRequests',
    'HardwareMediaKeyHandling',
    'CalculateNativeWinOcclusion',
    // Strictly disable FedCM: Google Identity Services (GSI) checks "IdentityCredential" in window.
    // In desktop Electron, FedCM has no native account-chooser UI dialog and fails with NetworkError.
    // Disabling FedCM forces GSI on Pinterest and other OAuth sites to fall back to standard popup window.open!
    'FedCm',
    'FedCmButtonMode',
    'FedCmAuthz',
    'FedCmAutoSelectedFlag',
    'FedCmIdPRegistration'
]);
if (perfMode !== 'eco' && hostTotalMemGB > 8.5) {
    disabledChromiumFeatures.add('UseEcoQoSForBackgroundProcess');
}
app.commandLine.appendSwitch('disable-features', Array.from(disabledChromiumFeatures).join(','));

// Hardware parallel raster threads tuned to host CPU topology & RAM (capped at 2 on <= 8.5 GiB / Eco to reduce UMA tile-pool RAM)
const cpuCount = Array.isArray(os.cpus()) && os.cpus().length ? os.cpus().length : 4;
const rasterThreads = (perfMode === 'eco' || hostTotalMemGB <= 8.5)
    ? 2
    : Math.max(2, Math.min(4, Math.floor(cpuCount / 2)));
app.commandLine.appendSwitch('num-raster-threads', String(rasterThreads));
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.commandLine.appendSwitch('force-webrtc-ip-handling-policy', 'default_public_interface_only');

// On Linux, protect against genuinely tiny container /dev/shm (e.g. 64 MiB Docker tmpfs) causing SIGBUS/OOM
// without pushing normal 4-8 GB laptops (512-768 MiB /dev/shm) onto disk-backed /tmp
if (process.platform === 'linux') {
    try {
        if (typeof fsSync.statfsSync === 'function') {
            const shm = fsSync.statfsSync('/dev/shm');
            const totalShmBytes = (Number(shm.blocks) || 0) * (Number(shm.bsize) || 0);
            if (totalShmBytes > 0 && totalShmBytes < 256 * 1024 * 1024) {
                app.commandLine.appendSwitch('disable-dev-shm-usage');
            }
        }
    } catch (_) {}
}

// GPU Resilience (Windows only — on Linux/macOS let native drivers & Chromium watchdog recover wedged GPU memory)
if (process.platform === 'win32') {
    app.commandLine.appendSwitch('disable-gpu-process-crash-limit');
    app.commandLine.appendSwitch('disable-gpu-watchdog');
    app.commandLine.appendSwitch('gpu-no-context-lost');
    app.commandLine.appendSwitch('disable-domain-blocking-for-3d-apis');
}

// Synchronously load user flags from qbrowse://flags before app is ready
let userFlags = {};
try {
    const flagsPath = path.join(app.getPath('userData'), 'flags.json');
    if (fsSync.existsSync(flagsPath)) {
        userFlags = JSON.parse(fsSync.readFileSync(flagsPath, 'utf8'));
    }
} catch (_) {}

const isFlagOn = (id, defaultVal = false) => {
    if (userFlags[id] === 'enabled') return true;
    if (userFlags[id] === 'disabled') return false;
    return defaultVal;
};
const shouldEnableBfcache = userFlags['back-forward-cache'] === 'enabled'
    ? true
    : (userFlags['back-forward-cache'] === 'disabled'
        ? false
        : (perfMode !== 'eco' && hostTotalMemGB > 8.5));

// Consolidate all Chromium features into a single enable-features switch to avoid command-line overwrite
const enabledChromiumFeatures = new Set([
    'DocumentPictureInPictureAPI',
    'MediaSessionAPIs',
    'ParallelDownloading',
    'CanvasOopRasterization',
    'AutomaticLazyImageLoading',
    'V8VmFuture',
    'WebAssemblyTurboshaft'
]);

if (shouldEnableBfcache) enabledChromiumFeatures.add('BackForwardCache');
// Electron 45 / Chromium handles native Linux Wayland video decode automatically.
// Forcing VaapiVideoDecodeLinuxGL / AcceleratedVideoDecodeLinuxZeroCopyGL causes AMD Mesa EGL/GBM pipeline stalls.

if (isFlagOn('enable-vulkan', false)) enabledChromiumFeatures.add('Vulkan');
if (isFlagOn('force-dark-contents', false)) enabledChromiumFeatures.add('WebContentsForceDark');
if (isFlagOn('enable-encrypted-client-hello', true)) enabledChromiumFeatures.add('EncryptedClientHello');
if (isFlagOn('enable-tls13-kyber', true)) enabledChromiumFeatures.add('PostQuantumKyber');
if (isFlagOn('overlay-scrollbars', false)) enabledChromiumFeatures.add('OverlayScrollbar');
if (isFlagOn('enable-drdc', false)) enabledChromiumFeatures.add('DynamicRefreshRateDetection');
// WebGPU feature enablement
if (isFlagOn('enable-webgpu', false)) {
    enabledChromiumFeatures.add('WebGPU');
}

app.commandLine.appendSwitch('enable-features', Array.from(enabledChromiumFeatures).join(','));

// Apply other standalone flags
if (isFlagOn('smooth-scrolling', true)) app.commandLine.appendSwitch('enable-smooth-scrolling');
if (isFlagOn('enable-quic', true)) app.commandLine.appendSwitch('enable-quic');
if (isFlagOn('enable-webgpu', false)) app.commandLine.appendSwitch('enable-unsafe-webgpu');
if (isFlagOn('strict-origin-isolation', false)) app.commandLine.appendSwitch('site-per-process');
if (isFlagOn('disable-hyperlink-auditing', true)) app.commandLine.appendSwitch('no-pings');

// Discrete High-Performance GPU & bounded GPU tile cache (Windows only — Linux Mesa/NVIDIA & macOS Metal manage VRAM natively)
if (
    process.platform === 'win32' &&
    perfMode !== 'eco' &&
    (userFlags['prefer-high-performance-gpu'] === 'enabled' || (hostTotalMemGB > 8.5 && isFlagOn('prefer-high-performance-gpu', true)))
) {
    app.commandLine.appendSwitch('force_high_performance_gpu');
}

if (process.platform === 'win32' && perfMode !== 'ultra') {
    app.commandLine.appendSwitch('gpu-program-cache-size-kb', '16384');
    const gpuMemLimitMB = perfMode === 'eco' ? '128' : (hostTotalMemGB <= 8.5 ? '160' : '256');
    app.commandLine.appendSwitch('force-gpu-mem-available-mb', gpuMemLimitMB);
}

// Allow Chromium background throttling for occluded/hidden background tabs (mainWindow stays unthrottled)

// Unlocked Framerate for synthetic WebGL/Canvas benchmarks (xbitlabs, testufo)
if (isFlagOn('unlock-frame-rate', false)) {
    app.commandLine.appendSwitch('disable-frame-rate-limit');
    app.commandLine.appendSwitch('disable-gpu-vsync');
}

// Ignore GPU Blocklist for legacy or unclassified drivers
if (isFlagOn('ignore-gpu-blocklist', false)) {
    app.commandLine.appendSwitch('ignore-gpu-blocklist');
}

// Experimental Web Platform features
if (isFlagOn('experimental-web-platform', false)) {
    app.commandLine.appendSwitch('enable-experimental-web-platform-features');
}

process.on('unhandledRejection', (reason) => {
    const isAborted = reason && (
        reason.errno === -3 || 
        reason.code === 'ERR_ABORTED' || 
        String(reason?.message || reason).includes('-3') || 
        String(reason?.message || reason).includes('ERR_ABORTED')
    );
    if (isAborted) return;
    console.warn('[Unhandled Promise Rejection]:', reason);
});

// GPU Crash Resilience Monitor
app.on('child-process-gone', (event, details) => {
    if (details.type === 'GPU') {
        console.warn(`[GPU Engine] GPU process reset detected (${details.reason}, code: ${details.exitCode}). Seamless hardware acceleration remains active.`);
    }
});

// Settings & Vault setup
let settingsStore = {};
const appDataPath = app.getPath('userData');
const vaultPath = path.join(appDataPath, 'vault.json');
let settingsPath = path.join(appDataPath, 'settings.json');
const permissionManager = new PermissionManager({
    userDataPath: appDataPath,
    onChange: ({ origin, partition, isEphemeral }) => {
        const payload = { origin, partition, isEphemeral };
        try {
            if (typeof browserWindows !== 'undefined' && browserWindows) {
                for (const win of browserWindows) {
                    if (win && !win.isDestroyed()) {
                        try { win.webContents.send('qbrowse-site-permissions-changed', payload); } catch (_) {}
                    }
                }
            }
            if (typeof mainWindow !== 'undefined' && mainWindow && !mainWindow.isDestroyed() && (!browserWindows || !browserWindows.has(mainWindow))) {
                try { mainWindow.webContents.send('qbrowse-site-permissions-changed', payload); } catch (_) {}
            }
        } catch (_) {}
    }
});
try {
    if (fsSync.existsSync(settingsPath)) {
        settingsStore = JSON.parse(fsSync.readFileSync(settingsPath, 'utf8')) || {};
    }
} catch (_) {}
settingsStoreLoaded = true;
livePasskeyState.passkeyProviderMode = settingsStore.passkeyProviderMode === 'hardware' ? 'hardware' : 'qvault';
livePasskeyState.passkeyHardwareFallback = settingsStore.passkeyHardwareFallback !== false;
livePasskeyState.vaultProvider = normalizeVaultProvider(settingsStore.vaultProvider);
if (settingsStore.hardware === false) {
    try { app.disableHardwareAcceleration(); } catch (_) {}
}
if (settingsStore.isolation === true) {
    try { app.commandLine.appendSwitch('site-per-process'); } catch (_) {}
}
const { createVaultFileStore } = require('./main/vaultCryptoHelpers.cjs');
let masterKey = null;
let activeMasterPassword = null;
const {
    ensureVault, readVaultSync, writeVaultSync,
    getDecryptedVaultItemsCached, getLockedVaultSummaryCached,
    deriveKey, deriveLegacyKey, deriveLegacyKey2026,
    isEncryptedPayload, encrypt, safeDecrypt, decrypt,
    extractVaultItemMeta, healAndDecryptVaultItems
} = createVaultFileStore({
    get vaultPath() { return vaultPath; },
    get activeMasterPassword() { return activeMasterPassword; }
});
const browserWindows = new Set();
const windowAnimationState = new WeakMap();
const normalBoundsMap = new WeakMap();

let _cachedWindowsReducedMotion = false;
let _lastWindowsReducedMotionCheck = 0;

function checkWindowsReducedMotion() {
    if (process.platform === 'win32') {
        try {
            const val = Boolean(rustBridge.sysIsReducedMotionEnabled());
            _cachedWindowsReducedMotion = val;
            _lastWindowsReducedMotionCheck = Date.now();
            return val;
        } catch (_) {
            try {
                if (nativeTheme && typeof nativeTheme.prefersReducedMotion === 'boolean') {
                    return nativeTheme.prefersReducedMotion;
                }
            } catch (__) {}
            return _cachedWindowsReducedMotion;
        }
    }

    try {
        if (nativeTheme && typeof nativeTheme.prefersReducedMotion === 'boolean') {
            return nativeTheme.prefersReducedMotion;
        }
    } catch (_) {}

    return false;
}

function getAnimationConfig() {
    try {
        if (checkWindowsReducedMotion() || settingsStore?.a11yReducedMotion) {
            return { enabled: false, duration: 0, interval: 16 };
        }
        const isOnBattery = powerMonitor?.isOnBatteryPower ? powerMonitor.isOnBatteryPower() : false;
        const profile = performanceEngine.detectHardwareProfile(null, isOnBattery);
        if (profile.reduceVisuals) {
            return { enabled: false, duration: 0, interval: 16 };
        } else if (profile.activeTier === 'ultra') {
            return { enabled: true, duration: 190, interval: 4 }; // ~250Hz ultra high refresh
        } else {
            return { enabled: true, duration: 180, interval: 6 }; // ~165Hz balanced
        }
    } catch (_) {
        return { enabled: false, duration: 0, interval: 16 };
    }
}

function easeOutCubic(x) {
    return 1 - Math.pow(1 - x, 3);
}

function easeInCubic(x) {
    return x * x * x;
}

function animateBounds(window, startBounds, targetBounds, duration = 180, interval = 5, easing = 'easeOut') {
    return new Promise((resolve) => {
        const startTime = performance.now();
        
        const existing = windowAnimationState.get(window);
        if (existing && existing.timer) {
            clearInterval(existing.timer);
        }

        const timer = setInterval(() => {
            if (!window || window.isDestroyed()) {
                clearInterval(timer);
                windowAnimationState.delete(window);
                return resolve();
            }

            const elapsed = performance.now() - startTime;
            const progress = Math.min(1, elapsed / duration);
            const ease = easing === 'easeIn' ? easeInCubic(progress) : easeOutCubic(progress);

            const current = {
                x: Math.round(startBounds.x + (targetBounds.x - startBounds.x) * ease),
                y: Math.round(startBounds.y + (targetBounds.y - startBounds.y) * ease),
                width: Math.round(startBounds.width + (targetBounds.width - startBounds.width) * ease),
                height: Math.round(startBounds.height + (targetBounds.height - startBounds.height) * ease)
            };

            try {
                window.setBounds(current);
            } catch (_) {}

            if (progress >= 1) {
                clearInterval(timer);
                windowAnimationState.delete(window);
                resolve();
            }
        }, interval);

        windowAnimationState.set(window, { timer });
    });
}

let isSmoothMaximizing = false;

async function toggleMaximizeSmooth(win) {
    if (!win || win.isDestroyed() || isSmoothMaximizing) return;
    // Use native Windows DWM maximize/restore animation (now works cleanly without width caps)
    if (process.platform === 'win32') {
        if (win.isMaximized()) win.unmaximize();
        else win.maximize();
        return;
    }
    const config = getAnimationConfig();
    if (!config.enabled) {
        if (win.isMaximized()) win.unmaximize();
        else win.maximize();
        return;
    }
    if (windowAnimationState.has(win)) return;

    isSmoothMaximizing = true;
    try {
        const currentScreen = screen.getDisplayMatching(win.getBounds());
        const workArea = currentScreen.workArea;

        if (win.isMaximized()) {
            const rawBounds = normalBoundsMap.get(win) || {
                width: 1580,
                height: 1000,
                x: Math.max(0, Math.round(workArea.x + (workArea.width - 1580) / 2)),
                y: Math.max(0, Math.round(workArea.y + (workArea.height - 1000) / 2))
            };
            const clampedWidth = Math.min(workArea.width, rawBounds.width);
            const clampedHeight = Math.min(workArea.height, rawBounds.height);
            const restoreBounds = {
                width: clampedWidth,
                height: clampedHeight,
                x: Math.max(workArea.x, Math.min(rawBounds.x, workArea.x + workArea.width - clampedWidth)),
                y: Math.max(workArea.y, Math.min(rawBounds.y, workArea.y + workArea.height - clampedHeight))
            };

            win.unmaximize();
            win.setBounds(workArea);
            await animateBounds(win, workArea, restoreBounds, config.duration, config.interval, 'easeOut');
            try {
                if (!win.isDestroyed()) win.setBounds(restoreBounds);
            } catch (_) {}
        } else {
            const currentBounds = win.getBounds();
            normalBoundsMap.set(win, currentBounds);

            await animateBounds(win, currentBounds, workArea, config.duration, config.interval, 'easeOut');
            if (!win.isDestroyed()) {
                win.maximize();
            }
        }
    } finally {
        isSmoothMaximizing = false;
    }
}

function getWindowFocusState(targetWin, overrides = {}) {
  if (!targetWin || targetWin.isDestroyed()) {
    return { isFocused: false, isMinimized: false, isVisible: false };
  }
  const isMinimized = typeof overrides.isMinimized === 'boolean'
    ? overrides.isMinimized
    : Boolean(targetWin.isMinimized());
  const rawVisible = typeof overrides.isVisible === 'boolean'
    ? overrides.isVisible
    : Boolean(targetWin.isVisible());
  const isVisible = rawVisible && !isMinimized;
  const rawFocused = typeof overrides.isFocused === 'boolean'
    ? overrides.isFocused
    : Boolean(targetWin.isFocused());
  const isFocused = rawFocused && isVisible;
  return { isFocused, isMinimized, isVisible };
}

function emitWindowFocusState(targetWin, overrides = {}) {
  if (!targetWin || targetWin.isDestroyed()) return;
  try {
    targetWin.webContents.send('window-focus-state-changed', getWindowFocusState(targetWin, overrides));
  } catch (_) {}
}

function createWindow(options = {}) {
  ensureVault();

  const winConfig = {
    title: 'QBrowse',
    appDetails: {
      appId: 'com.qbrowse.app'
    },
    width: options.width || 1580,
    height: options.height || 1000,
    minWidth: 480,
    minHeight: 400,
    show: false,
    backgroundColor: '#0a0a0c',
    icon: resolveAppIconPath(),
    ...(process.platform === 'darwin'
      ? { frame: false }
      : { titleBarStyle: 'hidden', titleBarOverlay: false }),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      webviewTag: true, // Enable <webview>
      contextIsolation: true,
      nodeIntegration: false,
      disableHtmlFullscreenWindowResize: true
    }
  };

  if (typeof options.x === 'number' && typeof options.y === 'number') {
    winConfig.x = Math.max(0, options.x);
    winConfig.y = Math.max(0, options.y);
  }

  const win = new BrowserWindow(winConfig);
  perfProfiler.attachWindowObservers(win);

  browserWindows.add(win);
  attachWindowsCtrlReleaseHook(win);
  if (!mainWindow || mainWindow.isDestroyed()) {
    mainWindow = win;
  }

  win.on('focus', () => {
    _cachedDefaultBrowserStatus = null;
    _cachedDefaultBrowserTimestamp = 0;
    try { win.webContents.setBackgroundThrottling(false); } catch (_) {}
    try {
      const isReduced = checkWindowsReducedMotion();
      win.webContents.send('system-reduced-motion-changed', isReduced);
    } catch (_) {}
    emitWindowFocusState(win, { isFocused: true, isMinimized: false, isVisible: true });
  });

  const hasActiveMediaPlayback = () => {
    try {
      return webContents.getAllWebContents().some(
        (wc) => !wc.isDestroyed() && wc.getType() === 'webview' && wc.isCurrentlyAudible()
      );
    } catch (_) {
      return false;
    }
  };

  win.on('blur', () => {
    win.__qbrowsePhysicalCtrlDown = false;
    stopSwitcherCtrlReleaseWatchdog(win);
    syncPhysicalCtrlToWindowWebviews(win, false);
    emitWindowFocusState(win, { isFocused: false });
    try {
      if (!win.isDestroyed() && win.webContents && !win.webContents.isDestroyed()) {
        win.webContents.send('global-keyup', { key: 'Control', code: 'ControlLeft', control: false, meta: false });
      }
    } catch (_) {}
  });

  win.on('minimize', () => {
    if (!hasActiveMediaPlayback()) {
      try { win.webContents.setBackgroundThrottling(true); } catch (_) {}
    }
    emitWindowFocusState(win, { isFocused: false, isMinimized: true, isVisible: false });
  });

  win.on('hide', () => {
    if (!hasActiveMediaPlayback()) {
      try { win.webContents.setBackgroundThrottling(true); } catch (_) {}
    }
    emitWindowFocusState(win, { isFocused: false, isVisible: false });
  });

  win.on('show', () => {
    try { win.webContents.setBackgroundThrottling(false); } catch (_) {}
    emitWindowFocusState(win, { isVisible: true });
  });

  win.on('restore', () => {
    try { win.webContents.setBackgroundThrottling(false); } catch (_) {}
    emitWindowFocusState(win, { isMinimized: false, isVisible: true });
  });

  win.webContents.on('did-finish-load', () => {
    emitWindowFocusState(win);
  });

  win.webContents.on('console-message', (event) => {
    const level = event?.level ?? 0;
    const message = event?.message ?? '';
    if (typeof message !== 'string') return;
    if (isSmokeTestMode && (message.includes('App Crashed') || message.includes('Uncaught '))) {
      smokeTestErrors.push(message.slice(0, 300));
    }
    if (message.startsWith('[WebView') || message.includes('CONSOLE:')) return;
    if (level >= 3 || message.includes('App Crashed')) {
      console.log(`[Renderer] ${message}`);
    }
  });

  win.on('closed', () => {
    win.__qbrowsePhysicalCtrlDown = false;
    stopSwitcherCtrlReleaseWatchdog(win);
    browserWindows.delete(win);
    if (mainWindow === win) {
      mainWindow = browserWindows.values().next().value || null;
    }
  });

  win.once('ready-to-show', () => {
    applyWindowCornerPreference(win, currentWindowCornerPreference);
  });
  win.on('unmaximize', () => {
    applyWindowCornerPreference(win, currentWindowCornerPreference);
  });
  win.on('restore', () => {
    applyWindowCornerPreference(win, currentWindowCornerPreference);
    emitWindowFocusState(win, { isMinimized: false });
  });

  const queryParams = {};
  if (options.space) queryParams.space = options.space;
  if (options.profileId) queryParams.profileId = options.profileId;
  if (options.initialTab) queryParams.initialTab = encodeURIComponent(JSON.stringify(options.initialTab));
  const searchStr = new URLSearchParams(queryParams).toString();
  const query = searchStr ? `?${searchStr}` : '';
  if (isDev) {
    win.loadURL(`http://localhost:1420/${query}`);
  } else {
    win.loadFile(path.join(__dirname, '../dist/index.html'), { query: queryParams });
  }

  // Security: Protect top-level main window against navigating away from local app shell
  win.webContents.on('will-navigate', (event, navigationUrl) => {
    const isAppOrigin = isDev
      ? navigationUrl.startsWith('http://localhost:1420')
      : (navigationUrl.startsWith('file://') && navigationUrl.includes('dist/index.html'));

    if (!isAppOrigin) {
      event.preventDefault();
      console.warn('[Security] Prevented top-level mainWindow navigation to:', navigationUrl);
      if (navigationUrl && navigationUrl !== 'about:blank') {
        win.webContents.send('open-new-tab-url', { url: navigationUrl, disposition: 'default' });
      }
    }
  });

  win.once('ready-to-show', () => {
    normalBoundsMap.set(win, win.getBounds());
    win.show();
    if (initialUrlToOpen) {
      setTimeout(() => {
        if (win && !win.isDestroyed() && initialUrlToOpen) {
          win.webContents.send('open-new-tab-url', { url: initialUrlToOpen, disposition: 'default' });
          initialUrlToOpen = null;
        }
      }, 1200);
    }
  });

  win.on('resize', () => {
    if (!win.isMaximized() && !win.isFullScreen() && !win.isMinimized() && !windowAnimationState.has(win)) {
      normalBoundsMap.set(win, win.getBounds());
    }
  });
  win.on('move', () => {
    if (!win.isMaximized() && !win.isFullScreen() && !win.isMinimized() && !windowAnimationState.has(win)) {
      normalBoundsMap.set(win, win.getBounds());
    }
  });

  win.on('enter-full-screen', () => {
    if (win && !win.isDestroyed()) {
      win.webContents.send('window-fullscreen-changed', true);
    }
  });

  win.on('leave-full-screen', () => {
    if (win && !win.isDestroyed()) {
      win.webContents.send('window-fullscreen-changed', false);
    }
  });

  win.on('app-command', (e, cmd) => {
      if (cmd === 'browser-backward') {
          e.preventDefault();
          if (win && !win.isDestroyed()) {
              win.webContents.send('global-navigate-back');
          }
      } else if (cmd === 'browser-forward') {
          e.preventDefault();
          if (win && !win.isDestroyed()) {
              win.webContents.send('global-navigate-forward');
          }
      }
  });

  return win;
}

  const INSECURE_HOST_TTL_MS = 30 * 60 * 1000;
  const bypassedInsecureHosts = new Map();

  function isInsecureHostBypassed(host) {
      if (!host) return false;
      const now = Date.now();
      for (const key of [host, host.replace(/^www\./, '')]) {
          const expiresAt = bypassedInsecureHosts.get(key);
          if (expiresAt !== undefined) {
              if (expiresAt > now) return true;
              bypassedInsecureHosts.delete(key);
          }
      }
      return false;
  }

  ipcMain.handle('allow-insecure-host', (event, hostname) => {
      assertTrustedAppShell(event, 'allow-insecure-host');
      if (hostname && typeof hostname === 'string') {
          const clean = hostname.toLowerCase().trim();
          const expiresAt = Date.now() + INSECURE_HOST_TTL_MS;
          bypassedInsecureHosts.set(clean, expiresAt);
          bypassedInsecureHosts.set(clean.replace(/^www\./, ''), expiresAt);
          bypassedInsecureHosts.set('www.' + clean.replace(/^www\./, ''), expiresAt);
      }
      return true;
  });

  app.on('certificate-error', (event, webContents, url, error, certificate, callback) => {
      try {
          if (webContents?.session === session.fromPartition('tor')) {
              return callback(false);
          }
          const parsed = new URL(url);
          const host = parsed.hostname.toLowerCase();
          if (isInsecureHostBypassed(host)) {
              event.preventDefault();
              return callback(true);
          }
      } catch (_) {}
      callback(false);
  });

  function applyAdblockerToSession(sess) {
      adblockEngine.applyToSession(sess, settingsStore, bypassedInsecureHosts);
  }

    ipcMain.on('debug-terminal-log', (event, message, data) => {
    const timestamp = new Date().toLocaleTimeString();
    if (data !== undefined) {
        debugLog(`\x1b[36m[QBrowse Terminal ${timestamp}]\x1b[0m ${message}`, data);
    } else {
        debugLog(`\x1b[36m[QBrowse Terminal ${timestamp}]\x1b[0m ${message}`);
    }
});

const rawUserscriptDownloadBypass = new Set();

function isGhostOrTorSession(ses) {
    if (!ses) return false;
    return ses === session.fromPartition('ghost') || ses === session.fromPartition('tor');
}

function isUserscriptInstallUrl(targetUrl) {
    if (!targetUrl || typeof targetUrl !== 'string') return false;
    return /^https?:\/\/.+\.user\.js(?:\?[^#]*)?(?:#.*)?$/i.test(targetUrl.trim());
}

function shouldInterceptUserscriptInstall() {
    const cfg = userscriptEngine.getConfig();
    return cfg.installTarget !== 'extension' && cfg.interceptInstall !== false;
}

async function tryInterceptUserscriptInstall(targetUrl, sourceWc) {
    try {
        const cfg = userscriptEngine.getConfig();
        if (cfg.installTarget === 'extension' || cfg.interceptInstall === false) return false;
        if (!isUserscriptInstallUrl(targetUrl)) return false;
        if (rawUserscriptDownloadBypass.has(targetUrl)) return false;
        const res = await userscriptEngine.fetchScriptFromUrl(targetUrl);
        if (!res || !res.ok) return false;
        const targetWin = resolvePermissionTargetWindow(sourceWc) || mainWindow;
        if (targetWin && !targetWin.isDestroyed() && targetWin.webContents && !targetWin.webContents.isDestroyed()) {
            targetWin.webContents.send('userscript-install-prompt', {
                ...res,
                installTarget: cfg.installTarget || 'builtin'
            });
            return true;
        }
    } catch (_) {}
    return false;
}

    app.on('web-contents-created', (event, contents) => {
        contents.setMaxListeners(0);

        // Safety net: ensure every webview/partition session always has permission, adblock & download handlers attached
        if (contents.session) {
            try { setupWebviewSession(contents.session); } catch (_) {}
        }

        // Guarantee webviews have a backing canvas color matching current color scheme to avoid stark white bleed on dark pages
        if (contents.getType() === 'webview') {
            try {
                contents.setBackgroundColor(getEffectiveColorScheme() === 'dark' ? '#121212' : '#ffffff');
                contents.setVisualZoomLevelLimits(1, 5).catch(() => {});
            } catch (_) {}
            contents.on('did-finish-load', () => {
                try {
                    contents.setVisualZoomLevelLimits(1, 5).catch(() => {});
                } catch (_) {}
            });
            contents.on('select-bluetooth-device', (btEvent, devices, callback) => {
                try {
                    if (isInternalAppShellWebContents(contents)) return;
                    btEvent.preventDefault();
                    const wcId = contents.id;
                    const existingReqId = activeBluetoothChooserByWcId.get(wcId);
                    if (existingReqId) {
                        const existingEntry = pendingDeviceChoosers.get(existingReqId);
                        if (existingEntry && !existingEntry.settled) {
                            let changed = false;
                            for (const d of (devices || [])) {
                                const ser = serializeChooserDevice('bluetooth', d);
                                if (ser.id && !existingEntry.devicesMap.has(ser.id)) {
                                    existingEntry.devicesMap.set(ser.id, ser);
                                    changed = true;
                                }
                            }
                            if (changed && existingEntry.targetWin && !existingEntry.targetWin.isDestroyed()) {
                                try {
                                    existingEntry.targetWin.webContents.send('qbrowse-device-chooser-update', {
                                        requestId: existingEntry.requestId,
                                        devices: Array.from(existingEntry.devicesMap.values()).map(({ raw, ...pub }) => pub)
                                    });
                                } catch (_) {}
                            }
                            return;
                        }
                    }
                    openDeviceChooser({
                        kind: 'bluetooth',
                        sess: contents.session,
                        wc: contents,
                        originUrl: resolveFrameOriginUrl(null, contents),
                        initialDevices: devices || [],
                        callback,
                        cancelWithEmptyString: true
                    });
                } catch (_) {
                    try { callback(''); } catch (__) {}
                }
            });
        } else {
            contents.on('did-finish-load', () => {
                try {
                    const ownerWin = BrowserWindow.fromWebContents(contents);
                    if (ownerWin && browserWindows.has(ownerWin)) {
                        contents.setVisualZoomLevelLimits(1, 1).catch(() => {});
                    }
                } catch (_) {}
            });
        }

        // Security: Strictly enforce sandbox and process isolation on any attached <webview>
        contents.on('will-attach-webview', (attachEvent, webPreferences, params) => {
            const rawSrc = typeof params?.src === 'string' ? params.src.trim().toLowerCase() : '';
            if (
                rawSrc.startsWith('javascript:') ||
                rawSrc.startsWith('vbscript:') ||
                rawSrc.startsWith('qbrowse-local:') ||
                rawSrc.startsWith('qbrowse-thumb:')
            ) {
                attachEvent.preventDefault();
                return;
            }

            // Guarantee our approved preload script is used
            webPreferences.preload = resolveWebviewPreloadPath();

            // Strictly disable Node.js integration and enforce context isolation
            webPreferences.nodeIntegration = false;
            webPreferences.nodeIntegrationInSubFrames = false;
            webPreferences.contextIsolation = true;
            webPreferences.webSecurity = true;
            webPreferences.allowRunningInsecureContent = false;
            webPreferences.enableRemoteModule = false;
            if (perfMode === 'ultra') {
                webPreferences.backgroundThrottling = false;
            } else {
                webPreferences.backgroundThrottling = true;
            }
        });
        
        const getTargetWindow = () => {
            if (contents.hostWebContents) {
                const hostWin = BrowserWindow.fromWebContents(contents.hostWebContents);
                if (hostWin && !hostWin.isDestroyed() && !activeOAuthWindows.has(hostWin)) return hostWin;
            }
            const selfWin = BrowserWindow.fromWebContents(contents);
            if (selfWin && !selfWin.isDestroyed() && !activeOAuthWindows.has(selfWin)) {
                return selfWin;
            }
            const focusedWin = BrowserWindow.getFocusedWindow();
            if (focusedWin && !focusedWin.isDestroyed() && !activeOAuthWindows.has(focusedWin)) {
                return focusedWin;
            }
            if (mainWindow && !mainWindow.isDestroyed()) return mainWindow;
            return Array.from(browserWindows).find(w => w && !w.isDestroyed()) || null;
        };

        const STANDALONE_IDP_POPUP_HOSTS = [
            'accounts.google.',
            'appleid.apple.com',
            'login.microsoftonline.com',
            'login.live.com',
            'auth0.com',
            'accounts.spotify.com',
            'checkout.stripe.com'
        ];

        const isLibrusDomain = (targetUrl) => {
            if (!targetUrl || typeof targetUrl !== 'string') return false;
            try {
                const host = new URL(targetUrl).hostname.toLowerCase();
                return host === 'librus.pl' || host.endsWith('.librus.pl');
            } catch (_) {
                return false;
            }
        };

        const isLikelyAuthOrOAuthPopupUrl = (rawUrl, frameName = '') => {
            if (!rawUrl || typeof rawUrl !== 'string') return false;
            const trimmedFrame = typeof frameName === 'string' ? frameName.trim() : '';
            const hasNamedPopupFrame = Boolean(trimmedFrame && !/^_(blank|self|parent|top)$/i.test(trimmedFrame));

            if (rawUrl === 'about:blank') {
                return hasNamedPopupFrame && /(auth|oauth|gsi|google|login|signin|popup|credential)/i.test(trimmedFrame);
            }

            // Never treat Librus portal/synergia/api/konto navigations as detached OAuth popups
            if (isLibrusDomain(rawUrl)) {
                return false;
            }

            let host = '';
            let pathAndSearch = '';
            const lower = rawUrl.toLowerCase();
            try {
                const parsed = new URL(rawUrl);
                host = parsed.hostname.toLowerCase();
                pathAndSearch = (parsed.pathname + parsed.search).toLowerCase();
            } catch (_) {
                pathAndSearch = lower;
            }

            const isKnownIdpPopup = (
                STANDALONE_IDP_POPUP_HOSTS.some((idp) => host === idp || host.endsWith('.' + idp) || host.startsWith(idp)) ||
                (host.endsWith('github.com') && pathAndSearch.includes('/login/oauth')) ||
                (host.endsWith('discord.com') && pathAndSearch.includes('/oauth2')) ||
                (host.endsWith('facebook.com') && (/\/v\d+(\.\d+)?\/dialog\/oauth/.test(pathAndSearch) || pathAndSearch.includes('/dialog/oauth'))) ||
                ((host.endsWith('twitter.com') || host.endsWith('x.com')) && (pathAndSearch.includes('/oauth') || pathAndSearch.includes('/i/oauth2'))) ||
                (host.endsWith('firebaseapp.com') && pathAndSearch.includes('/__/auth')) ||
                (host.endsWith('supabase.co') && pathAndSearch.includes('/auth')) ||
                (host.endsWith('paypal.com') && pathAndSearch.includes('/checkoutnow')) ||
                (host === 'id.twitch.tv' && pathAndSearch.includes('/oauth2')) ||
                (host.endsWith('linkedin.com') && pathAndSearch.includes('/oauth')) ||
                (host.endsWith('slack.com') && pathAndSearch.includes('/oauth')) ||
                host.startsWith('clerk.')
            );

            if (isKnownIdpPopup) return true;

            // Only treat generic /oauth, /authorize, or client_id= URLs as popup candidates when explicitly given a named popup frame
            if (hasNamedPopupFrame && (
                pathAndSearch.includes('/oauth') ||
                pathAndSearch.includes('/authorize') ||
                pathAndSearch.includes('client_id=')
            )) {
                return true;
            }

            return false;
        };

        // Handle window.open: Distinguish genuine OAuth/Auth popups from normal website link navigations
        contents.setWindowOpenHandler(({ url, frameName, disposition, features }) => {
            debugLog('\x1b[33m[QBrowse Main] window.open intercepted:\x1b[0m', {
                url: url || '(blank/script)',
                frameName: frameName || '(none)',
                disposition,
                features: features || '(none)'
            });

            // Detect external app protocol links (e.g. slack://, zoommtg://, discord://, spotify://)
            if (isAppProtocolUrl(url)) {
                if (url.toLowerCase().startsWith('magnet:')) {
                    handleIncomingMagnet(url, contents).catch(() => {});
                    return { action: 'deny' };
                }
                debugLog('[Electron Main] setWindowOpenHandler launching app protocol:', url);
                shell.openExternal(url).catch(e => console.warn('[Main] shell.openExternal failed:', e.message));
                notifyAppProtocolLaunched(url);
                return { action: 'deny' };
            }

            const featLower = (features || '').toLowerCase();
            const hasNoOpener = featLower.includes('noopener') || featLower.includes('noreferrer');
            const hasPopupFeatures = typeof features === 'string' && /\b(width|height|popup)\s*=/i.test(features);
            const isAuthPopup = isLikelyAuthOrOAuthPopupUrl(url, frameName);
            const isExplicitPopupDisposition = disposition === 'new-window' || disposition === 'new-popup' || hasPopupFeatures;
            const isTabDisposition = (disposition === 'foreground-tab' || disposition === 'background-tab') && !hasPopupFeatures;

            const routeToNewTab = () => {
                if (url && url !== 'about:blank') {
                    const targetWin = getTargetWindow();
                    if (targetWin && !targetWin.isDestroyed()) {
                        targetWin.webContents.send('open-new-tab-url', { url, disposition, openerWebContentsId: contents.id });
                    }
                }
                return { action: 'deny' };
            };

            // Tab dispositions (and noopener/noreferrer links) route to a QBrowse tab unless this is an active OAuth popup needing window.opener
            if (hasNoOpener || (isTabDisposition && !isAuthPopup) || disposition === 'background-tab') {
                return routeToNewTab();
            }

            // Never hijack Librus navigations into a detached popup unless explicitly opened as a sized popup window
            if (isLibrusDomain(url) && !((disposition === 'new-window' || disposition === 'new-popup') && hasPopupFeatures)) {
                return routeToNewTab();
            }

            // Open a separate child popup window for explicit popup intents OR auth/OAuth flows requiring window.opener
            const shouldOpenAsPopupWindow = (isExplicitPopupDisposition && (hasPopupFeatures || isAuthPopup)) || (isAuthPopup && !hasNoOpener);

            if (shouldOpenAsPopupWindow) {
                let popupWidth = 800;
                let popupHeight = 760;
                if (features) {
                    const wMatch = features.match(/(?:^|,|\s)width=(\d+)/i);
                    const hMatch = features.match(/(?:^|,|\s)height=(\d+)/i);
                    if (wMatch && wMatch[1]) {
                        const parsedW = parseInt(wMatch[1], 10);
                        if (parsedW >= 320 && parsedW <= 1600) popupWidth = parsedW;
                    }
                    if (hMatch && hMatch[1]) {
                        const parsedH = parseInt(hMatch[1], 10);
                        if (parsedH >= 400 && parsedH <= 1400) popupHeight = parsedH;
                    }
                }
                debugLog('\x1b[32m[QBrowse Main] Allowing popup window for:\x1b[0m', {
                    url: url || '(blank/script)',
                    dimensions: `${popupWidth}x${popupHeight}`,
                    frameName: frameName || '(none)'
                });
                const resolvedPreloadPath = resolveWebviewPreloadPath();
                const sessionRegisteredPreloads = typeof contents.session?.getPreloadScripts === 'function'
                    ? contents.session.getPreloadScripts()
                    : [];
                const sessionLegacyPreloads = typeof contents.session?.getPreloads === 'function'
                    ? contents.session.getPreloads()
                    : [];
                const hasWebviewPreloadOnSession =
                    (Array.isArray(sessionRegisteredPreloads) && sessionRegisteredPreloads.some(s => s && typeof s.filePath === 'string' && path.basename(s.filePath).startsWith('webview_preload'))) ||
                    (Array.isArray(sessionLegacyPreloads) && sessionLegacyPreloads.some(p => typeof p === 'string' && path.basename(p).startsWith('webview_preload')));
                const popupWebPreferences = {
                    session: contents.session, // CRITICAL: share session with the caller webview for cookies & auth state
                    contextIsolation: true,
                    nodeIntegration: false,
                    additionalArguments: ['--is-oauth-popup']
                };
                if (!hasWebviewPreloadOnSession) {
                    popupWebPreferences.preload = resolvedPreloadPath;
                }
                return {
                    action: 'allow',
                    overrideBrowserWindowOptions: {
                        icon: resolveAppIconPath(),
                        width: popupWidth,
                        height: popupHeight,
                        minWidth: 420,
                        minHeight: 520,
                        frame: false,
                        titleBarStyle: 'hidden',
                        titleBarOverlay: false,
                        show: true,
                        roundedCorners: true,
                        hasShadow: true,
                        autoHideMenuBar: true,
                        backgroundColor: '#121214',
                        userAgent: CHROME_USER_AGENT,
                        webPreferences: popupWebPreferences
                    }
                };
            }

            // Normal browsing links (e.g. target="_blank" or general window.open) -> Route to a new tab in the caller's QBrowse window
            return routeToNewTab();
        });

        // Handle child windows created via window.open (e.g. OAuth popup windows)
        contents.on('did-create-window', (childWindow, details) => {
            if (!childWindow || childWindow.isDestroyed()) return;
            debugLog('\x1b[32m[QBrowse Main] Child OAuth Popup Window Created:\x1b[0m', {
                windowId: childWindow.id,
                url: details?.url || '(empty)'
            });
            try {
                childWindow.setMenuBarVisibility(false);
            } catch (_) {}
            childWindow.once('ready-to-show', () => {
                if (!childWindow.isDestroyed()) {
                    childWindow.show();
                    childWindow.focus();
                }
            });
            setTimeout(() => {
                if (childWindow && !childWindow.isDestroyed()) {
                    childWindow.show();
                    childWindow.focus();
                    childWindow.moveTop();
                }
            }, 60);

            childWindow.webContents.setUserAgent(cleanChromeUA);

            activeOAuthWindows.add(childWindow);
            childWindow.on('closed', () => activeOAuthWindows.delete(childWindow));

            // Force sleek, transparent-track scrollbar at the engine level for child OAuth windows
            const injectChildScrollbar = () => {
                if (!childWindow || childWindow.isDestroyed()) return;
                try {
                    childWindow.webContents.insertCSS(`
                        body {
                            padding-top: 54px !important;
                            box-sizing: border-box !important;
                        }
                        html {
                            box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.14) !important;
                            border-radius: 12px !important;
                        }
                        ::-webkit-scrollbar {
                            width: 6px !important;
                            height: 6px !important;
                        }
                        ::-webkit-scrollbar-track {
                            background: transparent !important;
                        }
                        ::-webkit-scrollbar-thumb {
                            background: rgba(120, 120, 130, 0.45) !important;
                            border-radius: 9999px !important;
                        }
                        ::-webkit-scrollbar-thumb:hover {
                            background: rgba(120, 120, 130, 0.75) !important;
                        }
                        ::-webkit-scrollbar-corner {
                            background: transparent !important;
                        }
                    `, { cssOrigin: 'user' });
                } catch (_) {}
            };

            const onChildReady = () => {
                if (!childWindow || childWindow.isDestroyed()) return;
                injectChildScrollbar();
                injectOAuthSmartDarkCSS(childWindow);
                syncOAuthWindowSmartDark(childWindow);
                try {
                    childWindow.webContents.send('init-oauth-popup-mode');
                } catch (_) {}
            };

            childWindow.webContents.on('dom-ready', onChildReady);
            childWindow.webContents.on('did-finish-load', onChildReady);
            childWindow.webContents.on('did-navigate', onChildReady);
            childWindow.webContents.on('did-navigate-in-page', onChildReady);

            // Native right-click context menu for OAuth popup window (Cut/Copy/Paste/Zoom/Navigation)
            childWindow.webContents.on('context-menu', (event, params) => {
                try {
                    const menu = new Menu();
                    if (params.isEditable) {
                        menu.append(new MenuItem({ label: 'Undo', role: 'undo' }));
                        menu.append(new MenuItem({ label: 'Redo', role: 'redo' }));
                        menu.append(new MenuItem({ type: 'separator' }));
                        menu.append(new MenuItem({ label: 'Cut', role: 'cut' }));
                        menu.append(new MenuItem({ label: 'Copy', role: 'copy' }));
                        menu.append(new MenuItem({ label: 'Paste', role: 'paste' }));
                        menu.append(new MenuItem({ label: 'Paste and Match Style', role: 'pasteAndMatchStyle' }));
                        menu.append(new MenuItem({ label: 'Select All', role: 'selectAll' }));
                    } else if (params.selectionText && params.selectionText.trim().length > 0) {
                        menu.append(new MenuItem({ label: 'Copy', role: 'copy' }));
                        menu.append(new MenuItem({ label: 'Select All', role: 'selectAll' }));
                    } else {
                        menu.append(new MenuItem({
                            label: 'Back',
                            enabled: childWindow.webContents.navigationHistory.canGoBack(),
                            click: () => childWindow.webContents.navigationHistory.goBack()
                        }));
                        menu.append(new MenuItem({
                            label: 'Forward',
                            enabled: childWindow.webContents.navigationHistory.canGoForward(),
                            click: () => childWindow.webContents.navigationHistory.goForward()
                        }));
                        menu.append(new MenuItem({
                            label: 'Reload',
                            accelerator: 'CmdOrCtrl+R',
                            click: () => childWindow.webContents.reload()
                        }));
                        menu.append(new MenuItem({ type: 'separator' }));
                        menu.append(new MenuItem({
                            label: 'Zoom In',
                            accelerator: 'CmdOrCtrl+Plus',
                            click: () => {
                                try {
                                    childWindow.webContents.send('oauth-zoom-command', 'in');
                                } catch (_) {}
                            }
                        }));
                        menu.append(new MenuItem({
                            label: 'Zoom Out',
                            accelerator: 'CmdOrCtrl+-',
                            click: () => {
                                try {
                                    childWindow.webContents.send('oauth-zoom-command', 'out');
                                } catch (_) {}
                            }
                        }));
                        menu.append(new MenuItem({
                            label: 'Actual Size',
                            accelerator: 'CmdOrCtrl+0',
                            click: () => {
                                try {
                                    childWindow.webContents.send('oauth-zoom-command', 'reset');
                                } catch (_) {}
                            }
                        }));
                    }
                    if (process.env.NODE_ENV === 'development' || !app.isPackaged) {
                        menu.append(new MenuItem({ type: 'separator' }));
                        menu.append(new MenuItem({
                            label: 'Inspect Element',
                            click: () => childWindow.webContents.inspectElement(params.x, params.y)
                        }));
                    }
                    menu.popup({ window: childWindow });
                } catch (e) {
                    console.warn('[OAuth Window ContextMenu] Error:', e);
                }
            });

            // Found-in-page handler for native search results
            childWindow.webContents.on('found-in-page', (event, result) => {
                if (childWindow && !childWindow.isDestroyed()) {
                    childWindow.webContents.send('oauth-found-in-page-result', {
                        activeMatchOrdinal: result.activeMatchOrdinal,
                        matches: result.matches,
                        finalUpdate: result.finalUpdate
                    });
                }
            });
        });

        // CRITICAL: Safely wrap executeJavaScript to prevent Ghostery and V8 from throwing fatal Unhandled Rejections during navigation!
        const originalExecute = contents.executeJavaScript;
        contents.executeJavaScript = function(code, userGesture) {
            try {
                return originalExecute.call(this, code, userGesture).catch(err => {
                    return null;
                });
            } catch (err) {
                return Promise.resolve(null);
            }
        };

        // CRITICAL: Safely wrap capturePage to prevent UnknownVizError when webviews are not compositing
        const originalCapturePage = contents.capturePage;
        if (typeof originalCapturePage === 'function') {
            contents.capturePage = function(rect) {
                try {
                    return originalCapturePage.call(this, rect).catch(() => null);
                } catch (_) {
                    return Promise.resolve(null);
                }
            };
        }

        // CRITICAL: Safely wrap loadURL to gracefully absorb ERR_ABORTED (-3), ERR_FAILED (-2), and any navigation rejections
        const originalLoadURL = contents.loadURL;
        contents.loadURL = function(url, options) {
            try {
                return originalLoadURL.call(this, url, options).catch(err => {
                    const isAborted = err && (
                        err.errno === -3 || 
                        err.code === 'ERR_ABORTED' || 
                        String(err.message || '').includes('-3') || 
                        String(err.message || '').includes('ERR_ABORTED')
                    );
                    if (!isAborted) {
                        console.warn('[Electron Main] loadURL absorbed navigation error:', err?.code || err?.message || err);
                    }
                    return Promise.resolve();
                });
            } catch (err) {
                console.warn('[Electron Main] loadURL absorbed sync error:', err?.code || err?.message || err);
                return Promise.resolve();
            }
        };

        // Prevent website beforeunload handlers from silently freezing navigation in guest webviews
        contents.on('will-prevent-unload', (event) => {
            event.preventDefault();
        });

        // Intelligent Background Throttling:
        // Throttle inactive background webviews to prevent CPU/GPU drains and battery drain,
        // but automatically unthrottle whenever media (YouTube, Spotify, etc.) starts playing.
        if (contents.getType() === 'webview') {
            contents.on('will-navigate', (event, navUrl) => {
                if (navUrl && navUrl.startsWith('qbrowse://') && !navUrl.startsWith('qbrowse://ai')) {
                    event.preventDefault();
                    return;
                }
                if (shouldInterceptUserscriptInstall() && isUserscriptInstallUrl(navUrl) && !rawUserscriptDownloadBypass.has(navUrl)) {
                    event.preventDefault();
                    tryInterceptUserscriptInstall(navUrl, contents).then((handled) => {
                        if (!handled && !contents.isDestroyed()) {
                            rawUserscriptDownloadBypass.add(navUrl);
                            setTimeout(() => rawUserscriptDownloadBypass.delete(navUrl), 5000);
                            contents.loadURL(navUrl).catch(() => {});
                        }
                    });
                    return;
                }
                if (isAppProtocolUrl(navUrl)) {
                    event.preventDefault();
                    if (navUrl.toLowerCase().startsWith('magnet:')) {
                        handleIncomingMagnet(navUrl, contents).catch(() => {});
                        return;
                    }
                    debugLog('[Electron Main] webview will-navigate launching app protocol:', navUrl);
                    shell.openExternal(navUrl).catch(e => console.warn('[Main] shell.openExternal failed:', e.message));
                    notifyAppProtocolLaunched(navUrl);
                    return;
                }
            });
            contents.on('will-redirect', (event, redirectUrl) => {
                if (isAppProtocolUrl(redirectUrl)) {
                    event.preventDefault();
                    if (redirectUrl.toLowerCase().startsWith('magnet:')) {
                        handleIncomingMagnet(redirectUrl, contents).catch(() => {});
                        return;
                    }
                    debugLog('[Electron Main] webview will-redirect launching app protocol:', redirectUrl);
                    shell.openExternal(redirectUrl).catch(e => console.warn('[Main] shell.openExternal failed:', e.message));
                    notifyAppProtocolLaunched(redirectUrl);
                    return;
                }
            });
            contents.on('will-frame-navigate', (event) => {
                const targetUrl = event.url;
                if (isAppProtocolUrl(targetUrl)) {
                    event.preventDefault();
                    if (targetUrl.toLowerCase().startsWith('magnet:')) {
                        handleIncomingMagnet(targetUrl, contents).catch(() => {});
                        return;
                    }
                    debugLog('[Electron Main] webview will-frame-navigate launching app protocol:', targetUrl);
                    shell.openExternal(targetUrl).catch(e => console.warn('[Main] shell.openExternal failed:', e.message));
                    notifyAppProtocolLaunched(targetUrl);
                    return;
                }
            });
            try {
                const effectiveScheme = getEffectiveColorScheme();
                contents.setBackgroundColor(effectiveScheme === 'dark' ? '#121212' : '#ffffff');
            } catch (_) {}

            // Throttle hidden/background webviews aggressively unless actively playing media or in Ultra mode
            contents.setBackgroundThrottling(perfMode !== 'ultra');
            contents.on('media-started-playing', () => {
                try { if (!contents.isDestroyed()) contents.setBackgroundThrottling(false); } catch (_) {}
            });
            contents.on('media-paused', () => {
                try {
                    if (!contents.isDestroyed() && lastAppliedPerformanceTier !== 'ultra' && perfMode !== 'ultra') {
                        contents.setBackgroundThrottling(true);
                    }
                } catch (_) {}
            });
        } else {
            // Main application window stays unthrottled for UI responsiveness
            contents.setBackgroundThrottling(false);
        }

        // Apply clean Chrome User-Agent for webviews and popup windows
        if (contents.getType() === 'webview' || (contents.getType() === 'window' && contents !== mainWindow?.webContents)) {
            contents.setUserAgent(cleanChromeUA);
        }

        contents.on('render-process-gone', (event, details) => {
            console.warn(`[Electron Main] render-process-gone on webContents (${contents.id}, type: ${contents.getType()}): `, details);
        });

        // Track active webview URL and dynamically inject site-specific adblock cosmetic filters
        if (contents.getType() === 'webview') {
            const injectCosmeticsNow = (url) => {
                const targetUrl = url || contents.getURL() || latestActiveWebviewUrl;
                if (targetUrl && targetUrl !== 'about:blank') {
                    adblockEngine.injectCosmetics(contents, targetUrl, settingsStore);
                }
            };
            const resolveWebviewProfileId = () => {
                try {
                    const ses = contents.session;
                    if (!ses) return 'default';
                    if (ses === session.fromPartition('ghost') || ses === session.fromPartition('tor')) {
                        return null;
                    }
                    for (const pid of Object.keys(extensionEngine.registry || {})) {
                        if (ses === session.fromPartition(extensionEngine.getProfilePartition(pid))) {
                            return pid;
                        }
                    }
                    return 'default';
                } catch (_) {
                    return 'default';
                }
            };

            contents.on('did-start-navigation', (event, url, isInPlace, isMainFrame) => {
                if (isMainFrame !== false && url && url !== 'about:blank') {
                    latestActiveWebviewUrl = url;
                    const pid = resolveWebviewProfileId();
                    if (pid) {
                        extensionEngine.notifyNavigation(pid, 'did-start-navigation', {
                            tabId: contents.id,
                            url,
                            isInPlace,
                            isMainFrame
                        });
                    }
                }
            });
            contents.on('did-navigate', (event, url) => {
                if (url && url !== 'about:blank') {
                    latestActiveWebviewUrl = url;
                    injectCosmeticsNow(url);
                    const pid = resolveWebviewProfileId();
                    if (pid) {
                        extensionEngine.notifyNavigation(pid, 'did-navigate', {
                            tabId: contents.id,
                            url,
                            isMainFrame: true
                        });
                    }
                    const isPrivateSpace = isGhostOrTorSession(contents.session);
                    userscriptEngine.injectForWebContents(contents, url, 'document-start', { isPrivateSpace }).catch(() => {});
                }
            });
            contents.on('did-navigate-in-page', (event, url, isMainFrame) => {
                if (isMainFrame === false) return;
                if (url && url !== 'about:blank') {
                    latestActiveWebviewUrl = url;
                    injectCosmeticsNow(url);
                    const pid = resolveWebviewProfileId();
                    if (pid) {
                        extensionEngine.notifyNavigation(pid, 'did-navigate-in-page', {
                            tabId: contents.id,
                            url,
                            isMainFrame: true
                        });
                    }
                }
            });
            contents.on('dom-ready', () => {
                injectCosmeticsNow();
                const pid = resolveWebviewProfileId();
                const url = contents.getURL() || '';
                if (pid && url && url !== 'about:blank') {
                    extensionEngine.notifyNavigation(pid, 'dom-ready', {
                        tabId: contents.id,
                        url,
                        isMainFrame: true
                    });
                }
                if (url && url !== 'about:blank') {
                    const isPrivateSpace = isGhostOrTorSession(contents.session);
                    userscriptEngine.injectForWebContents(contents, url, 'document-end', { isPrivateSpace }).catch(() => {});
                }
            });
            contents.on('did-finish-load', () => {
                const pid = resolveWebviewProfileId();
                const url = contents.getURL() || '';
                if (pid && url && url !== 'about:blank') {
                    extensionEngine.notifyNavigation(pid, 'did-finish-load', {
                        tabId: contents.id,
                        url,
                        isMainFrame: true
                    });
                }
                if (url && url !== 'about:blank') {
                    const isPrivateSpace = isGhostOrTorSession(contents.session);
                    userscriptEngine.injectForWebContents(contents, url, 'document-idle', { isPrivateSpace }).catch(() => {});
                }
            });
        }

        contents.on('before-input-event', (event, input) => {
            if (
                input.type === 'keyDown' &&
                input.key === 'Escape' &&
                !input.control && !input.alt && !input.meta &&
                contents.getType() === 'webview'
            ) {
                const currentUrl = typeof contents.getURL === 'function' ? contents.getURL() : '';
                if (currentUrl.startsWith('chrome-extension://')) {
                    event.preventDefault();
                    const hostWin = (contents.hostWebContents && BrowserWindow.fromWebContents(contents.hostWebContents)) || mainWindow;
                    if (hostWin && !hostWin.isDestroyed() && hostWin.webContents && !hostWin.webContents.isDestroyed()) {
                        hostWin.webContents.send('ext-webview-escape', {
                            webContentsId: contents.id,
                            url: currentUrl
                        });
                    }
                    return;
                }
            }
            const selfWin = BrowserWindow.fromWebContents(contents);
            if (selfWin && !selfWin.isDestroyed() && activeOAuthWindows.has(selfWin)) {
                if (input.type === 'keyDown') {
                    const isCmdOrCtrl = input.control || input.meta;
                    const keyLower = String(input.key || '').toLowerCase();
                    const codeRaw = String(input.code || '');

                    if (isCmdOrCtrl) {
                        if (keyLower === '+' || keyLower === '=' || keyLower === 'add' || codeRaw === 'Equal' || codeRaw === 'NumpadAdd') {
                            event.preventDefault();
                            try { selfWin.webContents.send('oauth-zoom-command', 'in'); } catch (_) {}
                            return;
                        }
                        if (keyLower === '-' || keyLower === '_' || keyLower === 'subtract' || codeRaw === 'Minus' || codeRaw === 'NumpadSubtract') {
                            event.preventDefault();
                            try { selfWin.webContents.send('oauth-zoom-command', 'out'); } catch (_) {}
                            return;
                        }
                        if (keyLower === '0' || codeRaw === 'Digit0' || codeRaw === 'Numpad0') {
                            event.preventDefault();
                            try { selfWin.webContents.send('oauth-zoom-command', 'reset'); } catch (_) {}
                            return;
                        }
                        if (keyLower === 'w') {
                            event.preventDefault();
                            try { selfWin.close(); } catch (_) {}
                            return;
                        }
                        if (keyLower === 'r') {
                            event.preventDefault();
                            try { selfWin.webContents.reload(); } catch (_) {}
                            return;
                        }
                    }
                    if (input.key === 'F5' || keyLower === 'f5') {
                        event.preventDefault();
                        try { selfWin.webContents.reload(); } catch (_) {}
                        return;
                    }
                }
                // Never forward OAuth window events to mainWindow!
                return;
            }

            const targetWin = getTargetWindow();
            if (!targetWin || targetWin.isDestroyed()) return;

            const ctrlKeyLower = String(input.key || '').toLowerCase();
            const ctrlCodeLower = String(input.code || '').toLowerCase();
            const isCtrlOrMetaInput = ctrlKeyLower === 'control' || ctrlKeyLower === 'meta' ||
                                      ctrlCodeLower.startsWith('control') || ctrlCodeLower.startsWith('meta');
            const isTabInput = ctrlCodeLower === 'tab' || ctrlKeyLower === 'tab' || ctrlKeyLower === 'iso_left_tab' || ctrlKeyLower === 'backtab';
            if (isCtrlOrMetaInput) {
                if (input.type === 'keyUp') {
                    targetWin.__qbrowsePhysicalCtrlDown = false;
                    stopSwitcherCtrlReleaseWatchdog(targetWin);
                    syncPhysicalCtrlToWindowWebviews(targetWin, false);
                } else if (input.type === 'keyDown' && !input.isAutoRepeat) {
                    targetWin.__qbrowsePhysicalCtrlDown = true;
                    syncPhysicalCtrlToWindowWebviews(targetWin, true);
                }
            }

            if (input.type === 'keyUp') {
                if (isCtrlOrMetaInput || (!input.control && !input.meta && (isTabInput || targetWin.__qbrowsePhysicalCtrlDown))) {
                    targetWin.__qbrowsePhysicalCtrlDown = false;
                    stopSwitcherCtrlReleaseWatchdog(targetWin);
                    syncPhysicalCtrlToWindowWebviews(targetWin, false);
                    try {
                        targetWin.webContents.send('global-keyup', {
                            key: input.key,
                            code: input.code,
                            control: Boolean(input.control),
                            meta: Boolean(input.meta)
                        });
                    } catch (e) {}
                }
                return;
            }

            if (input.type === 'keyDown' && isTabInput && input.control && !input.meta && !input.alt) {
                event.preventDefault();
                targetWin.__qbrowsePhysicalCtrlDown = true;
                if (!input.isAutoRepeat) {
                    if (targetWin && contents !== targetWin.webContents) {
                        try {
                            targetWin.webContents.focus();
                        } catch (_) {}
                    }
                    try {
                        targetWin.webContents.send('global-shortcut', {
                            shortcut: 'cmd+tab',
                            shift: Boolean(input.shift),
                            alt: false
                        });
                    } catch (e) {}
                    startSwitcherCtrlReleaseWatchdog(targetWin);
                }
                return;
            }

            if (input.type === 'keyDown' && targetWin.__qbrowsePhysicalCtrlDown && !input.control && !input.meta) {
                emitCtrlReleasedForWindow(targetWin);
            }

            // If event originates from mainWindow itself, mainWindow's React DOM listeners handle it.
            // Skipping here prevents double-dispatching shortcuts (such as double Tab cycling).
            if (targetWin && contents === targetWin.webContents) {
                return;
            }

            if (input.type !== 'keyDown') return;

            // Shift+Escape -> Task Manager
            if (input.shift && (input.key === 'Escape' || input.key === 'escape')) {
                event.preventDefault();
                try {
                    targetWin.webContents.send('global-shortcut', { shortcut: 'shift+escape', shift: true });
                } catch(e) {}
                return;
            }

            // Alt+Left / Alt+Right -> History Navigation
            if (input.alt && (input.key === 'ArrowLeft' || input.key === 'ArrowRight')) {
                event.preventDefault();
                try {
                    targetWin.webContents.send('global-shortcut', { 
                        shortcut: input.key === 'ArrowLeft' ? 'alt+arrowleft' : 'alt+arrowright', 
                        shift: false 
                    });
                } catch(e) {}
                return;
            }

            const isCmdOrCtrl = input.control || input.meta;
            const keyRaw = String(input.key || '');
            const keyLower = keyRaw.toLowerCase();
            const codeRaw = String(input.code || '');

            // F5 Reload (F5 = Reload, Shift+F5 / Ctrl+F5 = Hard Reload)
            if (keyRaw === 'F5' || keyLower === 'f5' || codeRaw === 'F5') {
                event.preventDefault();
                try {
                    targetWin.webContents.send('global-shortcut', {
                        shortcut: 'f5',
                        shift: Boolean(input.shift || isCmdOrCtrl),
                        alt: Boolean(input.alt)
                    });
                } catch(e) {}
                return;
            }

            if (isCmdOrCtrl || keyRaw === 'F1' || keyRaw === 'F11' || keyRaw === 'F12' || keyRaw === 'Escape' || keyRaw === 'F3' || keyRaw === 'F7') {
                let shortcut = null;
                if (isCmdOrCtrl) {
                    // Normalize zoom keys by physical key code so Ctrl++/- and Ctrl+Alt++/- always overrule websites
                    if (
                        keyLower === '+' ||
                        keyLower === '=' ||
                        keyLower === 'add' ||
                        codeRaw === 'Equal' ||
                        codeRaw === 'NumpadAdd'
                    ) {
                        shortcut = 'cmd++';
                    } else if (
                        keyLower === '-' ||
                        keyLower === '_' ||
                        keyLower === 'subtract' ||
                        codeRaw === 'Minus' ||
                        codeRaw === 'NumpadSubtract'
                    ) {
                        shortcut = 'cmd+-';
                    } else if (
                        keyLower === '0' ||
                        codeRaw === 'Digit0' ||
                        codeRaw === 'Numpad0'
                    ) {
                        shortcut = 'cmd+0';
                    } else if (codeRaw === 'Backslash') {
                        shortcut = 'cmd+\\';
                    } else if (isCmdOrCtrl && input.alt && codeRaw === 'KeyF') {
                        shortcut = 'cmd+f';
                    } else if (keyLower) {
                        if (keyLower.length === 1 && keyLower.charCodeAt(0) > 127 && /^Key[A-Z]$/.test(codeRaw)) {
                            shortcut = `cmd+${codeRaw.slice(3).toLowerCase()}`;
                        } else {
                            shortcut = `cmd+${keyLower}`;
                        }
                    }
                } else if (keyRaw === 'F1' || keyRaw === 'F11' || keyRaw === 'F12' || keyRaw === 'Escape' || keyRaw === 'F3' || keyRaw === 'F7') {
                    shortcut = keyLower;
                }

                if (shortcut) {
                    if (shortcut === 'escape') {
                        // Notify renderer so any active QBrowse overlays (modals, omnibox, popovers) are dismissed
                        try {
                            targetWin.webContents.send('global-shortcut', { shortcut: 'escape', shift: input.shift });
                        } catch(e) {}
                        // CRITICAL: Do not preventDefault or steal focus on escape!
                        return;
                    }

                    // Zoom & Reload shortcuts: overrule websites WITHOUT stealing focus away from the active webview!
                    if (shortcut === 'cmd++' || shortcut === 'cmd+-' || shortcut === 'cmd+=' || shortcut === 'cmd+0' || shortcut === 'cmd+r') {
                        event.preventDefault();
                        try {
                            targetWin.webContents.send('global-shortcut', {
                                shortcut,
                                shift: Boolean(input.shift),
                                alt: Boolean(input.alt)
                            });
                        } catch(e) {}
                        return;
                    }

                    // Ctrl/Cmd+Shift+C -> Copy Current Tab URL (prevent DevTools Inspect Element hijack)
                    if (shortcut === 'cmd+c' && input.shift && !input.alt) {
                        event.preventDefault();
                        try {
                            targetWin.webContents.send('global-shortcut', {
                                shortcut: 'cmd+c',
                                shift: true,
                                alt: false
                            });
                        } catch(e) {}
                        return;
                    }

                    const overrideKeys = [
                        'cmd+w', 'cmd+t', 'cmd+k', 'cmd+1', 'cmd+2', 'cmd+3', 
                        'cmd+n', 'cmd+p', 'cmd+e', 'cmd+b', 'cmd+j', 'cmd+f', 'cmd+h', 
                        'cmd+l', 'cmd+y', 'cmd+\\', 'cmd+|', 'cmd+d', 'cmd+[', 'cmd+]',
                        'cmd+s', 'cmd+m', 'cmd+,', 'f1', 'f11', 'f12', 'f3', 'f7'
                    ];

                    if (overrideKeys.includes(shortcut)) {
                        event.preventDefault();
                        targetWin.focus();
                        targetWin.webContents.focus();
                        setTimeout(() => {
                            if (!targetWin || targetWin.isDestroyed()) return;
                            try {
                                targetWin.webContents.send('global-shortcut', { shortcut, shift: input.shift, alt: input.alt });
                            } catch(e) {}
                        }, 10);
                    }
                }
            }
        });
    });

app.on('browser-window-created', (event, win) => {
    if (!browserWindows.has(win)) {
        try {
            attachWindowsCtrlReleaseHook(win);
            win.setMenuBarVisibility(false);
            win.setIcon(resolveAppIconPath());
            win.on('blur', () => {
                if (!win.isDestroyed()) {
                    emitCtrlReleasedForWindow(win);
                }
            });
            win.on('closed', () => {
                win.__qbrowsePhysicalCtrlDown = false;
                stopSwitcherCtrlReleaseWatchdog(win);
            });
        } catch(e) {}
    }
});

const { createHeadersPrivacy } = require('./main/headersPrivacy.cjs');
const {
    configuredSessions,
    setupHeadersHandler
} = createHeadersPrivacy({
    webContents,
    get settingsStore() { return settingsStore; },
    get localDialogPort() { return localDialogPort; },
    get latestActiveWebviewUrl() { return latestActiveWebviewUrl; },
    isGoogleAuthUrl,
    CHROME_VERSION,
    CHROME_USER_AGENT,
    extensionDnrEngine,
    getEffectiveColorScheme,
    isUrlExcludedFromDarkMode,
    resolveSmartDarkConfig
});
app.setName('QBrowse');
app.setAppUserModelId('com.qbrowse.app');

ipcMain.on('switcher-closed', (event) => {
    try {
        const win = BrowserWindow.fromWebContents(event.sender);
        if (win && !win.isDestroyed()) {
            stopSwitcherCtrlReleaseWatchdog(win);
        }
    } catch (_) {}
});

// IPC handler to safely recover guest webview input focus after host overlays/menus close
ipcMain.on('webview-recover-focus', (event, webContentsId) => {
    try {
        if (!webContentsId) return;
        const targetContents = webContents.fromId(webContentsId);
        if (targetContents && !targetContents.isDestroyed()) {
            targetContents.focus();
        }
    } catch (_) {}
});

// IPC handler to keep background color / nativeTheme color scheme synced on webviews
ipcMain.on('set-webview-color-scheme', (event, { webContentsId, colorScheme }) => {
    try {
        if (!webContentsId) return;
        const targetContents = webContents.fromId(webContentsId);
        if (targetContents && !targetContents.isDestroyed()) {
            const scheme = colorScheme || getEffectiveColorScheme();
            try {
                targetContents.setBackgroundColor(scheme === 'dark' ? '#121212' : '#ffffff');
            } catch (_) {}
        }
    } catch (_) {}
});

ipcMain.on('sync-theme-source', (event, theme) => {
    try {
        currentAppTheme = (theme === 'light' || theme === 'dark' || theme === 'system') ? theme : 'system';
        _lastOsDarkModeCheck = 0; // force fresh OS check
        syncNativeThemeSource();
        const effectiveScheme = getEffectiveColorScheme();
        const bgColor = effectiveScheme === 'dark' ? '#121212' : '#ffffff';
        const { isForceDark, exclusions } = resolveSmartDarkConfig();
        for (const wc of webContents.getAllWebContents()) {
            if (!wc.isDestroyed() && wc.getType() === 'webview') {
                try {
                    const url = wc.getURL() || '';
                    const isExcluded = isUrlExcludedFromDarkMode(url, exclusions);
                    const targetScheme = (isForceDark && !isExcluded) ? 'dark' : effectiveScheme;
                    wc.setBackgroundColor(targetScheme === 'dark' ? '#121212' : bgColor);
                } catch (_) {}
            }
        }
    } catch (e) {
        console.warn('[Main] sync-theme-source error:', e);
    }
});

ipcMain.handle('get-system-theme', () => {
    try {
        return { shouldUseDarkColors: nativeTheme.shouldUseDarkColors };
    } catch (_) {
        return { shouldUseDarkColors: true };
    }
});

// Verification helper that checks file existence, size, and calculates SHA-256 checksum
async function verifyAndChecksumFile(filePath, expectedBytes = 0) {
    try {
        if (!filePath || typeof filePath !== 'string') {
            return { verified: false, error: 'Invalid file path' };
        }
        if (!fsSync.existsSync(filePath)) {
            return { verified: false, error: 'File does not exist on disk' };
        }
        const stat = fsSync.statSync(filePath);
        if (stat.size === 0 && expectedBytes > 0) {
            return { verified: false, size: 0, error: 'Downloaded file is empty (0 bytes)' };
        }
        if (expectedBytes > 0 && stat.size < expectedBytes) {
            return { verified: false, size: stat.size, error: `Incomplete download (${stat.size}/${expectedBytes} bytes)` };
        }

        const hash = crypto.createHash('sha256');
        const stream = fsSync.createReadStream(filePath);
        await new Promise((resolve, reject) => {
            stream.on('data', chunk => hash.update(chunk));
            stream.on('end', resolve);
            stream.on('error', reject);
        });
        const checksum = hash.digest('hex');

        return {
            verified: true,
            size: stat.size,
            checksum,
            algorithm: 'SHA-256',
            verifiedAt: Date.now()
        };
    } catch (err) {
        console.error('[Download Verification] Error:', err);
        return {
            verified: false,
            error: err?.message || 'Verification failed'
        };
    }
}

const activeDownloadItems = new Map();
const inFlightDownloadPaths = new Set();
let downloadIdSeq = 0;

function resolveUniqueDownloadPath(targetDir, rawFileName) {
    const safeName = (rawFileName || 'download').replace(/[<>:"/\\|?*\x00-\x1f]/g, '_') || 'download';
    const ext = path.extname(safeName);
    const base = ext ? safeName.slice(0, -ext.length) : safeName;
    for (let idx = 0; idx < 9999; idx++) {
        const candidateName = idx === 0 ? safeName : `${base} (${idx})${ext}`;
        const candidatePath = path.join(targetDir, candidateName);
        const key = candidatePath.toLowerCase();
        if (!inFlightDownloadPaths.has(key) && !fsSync.existsSync(candidatePath)) {
            return candidatePath;
        }
    }
    return path.join(targetDir, `${base}_${Date.now()}${ext}`);
}

function setupDownloadHandler(sess) {
    if (!sess) return;
    sess.on('will-download', (event, item, webContents) => {
        const dlUrl = item.getURL();
        const dlFile = item.getFilename();
        if (
            shouldInterceptUserscriptInstall() &&
            (isUserscriptInstallUrl(dlUrl) || /\.user\.js$/i.test(dlFile || '')) &&
            !rawUserscriptDownloadBypass.has(dlUrl)
        ) {
            event.preventDefault();
            tryInterceptUserscriptInstall(dlUrl, webContents).then((handled) => {
                if (!handled && webContents && !webContents.isDestroyed()) {
                    rawUserscriptDownloadBypass.add(dlUrl);
                    setTimeout(() => rawUserscriptDownloadBypass.delete(dlUrl), 5000);
                    webContents.downloadURL(dlUrl);
                }
            });
            return;
        }
        const id = `dl_${Date.now()}_${++downloadIdSeq}_${crypto.randomBytes(3).toString('hex')}`;
        activeDownloadItems.set(id, item);
        const rawFileName = item.getFilename();
        const totalBytes = item.getTotalBytes();
        const url = item.getURL();

        let defaultDownloads = '';
        try {
            defaultDownloads = app.getPath('downloads');
        } catch (_) {
            defaultDownloads = path.join(os.homedir(), 'Downloads');
        }
        let targetDir = settingsStore.downloadsPath || defaultDownloads;

        if (settingsStore.groupDownloads !== false) {
            const ext = path.extname(rawFileName).toLowerCase().replace('.', '');
            let sub = '';
            if (['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'bmp', 'ico', 'avif'].includes(ext)) sub = 'Images';
            else if (['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'txt', 'rtf', 'csv', 'md'].includes(ext)) sub = 'Documents';
            else if (['zip', 'rar', '7z', 'tar', 'gz', 'bz2', 'iso', 'xz', '7zip'].includes(ext)) sub = 'Archives';
            else if (['exe', 'msi', 'dmg', 'pkg', 'deb', 'rpm', 'apk'].includes(ext)) sub = 'Programs';
            else if (['mp4', 'mkv', 'avi', 'mov', 'webm', 'mp3', 'wav', 'flac', 'ogg', 'm4a'].includes(ext)) sub = 'Media';
            else if (['torrent'].includes(ext)) sub = 'Torrents';

            if (sub) {
                targetDir = path.join(targetDir, sub);
                try {
                    if (!fsSync.existsSync(targetDir)) fsSync.mkdirSync(targetDir, { recursive: true });
                } catch (_) {}
            }
        }

        const askSave = settingsStore.askSave === true;
        const targetFilePath = askSave
            ? path.join(targetDir, rawFileName)
            : resolveUniqueDownloadPath(targetDir, rawFileName);
        const fileName = path.basename(targetFilePath);
        let reservedPathKey = null;

        if (!askSave) {
            reservedPathKey = targetFilePath.toLowerCase();
            inFlightDownloadPaths.add(reservedPathKey);
            try {
                item.setSavePath(targetFilePath);
            } catch(e) {}
        } else {
            item.setSaveDialogOptions({
                title: `Save ${rawFileName} - QBrowse`,
                defaultPath: targetFilePath
            });
        }

        const urlChain = typeof item.getURLChain === 'function' ? item.getURLChain() : [url];
        const webContentsId = webContents ? webContents.id : null;
        let canGoBack = false;
        let webContentsUrl = '';
        if (webContents && !webContents.isDestroyed()) {
            try {
                if (webContents.navigationHistory && typeof webContents.navigationHistory.canGoBack === 'function') {
                    canGoBack = webContents.navigationHistory.canGoBack();
                } else if (typeof webContents.canGoBack === 'function') {
                    canGoBack = webContents.canGoBack();
                }
                webContentsUrl = typeof webContents.getURL === 'function' ? webContents.getURL() : '';
            } catch (_) {}
        }

        const targetDownloadWin = resolvePermissionTargetWindow(webContents) || mainWindow;
        const sendDownloadEvent = (channel, payload) => {
            if (targetDownloadWin && !targetDownloadWin.isDestroyed() && targetDownloadWin.webContents && !targetDownloadWin.webContents.isDestroyed()) {
                targetDownloadWin.webContents.send(channel, payload);
            } else if (mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents && !mainWindow.webContents.isDestroyed()) {
                mainWindow.webContents.send(channel, payload);
            }
        };

        sendDownloadEvent('download-started', { 
            id, 
            fileName, 
            totalBytes, 
            url, 
            urlChain, 
            webContentsId, 
            canGoBack, 
            webContentsUrl 
        });

        let lastDownloadUpdateTime = Date.now();
        let lastReceivedBytes = 0;
        let currentSpeedBytesPerSec = 0;
        let isDownloadFinished = false;

        const emitDownloadProgress = () => {
            if (isDownloadFinished) return;
            try {
                if (item.isPaused()) {
                    currentSpeedBytesPerSec = 0;
                    sendDownloadEvent('download-updated', { id, state: 'paused', speedBytesPerSec: 0 });
                    return;
                }
                const now = Date.now();
                const receivedBytes = item.getReceivedBytes();
                const timeDiff = (now - lastDownloadUpdateTime) / 1000;
                if (timeDiff >= 0.18) {
                    const instant = Math.max(0, (receivedBytes - lastReceivedBytes) / timeDiff);
                    currentSpeedBytesPerSec = currentSpeedBytesPerSec > 0
                        ? (0.65 * instant + 0.35 * currentSpeedBytesPerSec)
                        : instant;
                    lastDownloadUpdateTime = now;
                    lastReceivedBytes = receivedBytes;
                }
                sendDownloadEvent('download-updated', {
                    id,
                    state: 'progressing',
                    receivedBytes,
                    speedBytesPerSec: currentSpeedBytesPerSec
                });
            } catch (_) {}
        };

        const speedTicker = setInterval(emitDownloadProgress, 200);

        item.on('updated', (event, state) => {
            if (isDownloadFinished) return;
            if (state === 'interrupted') {
                sendDownloadEvent('download-updated', { id, state: 'interrupted', speedBytesPerSec: 0 });
            } else if (state === 'progressing') {
                emitDownloadProgress();
            }
        });

        item.once('done', async (event, state) => {
            clearInterval(speedTicker);
            activeDownloadItems.delete(id);
            if (reservedPathKey) {
                inFlightDownloadPaths.delete(reservedPathKey);
            }
            isDownloadFinished = true;
            const savePath = item.getSavePath();
            let verificationResult = { verified: false };
            let finalState = state;

            if (state === 'cancelled' || (state === 'completed' && !savePath)) {
                finalState = 'cancelled';
            } else if (state === 'completed' && savePath) {
                // Short yield to ensure OS file system flush
                await new Promise(r => setTimeout(r, 60));
                verificationResult = await verifyAndChecksumFile(savePath, totalBytes);
                if (!verificationResult.verified) {
                    console.warn('[Download Verification] File verification failed for:', savePath, verificationResult.error);
                    finalState = 'interrupted';
                } else {
                    debugLog(`[Download Verification] Verified: ${fileName} (${verificationResult.size} bytes, SHA-256: ${verificationResult.checksum.slice(0, 12)}...)`);
                }
            }

            sendDownloadEvent('download-done', { 
                id, 
                state: finalState, 
                savePath: finalState === 'cancelled' ? '' : savePath,
                verified: finalState === 'completed' ? verificationResult.verified : false,
                checksum: finalState === 'completed' ? (verificationResult.checksum || null) : null,
                algorithm: verificationResult.algorithm || 'SHA-256',
                actualBytes: finalState === 'cancelled' ? 0 : (verificationResult.size ?? item.getReceivedBytes()),
                speedBytesPerSec: 0,
                error: finalState === 'cancelled' ? 'Download cancelled' : (verificationResult.error || null),
                verifiedAt: verificationResult.verifiedAt || null
            });

            if (
                finalState === 'completed' &&
                savePath &&
                savePath.toLowerCase().endsWith('.torrent') &&
                settingsStore.builtInTorrentEnabled !== false
            ) {
                if (sess === session.fromPartition('persist:tor')) {
                    const targetWin = resolvePermissionTargetWindow(webContents) || mainWindow;
                    if (targetWin && !targetWin.isDestroyed()) {
                        targetWin.webContents.send('torrent-tor-blocked', { fileName, url });
                    }
                } else {
                    handleIncomingTorrentFile(savePath, fileName, webContents).catch(() => {});
                }
            }
        });
    });
}

function isInternalAppShellWebContents(wc) {
    if (!wc || (typeof wc.isDestroyed === 'function' && wc.isDestroyed())) return false;
    if (typeof wc.getType === 'function' && wc.getType() === 'webview') return false;
    if (wc.hostWebContents) return false;
    try {
        const win = BrowserWindow.fromWebContents(wc);
        if (!win || win.isDestroyed() || activeOAuthWindows.has(win)) return false;
        return browserWindows.has(win) || win === mainWindow;
    } catch (_) {
        return false;
    }
}

function isTrustedAppShellSender(event) {
    if (!event || !event.sender) return false;
    if (!isInternalAppShellWebContents(event.sender)) return false;
    if (event.senderFrame && event.sender.mainFrame && event.senderFrame !== event.sender.mainFrame) {
        return false;
    }
    return true;
}

function assertTrustedAppShell(event, channelName = '') {
    if (!isTrustedAppShellSender(event)) {
        console.warn(`[Security] Blocked unauthorized IPC call${channelName ? ` (${channelName})` : ''} from non-shell webContents.`);
        throw new Error('Unauthorized IPC sender');
    }
}

function resolvePermissionTargetWindow(wc) {
    try {
        if (wc && (typeof wc.isDestroyed !== 'function' || !wc.isDestroyed())) {
            if (wc.hostWebContents && !wc.hostWebContents.isDestroyed()) {
                const hostWin = BrowserWindow.fromWebContents(wc.hostWebContents);
                if (hostWin && !hostWin.isDestroyed() && !activeOAuthWindows.has(hostWin)) return hostWin;
            }
            const selfWin = BrowserWindow.fromWebContents(wc);
            if (selfWin && !selfWin.isDestroyed() && !activeOAuthWindows.has(selfWin)) return selfWin;
        }
        const focused = BrowserWindow.getFocusedWindow();
        if (focused && !focused.isDestroyed() && !activeOAuthWindows.has(focused)) return focused;
        if (mainWindow && !mainWindow.isDestroyed()) return mainWindow;
        return Array.from(browserWindows).find(w => w && !w.isDestroyed()) || null;
    } catch (_) {
        return (mainWindow && !mainWindow.isDestroyed()) ? mainWindow : null;
    }
}

async function ensureMacOSMediaAccess(keys) {
    if (process.platform !== 'darwin' || !systemPreferences || typeof systemPreferences.askForMediaAccess !== 'function') {
        return true;
    }
    const mediaTypes = [];
    if (Array.isArray(keys)) {
        if (keys.includes('camera')) mediaTypes.push('camera');
        if (keys.includes('microphone')) mediaTypes.push('microphone');
    }
    for (const mt of mediaTypes) {
        try {
            const status = typeof systemPreferences.getMediaAccessStatus === 'function'
                ? systemPreferences.getMediaAccessStatus(mt)
                : 'not-determined';
            if (status === 'denied' || status === 'restricted') {
                return false;
            }
            if (status !== 'granted') {
                const granted = await systemPreferences.askForMediaAccess(mt);
                if (!granted) return false;
            }
        } catch (_) {}
    }
    return true;
}

function setupWebviewSession(sess, explicitPartitionKey) {
    if (!sess) return;
    if (explicitPartitionKey) {
        permissionManager.registerSession(sess, explicitPartitionKey);
    }
    if (configuredSessions.has(sess)) return;
    configuredSessions.add(sess);

    permissionManager.registerSession(sess, explicitPartitionKey);

    if (typeof sess.setUserAgent === 'function') {
        try {
            sess.setUserAgent(CHROME_USER_AGENT);
        } catch (_) {}
    }

    if (typeof sess.clearStorageData === 'function') {
        try {
            sess.clearStorageData({
                origin: 'https://accounts.google.com',
                storages: ['serviceworkers', 'cachestorage']
            }).catch(() => {});
        } catch (_) {}
    }

    if (sess !== session.defaultSession) {
        const preloadScriptPath = resolveWebviewPreloadPath();
        if (typeof sess.registerPreloadScript === 'function') {
            try {
                sess.registerPreloadScript({ type: 'frame', filePath: preloadScriptPath });
            } catch (err) {
                console.warn('[Session] registerPreloadScript failed, falling back to setPreloads:', err);
                try { sess.setPreloads([preloadScriptPath]); } catch (_) {}
            }
        } else if (typeof sess.setPreloads === 'function') {
            sess.setPreloads([preloadScriptPath]);
        }
    }

    setupHeadersHandler(sess);
    applyAdblockerToSession(sess);

    sess.setPermissionRequestHandler((wc, permission, callback, details = {}) => {
        try {
            // Allow QBrowse's own internal UI shell (e.g. local voice/Whisper STT) without site prompts
            if (isInternalAppShellWebContents(wc)) {
                if (permission === 'media') {
                    const mediaKeys = [];
                    if (Array.isArray(details?.mediaTypes)) {
                        if (details.mediaTypes.includes('video')) mediaKeys.push('camera');
                        if (details.mediaTypes.includes('audio')) mediaKeys.push('microphone');
                    }
                    ensureMacOSMediaAccess(mediaKeys).then(ok => callback(ok)).catch(() => callback(true));
                    return;
                }
                return callback(true);
            }

            const { isPersistent, sessionKey } = permissionManager.getSessionInfo(sess);
            const requestingUrl = details.requestingUrl || details.securityOrigin || (wc && !wc.isDestroyed() ? wc.getURL() : '');
            const evaluation = permissionManager.evaluateRequest(permission, requestingUrl, details, {
                isPersistent,
                sessionKey
            });

            if (evaluation.status === 'allow') {
                if (permission === 'media') {
                    const mediaKeys = [];
                    if (Array.isArray(details?.mediaTypes)) {
                        if (details.mediaTypes.includes('video')) mediaKeys.push('camera');
                        if (details.mediaTypes.includes('audio')) mediaKeys.push('microphone');
                    }
                    ensureMacOSMediaAccess(mediaKeys).then(ok => callback(ok)).catch(() => callback(true));
                    return;
                }
                return callback(true);
            }

            if (evaluation.status === 'deny') {
                return callback(false);
            }

            const targetWin = resolvePermissionTargetWindow(wc);
            if (!targetWin || targetWin.isDestroyed()) {
                return callback(false);
            }

            permissionManager.enqueueLivePrompt({
                webContents: wc,
                targetWin,
                origin: evaluation.origin,
                host: evaluation.host,
                keys: evaluation.keys,
                promptType: evaluation.promptType,
                isPersistent,
                sessionKey,
                callback,
                sendPrompt: (payload) => {
                    if (targetWin && !targetWin.isDestroyed()) {
                        targetWin.webContents.send('qbrowse-permission-request', payload);
                    }
                },
                sendDismiss: (payload) => {
                    if (targetWin && !targetWin.isDestroyed()) {
                        targetWin.webContents.send('qbrowse-permission-dismiss', payload);
                    }
                }
            });
        } catch (err) {
            console.warn('[Permissions] Request handler error:', err?.message || err);
            try { callback(false); } catch (_) {}
        }
    });

    sess.setPermissionCheckHandler((wc, permission, requestingOrigin, details = {}) => {
        try {
            if (isInternalAppShellWebContents(wc)) {
                return true;
            }
            const { isPersistent, sessionKey } = permissionManager.getSessionInfo(sess);
            const origin = requestingOrigin || details?.securityOrigin || details?.requestingUrl || (wc && !wc.isDestroyed() ? wc.getURL() : '');
            return permissionManager.checkPermission(permission, origin, details, {
                isPersistent,
                sessionKey
            });
        } catch (_) {
            return false;
        }
    });

    if (typeof sess.setDisplayMediaRequestHandler === 'function') {
        sess.setDisplayMediaRequestHandler((request, callback) => {
            try {
                let wc = null;
                try {
                    const topFrame = request?.frame?.top || request?.frame;
                    if (topFrame) {
                        wc = webContents.getAllWebContents().find(w => !w.isDestroyed() && w.mainFrame === topFrame) || null;
                    }
                } catch (_) {}

                const grantDisplayMedia = async () => {
                    try {
                        if (!desktopCapturer || typeof desktopCapturer.getSources !== 'function') {
                            callback({});
                            return;
                        }
                        const sources = await desktopCapturer.getSources({ types: ['screen', 'window'] });
                        const primary = sources && sources[0];
                        if (!primary) {
                            callback({});
                            return;
                        }
                        if (request?.audioRequested && process.platform === 'win32') {
                            try {
                                callback({ video: primary, audio: 'loopback' });
                                return;
                            } catch (_) {}
                        }
                        callback({ video: primary });
                    } catch (_) {
                        try { callback({}); } catch (__) {}
                    }
                };

                if (isInternalAppShellWebContents(wc)) {
                    grantDisplayMedia();
                    return;
                }

                const { isPersistent, sessionKey } = permissionManager.getSessionInfo(sess);
                const originUrl = request?.securityOrigin || request?.frame?.url || (wc && !wc.isDestroyed() ? wc.getURL() : '');
                const evaluation = permissionManager.evaluateRequest('display-capture', originUrl, {}, {
                    isPersistent,
                    sessionKey
                });

                if (evaluation.status === 'allow') {
                    grantDisplayMedia();
                    return;
                }
                if (evaluation.status === 'deny') {
                    callback({});
                    return;
                }

                const targetWin = resolvePermissionTargetWindow(wc);
                if (!targetWin || targetWin.isDestroyed()) {
                    callback({});
                    return;
                }

                permissionManager.enqueueLivePrompt({
                    webContents: wc,
                    targetWin,
                    origin: evaluation.origin,
                    host: evaluation.host,
                    keys: evaluation.keys,
                    promptType: evaluation.promptType,
                    isPersistent,
                    sessionKey,
                    callback: (granted) => {
                        if (!granted) {
                            try { callback({}); } catch (_) {}
                            return;
                        }
                        grantDisplayMedia();
                    },
                    sendPrompt: (payload) => {
                        if (targetWin && !targetWin.isDestroyed()) {
                            targetWin.webContents.send('qbrowse-permission-request', payload);
                        }
                    },
                    sendDismiss: (payload) => {
                        if (targetWin && !targetWin.isDestroyed()) {
                            targetWin.webContents.send('qbrowse-permission-dismiss', payload);
                        }
                    }
                });
            } catch (err) {
                console.warn('[Permissions] Display media handler error:', err?.message || err);
                try { callback({}); } catch (_) {}
            }
        });
    }

    if (typeof sess.setUSBProtectedClassesHandler === 'function') {
        sess.setUSBProtectedClassesHandler(({ protectedClasses }) => {
            // Allow WebUSB access to FIDO/CTAP (hid), smart-card (CCID), and vendor-specific interfaces on hardware security keys
            return (protectedClasses || []).filter(c => !['hid', 'smart-card', 'vendor-specific'].includes(c));
        });
    }

    setupSessionDeviceHandlers(sess);

    if (sess.setWebAuthenticationHandler) {
        sess.setWebAuthenticationHandler((details, callback) => {
            // Allow native OS Windows Security dialog so hardware security keys (YubiKey, FIDO2) work seamlessly
            callback({ action: 'allow' });
        });
    }

    setupDownloadHandler(sess);
}

const pendingDeviceChoosers = new Map();
const activeBluetoothChooserByWcId = new Map();
const pendingBluetoothPairings = new Map();

function resolveFrameOriginUrl(frame, wc) {
    try {
        if (frame && frame.url && frame.url !== 'about:blank') return frame.url;
    } catch (_) {}
    try {
        if (wc && !wc.isDestroyed()) return wc.getURL() || '';
    } catch (_) {}
    return '';
}

function serializeChooserDevice(kind, device = {}) {
    const id = String(
        kind === 'serial'
            ? (device.portId || device.portName || device.deviceInstanceId || '')
            : (device.deviceId || device.guid || device.serialNumber || `${device.vendorId ?? 0}:${device.productId ?? 0}:${device.productName || 'dev'}`)
    );
    const name = device.productName || device.displayName || device.deviceName || device.name || device.portName || 'Physical Device';
    const detailParts = [];
    if (device.vendorId != null && device.productId != null) {
        detailParts.push(`${Number(device.vendorId).toString(16).padStart(4, '0')}:${Number(device.productId).toString(16).padStart(4, '0')}`);
    }
    if (device.serialNumber) detailParts.push(`SN:${device.serialNumber}`);
    if (device.portName && device.portName !== name) detailParts.push(device.portName);
    return {
        id,
        name: String(name),
        detail: detailParts.join(' · '),
        vendorId: device.vendorId ?? null,
        productId: device.productId ?? null,
        serialNumber: device.serialNumber || null,
        portName: device.portName || null,
        raw: device
    };
}

function settleDeviceChooser(requestId, selectedId, remember = false) {
    const entry = pendingDeviceChoosers.get(requestId);
    if (!entry || entry.settled) return false;
    entry.settled = true;
    pendingDeviceChoosers.delete(requestId);
    if (entry.kind === 'bluetooth' && entry.wcId) {
        activeBluetoothChooserByWcId.delete(entry.wcId);
    }
    if (entry.timer) {
        clearTimeout(entry.timer);
        entry.timer = null;
    }
    if (typeof entry.cleanup === 'function') {
        try { entry.cleanup(); } catch (_) {}
    }

    const validId = typeof selectedId === 'string' && selectedId.length > 0 && entry.devicesMap.has(selectedId)
        ? selectedId
        : '';

    if (validId) {
        const picked = entry.devicesMap.get(validId);
        if (picked?.raw) {
            permissionManager.grantDevice(entry.origin, entry.kind, picked.raw, {
                remember: Boolean(remember),
                isPersistent: entry.isPersistent,
                sessionKey: entry.sessionKey
            });
        }
        try {
            entry.callback(validId);
        } catch (_) {}
    } else {
        try {
            if (entry.cancelWithEmptyString) entry.callback('');
            else entry.callback();
        } catch (_) {}
    }

    if (entry.targetWin && !entry.targetWin.isDestroyed()) {
        try {
            entry.targetWin.webContents.send('qbrowse-device-chooser-close', { requestId });
        } catch (_) {}
    }
    return Boolean(validId);
}

function openDeviceChooser({ kind, sess, wc, originUrl, initialDevices, callback, cancelWithEmptyString = false, attachHotplug }) {
    const { isPersistent, sessionKey } = permissionManager.getSessionInfo(sess);
    const origin = originUrl || '';
    const isBlocked = origin && permissionManager.getEffectiveDecision(origin, kind, { isPersistent, sessionKey }) === 'block';
    const targetWin = resolvePermissionTargetWindow(wc) || mainWindow;

    if (isBlocked || !targetWin || targetWin.isDestroyed()) {
        try {
            if (cancelWithEmptyString) callback('');
            else callback();
        } catch (_) {}
        return null;
    }

    const requestId = `dev_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    const devicesMap = new Map();
    for (const d of (initialDevices || [])) {
        const ser = serializeChooserDevice(kind, d);
        if (ser.id) devicesMap.set(ser.id, ser);
    }

    let hostLabel = 'Website';
    try {
        hostLabel = origin ? new URL(origin).host || origin : 'Website';
    } catch (_) {
        hostLabel = origin || 'Website';
    }

    const cleanupFns = [];
    const entry = {
        requestId,
        kind,
        sess,
        wc,
        wcId: wc && !wc.isDestroyed() ? wc.id : null,
        origin,
        host: hostLabel,
        isPersistent,
        sessionKey,
        targetWin,
        devicesMap,
        callback,
        cancelWithEmptyString,
        settled: false,
        timer: null,
        cleanup: () => {
            for (const fn of cleanupFns) {
                try { fn(); } catch (_) {}
            }
        }
    };

    if (typeof attachHotplug === 'function') {
        const detachHotplug = attachHotplug({
            onAdd: (dev) => {
                if (entry.settled) return;
                const ser = serializeChooserDevice(kind, dev);
                if (!ser.id) return;
                entry.devicesMap.set(ser.id, ser);
                if (entry.targetWin && !entry.targetWin.isDestroyed()) {
                    try {
                        entry.targetWin.webContents.send('qbrowse-device-chooser-update', {
                            requestId,
                            devices: Array.from(entry.devicesMap.values()).map(({ raw, ...pub }) => pub)
                        });
                    } catch (_) {}
                }
            },
            onRemove: (dev) => {
                if (entry.settled) return;
                const ser = serializeChooserDevice(kind, dev);
                if (!ser.id || !entry.devicesMap.has(ser.id)) return;
                entry.devicesMap.delete(ser.id);
                if (entry.targetWin && !entry.targetWin.isDestroyed()) {
                    try {
                        entry.targetWin.webContents.send('qbrowse-device-chooser-update', {
                            requestId,
                            devices: Array.from(entry.devicesMap.values()).map(({ raw, ...pub }) => pub)
                        });
                    } catch (_) {}
                }
            }
        });
        if (typeof detachHotplug === 'function') cleanupFns.push(detachHotplug);
    }

    if (wc && !wc.isDestroyed()) {
        const onDestroyed = () => settleDeviceChooser(requestId, '', false);
        wc.once('destroyed', onDestroyed);
        cleanupFns.push(() => {
            try { wc.removeListener('destroyed', onDestroyed); } catch (_) {}
        });
    }

    entry.timer = setTimeout(() => {
        settleDeviceChooser(requestId, '', false);
    }, 60000);

    pendingDeviceChoosers.set(requestId, entry);
    if (kind === 'bluetooth' && entry.wcId) {
        activeBluetoothChooserByWcId.set(entry.wcId, requestId);
    }

    try {
        targetWin.webContents.send('qbrowse-device-chooser-open', {
            requestId,
            kind,
            origin,
            host: hostLabel,
            isEphemeral: !isPersistent,
            devices: Array.from(devicesMap.values()).map(({ raw, ...pub }) => pub)
        });
    } catch (_) {
        settleDeviceChooser(requestId, '', false);
        return null;
    }

    return requestId;
}

function settleBluetoothPairing(requestId, confirmed, pin = '') {
    const entry = pendingBluetoothPairings.get(requestId);
    if (!entry || entry.settled) return false;
    entry.settled = true;
    pendingBluetoothPairings.delete(requestId);
    if (entry.timer) clearTimeout(entry.timer);
    try {
        entry.callback({
            confirmed: Boolean(confirmed),
            pin: pin != null ? String(pin) : ''
        });
    } catch (_) {}
    return true;
}

function setupSessionDeviceHandlers(sess) {
    if (!sess) return;
    const { isPersistent, sessionKey } = permissionManager.getSessionInfo(sess);

    if (typeof sess.setDevicePermissionHandler === 'function') {
        sess.setDevicePermissionHandler((details) => {
            try {
                return permissionManager.isDeviceGranted(
                    details?.origin || '',
                    details?.deviceType || '',
                    details?.device || {},
                    { isPersistent, sessionKey }
                );
            } catch (_) {
                return false;
            }
        });
    }

    const attachSessionHotplug = (addEvt, removeEvt, extractDevice) => ({ onAdd, onRemove }) => {
        const addHandler = (_ev, details) => {
            const dev = extractDevice(details);
            if (dev) onAdd(dev);
        };
        const removeHandler = (_ev, details) => {
            const dev = extractDevice(details);
            if (dev) onRemove(dev);
        };
        sess.on(addEvt, addHandler);
        sess.on(removeEvt, removeHandler);
        return () => {
            sess.removeListener(addEvt, addHandler);
            sess.removeListener(removeEvt, removeHandler);
        };
    };

    sess.on('select-hid-device', (event, details, callback) => {
        try {
            const frame = details?.frame;
            const wc = frame ? webContents.fromFrame(frame) : null;
            if (isInternalAppShellWebContents(wc)) return;
            event.preventDefault();
            openDeviceChooser({
                kind: 'hid',
                sess,
                wc,
                originUrl: resolveFrameOriginUrl(frame, wc),
                initialDevices: details?.deviceList || [],
                callback,
                cancelWithEmptyString: false,
                attachHotplug: attachSessionHotplug('hid-device-added', 'hid-device-removed', d => d?.device)
            });
        } catch (_) {
            try { callback(); } catch (__) {}
        }
    });

    sess.on('hid-device-revoked', (_ev, details) => {
        try {
            permissionManager.revokeDevice(details?.origin || '', 'hid', details?.device, { isPersistent, sessionKey });
        } catch (_) {}
    });

    sess.on('select-usb-device', (event, details, callback) => {
        try {
            const frame = details?.frame;
            const wc = frame ? webContents.fromFrame(frame) : null;
            if (isInternalAppShellWebContents(wc)) return;
            event.preventDefault();
            openDeviceChooser({
                kind: 'usb',
                sess,
                wc,
                originUrl: resolveFrameOriginUrl(frame, wc),
                initialDevices: details?.deviceList || [],
                callback,
                cancelWithEmptyString: false,
                attachHotplug: attachSessionHotplug('usb-device-added', 'usb-device-removed', d => d?.device)
            });
        } catch (_) {
            try { callback(); } catch (__) {}
        }
    });

    sess.on('usb-device-revoked', (_ev, details) => {
        try {
            permissionManager.revokeDevice(details?.origin || '', 'usb', details?.device, { isPersistent, sessionKey });
        } catch (_) {}
    });

    sess.on('select-serial-port', (event, portList, webContentsTarget, callback) => {
        try {
            if (isInternalAppShellWebContents(webContentsTarget)) return;
            event.preventDefault();
            openDeviceChooser({
                kind: 'serial',
                sess,
                wc: webContentsTarget,
                originUrl: resolveFrameOriginUrl(null, webContentsTarget),
                initialDevices: portList || [],
                callback,
                cancelWithEmptyString: true,
                attachHotplug: attachSessionHotplug('serial-port-added', 'serial-port-removed', d => d?.port || d)
            });
        } catch (_) {
            try { callback(''); } catch (__) {}
        }
    });

    sess.on('serial-port-revoked', (_ev, details) => {
        try {
            permissionManager.revokeDevice(details?.origin || '', 'serial', details?.port || details, { isPersistent, sessionKey });
        } catch (_) {}
    });

    if (typeof sess.setBluetoothPairingHandler === 'function') {
        sess.setBluetoothPairingHandler((details, callback) => {
            const targetWin = resolvePermissionTargetWindow(null) || mainWindow;
            if (!targetWin || targetWin.isDestroyed()) {
                try { callback({ confirmed: false }); } catch (_) {}
                return;
            }
            const requestId = `btp_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
            const timer = setTimeout(() => settleBluetoothPairing(requestId, false, ''), 60000);
            pendingBluetoothPairings.set(requestId, { callback, timer, settled: false });
            try {
                targetWin.webContents.send('qbrowse-bluetooth-pairing-request', {
                    requestId,
                    deviceId: details?.deviceId || '',
                    pairingKind: details?.pairingKind || 'confirm',
                    pin: details?.pin || ''
                });
            } catch (_) {
                settleBluetoothPairing(requestId, false, '');
            }
        });
    }
}

// Hardware-Aware Chromium Performance Flags
try {
    // Chromium Back-Forward Cache (bfcache) flag (disabled on <= 8.5 GiB hosts and eco mode unless explicitly enabled)
    if (shouldEnableBfcache) {
        app.commandLine.appendSwitch('back-forward-cache', 'enabled');
    }

    // Adaptive renderer process limit (fractional GiB so 8 GB iGPU laptops like 6.7 GiB Vega 8 stay capped at 4)
    if (hostTotalMemGB <= 8.5) {
        app.commandLine.appendSwitch('renderer-process-limit', '4');
    } else if (hostTotalMemGB <= 14.5) {
        app.commandLine.appendSwitch('renderer-process-limit', '8');
    } else {
        app.commandLine.appendSwitch('renderer-process-limit', '12');
    }
} catch (e) {
    console.warn('[PerformanceEngine] Error setting Chromium flags:', e.message);
}

let lastAppliedPerformanceTier = null;

function broadcastPerformanceProfile(profile) {
    if (!profile) return;
    for (const win of browserWindows) {
        if (win && !win.isDestroyed()) {
            try { win.webContents.send('performance-profile-changed', profile); } catch (_) {}
        }
    }
    if (mainWindow && !mainWindow.isDestroyed() && !browserWindows.has(mainWindow)) {
        try { mainWindow.webContents.send('performance-profile-changed', profile); } catch (_) {}
    }
}

function applyPerformanceTierToContents(activeTier) {
    try {
        const tierChanged = activeTier !== lastAppliedPerformanceTier;
        lastAppliedPerformanceTier = activeTier;
        const allWc = webContents.getAllWebContents();
        for (const wc of allWc) {
            if (wc.getType() === 'webview') {
                if (activeTier === 'ultra' || wc.isCurrentlyAudible()) {
                    wc.setBackgroundThrottling(false);
                } else {
                    wc.setBackgroundThrottling(true);
                }
            }
        }
        if (activeTier === 'eco' && tierChanged) {
            session.defaultSession.clearCache().catch(() => {});
        }
    } catch (e) {
        console.warn('[PerformanceEngine] Error applying tier to webContents:', e.message);
    }
}

// DNS over HTTPS (DoH) & Custom Host Resolver Configuration
const DOH_PROVIDERS = {
    cloudflare: 'https://cloudflare-dns.com/dns-query',
    google: 'https://dns.google/dns-query',
    quad9: 'https://dns.quad9.net/dns-query',
    adguard: 'https://dns.adguard-dns.com/dns-query',
    nextdns: 'https://dns.nextdns.io',
    opendns: 'https://doh.opendns.com/dns-query'
};

function formatDohUrl(input) {
    if (!input || typeof input !== 'string') return '';
    let trimmed = input.trim();
    if (!trimmed) return '';
    // Format raw IPv4 addresses as DoH templates if provided
    if (/^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(trimmed)) {
        return `https://${trimmed}/dns-query`;
    }
    if (!/^https?:\/\//i.test(trimmed)) {
        trimmed = 'https://' + trimmed;
    }
    return trimmed;
}

function applyDnsConfiguration(options = {}) {
    try {
        const provider = options.provider || options.doh || settingsStore.doh || 'cloudflare';
        const mode = options.mode || options.dohMode || settingsStore.dohMode || 'automatic';
        const customUrl = options.customUrl || options.customDohUrl || settingsStore.customDohUrl || '';

        if (mode === 'off' || provider === 'off') {
            if (typeof app.configureHostResolver === 'function') {
                app.configureHostResolver({
                    enableBuiltInResolver: false,
                    secureDnsMode: 'off',
                    secureDnsServers: []
                });
            }
            debugLog('[DNS] Host resolver disabled: Mode = OFF (OS Default)');
            return { success: true, mode: 'off', servers: [] };
        }

        let targetServer = '';
        if (provider === 'custom') {
            targetServer = formatDohUrl(customUrl);
        } else if (DOH_PROVIDERS[provider]) {
            targetServer = DOH_PROVIDERS[provider];
        } else if (typeof provider === 'string' && provider.startsWith('http')) {
            targetServer = provider;
        } else {
            targetServer = DOH_PROVIDERS.cloudflare;
        }

        const secureDnsMode = (mode === 'secure') ? 'secure' : 'automatic';
        const servers = targetServer ? [targetServer] : [DOH_PROVIDERS.cloudflare];

        if (typeof app.configureHostResolver === 'function') {
            app.configureHostResolver({
                enableBuiltInResolver: true,
                secureDnsMode: secureDnsMode,
                secureDnsServers: servers
            });
        }
        debugLog(`[DNS] Host resolver applied: Mode = ${secureDnsMode}, Server(s) = ${servers.join(', ')}`);
        return { success: true, mode: secureDnsMode, servers };
    } catch (err) {
        console.error('[DNS] Failed to configure host resolver:', err);
        return { success: false, error: err.message };
    }
}

app.whenReady().then(async () => {
  perfProfiler.markMilestone('appReady');
  // Initialize in-process Rust SQLite WAL storage + migrate site-permissions.json
  try {
      const userDataDir = app.getPath('userData');
      rustBridge.storageInit(
          path.join(userDataDir, 'qbrowse.db'),
          path.join(userDataDir, 'site-permissions.json')
      );
      perfProfiler.markMilestone('rustInit');
  } catch (e) {
      console.warn('[RustStorage] Init warning:', e.message);
  }
  if (isPerfDebugMode) {
      perfProfiler.start({ userDataDir: app.getPath('userData') }).catch(() => {});
  }

  // Register zero-copy streaming qbrowse-local:// (Range 206) and WebP qbrowse-thumb:// protocols
  try {
      protocol.handle('qbrowse-local', async (request) => {
          try {
              const urlObj = new URL(request.url);
              const rawPath = urlObj.searchParams.get('path') || '';
              const targetPath = toLocalFsPath(rawPath);
              if (!targetPath || !isAuthorizedLocalPath(targetPath) || !fsSync.existsSync(targetPath)) {
                  return new Response('Forbidden or Not Found', { status: 403 });
              }
              const rangeHeader = request.headers.get('range') || request.headers.get('Range') || null;
              const maxChunkBytes = rangeHeader ? 2 * 1024 * 1024 : 0;
              const chunk = await rustBridge.mediaReadFileRangeBuffer(targetPath, rangeHeader, maxChunkBytes);
              const headers = {
                  'Content-Type': chunk.contentType || 'application/octet-stream',
                  'Accept-Ranges': 'bytes',
                  'Cache-Control': 'no-store'
              };
              if (chunk.contentRange) {
                  headers['Content-Range'] = chunk.contentRange;
              } else {
                  const totalLen = Number.isFinite(chunk.totalSize) && chunk.totalSize >= 0
                      ? chunk.totalSize
                      : (chunk.bytes ? chunk.bytes.length : 0);
                  headers['Content-Length'] = String(totalLen);
              }
              return new Response(chunk.bytes, {
                  status: chunk.status || 200,
                  headers
              });
          } catch (err) {
              return new Response('Error reading local stream', { status: 500 });
          }
      });

      protocol.handle('qbrowse-thumb', async (request) => {
          try {
              const urlObj = new URL(request.url);
              const tabId = path.basename(urlObj.pathname || '').replace(/[^a-zA-Z0-9._-]/g, '');
              if (!tabId) return new Response('Not Found', { status: 404 });
              const thumbsDir = stripWindowsExtendedPrefix(path.join(app.getPath('userData'), 'thumbnails'));
              let thumbPath = stripWindowsExtendedPrefix(path.join(thumbsDir, `${tabId}.webp`));
              let contentType = 'image/webp';
              if (!fsSync.existsSync(thumbPath)) {
                  const pngPath = stripWindowsExtendedPrefix(path.join(thumbsDir, `${tabId}.png`));
                  if (fsSync.existsSync(pngPath)) {
                      thumbPath = pngPath;
                      contentType = 'image/png';
                  } else {
                      return new Response('Not Found', { status: 404 });
                  }
              }
              const bytes = await fs.readFile(thumbPath);
              return new Response(bytes, {
                  status: 200,
                  headers: { 'Content-Type': contentType, 'Cache-Control': 'public, max-age=31536000' }
              });
          } catch {
              return new Response('Error', { status: 500 });
          }
      });
  } catch (e) {
      console.warn('[Protocol] qbrowse-local / qbrowse-thumb registration warning:', e.message);
  }

  // 0. Load persisted performance settings before window creation so animations and early IPC use saved values
  try {
      performanceEngine.initSettings(app.getPath('userData'));
  } catch (_) {}

  // 0b. Register session-created listener and core sessions BEFORE createWindow() so no partition can miss permission handlers
  try {
      app.on('session-created', (sess) => {
          setupWebviewSession(sess);
      });
      setupWebviewSession(session.defaultSession, 'default');
      const defaultProfileSession = session.fromPartition('persist:profile_default');
      setupWebviewSession(defaultProfileSession, 'persist:profile_default');
      const ghostSession = session.fromPartition('ghost');
      setupWebviewSession(ghostSession, 'ghost');
      if (ghostSession && typeof ghostSession.setWebRTCIPHandlingPolicy === 'function') {
          ghostSession.setWebRTCIPHandlingPolicy('disable_non_proxied_udp');
      }
      const torSession = session.fromPartition('tor');
      setupWebviewSession(torSession, 'tor');
      if (torSession && typeof torSession.setWebRTCIPHandlingPolicy === 'function') {
          torSession.setWebRTCIPHandlingPolicy('disable_non_proxied_udp');
      }
      torSession.setProxy({
          proxyRules: `socks5://127.0.0.1:${torEngine.getStatus().socksPort || 9050}`,
          proxyBypassRules: '<local>'
      }).catch(() => {});
  } catch (_) {}

  // 1. Immediately create the main browser window so UI rendering starts instantly
  createWindow();

  // 1a. Initialize native high-performance adblock engine
  adblockEngine.init(app, settingsStore, mainWindow).catch(err => {
      console.warn('[AdblockEngine] Init warning:', err.message);
  });

  // 1a-ext. Initialize Chrome MV3/MV2 extension engine (strictly isolated to profile sessions)
  extensionEngine.init(app, rustBridge, {
      getBrowserWindows: () => browserWindows,
      getMainWindow: () => mainWindow,
      getDeveloperMode: () => Boolean(settingsStore.extensionDeveloperMode),
      setDeveloperMode: (val) => {
          settingsStore.extensionDeveloperMode = Boolean(val);
          try {
              if (!settingsPath) {
                  settingsPath = path.join(app.getPath('userData'), 'settings.json');
              }
              fsSync.writeFileSync(settingsPath, JSON.stringify(settingsStore, null, 2), 'utf8');
          } catch (_) {}
      }
  }).catch(err => {
      console.warn('[ExtensionEngine] Init warning:', err.message);
  });

  // 1a-us. Initialize built-in lightweight QBrowse Userscripts manager
  userscriptEngine.init(app, {
      getBrowserWindows: () => browserWindows,
      getMainWindow: () => mainWindow,
      assertTrustedAppShell
  }).catch(err => {
      console.warn('[UserscriptEngine] Init warning:', err.message);
  });

  // 1b. Apply configured Secure DNS (DoH) / Custom DNS host resolver
  applyDnsConfiguration();

  // 2. Register local media streaming protocol for wallpapers and assets
  try {
      protocol.handle('qbrowse-media', async (request) => {
          try {
              let fileName = '';
              try {
                  const urlObj = new URL(request.url);
                  const raw = urlObj.pathname.replace(/^\/(?:app\/|local\/)?/, '');
                  fileName = path.basename(decodeURIComponent(raw));
              } catch {
                  const raw = request.url.replace(/^qbrowse-media:\/\/(?:app\/|local\/)?/, '').split('?')[0].split('#')[0];
                  fileName = path.basename(decodeURIComponent(raw));
              }
              if (!fileName) {
                  return new Response('Not Found', { status: 404 });
              }
              const backgroundsDir = path.join(app.getPath('userData'), 'backgrounds');
              const fullPath = path.join(backgroundsDir, fileName);
              if (!fullPath.startsWith(backgroundsDir)) {
                  return new Response('Forbidden', { status: 403 });
              }
              try {
                  const stat = await fs.stat(fullPath);
                  if (!stat.isFile()) {
                      return new Response('Not Found', { status: 404 });
                  }
              } catch {
                  return new Response('Not Found', { status: 404 });
              }
              const response = await net.fetch(pathToFileURL(fullPath).toString(), {
                  headers: request.headers
              });
              const responseHeaders = new Headers(response.headers);
              const reqOrigin = request.headers.get('origin');
              if (reqOrigin === 'http://localhost:1420' || reqOrigin === 'http://127.0.0.1:1420') {
                  responseHeaders.set('Access-Control-Allow-Origin', reqOrigin);
                  responseHeaders.set('Vary', 'Origin');
              } else {
                  responseHeaders.delete('Access-Control-Allow-Origin');
              }
              responseHeaders.set('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
              return new Response(response.body, {
                  status: response.status,
                  statusText: response.statusText,
                  headers: responseHeaders
              });
          } catch (err) {
              return new Response('Not Found', { status: 404 });
          }
      });
  } catch (e) {
      console.warn('[Protocol] Failed to register qbrowse-media handler:', e.message);
  }

  // 2b. Register internal qbrowse scheme handler and register protocol client with OS
  try {
      protocol.handle('qbrowse', async () => {
          return new Response(
              `<!DOCTYPE html><html><head><meta charset="utf-8"><title>QBrowse</title><style>body{background:#0e0e11;color:#a1a1aa;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;user-select:none;}</style></head><body><div style="text-align:center"><h2 style="color:#f4f4f5;font-weight:600;margin-bottom:8px">QBrowse Internal Page</h2><p style="font-size:14px;color:#71717a">This internal page is managed by QBrowse.</p></div></body></html>`,
              { headers: { 'Content-Type': 'text/html; charset=utf-8' } }
          );
      });
  } catch (e) {
      console.warn('[Protocol] Failed to register qbrowse handler:', e.message);
  }

  if (app.isPackaged && !isSmokeTestMode && !isPerfDebugMode && !isShowcaseCaptureMode) {
      try {
          if (process.defaultApp) {
              if (process.argv.length >= 2) {
                  app.setAsDefaultProtocolClient('qbrowse', process.execPath, [path.resolve(process.argv[1])]);
              }
          } else {
              app.setAsDefaultProtocolClient('qbrowse');
          }
      } catch (_) {}
  }

  if (process.platform === 'darwin') {
      try {
          const macMenu = Menu.buildFromTemplate([
              {
                  label: app.name || 'QBrowse',
                  submenu: [
                      { role: 'about' },
                      { type: 'separator' },
                      { role: 'services' },
                      { type: 'separator' },
                      { role: 'hide' },
                      { role: 'hideOthers' },
                      { role: 'unhide' },
                      { type: 'separator' },
                      { role: 'quit' }
                  ]
              },
              {
                  label: 'Edit',
                  submenu: [
                      { role: 'undo' },
                      { role: 'redo' },
                      { type: 'separator' },
                      { role: 'cut' },
                      { role: 'copy' },
                      { role: 'paste' },
                      { role: 'pasteAndMatchStyle' },
                      { role: 'delete' },
                      { role: 'selectAll' }
                  ]
              },
              {
                  label: 'Window',
                  submenu: [
                      { role: 'minimize' },
                      { role: 'zoom' },
                      { role: 'close' }
                  ]
              }
          ]);
          Menu.setApplicationMenu(macMenu);
      } catch (e) {
          console.warn('[Menu] Failed to set macOS application menu:', e.message);
      }
  }

  // 3. Handle screen resolution / DPI changes to keep compositor and window geometry synchronized
  try {
      screen.on('display-metrics-changed', (event, display, changedMetrics) => {
          debugLog('[Display] Screen metrics changed:', changedMetrics);
          for (const win of browserWindows) {
              if (win && !win.isDestroyed()) {
                  win.webContents.send('display-metrics-changed', {
                      displayId: display.id,
                      bounds: display.bounds,
                      scaleFactor: display.scaleFactor,
                      changedMetrics
                  });
              }
          }
      });
  } catch (e) {
      console.warn('[Display] Screen listener setup warning:', e.message);
  }

  // 5. Non-blocking asynchronous background initialization (Power monitor, Widevine DRM, YouTube/Google cleaner, OS registry)
  setTimeout(async () => {
      try {
          if (powerMonitor) {
              powerMonitor.on('on-battery', async () => {
                  let gpuInfo = null;
                  try { gpuInfo = await app.getGPUInfo('basic'); } catch (_) {}
                  const profile = performanceEngine.detectHardwareProfile(gpuInfo, true);
                  applyPerformanceTierToContents(profile.activeTier);
                  broadcastPerformanceProfile(profile);
              });
              powerMonitor.on('on-ac', async () => {
                  let gpuInfo = null;
                  try { gpuInfo = await app.getGPUInfo('basic'); } catch (_) {}
                  const profile = performanceEngine.detectHardwareProfile(gpuInfo, false);
                  applyPerformanceTierToContents(profile.activeTier);
                  broadcastPerformanceProfile(profile);
              });
          }
      } catch (e) {
          console.warn('[PerformanceEngine] Power monitor setup warning:', e.message);
      }

      try {
          if (components && typeof components.whenReady === 'function') {
              await components.whenReady();
              debugLog('Widevine and components loaded successfully.');
          }
      } catch(e) {
          console.error('Components failed to load:', e);
      }

      // Clean Google login stuck/rejected state asynchronously
      try {
          const sessionsToClean = [
              session.defaultSession,
              session.fromPartition('persist:profile_default')
          ];
          for (const s of sessionsToClean) {
              s.clearStorageData({ origin: 'https://accounts.google.com', storages: ['serviceworkers', 'cachestorage'] }).catch(() => {});
          }
      } catch (_) {}

      if (app.isPackaged && !isSmokeTestMode && !isPerfDebugMode && !isShowcaseCaptureMode) {
          try {
              if (process.platform === 'win32') {
                  registerWindowsBrowser();
              } else if (process.platform === 'linux') {
                  ensureLinuxDesktopEntry();
              }
          } catch (_) {}
      }

      // Silent background sync with GitHub Releases on startup and every 4 hours
      // On Linux non-AppImage installs (.deb/.rpm/.pacman/tarball/flatpak/snap), notify without silently downloading packages.
      const shouldAutoDownloadInBackground = () => {
          if (!app.isPackaged) return false;
          if (process.platform === 'linux') {
              return Boolean(getPlatformInstallInfo().canAutoInstall);
          }
          return true;
      };
      const isAutoUpdateAllowed = () => {
          return settingsStore?.strictOfflineMode !== true && settingsStore?.bgAllowAutoUpdates !== false;
      };
      setTimeout(() => {
          if (!isAutoUpdateAllowed()) {
              debugLog('[AutoUpdater] Silent startup check skipped (Strict Offline / Auto-Updates disabled).');
              return;
          }
          performGitHubUpdateCheck({ silent: true, autoDownload: shouldAutoDownloadInBackground() }).catch((err) => {
              debugLog('[AutoUpdater] Silent startup check skipped/failed:', err?.message || err);
          });
      }, 6000);

      setInterval(() => {
          if (!isAutoUpdateAllowed()) return;
          performGitHubUpdateCheck({ silent: true, autoDownload: shouldAutoDownloadInBackground() }).catch(() => {});
      }, 4 * 60 * 60 * 1000);

      // Memory pressure watchdog: proactively notifies renderers to suspend idle tabs before Linux/OS OOM killer triggers
      const readLinuxPssKb = (pid) => {
          if (process.platform !== 'linux' || !pid) return 0;
          try {
              const raw = fsSync.readFileSync(`/proc/${pid}/smaps_rollup`, 'utf8');
              const match = raw.match(/^Pss:\s+(\d+)\s*kB/mi);
              if (!match) return 0;
              const kb = Number.parseInt(match[1], 10);
              return Number.isFinite(kb) && kb > 0 ? kb : 0;
          } catch (_) {
              return 0;
          }
      };
      let lastMemoryPressureAt = 0;
      const memoryWatchdogTimer = setInterval(() => {
          try {
              const now = Date.now();
              const totalMemMB = Math.round(os.totalmem() / (1024 * 1024));
              const freeMemMB = Math.round(os.freemem() / (1024 * 1024));

              let capMB;
              let lowFreeMB;
              let criticalFreeMB;
              if (totalMemMB <= 8704) {
                  capMB = Math.min(2200, Math.round(totalMemMB * 0.30));
                  lowFreeMB = 950;
                  criticalFreeMB = 600;
              } else if (totalMemMB <= 14848) {
                  capMB = Math.min(3400, Math.round(totalMemMB * 0.35));
                  lowFreeMB = 900;
                  criticalFreeMB = 512;
              } else {
                  capMB = Math.min(4096, Math.round(totalMemMB * 0.45));
                  lowFreeMB = 768;
                  criticalFreeMB = 512;
              }

              const isCritical = freeMemMB < criticalFreeMB;
              const cooldownMs = isCritical ? 15000 : 30000;
              if (now - lastMemoryPressureAt < cooldownMs) return;

              const metrics = typeof app.getAppMetrics === 'function' ? app.getAppMetrics() : [];
              let totalQBrowseKB = 0;
              for (const m of metrics) {
                  const pssKB = readLinuxPssKb(m?.pid);
                  if (pssKB > 0) {
                      totalQBrowseKB += pssKB;
                  } else {
                      totalQBrowseKB += Number(m?.memory?.privateBytes || m?.memory?.workingSetSize || 0);
                  }
              }
              const totalQBrowseMB = Math.round(totalQBrowseKB / 1024);
              const highAppUsage = totalQBrowseMB > capMB;
              const lowFree = freeMemMB < lowFreeMB;
              if (isCritical || highAppUsage || lowFree) {
                  lastMemoryPressureAt = now;
                  for (const win of browserWindows) {
                      if (win && !win.isDestroyed()) {
                          try {
                              win.webContents.send('qbrowse-memory-pressure', { totalQBrowseMB, freeMemMB });
                          } catch (_) {}
                      }
                  }
              }
          } catch (_) {}
      }, 15000);
      if (memoryWatchdogTimer && typeof memoryWatchdogTimer.unref === 'function') {
          memoryWatchdogTimer.unref();
      }
  }, 100);
});

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
let currentWindowCornerPreference = 'default';
let _cachedDefaultBrowserStatus = null;
let _cachedDefaultBrowserTimestamp = 0;

let _downloadsWindowApi = {};
let _updaterApi = {};
let _storageSessionApi = {};
let _systemOsApi = {};
let _torrentApi = {};

function applyWindowCornerPreference(win, preference) {
    return _downloadsWindowApi.applyWindowCornerPreference?.(win, preference);
}
function getPlatformInstallInfo() {
    return _updaterApi.getPlatformInstallInfo?.();
}
async function performGitHubUpdateCheck(opts) {
    return await _updaterApi.performGitHubUpdateCheck?.(opts);
}
function registerWindowsBrowser() {
    return _systemOsApi.registerWindowsBrowser?.();
}
function ensureLinuxDesktopEntry() {
    return _systemOsApi.ensureLinuxDesktopEntry?.();
}
async function handleIncomingMagnet(uri, sourceWebContents) {
    return await _torrentApi.handleIncomingMagnet?.(uri, sourceWebContents);
}
async function handleIncomingTorrentFile(filePath, fileName, sourceWebContents) {
    return await _torrentApi.handleIncomingTorrentFile?.(filePath, fileName, sourceWebContents);
}

const mainIpcCtx = {
    app, BrowserWindow, ipcMain, session, shell, clipboard, dialog, webContents,
    nativeImage, powerMonitor, net, nativeTheme, safeStorage, systemPreferences, path, crypto, fs, fsSync, os,
    http, tls, fileURLToPath, performanceEngine, rustBridge, githubEngine, extensionEngine,
    normalizeWhitelist, isUrlExcludedFromDarkMode, normalizeSemver, compareSemver,
    normalizeLinuxArch, getLinuxMetadataFileName, sanitizeUpdateFileName, detectLinuxInstallType,
    selectLinuxReleaseAsset, selectWindowsReleaseAsset, buildLinuxInstallCommand,
    replaceAppImageAtomically, resolveLinuxDesktopEntryState, APP_EDITION, debugLog,
    resolveAppIconPath, getEffectiveColorScheme, activeWebviewDialogs, pendingPromptResponses,
    VALID_VAULT_PROVIDER_RE, resolvePasskeyConfig, CHROME_USER_AGENT, getSettingsStore,
    resolveSmartDarkConfig, broadcastSmartDarkToOAuthWindows, notifyAppProtocolLaunched,
    spawn, adblockEngine, torEngine, appDataPath, vaultPath, permissionManager,
    ensureVault, readVaultSync, writeVaultSync, getDecryptedVaultItemsCached, getLockedVaultSummaryCached, deriveKey, deriveLegacyKey, deriveLegacyKey2026,
    isEncryptedPayload, encrypt, safeDecrypt, extractVaultItemMeta, healAndDecryptVaultItems,
    browserWindows, checkWindowsReducedMotion, toggleMaximizeSmooth, getWindowFocusState,
    createWindow, rawUserscriptDownloadBypass, verifyAndChecksumFile, activeDownloadItems,
    isInternalAppShellWebContents, assertTrustedAppShell, resolvePermissionTargetWindow,
    ensureMacOSMediaAccess, settleDeviceChooser, settleBluetoothPairing,
    broadcastPerformanceProfile, applyPerformanceTierToContents, DOH_PROVIDERS, formatDohUrl,
    applyDnsConfiguration,
    get mainWindow() { return mainWindow; },
    set mainWindow(v) { mainWindow = v; },
    get autoUpdater() { return autoUpdater; },
    set autoUpdater(v) { autoUpdater = v; },
    get currentAppTheme() { return currentAppTheme; },
    set currentAppTheme(v) { currentAppTheme = v; },
    get localDialogPort() { return localDialogPort; },
    get latestActiveWebviewUrl() { return latestActiveWebviewUrl; },
    get liveSmartDarkState() { return liveSmartDarkState; },
    set liveSmartDarkState(v) { liveSmartDarkState = v; },
    get liveTextHighlightState() { return liveTextHighlightState; },
    set liveTextHighlightState(v) { liveTextHighlightState = v; },
    get livePasskeyState() { return livePasskeyState; },
    set livePasskeyState(v) { livePasskeyState = v; },
    get initialUrlToOpen() { return initialUrlToOpen; },
    set initialUrlToOpen(v) { initialUrlToOpen = v; },
    get userFlags() { return userFlags; },
    set userFlags(v) { userFlags = v; },
    get settingsStore() { return settingsStore; },
    set settingsStore(v) { settingsStore = v; },
    get settingsPath() { return settingsPath; },
    set settingsPath(v) { settingsPath = v; },
    get masterKey() { return masterKey; },
    set masterKey(v) { masterKey = v; },
    get activeMasterPassword() { return activeMasterPassword; },
    set activeMasterPassword(v) { activeMasterPassword = v; },
    get currentWindowCornerPreference() { return currentWindowCornerPreference; },
    set currentWindowCornerPreference(v) { currentWindowCornerPreference = v; },
    get _cachedDefaultBrowserStatus() { return _cachedDefaultBrowserStatus; },
    set _cachedDefaultBrowserStatus(v) { _cachedDefaultBrowserStatus = v; },
    get _cachedDefaultBrowserTimestamp() { return _cachedDefaultBrowserTimestamp; },
    set _cachedDefaultBrowserTimestamp(v) { _cachedDefaultBrowserTimestamp = v; },
    scheduleSettingsDiskFlush: () => _storageSessionApi.scheduleSettingsDiskFlush?.(),
    applyLiveTorrentRateLimits: () => _torrentApi.applyLiveTorrentRateLimits?.(),
    stopTorrentPoller: () => _torrentApi.stopTorrentPoller?.()
};

_downloadsWindowApi = require('./main/downloadsAndWindowIpc.cjs')(mainIpcCtx);
_updaterApi = require('./main/updaterIpc.cjs')(mainIpcCtx);
require('./main/vaultIpc.cjs')(mainIpcCtx);
require('./main/aiLocalIpc.cjs')(mainIpcCtx);
_storageSessionApi = require('./main/storageSessionIpc.cjs')(mainIpcCtx);
require('./main/torIpc.cjs')(mainIpcCtx);
_systemOsApi = require('./main/systemOsIpc.cjs')(mainIpcCtx);
require('./main/mediaAndCaptureIpc.cjs')(mainIpcCtx);
require('./main/rustWorkersIpc.cjs')(mainIpcCtx);
require('./main/extensionsIpc.cjs')(mainIpcCtx);
_torrentApi = require('./main/torrentIpc.cjs')(mainIpcCtx);

// Desktop PWA Engine
const { createPwaEngine } = require('./pwaEngine.cjs');
const { registerPwaIpc } = require('./main/pwaIpc.cjs');
var pwaEngine = createPwaEngine({
    app,
    BrowserWindow,
    shell,
    net,
    nativeImage,
    session,
    Menu,
    clipboard,
    getMainWindow: () => mainWindow,
    getCleanChromeUA: () => cleanChromeUA,
    getEffectiveColorScheme
});
registerPwaIpc({ ipcMain, pwaEngine, assertTrustedAppShell });
app.whenReady().then(() => {
    const initialPwaId = pwaEngine.extractPwaArg(process.argv);
    if (initialPwaId) {
        setTimeout(() => pwaEngine.launchPwaWindow(initialPwaId), 200);
    }
});

// Local Storage Hygiene & Auto-Cleanup
const { runStorageHygiene, getStorageHygieneStats } = require('./main/storageHygiene.cjs');

// Opt-in Performance Diagnostics Profiler IPC
ipcMain.handle('perf-debug-get-status', async (event) => {
    assertTrustedAppShell(event);
    return perfProfiler.getStatus();
});
ipcMain.handle('perf-debug-push-renderer-batch', async (event, batch) => {
    assertTrustedAppShell(event);
    perfProfiler.ingestRendererBatch(batch);
    return { ok: true };
});
ipcMain.handle('perf-debug-mark-lag', async (event, payload = {}) => {
    assertTrustedAppShell(event);
    return perfProfiler.markLag(payload?.note || '', payload?.rendererSnapshot || null);
});
ipcMain.handle('perf-debug-export-report', async (event, opts = {}) => {
    assertTrustedAppShell(event);
    return await perfProfiler.exportReport({
        toDesktop: opts?.toDesktop !== false,
        revealInExplorer: opts?.revealInExplorer !== false,
    });
});
ipcMain.handle('perf-debug-open-logs-dir', async (event) => {
    assertTrustedAppShell(event);
    const dir = perfProfiler.getLogsDir();
    if (dir) {
        try { await shell.openPath(dir); return { ok: true, dir }; } catch (_) {}
    }
    return { ok: false, dir };
});
app.on('before-quit', () => {
    if (perfProfiler.enabled) {
        perfProfiler.stopAndFinalize();
    }
});
const getStorageHygieneOptions = () => {
    const aiEngineRef = require('./aiEngine.cjs');
    return {
        userDataDir: app.getPath('userData'),
        modelsDir: typeof aiEngineRef.getModelsDir === 'function' ? aiEngineRef.getModelsDir() : null,
        localAppDataDir: process.env.LOCALAPPDATA || null,
        currentVersion: app.getVersion(),
        isDownloadingUpdate: Boolean(_updaterApi?.isUpdateDownloading?.()),
        isDownloadingModel: Boolean(aiEngineRef.isModelDownloadActive?.()),
    };
};
ipcMain.handle('storage-hygiene-stats', async (event) => {
    assertTrustedAppShell(event);
    return await getStorageHygieneStats(getStorageHygieneOptions());
});
ipcMain.handle('storage-hygiene-clean', async (event) => {
    assertTrustedAppShell(event);
    return await runStorageHygiene(getStorageHygieneOptions());
});
app.whenReady().then(() => {
    if (isSmokeTestMode || isShowcaseCaptureMode) return;
    setTimeout(() => {
        runStorageHygiene(getStorageHygieneOptions())
            .then((res) => {
                if (res && res.freedBytes > 0) {
                    console.log(`[StorageHygiene] Auto-cleaned ${(res.freedBytes / (1024 * 1024)).toFixed(1)} MB (${res.removedCount} item(s))`);
                }
            })
            .catch(() => {});
    }, 10000);
});

// AI IPC

if (isSmokeTestMode) {
    app.whenReady().then(async () => {
        const startTs = Date.now();
        let smokeOk = false;
        let payload = null;
        try {
            const waitForMainWindow = () => new Promise((resolve) => {
                const deadline = Date.now() + 15000;
                const check = () => {
                    const win = mainWindow && !mainWindow.isDestroyed()
                        ? mainWindow
                        : BrowserWindow.getAllWindows().find((w) => w && !w.isDestroyed());
                    if (win && win.webContents && !win.webContents.isDestroyed()) {
                        if (!win.webContents.isLoading()) {
                            return resolve(win);
                        }
                        let settled = false;
                        const finish = () => {
                            if (settled) return;
                            settled = true;
                            resolve(win);
                        };
                        win.webContents.once('did-finish-load', finish);
                        win.webContents.once('did-fail-load', finish);
                        setTimeout(finish, Math.max(500, deadline - Date.now()));
                        return;
                    }
                    if (Date.now() >= deadline) return resolve(null);
                    setTimeout(check, 150);
                };
                check();
            });

            const win = await waitForMainWindow();
            let probe = { uiRendered: false, preloadOk: false, webviewReady: false, webviewDetail: 'no-window' };
            if (win && !win.isDestroyed() && win.webContents && !win.webContents.isDestroyed()) {
                await new Promise((r) => setTimeout(r, 1200));
                probe = await win.webContents.executeJavaScript(`
                    (async () => {
                        const root = document.getElementById('root');
                        const uiRendered = Boolean(root && root.childElementCount > 0);
                        const preloadOk = typeof window.electronAPI?.getAppMetrics === 'function';
                        let webviewReady = false;
                        let webviewDetail = 'skipped';
                        try {
                            const wv = document.createElement('webview');
                            wv.setAttribute('src', 'data:text/html,<title>qbrowse-smoke-ok</title><h1>ok</h1>');
                            wv.setAttribute('style', 'position:fixed;left:0;top:0;width:2px;height:2px;opacity:0;pointer-events:none;z-index:-1;');
                            webviewReady = await new Promise((resolve) => {
                                let done = false;
                                const finish = (ok, detail) => {
                                    if (done) return;
                                    done = true;
                                    webviewDetail = detail;
                                    resolve(ok);
                                };
                                const timer = setTimeout(() => finish(false, 'timeout'), 6000);
                                wv.addEventListener('dom-ready', () => { clearTimeout(timer); finish(true, 'dom-ready'); }, { once: true });
                                wv.addEventListener('did-fail-load', (e) => { clearTimeout(timer); finish(false, 'did-fail-load:' + (e && e.errorCode)); }, { once: true });
                                document.body.appendChild(wv);
                            });
                            try { wv.remove(); } catch (_) {}
                        } catch (err) {
                            webviewDetail = String(err && err.message || err);
                        }
                        return { uiRendered, preloadOk, webviewReady, webviewDetail };
                    })()
                `, true);
            }

            const metrics = app.getAppMetrics();
            const totalWorkingSetKB = metrics.reduce((sum, m) => sum + (m.memory?.workingSetSize || 0), 0);
            const rustAvailable = rustBridge.isAvailable();
            const windowCount = BrowserWindow.getAllWindows().length;
            smokeOk = Boolean(
                rustAvailable &&
                windowCount > 0 &&
                probe.uiRendered &&
                probe.preloadOk &&
                probe.webviewReady &&
                smokeTestErrors.length === 0
            );
            payload = {
                smokeOk,
                electronVersion: process.versions.electron || '',
                chromeVersion: process.versions.chrome || '',
                nodeVersion: process.versions.node || '',
                rustAvailable,
                rustVersion: rustBridge.version(),
                windowCount,
                processCount: metrics.length,
                uiRendered: Boolean(probe.uiRendered),
                preloadOk: Boolean(probe.preloadOk),
                webviewReady: Boolean(probe.webviewReady),
                webviewDetail: probe.webviewDetail || '',
                smokeErrors: smokeTestErrors,
                totalWorkingSetMB: Number((totalWorkingSetKB / 1024).toFixed(2)),
                elapsedMs: Date.now() - startTs
            };
            console.log(`QBROWSE_SMOKE_RESULT:${JSON.stringify(payload)}`);
        } catch (err) {
            console.error('SMOKE_TEST_ERROR:', err);
            smokeOk = false;
        } finally {
            process.exitCode = smokeOk ? 0 : 1;
            const exitCode = smokeOk ? 0 : 1;
            setTimeout(() => process.exit(exitCode), 2000).unref();
            app.quit();
        }
    });
}

if (isShowcaseCaptureMode) {
    const { runShowcaseCapture } = require('./main/showcaseCapture.cjs');
    app.whenReady().then(() => runShowcaseCapture({ app, BrowserWindow, getMainWindow: () => mainWindow }));
}




