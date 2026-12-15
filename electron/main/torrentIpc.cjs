'use strict';

module.exports = function registerTorrentIpc(ctx) {
    const {
        BrowserWindow,
        app,
        assertTrustedAppShell,
        browserWindows,
        dialog,
        fs,
        fsSync,
        ipcMain,
        notifyAppProtocolLaunched,
        os,
        path,
        resolvePermissionTargetWindow,
        rustBridge,
        session,
        shell
    } = ctx;

    // --- Built-in Rust BitTorrent Engine ---
    let torrentInitPromise = null;
    let torrentPollTimer = null;
    const torrentAutoPausedIds = new Set();
    const torrentQueuePausedIds = new Set();
    const torrentWasIncompleteIds = new Set();
    const torrentSeedingStartedAt = new Map();

    function getTorrentDownloadDir() {
        if (typeof ctx.settingsStore.torrentDownloadPath === 'string' && ctx.settingsStore.torrentDownloadPath.trim()) {
            const customDir = ctx.settingsStore.torrentDownloadPath.trim();
            try {
                if (!fsSync.existsSync(customDir)) fsSync.mkdirSync(customDir, { recursive: true });
            } catch (_) {}
            return customDir;
        }
        let defaultDownloads = '';
        try {
            defaultDownloads = app.getPath('downloads');
        } catch (_) {
            defaultDownloads = path.join(os.homedir(), 'Downloads');
        }
        const base = ctx.settingsStore.downloadsPath || defaultDownloads;
        if (ctx.settingsStore.groupDownloads !== false) {
            const torDir = path.join(base, 'Torrents');
            try {
                if (!fsSync.existsSync(torDir)) fsSync.mkdirSync(torDir, { recursive: true });
            } catch (_) {}
            return torDir;
        }
        return base;
    }

    function getTorrentPersistenceDir() {
        return path.join(app.getPath('userData'), 'torrents');
    }

    function getTorrentEngineConfigFromSettings() {
        const dlKbps = Number(ctx.settingsStore.torrentDownloadLimitKbps) || 0;
        const ulKbps = Number(ctx.settingsStore.torrentUploadLimitKbps) || 0;
        const rawTrackers = ctx.settingsStore.torrentDefaultTrackers;
        const defaultTrackers = Array.isArray(rawTrackers)
            ? rawTrackers
            : (typeof rawTrackers === 'string'
                ? rawTrackers.split(/[\r\n,]+/).map((s) => s.trim()).filter(Boolean)
                : []);
        const portNum = Number(ctx.settingsStore.torrentListenPort) || 0;
        const peerLimitNum = Number(ctx.settingsStore.torrentMaxPeers) || 0;
        const concNum = Number(ctx.settingsStore.torrentConcurrentInitLimit) || 0;

        return {
            downloadLimitBps: dlKbps > 0 ? Math.min(0xFFFFFFFF, Math.round(dlKbps * 1024)) : null,
            uploadLimitBps: ulKbps > 0 ? Math.min(0xFFFFFFFF, Math.round(ulKbps * 1024)) : null,
            enableDht: ctx.settingsStore.torrentEnableDht !== false,
            enableLsd: ctx.settingsStore.torrentEnableLsd !== false,
            enableUpnp: Boolean(ctx.settingsStore.torrentEnableUpnp),
            enableUtp: Boolean(ctx.settingsStore.torrentEnableUtp),
            listenPort: portNum > 0 ? Math.min(65535, Math.floor(portNum)) : 0,
            ipv4Only: Boolean(ctx.settingsStore.torrentIpv4Only),
            peerLimit: peerLimitNum > 0 ? Math.min(2048, Math.floor(peerLimitNum)) : null,
            concurrentInitLimit: concNum > 0 ? Math.min(16, Math.floor(concNum)) : 4,
            disableTrackers: Boolean(ctx.settingsStore.torrentDisableTrackers),
            defaultTrackers,
            blocklistUrl: typeof ctx.settingsStore.torrentBlocklistUrl === 'string' ? ctx.settingsStore.torrentBlocklistUrl.trim() : '',
            proxyUrl: typeof ctx.settingsStore.torrentProxyUrl === 'string' ? ctx.settingsStore.torrentProxyUrl.trim() : '',
            fastresume: ctx.settingsStore.torrentFastresume !== false
        };
    }

    function applyLiveTorrentRateLimits() {
        try {
            if (!rustBridge.isAvailable() || typeof rustBridge.torrentSetRateLimits !== 'function') return;
            const cfg = getTorrentEngineConfigFromSettings();
            rustBridge.torrentSetRateLimits(cfg.downloadLimitBps, cfg.uploadLimitBps).catch(() => {});
        } catch (_) {}
    }

    async function ensureTorrentEngineInitialized() {
        if (torrentInitPromise) return torrentInitPromise;
        torrentInitPromise = (async () => {
            const dlDir = getTorrentDownloadDir();
            const persistDir = getTorrentPersistenceDir();
            await fs.mkdir(dlDir, { recursive: true });
            await fs.mkdir(persistDir, { recursive: true });
            return await rustBridge.torrentInit(dlDir, persistDir, getTorrentEngineConfigFromSettings());
        })().catch((err) => {
            torrentInitPromise = null;
            throw err;
        });
        return torrentInitPromise;
    }

    function stopTorrentPoller() {
        if (torrentPollTimer) {
            clearInterval(torrentPollTimer);
            torrentPollTimer = null;
        }
    }

    function ensureTorrentPoller() {
        if (torrentPollTimer) return;
        torrentPollTimer = setInterval(() => {
            broadcastTorrentList().catch(() => {});
        }, 250);
    }

    async function broadcastTorrentList() {
        if (!rustBridge.isAvailable() || typeof rustBridge.torrentList !== 'function') return [];
        const list = await rustBridge.torrentList();
        const items = Array.isArray(list) ? list : [];

        const stopOnComplete = ctx.settingsStore.torrentStopSeedingOnComplete !== false;
        const ratioLimit = Number(ctx.settingsStore.torrentSeedRatioLimit) || 0;
        const timeLimitMin = Number(ctx.settingsStore.torrentSeedTimeLimitMinutes) || 0;
        const maxActiveDl = Number(ctx.settingsStore.torrentMaxActiveDownloads) || 0;
        const nowMs = Date.now();

        for (const item of items) {
            if (!item) continue;
            if (!item.finished) {
                torrentWasIncompleteIds.add(item.id);
                torrentSeedingStartedAt.delete(item.id);
            } else {
                if (torrentWasIncompleteIds.has(item.id)) {
                    torrentWasIncompleteIds.delete(item.id);
                    torrentQueuePausedIds.delete(item.id);
                    for (const win of browserWindows) {
                        if (win && !win.isDestroyed() && win.webContents && !win.webContents.isDestroyed()) {
                            win.webContents.send('torrent-completed', { id: item.id, name: item.name, output_folder: item.output_folder });
                        }
                    }
                }

                if (!item.paused) {
                    if (!torrentSeedingStartedAt.has(item.id)) {
                        torrentSeedingStartedAt.set(item.id, nowMs);
                    }
                    const ratioReached = !stopOnComplete && ratioLimit > 0 && item.total_bytes > 0 && (item.uploaded_bytes / item.total_bytes) >= ratioLimit;
                    const timeReached = !stopOnComplete && timeLimitMin > 0 && ((nowMs - (torrentSeedingStartedAt.get(item.id) || nowMs)) >= timeLimitMin * 60000);
                    if ((stopOnComplete || ratioReached || timeReached) && !torrentAutoPausedIds.has(item.id)) {
                        torrentAutoPausedIds.add(item.id);
                        rustBridge.torrentPause(item.id).catch(() => {});
                    }
                } else {
                    torrentSeedingStartedAt.delete(item.id);
                }
            }
        }

        if (maxActiveDl > 0) {
            const activeDownloads = items.filter((t) => t && !t.paused && !t.finished && (t.state === 'downloading' || t.state === 'initializing'));
            if (activeDownloads.length > maxActiveDl) {
                for (const extra of activeDownloads.slice(maxActiveDl)) {
                    torrentQueuePausedIds.add(extra.id);
                    rustBridge.torrentPause(extra.id).catch(() => {});
                }
            } else if (activeDownloads.length < maxActiveDl && torrentQueuePausedIds.size > 0) {
                const slotsFree = maxActiveDl - activeDownloads.length;
                let resumed = 0;
                for (const qId of [...torrentQueuePausedIds]) {
                    if (resumed >= slotsFree) break;
                    const match = items.find((t) => t && t.id === qId && t.paused && !t.finished);
                    torrentQueuePausedIds.delete(qId);
                    if (match) {
                        resumed += 1;
                        rustBridge.torrentResume(qId).catch(() => {});
                    }
                }
            }
        }

        const hasActive = items.some((t) => t && !t.paused && (t.state === 'downloading' || t.state === 'initializing' || t.state === 'seeding'));
        if (!hasActive) {
            ctx.stopTorrentPoller();
        } else {
            ensureTorrentPoller();
        }

        let sessionStats = null;
        try {
            if (typeof rustBridge.torrentSessionStats === 'function') {
                sessionStats = await rustBridge.torrentSessionStats();
            }
        } catch (_) {}

        for (const win of browserWindows) {
            if (win && !win.isDestroyed() && win.webContents && !win.webContents.isDestroyed()) {
                win.webContents.send('torrent-list-updated', items);
                if (sessionStats) {
                    win.webContents.send('torrent-session-stats-updated', sessionStats);
                }
            }
        }
        return items;
    }

    async function handleIncomingMagnet(uri, sourceWebContents) {
        if (sourceWebContents && sourceWebContents.session === session.fromPartition('persist:tor')) {
            const targetWin = resolvePermissionTargetWindow(sourceWebContents) || ctx.mainWindow;
            if (targetWin && !targetWin.isDestroyed()) {
                targetWin.webContents.send('torrent-tor-blocked', { url: uri });
            }
            return false;
        }
        if (ctx.settingsStore.builtInTorrentEnabled === false) {
            try {
                await shell.openExternal(uri);
                notifyAppProtocolLaunched(uri);
                return true;
            } catch (_) {
                return false;
            }
        }
        if (ctx.settingsStore.torrentAskOptionsOnAdd === true) {
            const targetWin = resolvePermissionTargetWindow(sourceWebContents) || ctx.mainWindow;
            if (targetWin && !targetWin.isDestroyed()) {
                targetWin.webContents.send('torrent-incoming-prompt', { type: 'magnet', uri });
                return true;
            }
        }
        try {
            await ensureTorrentEngineInitialized();
            const torrent = await rustBridge.torrentAddMagnet(
                uri,
                getTorrentDownloadDir(),
                null,
                Boolean(ctx.settingsStore.torrentStartPaused),
                null
            );
            ensureTorrentPoller();
            await broadcastTorrentList();
            const targetWin = resolvePermissionTargetWindow(sourceWebContents) || ctx.mainWindow;
            if (targetWin && !targetWin.isDestroyed()) {
                targetWin.webContents.send('torrent-incoming', { type: 'magnet', torrent });
            }
            return true;
        } catch (err) {
            console.warn('[Torrent] Failed to add magnet:', err.message);
            return false;
        }
    }

    async function handleIncomingTorrentFile(filePath, fileName, sourceWebContents) {
        if (ctx.settingsStore.torrentAskOptionsOnAdd === true) {
            const targetWin = resolvePermissionTargetWindow(sourceWebContents) || ctx.mainWindow;
            if (targetWin && !targetWin.isDestroyed()) {
                targetWin.webContents.send('torrent-incoming-prompt', { type: 'file', filePath, fileName });
                return true;
            }
        }
        try {
            await ensureTorrentEngineInitialized();
            const torrent = await rustBridge.torrentAddFile(
                filePath,
                getTorrentDownloadDir(),
                null,
                Boolean(ctx.settingsStore.torrentStartPaused),
                null
            );
            ensureTorrentPoller();
            await broadcastTorrentList();
            const targetWin = resolvePermissionTargetWindow(sourceWebContents) || ctx.mainWindow;
            if (targetWin && !targetWin.isDestroyed()) {
                targetWin.webContents.send('torrent-incoming', { type: 'file', fileName, torrent });
            }
            return true;
        } catch (err) {
            console.warn('[Torrent] Failed to add .torrent file:', err.message);
            return false;
        }
    }

    ipcMain.handle('torrent-list', async (event) => {
        assertTrustedAppShell(event, 'torrent-list');
        try {
            if (!torrentInitPromise && fsSync.existsSync(getTorrentPersistenceDir())) {
                await ensureTorrentEngineInitialized();
            }
            return await broadcastTorrentList();
        } catch (err) {
            console.warn('[Torrent] list error:', err.message);
            return [];
        }
    });

    ipcMain.handle('torrent-apply-config', async (event) => {
        assertTrustedAppShell(event, 'torrent-apply-config');
        try {
            const dlDir = getTorrentDownloadDir();
            const persistDir = getTorrentPersistenceDir();
            await fs.mkdir(dlDir, { recursive: true });
            await fs.mkdir(persistDir, { recursive: true });
            const cfg = getTorrentEngineConfigFromSettings();
            if (torrentInitPromise && typeof rustBridge.torrentReinit === 'function') {
                ctx.stopTorrentPoller();
                torrentInitPromise = rustBridge.torrentReinit(dlDir, persistDir, cfg);
                await torrentInitPromise;
                await broadcastTorrentList();
            } else {
                await ensureTorrentEngineInitialized();
                ctx.applyLiveTorrentRateLimits();
            }
            return { ok: true };
        } catch (err) {
            return { ok: false, error: err?.message || 'Failed to apply torrent config' };
        }
    });

    ipcMain.handle('torrent-session-stats', async (event) => {
        assertTrustedAppShell(event, 'torrent-session-stats');
        try {
            if (!rustBridge.isAvailable() || typeof rustBridge.torrentSessionStats !== 'function') return null;
            return await rustBridge.torrentSessionStats();
        } catch (_) {
            return null;
        }
    });

    ipcMain.handle('torrent-peer-stats', async (event, { id, includeAll } = {}) => {
        assertTrustedAppShell(event, 'torrent-peer-stats');
        try {
            await ensureTorrentEngineInitialized();
            return await rustBridge.torrentPeerStats(Number(id), Boolean(includeAll));
        } catch (err) {
            return { peers: {}, error: err?.message };
        }
    });

    ipcMain.handle('torrent-add-magnet', async (event, { uri, outputDir, onlyFiles, paused, extraOpts } = {}) => {
        assertTrustedAppShell(event, 'torrent-add-magnet');
        await ensureTorrentEngineInitialized();
        const isListOnly = Boolean(extraOpts && extraOpts.listOnly);
        const torrent = await rustBridge.torrentAddMagnet(
            String(uri || ''),
            outputDir || getTorrentDownloadDir(),
            Array.isArray(onlyFiles) ? onlyFiles : null,
            isListOnly ? false : (paused !== undefined ? Boolean(paused) : Boolean(ctx.settingsStore.torrentStartPaused)),
            extraOpts || null
        );
        if (!isListOnly) {
            ensureTorrentPoller();
            await broadcastTorrentList();
        }
        return torrent;
    });

    ipcMain.handle('torrent-add-file', async (event, { filePath, outputDir, onlyFiles, paused, extraOpts } = {}) => {
        assertTrustedAppShell(event, 'torrent-add-file');
        await ensureTorrentEngineInitialized();
        const isListOnly = Boolean(extraOpts && extraOpts.listOnly);
        const torrent = await rustBridge.torrentAddFile(
            String(filePath || ''),
            outputDir || getTorrentDownloadDir(),
            Array.isArray(onlyFiles) ? onlyFiles : null,
            isListOnly ? false : (paused !== undefined ? Boolean(paused) : Boolean(ctx.settingsStore.torrentStartPaused)),
            extraOpts || null
        );
        if (!isListOnly) {
            ensureTorrentPoller();
            await broadcastTorrentList();
        }
        return torrent;
    });

    ipcMain.handle('torrent-pick-file-path', async (event) => {
        assertTrustedAppShell(event, 'torrent-pick-file-path');
        const win = BrowserWindow.fromWebContents(event.sender) || ctx.mainWindow;
        const res = await dialog.showOpenDialog(win, {
            title: 'Open Torrent File - QBrowse',
            properties: ['openFile'],
            filters: [{ name: 'Torrent Files (*.torrent)', extensions: ['torrent'] }]
        });
        if (res.canceled || !res.filePaths || res.filePaths.length === 0) {
            return { canceled: true };
        }
        return { canceled: false, filePath: res.filePaths[0], defaultOutputDir: getTorrentDownloadDir() };
    });

    ipcMain.handle('torrent-pick-file', async (event) => {
        assertTrustedAppShell(event, 'torrent-pick-file');
        const win = BrowserWindow.fromWebContents(event.sender) || ctx.mainWindow;
        const res = await dialog.showOpenDialog(win, {
            title: 'Open Torrent File - QBrowse',
            properties: ['openFile'],
            filters: [{ name: 'Torrent Files (*.torrent)', extensions: ['torrent'] }]
        });
        if (res.canceled || !res.filePaths || res.filePaths.length === 0) {
            return { canceled: true };
        }
        await ensureTorrentEngineInitialized();
        const torrent = await rustBridge.torrentAddFile(
            res.filePaths[0],
            getTorrentDownloadDir(),
            null,
            Boolean(ctx.settingsStore.torrentStartPaused),
            null
        );
        ensureTorrentPoller();
        await broadcastTorrentList();
        return { canceled: false, torrent };
    });

    ipcMain.handle('torrent-pause', async (event, { id } = {}) => {
        assertTrustedAppShell(event, 'torrent-pause');
        await ensureTorrentEngineInitialized();
        torrentQueuePausedIds.delete(Number(id));
        await rustBridge.torrentPause(Number(id));
        await broadcastTorrentList();
        return { ok: true };
    });

    ipcMain.handle('torrent-resume', async (event, { id } = {}) => {
        assertTrustedAppShell(event, 'torrent-resume');
        await ensureTorrentEngineInitialized();
        torrentAutoPausedIds.add(Number(id)); // Allow manual seeding after user clicks Resume
        torrentQueuePausedIds.delete(Number(id));
        await rustBridge.torrentResume(Number(id));
        ensureTorrentPoller();
        await broadcastTorrentList();
        return { ok: true };
    });

    ipcMain.handle('torrent-pause-all', async (event) => {
        assertTrustedAppShell(event, 'torrent-pause-all');
        await ensureTorrentEngineInitialized();
        const items = await rustBridge.torrentList();
        for (const item of (Array.isArray(items) ? items : [])) {
            if (item && !item.paused) {
                torrentQueuePausedIds.delete(item.id);
                await rustBridge.torrentPause(item.id).catch(() => {});
            }
        }
        await broadcastTorrentList();
        return { ok: true };
    });

    ipcMain.handle('torrent-resume-all', async (event) => {
        assertTrustedAppShell(event, 'torrent-resume-all');
        await ensureTorrentEngineInitialized();
        const items = await rustBridge.torrentList();
        for (const item of (Array.isArray(items) ? items : [])) {
            if (item && item.paused) {
                torrentAutoPausedIds.add(item.id);
                torrentQueuePausedIds.delete(item.id);
                await rustBridge.torrentResume(item.id).catch(() => {});
            }
        }
        ensureTorrentPoller();
        await broadcastTorrentList();
        return { ok: true };
    });

    ipcMain.handle('torrent-remove', async (event, { id, deleteFiles } = {}) => {
        assertTrustedAppShell(event, 'torrent-remove');
        await ensureTorrentEngineInitialized();
        torrentAutoPausedIds.delete(Number(id));
        torrentQueuePausedIds.delete(Number(id));
        torrentWasIncompleteIds.delete(Number(id));
        torrentSeedingStartedAt.delete(Number(id));
        await rustBridge.torrentRemove(Number(id), Boolean(deleteFiles));
        await broadcastTorrentList();
        return { ok: true };
    });

    ipcMain.handle('torrent-set-files', async (event, { id, fileIndices } = {}) => {
        assertTrustedAppShell(event, 'torrent-set-files');
        await ensureTorrentEngineInitialized();
        await rustBridge.torrentSetFiles(Number(id), Array.isArray(fileIndices) ? fileIndices.map(Number) : []);
        ensureTorrentPoller();
        await broadcastTorrentList();
        return { ok: true };
    });


    return { applyLiveTorrentRateLimits, stopTorrentPoller, handleIncomingMagnet, handleIncomingTorrentFile };
};
