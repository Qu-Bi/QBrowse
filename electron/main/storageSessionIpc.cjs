'use strict';

module.exports = function registerStorageSessionIpc(ctx) {
    const {
        BrowserWindow,
        DOH_PROVIDERS,
        VALID_VAULT_PROVIDER_RE,
        adblockEngine,
        app,
        applyDnsConfiguration,
        assertTrustedAppShell,
        broadcastSmartDarkToOAuthWindows,
        createWindow,
        debugLog,
        dialog,
        ensureMacOSMediaAccess,
        extensionEngine,
        formatDohUrl,
        fs,
        fsSync,
        getSettingsStore,
        ipcMain,
        isInternalAppShellWebContents,
        isUrlExcludedFromDarkMode,
        net,
        normalizeWhitelist,
        os,
        path,
        permissionManager,
        resolveSmartDarkConfig,
        rustBridge,
        session,
        settleBluetoothPairing,
        settleDeviceChooser,
        webContents
    } = ctx;

    // --- PERMISSIONS & COOKIE STORAGE MANAGEMENT ---
    // Site permissions are managed centrally by PermissionManager (persisted per-origin in userData/site-permissions.json,
    // while Ghost/Tor ephemeral sessions stay strictly in memory and never touch disk).

    function getSessionByPartition(partition) {
        if (partition && typeof partition === 'string' && partition.trim()) {
            return session.fromPartition(partition.trim());
        }
        return session.defaultSession;
    }

    ipcMain.handle('get-cookies', async (event, filter = {}) => {
        assertTrustedAppShell(event, 'get-cookies');
        try {
            const targetSession = getSessionByPartition(filter.partition);
            const cookieFilter = { ...filter };
            delete cookieFilter.partition;
            const cookies = await targetSession.cookies.get(cookieFilter);
            return cookies.map(c => ({
                name: c.name,
                value: c.value,
                domain: c.domain,
                path: c.path,
                secure: c.secure,
                httpOnly: c.httpOnly,
                expirationDate: c.expirationDate,
                sameSite: c.sameSite
            }));
        } catch (e) {
            return [];
        }
    });

    ipcMain.handle('remove-cookie', async (event, url, name, partition) => {
        assertTrustedAppShell(event, 'remove-cookie');
        try {
            const targetSession = getSessionByPartition(partition);
            await targetSession.cookies.remove(url, name);
            return true;
        } catch (e) {
            return false;
        }
    });

    ipcMain.handle('clear-site-cookies', async (event, domain, partition) => {
        assertTrustedAppShell(event, 'clear-site-cookies');
        try {
            const targetSession = getSessionByPartition(partition);
            const cleanDomain = domain.replace(/^www\./, '').toLowerCase();
            const cookies = await targetSession.cookies.get({});
            let count = 0;
            for (const c of cookies) {
                if (c.domain.toLowerCase().includes(cleanDomain)) {
                    const protocol = c.secure ? 'https' : 'http';
                    const cleanCookieDomain = c.domain.startsWith('.') ? c.domain.substring(1) : c.domain;
                    const url = `${protocol}://${cleanCookieDomain}${c.path}`;
                    await targetSession.cookies.remove(url, c.name);
                    count++;
                }
            }
            await targetSession.clearStorageData({
                origin: `https://${cleanDomain}`,
                storages: ['cookies', 'localstorage', 'caches', 'indexdb', 'websql']
            });
            return count;
        } catch (e) {
            return 0;
        }
    });

    ipcMain.handle('clear-all-data', async (event, options = {}) => {
        assertTrustedAppShell(event, 'clear-all-data');
        try {
            const storages = [];
            if (options.cookies) storages.push('cookies');
            if (options.cache) storages.push('caches', 'shadercache');
            if (options.storage) storages.push('localstorage', 'indexdb', 'websql');
            
            const targetSession = getSessionByPartition(options.partition);
            await targetSession.clearStorageData({
                storages: storages.length > 0 ? storages : ['cookies', 'localstorage', 'caches', 'shadercache']
            });
            await targetSession.clearCache();
            return true;
        } catch (e) {
            return false;
        }
    });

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

    ipcMain.handle('get-app-metrics', async () => {
        try {
            const metrics = app.getAppMetrics();
            const pidInfoMap = new Map();
            try {
                const allWc = webContents && typeof webContents.getAllWebContents === 'function'
                    ? webContents.getAllWebContents()
                    : [];
                for (const wc of allWc) {
                    if (!wc || (typeof wc.isDestroyed === 'function' && wc.isDestroyed())) continue;
                    const pid = typeof wc.getOSProcessId === 'function' ? wc.getOSProcessId() : 0;
                    if (!pid) continue;
                    let entry = pidInfoMap.get(pid);
                    if (!entry) {
                        entry = { isUiShell: false, tabs: [] };
                        pidInfoMap.set(pid, entry);
                    }
                    const wcType = typeof wc.getType === 'function' ? wc.getType() : '';
                    const isShell = Boolean(
                        wcType === 'window' ||
                        (typeof isInternalAppShellWebContents === 'function' && isInternalAppShellWebContents(wc))
                    );
                    if (isShell) {
                        entry.isUiShell = true;
                    } else if (wcType === 'webview') {
                        const url = typeof wc.getURL === 'function' ? wc.getURL() : '';
                        const title = typeof wc.getTitle === 'function' ? wc.getTitle() : '';
                        if (url && url !== 'about:blank') {
                            entry.tabs.push({ url, title });
                        }
                    }
                }
            } catch (_) {}

            const procList = metrics.map(m => {
                const pssKB = readLinuxPssKb(m.pid);
                const privateKB = m.memory?.privateBytes || 0;
                const workingSetKB = m.memory?.workingSetSize || 0;
                const memMB = pssKB > 0
                    ? Math.round(pssKB / 1024)
                    : (privateKB > 0 ? Math.round(privateKB / 1024) : Math.round(workingSetKB / 1024));
                const memorySource = pssKB > 0 ? 'pss' : (privateKB > 0 ? 'private' : 'rss');
                const wcInfo = pidInfoMap.get(m.pid);
                return {
                    pid: m.pid,
                    type: m.type,
                    cpu: Math.round((m.cpu?.percentCPUUsage || 0) * 10) / 10,
                    memoryMB: memMB,
                    memorySource,
                    workingSetMB: Math.round(workingSetKB / 1024),
                    peakMemoryMB: Math.round((m.memory?.peakWorkingSetSize || 0) / 1024),
                    isMain: m.pid === process.pid,
                    isUiShell: Boolean(wcInfo?.isUiShell),
                    tabs: wcInfo?.tabs || []
                };
            });

            try {
                const totalSysMemMB = Math.round(os.totalmem() / (1024 * 1024));
                const freeSysMemMB = Math.round(os.freemem() / (1024 * 1024));
                procList.system = {
                    totalMB: totalSysMemMB,
                    freeMB: freeSysMemMB,
                    usedMB: totalSysMemMB - freeSysMemMB
                };
            } catch (sysErr) {}

            return procList;
        } catch (e) {
            return [];
        }
    });

    ipcMain.handle('kill-process', async (event, pid) => {
        assertTrustedAppShell(event, 'kill-process');
        try {
            if (!pid || pid === process.pid) {
                console.warn('[TaskManager] Cannot terminate the main browser process via IPC.');
                return false;
            }
            process.kill(pid);
            debugLog(`[TaskManager] Terminated process ${pid}`);
            return true;
        } catch (err) {
            console.warn(`[TaskManager] Failed to terminate process ${pid}:`, err);
            return false;
        }
    });

    ipcMain.handle('open-new-window', async (event, options = {}) => {
        try {
            createWindow(options);
            return true;
        } catch (err) {
            console.warn('Failed to open new window:', err);
            return false;
        }
    });

    ipcMain.handle('get-window-id', (event) => {
        return event.sender.id;
    });

    ipcMain.handle('tab-transferred', (event, { sourceWindowId, tabId }) => {
        try {
            const allWins = BrowserWindow.getAllWindows();
            for (const w of allWins) {
                if (w.webContents && w.webContents.id === sourceWindowId) {
                    w.webContents.send('tab-removed-from-window', { tabId });
                    return true;
                }
                if (w.id === sourceWindowId) {
                    w.webContents.send('tab-removed-from-window', { tabId });
                    return true;
                }
            }
        } catch (err) {
            console.warn('[TabTransfer] Failed to notify source window:', err);
        }
        return false;
    });

    ipcMain.handle('open-new-window-with-tab', async (event, { tab, spaceType, screenX, screenY }) => {
        try {
            createWindow({
                initialTab: tab,
                space: spaceType || 'personal',
                x: typeof screenX === 'number' ? Math.max(0, screenX - 120) : undefined,
                y: typeof screenY === 'number' ? Math.max(0, screenY - 60) : undefined
            });
            return true;
        } catch (err) {
            console.warn('Failed to open new window with tab:', err);
            return false;
        }
    });

    ipcMain.handle('close-current-window', async (event) => {
        try {
            const win = BrowserWindow.fromWebContents(event.sender);
            if (win && !win.isDestroyed()) {
                win.close();
                return true;
            }
        } catch (err) {}
        return false;
    });

    ipcMain.handle('clear-ghost-session', async () => {
        try {
            const ghostSess = session.fromPartition('ghost');
            if (ghostSess) {
                await ghostSess.clearStorageData();
                await ghostSess.clearCache();
                debugLog('[Ghost Mode] In-memory ghost session data and cache cleared.');
            }
            permissionManager.clearSessionPermissions('ghost');
            return true;
        } catch (e) {
            console.warn('[Ghost Mode] Error clearing ghost session:', e);
            return false;
        }
    });

    ipcMain.handle('clear-tor-session', async () => {
        try {
            const torSess = session.fromPartition('tor');
            if (torSess) {
                await torSess.clearStorageData();
                await torSess.clearCache();
                debugLog('[Tor Mode] In-memory tor session data and cache cleared.');
            }
            permissionManager.clearSessionPermissions('tor');
            return true;
        } catch (e) {
            console.warn('[Tor Mode] Error clearing tor session:', e);
            return false;
        }
    });

    ipcMain.on('qbrowse-permission-response', async (event, payload = {}) => {
        try {
            const { requestId, decision } = payload || {};
            if (!requestId) return;
            await permissionManager.resolveLivePrompt(requestId, decision || 'dismiss', {
                notifyDismiss: false,
                beforeGrant: async (entry) => {
                    if (entry?.keys && (entry.keys.includes('camera') || entry.keys.includes('microphone'))) {
                        return ensureMacOSMediaAccess(entry.keys);
                    }
                    return true;
                }
            });
        } catch (err) {
            console.warn('[Permissions] Response handler error:', err?.message || err);
        }
    });

    ipcMain.handle('get-site-permissions', async (event, originOrDomain, options = {}) => {
        if (!originOrDomain) return permissionManager.getAllPersistentPermissions();
        return permissionManager.getSitePermissions(originOrDomain, options || {});
    });

    ipcMain.handle('set-site-permission', async (event, originOrDomain, permission, value, options = {}) => {
        if (!originOrDomain || !permission) return false;
        return permissionManager.setSitePermission(originOrDomain, permission, value, options || {});
    });

    ipcMain.handle('get-all-site-permissions', async () => {
        return permissionManager.getAllPersistentPermissions();
    });

    ipcMain.handle('reset-site-permissions', async (event, originOrDomain, options = {}) => {
        if (!originOrDomain) return false;
        return permissionManager.resetSitePermissions(originOrDomain, options || {});
    });

    ipcMain.on('qbrowse-device-chooser-response', (_event, payload = {}) => {
        settleDeviceChooser(payload?.requestId, payload?.selectedId, Boolean(payload?.remember));
    });

    ipcMain.on('qbrowse-bluetooth-pairing-response', (_event, payload = {}) => {
        settleBluetoothPairing(payload?.requestId, Boolean(payload?.confirmed), payload?.pin || '');
    });

    ipcMain.handle('get-site-devices', async (_event, originOrDomain, options = {}) => {
        if (!originOrDomain) return [];
        return permissionManager.getGrantedDevices(originOrDomain, options || {});
    });

    ipcMain.handle('revoke-site-device', async (_event, originOrDomain, deviceType, deviceKey, options = {}) => {
        if (!originOrDomain || !deviceType || !deviceKey) return false;
        return permissionManager.revokeDevice(originOrDomain, deviceType, deviceKey, options || {});
    });

    ipcMain.handle('qsync-wipe-all-local-data', async () => {
        const userDataPath = app.getPath('userData');

        // 1. Wipe SQLite storage tables cleanly on the open handle
        try {
            if (typeof rustBridge.storageWipeAll === 'function') {
                rustBridge.storageWipeAll();
            } else if (typeof rustBridge.storageClearHistory === 'function') {
                rustBridge.storageClearHistory(null);
            }
        } catch (err) {
            console.warn('[QSync Wipe] storageWipeAll warning:', err?.message || err);
        }

        // 2. Wipe in-memory & persisted permissions and granted devices
        try {
            if (permissionManager) {
                permissionManager.persistentStore = {};
                permissionManager.persistentDevices = {};
                permissionManager.sessionDecisions?.clear?.();
                permissionManager.sessionDevices?.clear?.();
            }
        } catch (_) {}

        // 3. Unload all extensions across profiles
        try {
            const reg = extensionEngine.registry || {};
            for (const pid of Object.keys(reg)) {
                const entries = reg[pid] || {};
                for (const extId of Object.keys(entries)) {
                    try {
                        await extensionEngine.unloadSingleExtension(entries[extId], pid);
                    } catch (_) {}
                }
            }
            extensionEngine.registry = { default: {} };
            await extensionEngine.saveRegistry().catch(() => {});
        } catch (_) {}

        // 4. Clear Electron session cookies, storage, and caches (default + profile partitions)
        const partitionsToClear = new Set(['default']);
        try {
            const partDir = path.join(userDataPath, 'Partitions');
            if (fsSync.existsSync(partDir)) {
                for (const ent of fsSync.readdirSync(partDir)) {
                    partitionsToClear.add(`persist:${ent}`);
                }
            }
        } catch (_) {}

        for (const part of partitionsToClear) {
            try {
                const ses = part === 'default' ? session.defaultSession : session.fromPartition(part);
                if (!ses) continue;
                await ses.clearStorageData().catch(() => {});
                await ses.clearCache().catch(() => {});
                await ses.clearAuthCache().catch(() => {});
            } catch (_) {}
        }

        // 5. Remove userData files/folders for personal data while preserving models/, bin/, firebase.json, .env, adblock-cache/
        const wipeTargets = [
            'site-permissions.json',
            'site-devices.json',
            'extensions',
            'extensions_dnr',
            'vault',
            'vault.json',
            'qvault.db',
            'qvault.json',
            'github.json',
            'github-cache.json',
            'settings.json',
            'chrome-flags.json',
            'profiles.json',
            'backgrounds',
            'thumbnails',
            'torrents',
            'tor_data'
        ];
        for (const rel of wipeTargets) {
            try {
                await fs.rm(path.join(userDataPath, rel), { recursive: true, force: true });
            } catch (_) {}
        }

        return { ok: true };
    });

    ipcMain.handle('select-folder', async () => {
        try {
            const result = await dialog.showOpenDialog(ctx.mainWindow, {
                properties: ['openDirectory'],
                title: 'Select Downloads Directory'
            });
            if (!result.canceled && result.filePaths.length > 0) {
                return result.filePaths[0];
            }
            return null;
        } catch {
            return null;
        }
    });

    ipcMain.handle('set-doh', async (event, payload) => {
        try {
            let opts = {};
            if (typeof payload === 'string') {
                opts = { provider: payload };
            } else if (payload && typeof payload === 'object') {
                opts = payload;
            }

            if (opts.provider) ctx.settingsStore.doh = opts.provider;
            if (opts.mode) ctx.settingsStore.dohMode = opts.mode;
            if (opts.customUrl !== undefined) ctx.settingsStore.customDohUrl = opts.customUrl;

            try {
                fsSync.writeFileSync(ctx.settingsPath, JSON.stringify(ctx.settingsStore, null, 2), 'utf8');
            } catch (_) {}

            return applyDnsConfiguration(opts);
        } catch (err) {
            console.error('[DNS] set-doh error:', err);
            return { success: false, error: err.message };
        }
    });

    ipcMain.handle('test-dns', async (event, endpoint) => {
        try {
            let url = endpoint;
            if (!url || typeof url !== 'string') {
                const provider = ctx.settingsStore.doh || 'cloudflare';
                url = provider === 'custom' ? ctx.settingsStore.customDohUrl : (DOH_PROVIDERS[provider] || DOH_PROVIDERS.cloudflare);
            }
            url = formatDohUrl(url);
            if (!url) return { ok: false, error: 'Invalid DNS endpoint URL' };

            const testUrl = url.includes('?') ? `${url}&name=cloudflare.com&type=A` : `${url}?name=cloudflare.com&type=A`;
            const start = Date.now();
            const response = await net.fetch(testUrl, {
                headers: { 'accept': 'application/dns-json, application/dns-message, text/html' },
                method: 'GET'
            });
            const latency = Date.now() - start;
            return {
                ok: response.ok || response.status === 400 || response.status === 405,
                status: response.status,
                latency,
                server: url
            };
        } catch (err) {
            return { ok: false, error: err.message };
        }
    });

    ipcMain.handle('get-settings', () => {
        return getSettingsStore();
    });

    ipcMain.handle('get-smart-dark-state', (event, url) => {
        try {
            if (isInternalAppShellWebContents(event.sender)) {
                return { isForceDark: false, isExcluded: true, excludeMedia: true };
            }
            const { isForceDark, exclusions, excludeMedia } = resolveSmartDarkConfig();
            const isExcluded = isUrlExcludedFromDarkMode(url, exclusions);
            return { isForceDark, isExcluded, excludeMedia };
        } catch (_) {
            return { isForceDark: false, isExcluded: false, excludeMedia: true };
        }
    });

    ipcMain.handle('get-text-highlight-state', () => {
        const store = getSettingsStore();
        return {
            style: store?.textHighlightStyle || ctx.liveTextHighlightState.style || 'tinted',
            color: store?.textHighlightColor || ctx.liveTextHighlightState.color || 'accent',
            accentColor: store?.accentColor || ctx.liveTextHighlightState.accentColor || '#d4bc94',
            applyToWeb: typeof store?.textHighlightApplyToWeb === 'boolean' ? store.textHighlightApplyToWeb : (ctx.liveTextHighlightState.applyToWeb !== false)
        };
    });

    ipcMain.on('sync-text-highlight-state', (event, payload = {}) => {
        if (typeof payload.style === 'string') {
            ctx.liveTextHighlightState.style = payload.style;
            ctx.settingsStore['textHighlightStyle'] = payload.style;
        }
        if (typeof payload.color === 'string') {
            ctx.liveTextHighlightState.color = payload.color;
            ctx.settingsStore['textHighlightColor'] = payload.color;
        }
        if (typeof payload.accentColor === 'string') {
            ctx.liveTextHighlightState.accentColor = payload.accentColor;
        }
        if (typeof payload.applyToWeb === 'boolean') {
            ctx.liveTextHighlightState.applyToWeb = payload.applyToWeb;
            ctx.settingsStore['textHighlightApplyToWeb'] = payload.applyToWeb;
        }
        ctx.scheduleSettingsDiskFlush();
        try {
            const state = {
                style: ctx.liveTextHighlightState.style,
                color: ctx.liveTextHighlightState.color,
                accentColor: ctx.liveTextHighlightState.accentColor,
                applyToWeb: ctx.liveTextHighlightState.applyToWeb
            };
            for (const wc of webContents.getAllWebContents()) {
                if (!wc || wc.isDestroyed() || wc.getType() !== 'webview') continue;
                try { wc.send('apply-text-highlight', state); } catch (_) {}
            }
        } catch (_) {}
    });

    ipcMain.on('sync-smart-dark-state', (event, { isForceDark, darkExclusions, darkExcludeMedia }) => {
        if (typeof isForceDark === 'boolean') {
            ctx.liveSmartDarkState.isForceDark = isForceDark;
            ctx.settingsStore['isForceDark'] = isForceDark;
        }
        if (Array.isArray(darkExclusions)) {
            const normalized = normalizeWhitelist(darkExclusions);
            ctx.liveSmartDarkState.darkExclusions = normalized;
            ctx.settingsStore['darkExclusions'] = normalized;
        }
        if (typeof darkExcludeMedia === 'boolean') {
            ctx.liveSmartDarkState.darkExcludeMedia = darkExcludeMedia;
            ctx.settingsStore['darkExcludeMedia'] = darkExcludeMedia;
        }
        if (!ctx.settingsPath) {
            ctx.settingsPath = path.join(app.getPath('userData'), 'settings.json');
        }
        try {
            fsSync.writeFileSync(ctx.settingsPath, JSON.stringify(ctx.settingsStore, null, 2), 'utf8');
        } catch (_) {}
        broadcastSmartDarkToOAuthWindows();
    });

    let settingsFlushTimer = null;
    function scheduleSettingsDiskFlush() {
        if (settingsFlushTimer) clearTimeout(settingsFlushTimer);
        settingsFlushTimer = setTimeout(() => {
            settingsFlushTimer = null;
            if (!ctx.settingsPath) {
                try {
                    ctx.settingsPath = path.join(app.getPath('userData'), 'settings.json');
                } catch (_) {
                    return;
                }
            }
            const serialized = JSON.stringify(ctx.settingsStore, null, 2);
            fs.writeFile(ctx.settingsPath, serialized, 'utf8').catch(() => {});
        }, 120);
    }

    app.on('before-quit', () => {
        ctx.stopTorrentPoller();
        try { rustBridge.torrentShutdown?.().catch?.(() => {}); } catch (_) {}
        if (settingsFlushTimer) {
            clearTimeout(settingsFlushTimer);
            settingsFlushTimer = null;
            try {
                if (!ctx.settingsPath) {
                    ctx.settingsPath = path.join(app.getPath('userData'), 'settings.json');
                }
                fsSync.writeFileSync(ctx.settingsPath, JSON.stringify(ctx.settingsStore, null, 2), 'utf8');
            } catch (_) {}
        }
    });

    ipcMain.handle('save-setting', (event, data) => {
        assertTrustedAppShell(event, 'save-setting');
        if (!ctx.settingsPath) {
            ctx.settingsPath = path.join(app.getPath('userData'), 'settings.json');
        }
        const batchObj = (data && typeof data === 'object')
            ? (data.batch || (data.key && typeof data.key === 'object' ? data.key.batch : null))
            : null;
        if (batchObj && typeof batchObj === 'object') {
            let shouldBroadcastSmartDark = false;
            Object.entries(batchObj).forEach(([k, v]) => {
                if (typeof k === 'string') {
                    ctx.settingsStore[k] = v;
                    if (k === 'adblockEnabled' && typeof v === 'boolean') {
                        adblockEngine.setActive(v);
                    }
                    if (k === 'adblockCustomBlockedDomains') {
                        adblockEngine.rebuildCustomRules(ctx.settingsStore);
                    }
                    if (k === 'isForceDark' && typeof v === 'boolean') {
                        ctx.liveSmartDarkState.isForceDark = v;
                        shouldBroadcastSmartDark = true;
                    }
                    if (k === 'darkExclusions' && Array.isArray(v)) {
                        const normalized = normalizeWhitelist(v);
                        ctx.settingsStore[k] = normalized;
                        ctx.liveSmartDarkState.darkExclusions = normalized;
                        shouldBroadcastSmartDark = true;
                    }
                    if (k === 'darkExcludeMedia' && typeof v === 'boolean') {
                        ctx.liveSmartDarkState.darkExcludeMedia = v;
                        shouldBroadcastSmartDark = true;
                    }
                    if (k === 'a11yReducedMotion') {
                        ctx.settingsStore.a11yReducedMotion = Boolean(v);
                    }
                    if (k === 'passkeyProviderMode' && (v === 'hardware' || v === 'qvault')) {
                        ctx.livePasskeyState.passkeyProviderMode = v;
                    }
                    if (k === 'passkeyHardwareFallback' && typeof v === 'boolean') {
                        ctx.livePasskeyState.passkeyHardwareFallback = v;
                    }
                    if (k === 'vaultProvider' && typeof v === 'string' && VALID_VAULT_PROVIDER_RE.test(v)) {
                        ctx.livePasskeyState.vaultProvider = v;
                    }
                    if (k === 'torrentDownloadLimitKbps' || k === 'torrentUploadLimitKbps') {
                        ctx.applyLiveTorrentRateLimits();
                    }
                }
            });
            ctx.scheduleSettingsDiskFlush();
            if (shouldBroadcastSmartDark) {
                broadcastSmartDarkToOAuthWindows();
            }
            return true;
        }
        const rawKey = (data && typeof data === "object" && typeof data.key === "object" && data.key?.key) ? data.key.key : data?.key;
        const rawValue = (data && typeof data === "object" && typeof data.key === "object" && data.key?.value !== undefined) ? data.key.value : data?.value;
        if (rawKey && typeof rawKey === "string") {
            ctx.settingsStore[rawKey] = rawValue;
            if (rawKey === 'adblockEnabled' && typeof rawValue === 'boolean') {
                adblockEngine.setActive(rawValue);
            }
            if (rawKey === 'adblockCustomBlockedDomains') {
                adblockEngine.rebuildCustomRules(ctx.settingsStore);
            }
            if (rawKey === 'isForceDark' && typeof rawValue === 'boolean') {
                ctx.liveSmartDarkState.isForceDark = rawValue;
            }
            if (rawKey === 'darkExclusions' && Array.isArray(rawValue)) {
                const normalized = normalizeWhitelist(rawValue);
                ctx.settingsStore[rawKey] = normalized;
                ctx.liveSmartDarkState.darkExclusions = normalized;
            }
            if (rawKey === 'darkExcludeMedia' && typeof rawValue === 'boolean') {
                ctx.liveSmartDarkState.darkExcludeMedia = rawValue;
            }
            if (rawKey === 'a11yReducedMotion') {
                ctx.settingsStore.a11yReducedMotion = Boolean(rawValue);
            }
            if (rawKey === 'passkeyProviderMode' && (rawValue === 'hardware' || rawValue === 'qvault')) {
                ctx.livePasskeyState.passkeyProviderMode = rawValue;
            }
            if (rawKey === 'passkeyHardwareFallback' && typeof rawValue === 'boolean') {
                ctx.livePasskeyState.passkeyHardwareFallback = rawValue;
            }
            if (rawKey === 'vaultProvider' && typeof rawValue === 'string' && VALID_VAULT_PROVIDER_RE.test(rawValue)) {
                ctx.livePasskeyState.vaultProvider = rawValue;
            }
            if (rawKey === 'torrentDownloadLimitKbps' || rawKey === 'torrentUploadLimitKbps') {
                ctx.applyLiveTorrentRateLimits();
            }
            ctx.scheduleSettingsDiskFlush();
            if (rawKey === 'isForceDark' || rawKey === 'darkExclusions' || rawKey === 'darkExcludeMedia') {
                broadcastSmartDarkToOAuthWindows();
            }
        }
        return true;
    });

    ipcMain.handle('set-webrtc', async (event, enabled) => {
        try {
            const policy = enabled ? 'default_public_interface_only' : 'default';
            const sessions = [session.defaultSession, session.fromPartition('ghost')];
            sessions.forEach(s => {
                if (s && s.setWebRTCIPHandlingPolicy) {
                    s.setWebRTCIPHandlingPolicy(policy);
                }
            });
            return true;
        } catch {
            return false;
        }
    });

    // Browser Data & Bookmarks Migration (Windows, macOS, Linux — all Chromium profiles + Arc StorableSidebar)
    function getBrowserUserDataDirs(browserId) {
        const isWin = process.platform === 'win32';
        const isMac = process.platform === 'darwin';
        const local = process.env.LOCALAPPDATA || (isWin ? path.join(os.homedir(), 'AppData', 'Local') : '');
        const roaming = process.env.APPDATA || (isWin ? path.join(os.homedir(), 'AppData', 'Roaming') : '');
        const home = os.homedir();
        const macSupport = path.join(home, 'Library', 'Application Support');
        const linuxConfig = process.env.XDG_CONFIG_HOME || path.join(home, '.config');

        const arcWinDirs = [];
        if (isWin) {
            const packagesDir = path.join(local, 'Packages');
            try {
                if (fsSync.existsSync(packagesDir)) {
                    const pkgEntries = fsSync.readdirSync(packagesDir, { withFileTypes: true });
                    for (const entry of pkgEntries) {
                        if (entry.isDirectory() && /^TheBrowserCompany\.Arc/i.test(entry.name)) {
                            arcWinDirs.push(path.join(packagesDir, entry.name, 'LocalCache', 'Local', 'Arc', 'User Data'));
                            arcWinDirs.push(path.join(packagesDir, entry.name, 'LocalCache', 'Local', 'Arc'));
                        }
                    }
                }
            } catch (_) {}
            arcWinDirs.push(
                path.join(local, 'Packages', 'TheBrowserCompany.Arc_ttt1ap7aakyb4', 'LocalCache', 'Local', 'Arc', 'User Data'),
                path.join(local, 'Packages', 'TheBrowserCompany.Arc_ttt1ap7aakyb4', 'LocalCache', 'Local', 'Arc'),
                path.join(local, 'Arc', 'User Data'),
                path.join(local, 'Arc'),
                path.join(local, 'TheBrowserCompany', 'Arc', 'User Data'),
                path.join(local, 'TheBrowserCompany', 'Arc'),
                path.join(roaming, 'Arc', 'User Data'),
                path.join(roaming, 'Arc')
            );
        }

        const map = {
            chrome: isWin
                ? [path.join(local, 'Google', 'Chrome', 'User Data')]
                : isMac
                    ? [path.join(macSupport, 'Google', 'Chrome')]
                    : [path.join(linuxConfig, 'google-chrome')],
            edge: isWin
                ? [path.join(local, 'Microsoft', 'Edge', 'User Data')]
                : isMac
                    ? [path.join(macSupport, 'Microsoft Edge')]
                    : [path.join(linuxConfig, 'microsoft-edge')],
            brave: isWin
                ? [path.join(local, 'BraveSoftware', 'Brave-Browser', 'User Data')]
                : isMac
                    ? [path.join(macSupport, 'BraveSoftware', 'Brave-Browser')]
                    : [path.join(linuxConfig, 'BraveSoftware', 'Brave-Browser')],
            vivaldi: isWin
                ? [path.join(local, 'Vivaldi', 'User Data')]
                : isMac
                    ? [path.join(macSupport, 'Vivaldi')]
                    : [path.join(linuxConfig, 'vivaldi')],
            opera: isWin
                ? [path.join(roaming, 'Opera Software', 'Opera Stable'), path.join(roaming, 'Opera Software', 'Opera GX Stable')]
                : isMac
                    ? [path.join(macSupport, 'com.operasoftware.Opera'), path.join(macSupport, 'com.operasoftware.OperaGX')]
                    : [path.join(linuxConfig, 'opera')],
            arc: isWin
                ? arcWinDirs
                : isMac
                    ? [path.join(macSupport, 'Arc', 'User Data'), path.join(macSupport, 'Arc')]
                    : [],
            chromium: isWin
                ? [path.join(local, 'Chromium', 'User Data')]
                : isMac
                    ? [path.join(macSupport, 'Chromium')]
                    : [path.join(linuxConfig, 'chromium')]
        };
        return Array.from(new Set((map[browserId] || []).filter(Boolean)));
    }

    function getBrowserBookmarkFiles(browserId) {
        const dirs = getBrowserUserDataDirs(browserId);
        const files = [];
        for (const baseDir of dirs) {
            if (!baseDir || !fsSync.existsSync(baseDir)) continue;
            // Opera sometimes keeps Bookmarks directly in the root dir
            const rootBookmarks = path.join(baseDir, 'Bookmarks');
            if (fsSync.existsSync(rootBookmarks)) {
                files.push(rootBookmarks);
            }
            const defaultBookmarks = path.join(baseDir, 'Default', 'Bookmarks');
            if (fsSync.existsSync(defaultBookmarks)) {
                files.push(defaultBookmarks);
            }
            try {
                const entries = fsSync.readdirSync(baseDir, { withFileTypes: true });
                for (const entry of entries) {
                    if (entry.isDirectory() && /^Profile\s+\d+$/i.test(entry.name)) {
                        const profFile = path.join(baseDir, entry.name, 'Bookmarks');
                        if (fsSync.existsSync(profFile)) {
                            files.push(profFile);
                        }
                    }
                }
            } catch (_) {}
        }
        return Array.from(new Set(files));
    }

    function getArcSidebarFiles(dirs) {
        const candidateDirs = new Set();
        for (const baseDir of dirs) {
            if (!baseDir) continue;
            candidateDirs.add(baseDir);
            if (path.basename(baseDir).toLowerCase() === 'user data') {
                candidateDirs.add(path.dirname(baseDir));
            }
        }
        const files = [];
        for (const dir of candidateDirs) {
            if (!dir || !fsSync.existsSync(dir)) continue;
            const rootSidebar = path.join(dir, 'StorableSidebar.json');
            if (fsSync.existsSync(rootSidebar)) {
                files.push(rootSidebar);
            }
            const defaultSidebar = path.join(dir, 'Default', 'StorableSidebar.json');
            if (fsSync.existsSync(defaultSidebar)) {
                files.push(defaultSidebar);
            }
            try {
                const entries = fsSync.readdirSync(dir, { withFileTypes: true });
                for (const entry of entries) {
                    if (entry.isDirectory() && /^Profile\s+\d+$/i.test(entry.name)) {
                        const profSidebar = path.join(dir, entry.name, 'StorableSidebar.json');
                        if (fsSync.existsSync(profSidebar)) {
                            files.push(profSidebar);
                        }
                    }
                }
            } catch (_) {}
        }
        return Array.from(new Set(files));
    }

    function extractArcSidebarBookmarks(node, list = [], visited = new WeakSet()) {
        if (!node || typeof node !== 'object') return list;
        if (visited.has(node)) return list;
        visited.add(node);

        if (Array.isArray(node)) {
            for (const item of node) {
                extractArcSidebarBookmarks(item, list, visited);
            }
            return list;
        }

        const savedUrl = (typeof node.savedURL === 'string' && node.savedURL.trim())
            || (typeof node.data?.tab?.savedURL === 'string' && node.data.tab.savedURL.trim())
            || '';
        if (savedUrl && /^https?:\/\//i.test(savedUrl)) {
            const title = (typeof node.title === 'string' && node.title.trim())
                || (typeof node.data?.tab?.savedTitle === 'string' && node.data.tab.savedTitle.trim())
                || savedUrl;
            list.push({ title, url: savedUrl });
        }

        for (const value of Object.values(node)) {
            if (value && typeof value === 'object') {
                extractArcSidebarBookmarks(value, list, visited);
            }
        }
        return list;
    }

    function extractChromiumBookmarks(node, list = []) {
        if (!node) return list;
        if (node.type === 'url' && node.url && !node.url.startsWith('javascript:')) {
            list.push({ title: node.name || node.url, url: node.url });
        }
        if (Array.isArray(node.children)) {
            for (const child of node.children) {
                extractChromiumBookmarks(child, list);
            }
        }
        return list;
    }

    function readBookmarksForBrowser(browserId) {
        const dirs = getBrowserUserDataDirs(browserId);
        const files = getBrowserBookmarkFiles(browserId);
        const sidebarFiles = browserId === 'arc' ? getArcSidebarFiles(dirs) : [];
        const seen = new Set();
        const deduped = [];

        const pushUnique = (item) => {
            if (!item || !item.url) return;
            const key = String(item.url || '').trim().toLowerCase().replace(/\/$/, '');
            if (!key || seen.has(key)) return;
            seen.add(key);
            deduped.push({ title: item.title || item.url, url: item.url });
        };

        for (const file of files) {
            try {
                const raw = JSON.parse(fsSync.readFileSync(file, 'utf8'));
                const list = [];
                for (const k of Object.keys(raw.roots || {})) {
                    extractChromiumBookmarks(raw.roots[k], list);
                }
                for (const item of list) pushUnique(item);
            } catch (_) {}
        }

        for (const sidebarFile of sidebarFiles) {
            try {
                const raw = JSON.parse(fsSync.readFileSync(sidebarFile, 'utf8'));
                const list = [];
                extractArcSidebarBookmarks(raw, list);
                for (const item of list) pushUnique(item);
            } catch (_) {}
        }

        let hasProfileDir = false;
        for (const baseDir of dirs) {
            if (!baseDir || !fsSync.existsSync(baseDir)) continue;
            if (
                fsSync.existsSync(path.join(baseDir, 'Local State')) ||
                fsSync.existsSync(path.join(baseDir, 'Default'))
            ) {
                hasProfileDir = true;
                break;
            }
        }

        const profileCount = Math.max(files.length, sidebarFiles.length);
        const installed = profileCount > 0 || sidebarFiles.length > 0 || hasProfileDir;
        return { bookmarks: deduped, profileCount, installed };
    }

    ipcMain.handle('import-detect-browsers', async () => {
        const browsers = [
            { id: 'chrome', name: 'Google Chrome', icon: 'chrome' },
            { id: 'brave', name: 'Brave Browser', icon: 'brave' },
            { id: 'edge', name: 'Microsoft Edge', icon: 'edge' },
            { id: 'vivaldi', name: 'Vivaldi', icon: 'vivaldi' },
            { id: 'opera', name: 'Opera / Opera GX', icon: 'opera' },
            { id: 'arc', name: 'Arc', icon: 'arc' },
            { id: 'chromium', name: 'Chromium', icon: 'chromium' }
        ];

        const results = [];
        for (const b of browsers) {
            const { bookmarks, profileCount, installed } = readBookmarksForBrowser(b.id);
            results.push({
                ...b,
                found: Boolean(installed || profileCount > 0),
                count: bookmarks.length,
                profileCount
            });
        }
        results.sort((a, b) => Number(b.found) - Number(a.found) || b.count - a.count);
        return results;
    });

    ipcMain.handle('import-browser-bookmarks', async (event, browserId) => {
        const { bookmarks, profileCount, installed } = readBookmarksForBrowser(browserId);
        if (!installed && profileCount === 0 && bookmarks.length === 0) {
            return { success: false, error: 'Bookmarks not found for this browser.' };
        }
        try {
            return { success: true, count: bookmarks.length, profileCount, bookmarks };
        } catch (e) {
            return { success: false, error: e.message };
        }
    });

    ipcMain.handle('import-pick-html-bookmarks', async () => {
        const res = await dialog.showOpenDialog({
            title: 'Select HTML Bookmarks File',
            properties: ['openFile'],
            filters: [{ name: 'Bookmarks HTML', extensions: ['html', 'htm'] }]
        });

        if (res.canceled || !res.filePaths.length) {
            return { success: false, canceled: true };
        }

        try {
            const content = fsSync.readFileSync(res.filePaths[0], 'utf8');
            const bookmarks = [];
            const regex = /<a\s+(?:[^>]*?\s+)?href="([^"]*)"[^>]*>(.*?)<\/a>/gi;
            let match;
            while ((match = regex.exec(content)) !== null) {
                const url = match[1];
                const title = match[2].replace(/<[^>]+>/g, '').trim();
                if (url && !url.startsWith('javascript:')) {
                    bookmarks.push({ title: title || url, url });
                }
            }
            return { success: true, count: bookmarks.length, bookmarks, filename: path.basename(res.filePaths[0]) };
        } catch (e) {
            return { success: false, error: e.message };
        }
    });

    return { scheduleSettingsDiskFlush };
};
