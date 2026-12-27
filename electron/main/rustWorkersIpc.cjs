'use strict';

module.exports = function registerRustWorkersIpc(ctx) {
    const {
        app,
        fsSync,
        githubEngine,
        ipcMain,
        path,
        rustBridge
    } = ctx;

    // ==========================================
    // GitHub Work Mode Integration Engine
    // ==========================================
    ipcMain.handle('github-get-data', async (event, { profileId, force } = {}) => {
        return await githubEngine.fetchWorkData(profileId, force);
    });

    ipcMain.handle('github-update-config', async (event, { config, profileId } = {}) => {
        return githubEngine.updateConfig(config, profileId);
    });

    ipcMain.handle('github-test-sync', async (event, { config, profileId } = {}) => {
        return await githubEngine.testAndSync(config, profileId);
    });

    ipcMain.handle('github-stop', () => {
        return githubEngine.stop();
    });

    // ==========================================
    // Rust In-Process Core IPC Bridges
    // ==========================================
    ipcMain.handle('save-tab-thumbnail', async (event, { tabId, dataUrl } = {}) => {
        try {
            if (!tabId || !dataUrl || typeof dataUrl !== 'string') return null;
            const commaIdx = dataUrl.indexOf(',');
            const rawB64 = commaIdx !== -1 ? dataUrl.slice(commaIdx + 1) : dataUrl;
            const buf = Buffer.from(rawB64, 'base64');
            const thumbsDir = path.join(app.getPath('userData'), 'thumbnails');
            return await rustBridge.mediaSaveTabThumbnail(thumbsDir, String(tabId), buf);
        } catch {
            return null;
        }
    });

    ipcMain.handle('rust-extract-pdf-text', async (event, { filePath, maxPages } = {}) => {
        try {
            if (!filePath || !fsSync.existsSync(filePath)) return '';
            const res = await rustBridge.aiExtractPdfText(filePath, maxPages || 200);
            return res?.text || '';
        } catch {
            return '';
        }
    });

    ipcMain.handle('rust-encrypt-sync', async (event, { jsonStr, passphrase } = {}) => {
        try {
            return await rustBridge.syncEncryptV2(String(passphrase || ''), String(jsonStr || ''));
        } catch {
            return null;
        }
    });

    ipcMain.handle('rust-decrypt-sync', async (event, { envelope, passphrase } = {}) => {
        try {
            if (!envelope || !envelope.salt || !envelope.iv || !envelope.cipher) return null;
            return await rustBridge.syncDecrypt(
                String(passphrase || ''),
                String(envelope.salt),
                String(envelope.iv),
                String(envelope.cipher)
            );
        } catch {
            return null;
        }
    });

    ipcMain.on('rust-search-history', (event, { query, cleanQuery, historySource } = {}) => {
        try {
            const items = rustBridge.storageSearchHistory(String(cleanQuery || query || ''), 8, null);
            if (Array.isArray(items) && items.length > 0) {
                event.returnValue = items.map((h, idx) => ({
                    url: h.url,
                    title: h.title || h.url,
                    visits: h.visitCount || 1,
                    lastVisit: h.timestamp || Date.now(),
                    score: 90 - idx
                }));
                return;
            }
            event.returnValue = null;
        } catch {
            event.returnValue = null;
        }
    });

    ipcMain.handle('rust-search-history-async', async (_event, { query, cleanQuery } = {}) => {
        try {
            const items = rustBridge.storageSearchHistory(String(cleanQuery || query || ''), 8, null);
            if (Array.isArray(items) && items.length > 0) {
                return items.map((h, idx) => ({
                    url: h.url,
                    title: h.title || h.url,
                    visits: h.visitCount || 1,
                    lastVisit: h.timestamp || Date.now(),
                    score: 90 - idx
                }));
            }
            return [];
        } catch {
            return [];
        }
    });

    ipcMain.on('rust-merge-history', (event, { localHistory, remoteHistory } = {}) => {
        try {
            const mergedMap = new Map();
            const addAll = (list) => {
                if (!Array.isArray(list)) return;
                for (const item of list) {
                    if (!item || !item.url) continue;
                    const lower = String(item.url).toLowerCase();
                    if (
                        item.space === 'ghost' ||
                        item.space === 'tor' ||
                        lower.includes('.onion') ||
                        lower.startsWith('about:') ||
                        lower.startsWith('chrome:') ||
                        lower.startsWith('devtools:') ||
                        lower.startsWith('qbrowse:') ||
                        lower.startsWith('data:') ||
                        lower.startsWith('blob:') ||
                        lower.startsWith('javascript:')
                    ) continue;
                    const prev = mergedMap.get(item.url);
                    if (!prev || (item.timestamp || 0) > (prev.timestamp || 0)) {
                        mergedMap.set(item.url, {
                            ...prev,
                            ...item,
                            visits: Math.max(prev?.visits || 1, item.visits || 1)
                        });
                    }
                }
            };
            addAll(localHistory);
            addAll(remoteHistory);
            event.returnValue = Array.from(mergedMap.values())
                .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
        } catch {
            event.returnValue = null;
        }
    });

    ipcMain.on('rust-parse-gif-info', (event, buffer) => {
        try {
            if (!buffer) { event.returnValue = null; return; }
            const nodeBuf = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
            const info = rustBridge.mediaParseGifInfo(nodeBuf);
            if (info && typeof info.durationMs === 'number') {
                event.returnValue = { duration: info.durationMs, frames: info.frames };
                return;
            }
            event.returnValue = null;
        } catch {
            event.returnValue = null;
        }
    });

    ipcMain.on('rust-extract-article', (event, { html, url } = {}) => {
        try {
            if (!html) { event.returnValue = null; return; }
            event.returnValue = rustBridge.readerExtractArticle(String(html), String(url || ''));
        } catch {
            event.returnValue = null;
        }
    });

    ipcMain.on('rust-parse-vault', (event, { text, filename } = {}) => {
        try {
            if (!text) { event.returnValue = null; return; }
            const res = rustBridge.vaultImportData(String(text), String(filename || ''));
            if (res && Array.isArray(res.items)) {
                event.returnValue = { parsed: res.items, sourceName: res.sourceName || res.format || 'File' };
                return;
            }
            event.returnValue = null;
        } catch {
            event.returnValue = null;
        }
    });

};
