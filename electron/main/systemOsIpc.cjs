'use strict';

module.exports = function registerSystemOsIpc(ctx) {
    const {
        app,
        applyPerformanceTierToContents,
        assertTrustedAppShell,
        broadcastPerformanceProfile,
        browserWindows,
        checkWindowsReducedMotion,
        fsSync,
        getEffectiveColorScheme,
        ipcMain,
        nativeTheme,
        os,
        path,
        performanceEngine,
        powerMonitor,
        resolveAppIconPath,
        resolveLinuxDesktopEntryState,
        shell,
        webContents
    } = ctx;

    ipcMain.handle('system-get-hardware-profile', async () => {
        try {
            let gpuInfo = null;
            try { gpuInfo = await app.getGPUInfo('basic'); } catch (_) {}
            const isOnBattery = powerMonitor?.isOnBatteryPower ? powerMonitor.isOnBatteryPower() : false;
            return performanceEngine.detectHardwareProfile(gpuInfo, isOnBattery);
        } catch (e) {
            return {
                coreCount: os.cpus().length,
                cpuModel: os.cpus()[0]?.model || 'Standard CPU',
                totalMemGB: 8,
                freeMemGB: 4,
                detectedTier: 'balanced',
                activeTier: 'balanced',
                isOnBattery: false,
                mode: 'auto',
                tabSleepTimeoutMinutes: 15,
                reduceVisualsOnEco: true,
                reduceVisuals: false,
                gpuRenderer: 'Basic'
            };
        }
    });

    ipcMain.handle('system-get-performance-settings', async () => {
        return performanceEngine.getSettings();
    });

    ipcMain.handle('system-set-performance-settings', async (event, settings) => {
        const updated = performanceEngine.saveSettings(settings);
        let gpuInfo = null;
        try { gpuInfo = await app.getGPUInfo('basic'); } catch (_) {}
        const isOnBattery = powerMonitor?.isOnBatteryPower ? powerMonitor.isOnBatteryPower() : false;
        const profile = performanceEngine.detectHardwareProfile(gpuInfo, isOnBattery);
        applyPerformanceTierToContents(profile.activeTier);
        broadcastPerformanceProfile(profile);
        return profile;
    });

    // ==========================================
    // Native Default Browser Integration Engine
    // ==========================================

    function ensureAppIco() {
        try {
            const userData = app.getPath('userData');
            const targetIco = path.join(userData, 'app.ico');

            if (fsSync.existsSync(targetIco) && fsSync.statSync(targetIco).size > 1000) {
                return targetIco;
            }

            const possiblePngs = [
                path.join(__dirname, '..', '..', 'public', 'icon.png'),
                path.join(__dirname, '..', '..', 'icon.png'),
                path.join(process.resourcesPath || '', 'icon.png'),
                path.join(process.resourcesPath || '', 'app.asar.unpacked', 'icon.png')
            ];

            let pngBuffer = null;
            for (const p of possiblePngs) {
                try {
                    if (fsSync.existsSync(p)) {
                        pngBuffer = fsSync.readFileSync(p);
                        break;
                    }
                } catch (_) {}
            }

            if (pngBuffer) {
                const header = Buffer.alloc(6);
                header.writeUInt16LE(0, 0); // reserved
                header.writeUInt16LE(1, 2); // ICO type
                header.writeUInt16LE(1, 4); // 1 image

                const entry = Buffer.alloc(16);
                entry.writeUInt8(0, 0); // width: 256px
                entry.writeUInt8(0, 1); // height: 256px
                entry.writeUInt8(0, 2); // color count
                entry.writeUInt8(0, 3); // reserved
                entry.writeUInt16LE(1, 4); // color planes
                entry.writeUInt16LE(32, 6); // bits per pixel
                entry.writeUInt32LE(pngBuffer.length, 8); // PNG size
                entry.writeUInt32LE(22, 12); // image offset

                const icoBuffer = Buffer.concat([header, entry, pngBuffer]);
                fsSync.writeFileSync(targetIco, icoBuffer);
                return targetIco;
            }
        } catch (err) {
            console.warn('[DefaultBrowser] Failed to create app.ico:', err);
        }
        return null;
    }

    function registerWindowsBrowser() {
        if (process.platform !== 'win32') return false;
        try {
            const isPackaged = app.isPackaged;
            const exePath = process.execPath;
            const mainScript = path.resolve(__dirname, '..', 'main.cjs');

            const openCmd = isPackaged 
                ? `"${exePath}" "%1"` 
                : `"${exePath}" "${mainScript}" "%1"`;
            const startCmd = isPackaged 
                ? `"${exePath}"` 
                : `"${exePath}" "${mainScript}"`;

            const icoFile = ensureAppIco();
            const iconCmd = icoFile || `${exePath},0`;

            const formatReg = (val) => `"${val.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;

            const regContent = `Windows Registry Editor Version 5.00

    [HKEY_CURRENT_USER\\Software\\Classes\\QBrowseHTML]
    @="QBrowse HTML Document"
    "AppUserModelId"="com.qbrowse.app"
    "URL Protocol"=""

    [HKEY_CURRENT_USER\\Software\\Classes\\QBrowseHTML\\Application]
    "AppUserModelId"="com.qbrowse.app"
    "ApplicationIcon"=${formatReg(iconCmd)}
    "ApplicationName"="QBrowse"
    "ApplicationDescription"="QBrowse - Intelligent Next-Gen Web Browser"
    "ApplicationCompany"="QuBI"

    [HKEY_CURRENT_USER\\Software\\Classes\\QBrowseHTML\\DefaultIcon]
    @=${formatReg(iconCmd)}

    [HKEY_CURRENT_USER\\Software\\Classes\\QBrowseHTML\\shell]

    [HKEY_CURRENT_USER\\Software\\Classes\\QBrowseHTML\\shell\\open]

    [HKEY_CURRENT_USER\\Software\\Classes\\QBrowseHTML\\shell\\open\\command]
    @=${formatReg(openCmd)}

    [HKEY_CURRENT_USER\\Software\\Classes\\QBrowsePDF]
    @="QBrowse PDF Document"
    "AppUserModelId"="com.qbrowse.app"

    [HKEY_CURRENT_USER\\Software\\Classes\\QBrowsePDF\\DefaultIcon]
    @=${formatReg(iconCmd)}

    [HKEY_CURRENT_USER\\Software\\Classes\\QBrowsePDF\\shell]

    [HKEY_CURRENT_USER\\Software\\Classes\\QBrowsePDF\\shell\\open]

    [HKEY_CURRENT_USER\\Software\\Classes\\QBrowsePDF\\shell\\open\\command]
    @=${formatReg(openCmd)}

    [HKEY_CURRENT_USER\\Software\\Classes\\.pdf\\OpenWithProgids]
    "QBrowsePDF"=""

    [HKEY_CURRENT_USER\\Software\\Classes\\qbrowse]
    @="URL:QBrowse Protocol"
    "URL Protocol"=""

    [HKEY_CURRENT_USER\\Software\\Classes\\qbrowse\\DefaultIcon]
    @=${formatReg(iconCmd)}

    [HKEY_CURRENT_USER\\Software\\Classes\\qbrowse\\shell\\open\\command]
    @=${formatReg(openCmd)}

    [HKEY_CURRENT_USER\\Software\\Clients\\StartMenuInternet\\QBrowse]
    @="QBrowse"

    [HKEY_CURRENT_USER\\Software\\Clients\\StartMenuInternet\\QBrowse\\DefaultIcon]
    @=${formatReg(iconCmd)}

    [HKEY_CURRENT_USER\\Software\\Clients\\StartMenuInternet\\QBrowse\\InstallInfo]
    "ReinstallCommand"=${formatReg(isPackaged ? `"${exePath}" --make-default-browser` : `"${exePath}" "${mainScript}" --make-default-browser`)}
    "HideIconsCommand"=${formatReg(isPackaged ? `"${exePath}" --hide-icons` : `"${exePath}" "${mainScript}" --hide-icons`)}
    "ShowIconsCommand"=${formatReg(isPackaged ? `"${exePath}" --show-icons` : `"${exePath}" "${mainScript}" --show-icons`)}
    "IconsVisible"=dword:00000001

    [HKEY_CURRENT_USER\\Software\\Clients\\StartMenuInternet\\QBrowse\\shell]

    [HKEY_CURRENT_USER\\Software\\Clients\\StartMenuInternet\\QBrowse\\shell\\open]

    [HKEY_CURRENT_USER\\Software\\Clients\\StartMenuInternet\\QBrowse\\shell\\open\\command]
    @=${formatReg(startCmd)}

    [HKEY_CURRENT_USER\\Software\\Clients\\StartMenuInternet\\QBrowse\\Capabilities]
    "ApplicationName"="QBrowse"
    "ApplicationIcon"=${formatReg(iconCmd)}
    "ApplicationDescription"="QBrowse - Fast, private, intelligent web browser"

    [HKEY_CURRENT_USER\\Software\\Clients\\StartMenuInternet\\QBrowse\\Capabilities\\Startmenu]
    "StartMenuInternet"="QBrowse"

    [HKEY_CURRENT_USER\\Software\\Clients\\StartMenuInternet\\QBrowse\\Capabilities\\FileAssociations]
    ".htm"="QBrowseHTML"
    ".html"="QBrowseHTML"
    ".shtml"="QBrowseHTML"
    ".xht"="QBrowseHTML"
    ".xhtml"="QBrowseHTML"
    ".svg"="QBrowseHTML"
    ".webp"="QBrowseHTML"
    ".pdf"="QBrowsePDF"

    [HKEY_CURRENT_USER\\Software\\Clients\\StartMenuInternet\\QBrowse\\Capabilities\\URLAssociations]
    "http"="QBrowseHTML"
    "https"="QBrowseHTML"
    "qbrowse"="qbrowse"

    [HKEY_CURRENT_USER\\Software\\RegisteredApplications]
    "QBrowse"="Software\\\\Clients\\\\StartMenuInternet\\\\QBrowse\\\\Capabilities"
    `;

            const tempFile = path.join(app.getPath('temp'), `qbrowse_reg_${Date.now()}.reg`);
            fsSync.writeFileSync(tempFile, regContent, 'utf8');
            try {
                const { execFileSync } = require('child_process');
                execFileSync('reg.exe', ['import', tempFile], { stdio: ['ignore', 'pipe', 'ignore'] });
            } finally {
                try { fsSync.unlinkSync(tempFile); } catch (_) {}
            }
            return true;
        } catch (err) {
            console.warn('[DefaultBrowser] Failed to register Windows browser capabilities:', err);
            return false;
        }
    }

    function ensureLinuxDesktopEntry() {
        if (process.platform !== 'linux') return 'qbrowse.desktop';
        try {
            const entryState = resolveLinuxDesktopEntryState({ env: process.env, existsSync: fsSync.existsSync });
            if (!entryState.shouldWriteUserEntry) {
                return entryState.desktopId;
            }

            const appsDir = path.join(os.homedir(), '.local', 'share', 'applications');
            fsSync.mkdirSync(appsDir, { recursive: true });

            const desktopFile = path.join(appsDir, entryState.desktopId);

            const execCmd = process.env.APPIMAGE
                ? `"${process.env.APPIMAGE}"`
                : app.isPackaged
                    ? `"${process.execPath}"`
                    : `"${process.execPath}" "${path.resolve(__dirname, '..', 'main.cjs')}"`;

            let iconPath = 'QBrowse';
            const projectIcon = resolveAppIconPath();
            const userIconPath = path.join(appsDir, 'qbrowse.png');
            try {
                if (projectIcon && fsSync.existsSync(projectIcon) && !fsSync.existsSync(userIconPath)) {
                    fsSync.copyFileSync(projectIcon, userIconPath);
                    iconPath = userIconPath;
                } else if (fsSync.existsSync(userIconPath)) {
                    iconPath = userIconPath;
                }
            } catch (_) {}

            const desktopContent = `[Desktop Entry]
    Version=1.0
    Type=Application
    Name=QBrowse
    GenericName=Web Browser
    Comment=Next-generation privacy-first browser with Tor, AI & Cloud Sync
    Exec=${execCmd} %U
    Icon=${iconPath}
    Terminal=false
    StartupNotify=true
    StartupWMClass=QBrowse
    Categories=Network;WebBrowser;
    MimeType=text/html;text/xml;application/xhtml+xml;application/xml;application/rss+xml;application/rdf+xml;application/pdf;image/gif;image/jpeg;image/png;x-scheme-handler/http;x-scheme-handler/https;x-scheme-handler/qbrowse;
    Actions=new-window;new-private-window;

    [Desktop Action new-window]
    Name=New Window
    Exec=${execCmd} --new-window %U

    [Desktop Action new-private-window]
    Name=New Incognito Window
    Exec=${execCmd} --incognito %U
    `;

            fsSync.writeFileSync(desktopFile, desktopContent, 'utf8');
            try { fsSync.chmodSync(desktopFile, 0o755); } catch (_) {}

            try {
                const { execFileSync } = require('child_process');
                execFileSync('update-desktop-database', [appsDir], { stdio: ['ignore', 'pipe', 'ignore'] });
            } catch (_) {}

            return entryState.desktopId;
        } catch (err) {
            console.warn('[DefaultBrowser] Failed to write Linux desktop entry:', err);
            return 'qbrowse.desktop';
        }
    }

    let _cachedDefaultPdfViewerStatus = null;
    let _cachedDefaultPdfViewerTimestamp = 0;

    function queryWindowsRegProgId(keyPath) {
        return new Promise((resolve) => {
            try {
                const { exec } = require('child_process');
                exec(`reg.exe query "${keyPath}" /v "ProgId"`, {
                    encoding: 'utf8',
                    timeout: 3000
                }, (err, stdout) => {
                    if (!err && stdout && /ProgId/i.test(stdout)) {
                        const match = stdout.match(/ProgId\s+REG_SZ\s+(\S+)/i);
                        if (match && match[1]) {
                            resolve(match[1].trim());
                            return;
                        }
                    }
                    resolve('');
                });
            } catch (_) {
                resolve('');
            }
        });
    }

    function checkIsDefaultPdfViewerAsync(forceFresh = false) {
        const now = Date.now();
        if (!forceFresh && _cachedDefaultPdfViewerStatus !== null && (now - _cachedDefaultPdfViewerTimestamp < 3000)) {
            return Promise.resolve(_cachedDefaultPdfViewerStatus);
        }

        return new Promise((resolve) => {
            try {
                if (process.platform === 'win32') {
                    (async () => {
                        const latestProgId = await queryWindowsRegProgId(
                            'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\FileExts\\.pdf\\UserChoiceLatest\\ProgId'
                        );
                        const progId = latestProgId || await queryWindowsRegProgId(
                            'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\FileExts\\.pdf\\UserChoice'
                        );
                        const isDefault = Boolean(progId && /qbrowse/i.test(progId));
                        _cachedDefaultPdfViewerStatus = isDefault;
                        _cachedDefaultPdfViewerTimestamp = Date.now();
                        resolve(isDefault);
                    })();
                } else if (process.platform === 'linux') {
                    const { exec } = require('child_process');
                    exec('xdg-mime query default application/pdf', { encoding: 'utf8', timeout: 2000 }, (err, stdout) => {
                        const isDefault = Boolean(!err && stdout && /qbrowse/i.test(stdout.trim()));
                        _cachedDefaultPdfViewerStatus = isDefault;
                        _cachedDefaultPdfViewerTimestamp = Date.now();
                        resolve(isDefault);
                    });
                } else {
                    _cachedDefaultPdfViewerStatus = false;
                    _cachedDefaultPdfViewerTimestamp = Date.now();
                    resolve(false);
                }
            } catch (_) {
                _cachedDefaultPdfViewerStatus = false;
                _cachedDefaultPdfViewerTimestamp = Date.now();
                resolve(false);
            }
        });
    }

    function checkIsDefaultBrowserAsync(forceFresh = false) {
        const now = Date.now();
        if (!forceFresh && ctx._cachedDefaultBrowserStatus !== null && (now - ctx._cachedDefaultBrowserTimestamp < 3000)) {
            return Promise.resolve(ctx._cachedDefaultBrowserStatus);
        }

        return new Promise((resolve) => {
            try {
                if (process.platform === 'win32') {
                    (async () => {
                        const httpLatest = await queryWindowsRegProgId(
                            'HKCU\\Software\\Microsoft\\Windows\\Shell\\Associations\\UrlAssociations\\http\\UserChoiceLatest\\ProgId'
                        );
                        const httpProgId = httpLatest || await queryWindowsRegProgId(
                            'HKCU\\Software\\Microsoft\\Windows\\Shell\\Associations\\UrlAssociations\\http\\UserChoice'
                        );
                        const httpsLatest = await queryWindowsRegProgId(
                            'HKCU\\Software\\Microsoft\\Windows\\Shell\\Associations\\UrlAssociations\\https\\UserChoiceLatest\\ProgId'
                        );
                        const httpsProgId = httpsLatest || await queryWindowsRegProgId(
                            'HKCU\\Software\\Microsoft\\Windows\\Shell\\Associations\\UrlAssociations\\https\\UserChoice'
                        );

                        const regQuerySucceeded = Boolean(httpProgId || httpsProgId);
                        let isDefault = Boolean(
                            (httpProgId && /qbrowse/i.test(httpProgId)) ||
                            (httpsProgId && /qbrowse/i.test(httpsProgId))
                        );

                        // CRITICAL: Only fall back to app.isDefaultProtocolClient if regQuerySucceeded is false
                        // (e.g. older Windows versions or where UserChoice does not exist)
                        if (!regQuerySucceeded && typeof app.isDefaultProtocolClient === 'function') {
                            try {
                                if (app.isDefaultProtocolClient('http') || app.isDefaultProtocolClient('https')) {
                                    isDefault = true;
                                }
                            } catch (_) {}
                        }

                        ctx._cachedDefaultBrowserStatus = isDefault;
                        ctx._cachedDefaultBrowserTimestamp = Date.now();
                        resolve(isDefault);
                    })();
                } else if (process.platform === 'linux') {
                    const { exec } = require('child_process');
                    const runQuery = (cmd) => new Promise((res) => {
                        exec(cmd, { encoding: 'utf8', timeout: 2000 }, (err, stdout) => {
                            res(!err && stdout ? stdout.trim() : '');
                        });
                    });

                    (async () => {
                        let isDefault = false;
                        const xdgSettingsOut = await runQuery('xdg-settings get default-web-browser');
                        if (xdgSettingsOut && /qbrowse/i.test(xdgSettingsOut)) {
                            isDefault = true;
                        } else {
                            const xdgMimeOut = await runQuery('xdg-mime query default x-scheme-handler/http');
                            if (xdgMimeOut && /qbrowse/i.test(xdgMimeOut)) {
                                isDefault = true;
                            } else {
                                const gioOut = await runQuery('gio mime x-scheme-handler/http');
                                const gioFirstLine = gioOut.split(/\r?\n/)[0] || '';
                                if (gioFirstLine && /qbrowse/i.test(gioFirstLine)) {
                                    isDefault = true;
                                }
                            }
                        }
                        ctx._cachedDefaultBrowserStatus = isDefault;
                        ctx._cachedDefaultBrowserTimestamp = Date.now();
                        resolve(isDefault);
                    })();
                } else if (process.platform === 'darwin') {
                    const { execFile } = require('child_process');
                    const plistPath = path.join(
                        process.env.HOME || os.homedir(),
                        'Library',
                        'Preferences',
                        'com.apple.LaunchServices',
                        'com.apple.launchservices.secure.plist'
                    );
                    execFile('plutil', ['-convert', 'json', '-o', '-', plistPath], { encoding: 'utf8', timeout: 2500 }, (err, stdout) => {
                        let isDefault = null;
                        if (!err && stdout) {
                            try {
                                const parsed = JSON.parse(stdout);
                                const handlers = Array.isArray(parsed?.LSHandlers) ? parsed.LSHandlers : [];
                                const httpHandler = handlers.find(h => String(h?.LSHandlerURLScheme || '').toLowerCase() === 'http');
                                const httpsHandler = handlers.find(h => String(h?.LSHandlerURLScheme || '').toLowerCase() === 'https');
                                if (httpHandler || httpsHandler) {
                                    const httpRole = String(httpHandler?.LSHandlerRoleAll || '').toLowerCase();
                                    const httpsRole = String(httpsHandler?.LSHandlerRoleAll || '').toLowerCase();
                                    const matchesQBrowse = (r) => r === 'com.qbrowse.app' || r.includes('qbrowse');
                                    isDefault = Boolean(
                                        (httpHandler ? matchesQBrowse(httpRole) : true) &&
                                        (httpsHandler ? matchesQBrowse(httpsRole) : true)
                                    );
                                }
                            } catch (_) {}
                        }
                        if (isDefault === null) {
                            const isHttp = typeof app.isDefaultProtocolClient === 'function' && app.isDefaultProtocolClient('http');
                            const isHttps = typeof app.isDefaultProtocolClient === 'function' && app.isDefaultProtocolClient('https');
                            isDefault = Boolean(isHttp && isHttps);
                        }
                        ctx._cachedDefaultBrowserStatus = isDefault;
                        ctx._cachedDefaultBrowserTimestamp = Date.now();
                        resolve(isDefault);
                    });
                } else {
                    const isHttp = typeof app.isDefaultProtocolClient === 'function' && app.isDefaultProtocolClient('http');
                    const isHttps = typeof app.isDefaultProtocolClient === 'function' && app.isDefaultProtocolClient('https');
                    const isDefault = Boolean(isHttp && isHttps);
                    ctx._cachedDefaultBrowserStatus = isDefault;
                    ctx._cachedDefaultBrowserTimestamp = Date.now();
                    resolve(isDefault);
                }
            } catch (_) {
                ctx._cachedDefaultBrowserStatus = false;
                ctx._cachedDefaultBrowserTimestamp = Date.now();
                resolve(false);
            }
        });
    }

    function checkIsDefaultBrowser() {
        if (ctx._cachedDefaultBrowserStatus !== null && (Date.now() - ctx._cachedDefaultBrowserTimestamp < 3000)) {
            return ctx._cachedDefaultBrowserStatus;
        }
        if (process.platform === 'win32') {
            return ctx._cachedDefaultBrowserStatus ?? false;
        }
        const isHttp = typeof app.isDefaultProtocolClient === 'function' && app.isDefaultProtocolClient('http');
        const isHttps = typeof app.isDefaultProtocolClient === 'function' && app.isDefaultProtocolClient('https');
        return Boolean(isHttp && isHttps);
    }

    async function openMacDefaultBrowserSettings(preferGeneralFallback = false) {
        try {
            await shell.openExternal('x-apple.systempreferences:com.apple.Desktop-Settings.extension');
            return true;
        } catch (_) {
            if (preferGeneralFallback) {
                try {
                    await shell.openExternal('x-apple.systempreferences:com.apple.preference.general');
                    return true;
                } catch (__) {}
            }
            try {
                const { exec } = require('child_process');
                await new Promise((resolve, reject) => {
                    exec('open -a "System Settings"', (err) => (err ? reject(err) : resolve()));
                });
                return true;
            } catch (__) {
                if (!preferGeneralFallback) {
                    try {
                        await shell.openExternal('x-apple.systempreferences:com.apple.preference.general');
                        return true;
                    } catch (___) {}
                }
                return false;
            }
        }
    }

    function tryLaunchLinuxSettingsCmd(cmd, args = []) {
        return new Promise((resolve) => {
            try {
                const { spawn } = require('child_process');
                const child = spawn(cmd, args, { detached: true, stdio: 'ignore' });
                let settled = false;
                const settle = (ok) => {
                    if (settled) return;
                    settled = true;
                    clearTimeout(timer);
                    resolve(ok);
                };
                const timer = setTimeout(() => {
                    try { child.unref(); } catch (_) {}
                    settle(true);
                }, 600);
                child.once('error', () => settle(false));
                child.once('exit', (code) => settle(code === 0));
            } catch (_) {
                resolve(false);
            }
        });
    }

    async function openLinuxDefaultAppsSettings() {
        const candidates = [
            ['xdg-open', ['settings://applications']],
            ['gnome-control-center', ['default-apps']],
            ['gnome-control-center', ['applications']],
            ['systemsettings', ['kcm_componentchooser']],
            ['systemsettings5', ['kcm_componentchooser']],
            ['xfce4-mime-settings', []]
        ];
        for (const [cmd, args] of candidates) {
            if (await tryLaunchLinuxSettingsCmd(cmd, args)) {
                return true;
            }
        }
        return false;
    }

    // Default Browser Handlers
    ipcMain.handle('system-check-default-browser', async (event, options = {}) => {
        try {
            const forceFresh = Boolean(options && options.force);
            const isDefault = await checkIsDefaultBrowserAsync(forceFresh);
            return { isDefault, platform: process.platform };
        } catch (e) {
            return { isDefault: false, platform: process.platform, error: e.message };
        }
    });

    ipcMain.handle('system-set-default-browser', async (event) => {
        assertTrustedAppShell(event, 'system-set-default-browser');
        try {
            ctx._cachedDefaultBrowserStatus = null;
            ctx._cachedDefaultBrowserTimestamp = 0;

            if (process.platform === 'win32') {
                registerWindowsBrowser();

                if (typeof app.setAsDefaultProtocolClient === 'function') {
                    try {
                        if (app.isPackaged) {
                            app.setAsDefaultProtocolClient('http');
                            app.setAsDefaultProtocolClient('https');
                            app.setAsDefaultProtocolClient('qbrowse');
                        } else if (process.argv[1]) {
                            const scriptPath = path.resolve(process.argv[1]);
                            app.setAsDefaultProtocolClient('http', process.execPath, [scriptPath]);
                            app.setAsDefaultProtocolClient('https', process.execPath, [scriptPath]);
                            app.setAsDefaultProtocolClient('qbrowse', process.execPath, [scriptPath]);
                        } else {
                            app.setAsDefaultProtocolClient('http');
                            app.setAsDefaultProtocolClient('https');
                            app.setAsDefaultProtocolClient('qbrowse');
                        }
                    } catch (_) {}
                }

                const alreadyDefault = await checkIsDefaultBrowserAsync(true);
                if (!alreadyDefault) {
                    try {
                        await shell.openExternal('ms-settings:defaultapps?registeredAppUser=QBrowse');
                    } catch (_) {
                        try {
                            await shell.openExternal('ms-settings:defaultapps');
                        } catch (_) {}
                    }
                    return { success: true, isDefault: false, openedSystemSettings: true, platform: process.platform };
                }
                return { success: true, isDefault: true, openedSystemSettings: false, platform: process.platform };
            } else if (process.platform === 'linux') {
                const desktopId = ensureLinuxDesktopEntry() || 'qbrowse.desktop';
                const { execSync } = require('child_process');
                const cmds = [
                    `xdg-settings set default-web-browser ${desktopId}`,
                    `xdg-mime default ${desktopId} x-scheme-handler/http`,
                    `xdg-mime default ${desktopId} x-scheme-handler/https`,
                    `xdg-mime default ${desktopId} text/html`,
                    `xdg-mime default ${desktopId} application/xhtml+xml`,
                    `gio mime x-scheme-handler/http ${desktopId}`,
                    `gio mime x-scheme-handler/https ${desktopId}`
                ];
                for (const cmd of cmds) {
                    try {
                        execSync(cmd, { stdio: ['ignore', 'pipe', 'ignore'], timeout: 3000 });
                    } catch (_) {}
                }
                const isDefault = await checkIsDefaultBrowserAsync(true);
                return { success: true, isDefault, openedSystemSettings: false, platform: process.platform };
            } else if (process.platform === 'darwin') {
                let setHttpOk = false;
                if (typeof app.setAsDefaultProtocolClient === 'function') {
                    try { setHttpOk = Boolean(app.setAsDefaultProtocolClient('http')); } catch (_) {}
                    try { app.setAsDefaultProtocolClient('https'); } catch (_) {}
                    try { app.setAsDefaultProtocolClient('qbrowse'); } catch (_) {}
                }
                const isDefault = await checkIsDefaultBrowserAsync(true);
                let openedSystemSettings = false;
                if (!isDefault && !setHttpOk) {
                    openedSystemSettings = await openMacDefaultBrowserSettings(false);
                }
                return { success: true, isDefault, openedSystemSettings, platform: process.platform };
            } else {
                if (typeof app.setAsDefaultProtocolClient === 'function') {
                    try { app.setAsDefaultProtocolClient('http'); } catch (_) {}
                    try { app.setAsDefaultProtocolClient('https'); } catch (_) {}
                    try { app.setAsDefaultProtocolClient('qbrowse'); } catch (_) {}
                }
                const isDefault = await checkIsDefaultBrowserAsync(true);
                return { success: true, isDefault, openedSystemSettings: false, platform: process.platform };
            }
        } catch (e) {
            return { success: false, platform: process.platform, error: e.message };
        }
    });

    ipcMain.handle('system-open-default-apps-settings', async () => {
        try {
            if (process.platform === 'win32') {
                registerWindowsBrowser();
                try {
                    await shell.openExternal('ms-settings:defaultapps?registeredAppUser=QBrowse');
                } catch (_) {
                    await shell.openExternal('ms-settings:defaultapps');
                }
                return { success: true };
            } else if (process.platform === 'linux') {
                ensureLinuxDesktopEntry();
                const opened = await openLinuxDefaultAppsSettings();
                return { success: opened };
            } else if (process.platform === 'darwin') {
                const opened = await openMacDefaultBrowserSettings(true);
                return { success: opened };
            }
            return { success: false };
        } catch (e) {
            return { success: false, error: e.message };
        }
    });

    // Default PDF Viewer Handlers
    ipcMain.handle('system-check-default-pdf', async (event, options = {}) => {
        try {
            const forceFresh = Boolean(options && options.force);
            const isDefault = await checkIsDefaultPdfViewerAsync(forceFresh);
            return { isDefault, platform: process.platform };
        } catch (e) {
            return { isDefault: false, platform: process.platform, error: e.message };
        }
    });

    ipcMain.handle('system-set-default-pdf', async (event) => {
        assertTrustedAppShell(event, 'system-set-default-pdf');
        try {
            _cachedDefaultPdfViewerStatus = null;
            _cachedDefaultPdfViewerTimestamp = 0;

            if (process.platform === 'win32') {
                registerWindowsBrowser();
                const alreadyDefault = await checkIsDefaultPdfViewerAsync(true);
                if (!alreadyDefault) {
                    try {
                        await shell.openExternal('ms-settings:defaultapps?registeredAppUser=QBrowse');
                    } catch (_) {
                        try {
                            await shell.openExternal('ms-settings:defaultapps');
                        } catch (_) {}
                    }
                    return { success: true, isDefault: false, openedSystemSettings: true, platform: process.platform };
                }
                return { success: true, isDefault: true, openedSystemSettings: false, platform: process.platform };
            } else if (process.platform === 'linux') {
                const desktopId = ensureLinuxDesktopEntry() || 'qbrowse.desktop';
                const { execSync } = require('child_process');
                try {
                    execSync(`xdg-mime default ${desktopId} application/pdf`, { stdio: ['ignore', 'pipe', 'ignore'], timeout: 3000 });
                } catch (_) {}
                const isDefault = await checkIsDefaultPdfViewerAsync(true);
                return { success: true, isDefault, openedSystemSettings: false, platform: process.platform };
            } else if (process.platform === 'darwin') {
                const openedSystemSettings = await openMacDefaultBrowserSettings(true);
                return { success: true, isDefault: false, openedSystemSettings, platform: process.platform };
            }
            return { success: false, isDefault: false, platform: process.platform };
        } catch (e) {
            return { success: false, isDefault: false, platform: process.platform, error: e.message };
        }
    });

    ipcMain.handle('system-get-reduced-motion', () => {
        try {
            return checkWindowsReducedMotion();
        } catch (_) {
            return false;
        }
    });

    let _lastBroadcastedReducedMotion = null;
    function broadcastReducedMotionIfChanged() {
        try {
            const currentMotion = checkWindowsReducedMotion();
            if (currentMotion !== _lastBroadcastedReducedMotion) {
                _lastBroadcastedReducedMotion = currentMotion;
                for (const win of browserWindows) {
                    if (win && !win.isDestroyed()) {
                        win.webContents.send('system-reduced-motion-changed', currentMotion);
                    }
                }
            }
        } catch (_) {}
    }

    // Reduced motion preference is refreshed on window focus and nativeTheme 'updated' (no 1.5s busy poll)

    try {
        nativeTheme.on('updated', () => {
            try {
                const prefersReducedMotion = checkWindowsReducedMotion();
                for (const win of browserWindows) {
                    if (win && !win.isDestroyed()) {
                        win.webContents.send('system-reduced-motion-changed', prefersReducedMotion);
                    }
                }
            } catch (_) {}

            try {
                const effectiveScheme = getEffectiveColorScheme();
                const bgColor = effectiveScheme === 'dark' ? '#121212' : '#ffffff';
                if (ctx.currentAppTheme === 'system') {
                    for (const win of browserWindows) {
                        if (win && !win.isDestroyed()) {
                            win.webContents.send('system-theme-updated', { shouldUseDarkColors: nativeTheme.shouldUseDarkColors });
                        }
                    }
                }
                for (const wc of webContents.getAllWebContents()) {
                    if (!wc.isDestroyed() && wc.getType() === 'webview') {
                        try {
                            wc.setBackgroundColor(bgColor);
                        } catch (_) {}
                    }
                }
            } catch (_) {}
        });
    } catch (_) {}

    ipcMain.handle('get-initial-launch-url', () => {
        const url = ctx.initialUrlToOpen;
        ctx.initialUrlToOpen = null;
        return url;
    });

    // Custom Wallpaper & Background Handlers

    return { registerWindowsBrowser, ensureLinuxDesktopEntry };
};
