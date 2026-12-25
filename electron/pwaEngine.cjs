const path = require('path');
const fs = require('fs/promises');
const fsSync = require('fs');
const os = require('os');
const crypto = require('crypto');

/**
 * Wraps a raw PNG buffer inside a minimal valid Windows ICO container (22-byte header + PNG payload).
 * Supported natively by Windows Vista through Windows 11 with zero native dependencies.
 */
function wrapPngInIco(pngBuffer) {
    if (!Buffer.isBuffer(pngBuffer) || pngBuffer.length < 24) return null;
    // Verify PNG magic signature
    if (pngBuffer[0] !== 0x89 || pngBuffer[1] !== 0x50 || pngBuffer[2] !== 0x4E || pngBuffer[3] !== 0x47) {
        return null;
    }
    const width = pngBuffer.readUInt32BE(16);
    const height = pngBuffer.readUInt32BE(20);
    const ico = Buffer.alloc(22 + pngBuffer.length);
    // ICONDIR
    ico.writeUInt16LE(0, 0); // reserved
    ico.writeUInt16LE(1, 2); // type: 1 = ICO
    ico.writeUInt16LE(1, 4); // count: 1 image
    // ICONDIRENTRY
    ico.writeUInt8(width >= 256 ? 0 : width, 6);
    ico.writeUInt8(height >= 256 ? 0 : height, 7);
    ico.writeUInt8(0, 8); // color palette
    ico.writeUInt8(0, 9); // reserved
    ico.writeUInt16LE(1, 10); // color planes
    ico.writeUInt16LE(32, 12); // bits per pixel
    ico.writeUInt32LE(pngBuffer.length, 14); // image size
    ico.writeUInt32LE(22, 18); // offset to image data
    pngBuffer.copy(ico, 22);
    return ico;
}

function sanitizeFileName(name) {
    return String(name || 'App')
        .replace(/[<>:"/\\|?*\x00-\x1F]/g, '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 64) || 'App';
}

function createPwaEngine({ app, BrowserWindow, shell, net, nativeImage, session, Menu, clipboard, getMainWindow, getCleanChromeUA, getEffectiveColorScheme }) {
    const pwasFilePath = path.join(app.getPath('userData'), 'pwas.json');
    const iconsDir = path.join(app.getPath('userData'), 'pwa-icons');
    const activePwaWindows = new Map(); // pwaId -> BrowserWindow

    let registry = [];

    function loadRegistrySync() {
        try {
            if (fsSync.existsSync(pwasFilePath)) {
                const raw = fsSync.readFileSync(pwasFilePath, 'utf8');
                const parsed = JSON.parse(raw);
                if (Array.isArray(parsed)) {
                    registry = parsed.filter((p) => p && p.id && p.startUrl);
                }
            }
        } catch (err) {
            console.warn('[PwaEngine] Failed to load pwas.json:', err?.message || err);
            registry = [];
        }
        return registry;
    }

    async function saveRegistry() {
        try {
            await fs.mkdir(path.dirname(pwasFilePath), { recursive: true });
            await fs.writeFile(pwasFilePath, JSON.stringify(registry, null, 2), 'utf8');
        } catch (err) {
            console.warn('[PwaEngine] Failed to save pwas.json:', err?.message || err);
        }
    }

    function broadcastListChanged() {
        const list = listPwas();
        for (const win of BrowserWindow.getAllWindows()) {
            if (win && !win.isDestroyed()) {
                try {
                    win.webContents.send('pwa-list-changed', list);
                } catch (_) {}
            }
        }
    }

    function listPwas() {
        return registry.map((item) => ({
            ...item,
            isRunning: activePwaWindows.has(item.id) && !activePwaWindows.get(item.id)?.isDestroyed?.()
        }));
    }

    async function downloadIcon(iconUrl, pwaId) {
        if (!iconUrl || !/^https?:\/\//i.test(iconUrl)) return { pngPath: '', icoPath: '' };
        await fs.mkdir(iconsDir, { recursive: true });
        try {
            const response = await net.fetch(iconUrl, { redirect: 'follow' });
            if (!response.ok) return { pngPath: '', icoPath: '' };
            const arrayBuf = await response.arrayBuffer();
            const rawBuf = Buffer.from(arrayBuf);
            if (!rawBuf.length) return { pngPath: '', icoPath: '' };

            let pngBuf = rawBuf;
            const isPng = rawBuf.length > 4 && rawBuf[0] === 0x89 && rawBuf[1] === 0x50;
            if (!isPng && nativeImage) {
                try {
                    const img = nativeImage.createFromBuffer(rawBuf);
                    if (!img.isEmpty()) {
                        pngBuf = img.resize({ width: 256, height: 256 }).toPNG();
                    }
                } catch (_) {}
            }

            const pngPath = path.join(iconsDir, `${pwaId}.png`);
            await fs.writeFile(pngPath, pngBuf);

            let icoPath = '';
            if (process.platform === 'win32') {
                const icoBuf = wrapPngInIco(pngBuf);
                if (icoBuf) {
                    icoPath = path.join(iconsDir, `${pwaId}.ico`);
                    await fs.writeFile(icoPath, icoBuf);
                }
            }
            return { pngPath, icoPath };
        } catch (err) {
            console.warn('[PwaEngine] Icon download failed:', err?.message || err);
            return { pngPath: '', icoPath: '' };
        }
    }

    function getShortcutPaths(pwa) {
        const safeName = sanitizeFileName(pwa.name);
        if (process.platform === 'win32') {
            return {
                desktop: path.join(app.getPath('desktop'), `${safeName}.lnk`),
                startMenu: path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'QBrowse Apps', `${safeName}.lnk`)
            };
        }
        if (process.platform === 'linux') {
            return {
                desktopFile: path.join(os.homedir(), '.local', 'share', 'applications', `qbrowse-pwa-${pwa.id}.desktop`)
            };
        }
        return {};
    }

    async function createOsShortcuts(pwa, { createDesktop = true } = {}) {
        const execPath = process.execPath;
        const baseArgs = app.isPackaged ? [] : [path.resolve(__dirname, '..')];
        const argStr = [...baseArgs, `--pwa=${pwa.id}`].map((a) => (a.includes(' ') ? `"${a}"` : a)).join(' ');
        const paths = getShortcutPaths(pwa);

        if (process.platform === 'win32' && typeof shell.writeShortcutLink === 'function') {
            const iconPath = (pwa.icoPath && fsSync.existsSync(pwa.icoPath))
                ? pwa.icoPath
                : (pwa.pngPath && fsSync.existsSync(pwa.pngPath) ? pwa.pngPath : execPath);

            const linkOpts = {
                target: execPath,
                args: argStr,
                description: `${pwa.name} (QBrowse App)`,
                icon: iconPath,
                iconIndex: 0,
                appUserModelId: `com.qbrowse.pwa.${pwa.id}`
            };

            if (createDesktop && paths.desktop) {
                try {
                    shell.writeShortcutLink(paths.desktop, 'create', linkOpts);
                } catch (err) {
                    console.warn('[PwaEngine] Failed to create desktop shortcut:', err?.message || err);
                }
            }
            if (paths.startMenu) {
                try {
                    await fs.mkdir(path.dirname(paths.startMenu), { recursive: true });
                    shell.writeShortcutLink(paths.startMenu, 'create', linkOpts);
                } catch (err) {
                    console.warn('[PwaEngine] Failed to create Start Menu shortcut:', err?.message || err);
                }
            }
        } else if (process.platform === 'linux' && paths.desktopFile) {
            try {
                await fs.mkdir(path.dirname(paths.desktopFile), { recursive: true });
                const iconLine = pwa.pngPath && fsSync.existsSync(pwa.pngPath) ? `Icon=${pwa.pngPath}\n` : '';
                const content = `[Desktop Entry]\nType=Application\nName=${pwa.name}\nExec="${execPath}" ${argStr}\n${iconLine}Terminal=false\nCategories=Network;WebBrowser;\nStartupWMClass=qbrowse-pwa-${pwa.id}\n`;
                await fs.writeFile(paths.desktopFile, content, 'utf8');
            } catch (err) {
                console.warn('[PwaEngine] Failed to create .desktop file:', err?.message || err);
            }
        }
    }

    async function removeOsShortcuts(pwa) {
        const paths = getShortcutPaths(pwa);
        for (const p of Object.values(paths)) {
            if (p && fsSync.existsSync(p)) {
                await fs.rm(p, { force: true }).catch(() => {});
            }
        }
    }

    async function installPwa(payload = {}) {
        const rawUrl = String(payload.startUrl || payload.url || '').trim();
        if (!rawUrl || !/^https?:\/\//i.test(rawUrl)) {
            return { ok: false, error: 'Invalid app URL' };
        }
        let parsedUrl;
        try {
            parsedUrl = new URL(rawUrl);
        } catch {
            return { ok: false, error: 'Malformed app URL' };
        }

        const origin = parsedUrl.origin;
        const scope = payload.scope || `${origin}/`;
        const name = String(payload.name || payload.shortName || parsedUrl.hostname).trim().slice(0, 80);
        const existing = registry.find((p) => p.origin === origin && p.startUrl === parsedUrl.href);
        const id = existing ? existing.id : crypto.createHash('sha1').update(`${origin}|${parsedUrl.href}`).digest('hex').slice(0, 12);

        const iconSource = payload.iconUrl || `https://www.google.com/s2/favicons?domain=${encodeURIComponent(parsedUrl.hostname)}&sz=128`;
        const { pngPath, icoPath } = await downloadIcon(iconSource, id);

        const record = {
            id,
            name,
            shortName: String(payload.shortName || name).trim(),
            startUrl: parsedUrl.href,
            origin,
            scope,
            manifestUrl: payload.manifestUrl || '',
            iconUrl: iconSource,
            pngPath: pngPath || existing?.pngPath || '',
            icoPath: icoPath || existing?.icoPath || '',
            themeColor: payload.themeColor || '',
            backgroundColor: payload.backgroundColor || '',
            profileId: payload.profileId || 'default',
            installedAt: existing?.installedAt || Date.now(),
            updatedAt: Date.now()
        };

        registry = registry.filter((p) => p.id !== id);
        registry.push(record);
        await saveRegistry();
        await createOsShortcuts(record, { createDesktop: payload.createDesktopShortcut !== false });
        broadcastListChanged();

        return { ok: true, pwa: record };
    }

    async function updatePwa(pwaId, patch = {}) {
        const idx = registry.findIndex((p) => p.id === pwaId);
        if (idx === -1) return { ok: false, error: 'App not found' };
        const existing = registry[idx];
        const nextName = patch.name !== undefined ? String(patch.name || '').trim().slice(0, 80) : existing.name;
        if (!nextName) return { ok: false, error: 'App name cannot be empty' };

        let nextStartUrl = existing.startUrl;
        let nextOrigin = existing.origin;
        let nextScope = existing.scope;
        if (patch.startUrl !== undefined) {
            const raw = String(patch.startUrl || '').trim();
            if (!/^https?:\/\//i.test(raw)) {
                return { ok: false, error: 'Start URL must start with http:// or https://' };
            }
            try {
                const parsed = new URL(raw);
                nextStartUrl = parsed.href;
                nextOrigin = parsed.origin;
                nextScope = patch.scope || `${parsed.origin}/`;
            } catch {
                return { ok: false, error: 'Malformed Start URL' };
            }
        }

        const renamed = nextName !== existing.name;
        if (renamed) {
            await removeOsShortcuts(existing);
        }

        const updated = {
            ...existing,
            name: nextName,
            shortName: nextName,
            startUrl: nextStartUrl,
            origin: nextOrigin,
            scope: nextScope,
            updatedAt: Date.now()
        };
        registry[idx] = updated;
        await saveRegistry();

        if (renamed || patch.recreateShortcuts) {
            await createOsShortcuts(updated, { createDesktop: patch.createDesktop !== false });
        }

        const runningWin = activePwaWindows.get(pwaId);
        if (runningWin && !runningWin.isDestroyed()) {
            try { runningWin.setTitle(updated.name); } catch (_) {}
        }

        broadcastListChanged();
        return { ok: true, pwa: updated };
    }

    async function clearPwaData(pwaId) {
        const pwa = registry.find((p) => p.id === pwaId);
        if (!pwa) return { ok: false, error: 'App not found' };
        if (!session || typeof session.fromPartition !== 'function') {
            return { ok: false, error: 'Session API unavailable' };
        }
        try {
            const ses = session.fromPartition(`persist:profile_${pwa.profileId || 'default'}`);
            await ses.clearStorageData({ origin: pwa.origin });
            return { ok: true, id: pwaId };
        } catch (err) {
            return { ok: false, error: err?.message || 'Failed to clear app data' };
        }
    }

    async function uninstallPwa(pwaId) {
        const idx = registry.findIndex((p) => p.id === pwaId);
        if (idx === -1) return { ok: false, error: 'App not found' };
        const [removed] = registry.splice(idx, 1);

        const runningWin = activePwaWindows.get(pwaId);
        if (runningWin && !runningWin.isDestroyed()) {
            try { runningWin.close(); } catch (_) {}
        }
        activePwaWindows.delete(pwaId);

        await removeOsShortcuts(removed);
        if (removed.pngPath) await fs.rm(removed.pngPath, { force: true }).catch(() => {});
        if (removed.icoPath) await fs.rm(removed.icoPath, { force: true }).catch(() => {});
        await saveRegistry();
        broadcastListChanged();
        return { ok: true, id: pwaId };
    }

    function launchPwaWindow(pwaId) {
        const pwa = registry.find((p) => p.id === pwaId);
        if (!pwa) return { ok: false, error: 'App not found' };

        const existing = activePwaWindows.get(pwaId);
        if (existing && !existing.isDestroyed()) {
            if (existing.isMinimized()) existing.restore();
            existing.focus();
            return { ok: true, pwaId, reused: true };
        }

        const iconPath = (process.platform === 'win32' && pwa.icoPath && fsSync.existsSync(pwa.icoPath))
            ? pwa.icoPath
            : (pwa.pngPath && fsSync.existsSync(pwa.pngPath) ? pwa.pngPath : undefined);
        const scheme = typeof getEffectiveColorScheme === 'function' ? getEffectiveColorScheme() : 'dark';
        const fallbackBg = scheme === 'dark' ? '#0c0d14' : '#ffffff';

        const savedBounds = pwa.windowBounds && typeof pwa.windowBounds === 'object' ? pwa.windowBounds : null;
        const winOpts = {
            title: pwa.name,
            width: savedBounds?.width >= 420 ? savedBounds.width : 1200,
            height: savedBounds?.height >= 360 ? savedBounds.height : 820,
            minWidth: 420,
            minHeight: 360,
            autoHideMenuBar: true,
            backgroundColor: pwa.backgroundColor || fallbackBg,
            icon: iconPath,
            webPreferences: {
                partition: `persist:profile_${pwa.profileId || 'default'}`,
                contextIsolation: true,
                nodeIntegration: false,
                sandbox: true
            }
        };
        if (typeof savedBounds?.x === 'number' && typeof savedBounds?.y === 'number') {
            winOpts.x = savedBounds.x;
            winOpts.y = savedBounds.y;
        }
        const pwaWin = new BrowserWindow(winOpts);

        let boundsSaveTimer = null;
        const persistBounds = () => {
            if (!pwaWin || pwaWin.isDestroyed() || pwaWin.isMaximized() || pwaWin.isMinimized()) return;
            try {
                const b = pwaWin.getBounds();
                const target = registry.find((p) => p.id === pwaId);
                if (target) {
                    target.windowBounds = b;
                    saveRegistry().catch(() => {});
                }
            } catch (_) {}
        };
        const scheduleBoundsSave = () => {
            if (boundsSaveTimer) clearTimeout(boundsSaveTimer);
            boundsSaveTimer = setTimeout(persistBounds, 500);
        };
        pwaWin.on('resize', scheduleBoundsSave);
        pwaWin.on('move', scheduleBoundsSave);

        if (Menu && typeof Menu.buildFromTemplate === 'function') {
            pwaWin.webContents.on('context-menu', (_ev, params) => {
                const wc = pwaWin.webContents;
                const template = [
                    { label: 'Back', enabled: wc.canGoBack?.() || false, click: () => wc.goBack() },
                    { label: 'Forward', enabled: wc.canGoForward?.() || false, click: () => wc.goForward() },
                    { label: 'Reload', click: () => wc.reload() },
                    { type: 'separator' },
                    {
                        label: 'Copy Page URL',
                        click: () => {
                            try { clipboard?.writeText(wc.getURL() || pwa.startUrl); } catch (_) {}
                        }
                    },
                    {
                        label: 'Open in QBrowse',
                        click: () => {
                            const url = wc.getURL() || pwa.startUrl;
                            const mainWin = typeof getMainWindow === 'function' ? getMainWindow() : null;
                            if (mainWin && !mainWin.isDestroyed()) {
                                mainWin.show();
                                mainWin.focus();
                                mainWin.webContents.send('open-new-tab-url', { url });
                            }
                        }
                    },
                    { type: 'separator' },
                    { label: 'Zoom In', click: () => wc.setZoomFactor(Math.min(3, (wc.getZoomFactor() || 1) + 0.1)) },
                    { label: 'Zoom Out', click: () => wc.setZoomFactor(Math.max(0.5, (wc.getZoomFactor() || 1) - 0.1)) },
                    { label: 'Reset Zoom', click: () => wc.setZoomFactor(1) },
                    { type: 'separator' },
                    { label: 'Inspect Element', click: () => wc.inspectElement(params.x || 0, params.y || 0) }
                ];
                try { Menu.buildFromTemplate(template).popup({ window: pwaWin }); } catch (_) {}
            });
        }

        try {
            if (typeof getCleanChromeUA === 'function') {
                pwaWin.webContents.setUserAgent(getCleanChromeUA());
            }
        } catch (_) {}

        pwaWin.webContents.setWindowOpenHandler(({ url }) => {
            try {
                const target = new URL(url);
                if (target.origin === pwa.origin) {
                    return { action: 'allow' };
                }
            } catch (_) {}
            const mainWin = typeof getMainWindow === 'function' ? getMainWindow() : null;
            if (mainWin && !mainWin.isDestroyed()) {
                mainWin.show();
                mainWin.focus();
                mainWin.webContents.send('open-new-tab-url', { url });
            }
            return { action: 'deny' };
        });

        pwaWin.on('closed', () => {
            if (boundsSaveTimer) clearTimeout(boundsSaveTimer);
            activePwaWindows.delete(pwaId);
            broadcastListChanged();
        });

        activePwaWindows.set(pwaId, pwaWin);
        pwaWin.loadURL(pwa.startUrl).catch(() => {});
        broadcastListChanged();
        return { ok: true, pwaId };
    }

    function extractPwaArg(argv = []) {
        for (const arg of argv) {
            if (typeof arg === 'string' && arg.startsWith('--pwa=')) {
                const id = arg.slice(6).trim().replace(/^["']|["']$/g, '');
                if (id) return id;
            }
        }
        return null;
    }

    loadRegistrySync();

    return {
        listPwas,
        installPwa,
        updatePwa,
        clearPwaData,
        uninstallPwa,
        launchPwaWindow,
        extractPwaArg,
        activePwaWindows
    };
}

module.exports = { createPwaEngine, wrapPngInIco };
