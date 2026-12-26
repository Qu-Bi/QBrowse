export function parseTimestampMs(value) {
    if (typeof value === 'number') {
        return Number.isFinite(value) && value > 0 ? value : 0;
    }
    if (typeof value === 'string') {
        const trimmed = value.trim();
        if (!trimmed) return 0;
        if (/^\d+(\.\d+)?$/.test(trimmed)) {
            const num = Number(trimmed);
            return Number.isFinite(num) && num > 0 ? num : 0;
        }
        const parsed = Date.parse(trimmed);
        return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
    }
    return 0;
}

export function pruneTombstoneObject(obj, maxEntries = 500) {
    const entries = Object.entries(obj || {});
    if (entries.length <= maxEntries) return { ...(obj || {}) };
    entries.sort((a, b) => parseTimestampMs(b[1]) - parseTimestampMs(a[1]));
    return Object.fromEntries(entries.slice(0, maxEntries));
}

export function normalizeVaultTombstones(input) {
    const deletedIds = {};
    const deletedKeys = {};
    if (!input) return { deletedIds, deletedKeys };
    const addEntry = (targetMap, k, ts) => {
        if (!k) return;
        const key = String(k);
        const ms = parseTimestampMs(ts) || Date.now();
        if (!targetMap[key] || ms > targetMap[key]) {
            targetMap[key] = ms;
        }
    };
    if (Array.isArray(input)) {
        input.forEach(entry => {
            if (typeof entry === 'string' || typeof entry === 'number') {
                addEntry(deletedIds, entry, Date.now());
            } else if (entry && typeof entry === 'object') {
                addEntry(deletedIds, entry.id, entry.deletedAt || entry.updatedAt);
                if (entry.stableKey) addEntry(deletedKeys, entry.stableKey, entry.deletedAt || entry.updatedAt);
            }
        });
        return { deletedIds, deletedKeys };
    }
    if (typeof input === 'object') {
        if (input.deletedIds && typeof input.deletedIds === 'object') {
            Object.entries(input.deletedIds).forEach(([k, v]) => addEntry(deletedIds, k, v));
        }
        if (input.deletedKeys && typeof input.deletedKeys === 'object') {
            Object.entries(input.deletedKeys).forEach(([k, v]) => addEntry(deletedKeys, k, v));
        }
        if (!input.deletedIds && !input.deletedKeys) {
            Object.entries(input).forEach(([k, v]) => {
                if (typeof v === 'number' || typeof v === 'string') {
                    addEntry(deletedIds, k, v);
                } else if (v && typeof v === 'object') {
                    addEntry(deletedIds, k, v.deletedAt || v.updatedAt);
                    if (v.stableKey) addEntry(deletedKeys, v.stableKey, v.deletedAt || v.updatedAt);
                }
            });
        }
    }
    return { deletedIds, deletedKeys };
}

export function mergeVaultTombstones(a, b) {
    const normA = normalizeVaultTombstones(a);
    const normB = normalizeVaultTombstones(b);
    const mergedIds = { ...normA.deletedIds };
    const mergedKeys = { ...normA.deletedKeys };
    Object.entries(normB.deletedIds).forEach(([k, ts]) => {
        if (!mergedIds[k] || ts > mergedIds[k]) mergedIds[k] = ts;
    });
    Object.entries(normB.deletedKeys).forEach(([k, ts]) => {
        if (!mergedKeys[k] || ts > mergedKeys[k]) mergedKeys[k] = ts;
    });
    return {
        deletedIds: pruneTombstoneObject(mergedIds),
        deletedKeys: pruneTombstoneObject(mergedKeys)
    };
}

export function mergeIdTombstones(localMap, remoteInput) {
    const out = { ...(localMap || {}) };
    if (Array.isArray(remoteInput)) {
        remoteInput.forEach(entry => {
            if (typeof entry === 'string' || typeof entry === 'number') {
                const id = String(entry);
                if (!out[id]) out[id] = Date.now();
            } else if (entry && entry.id) {
                const id = String(entry.id);
                const ms = parseTimestampMs(entry.deletedAt || entry.updatedAt) || Date.now();
                if (!out[id] || ms > out[id]) out[id] = ms;
            }
        });
    } else if (remoteInput && typeof remoteInput === 'object') {
        Object.entries(remoteInput).forEach(([k, v]) => {
            const ms = parseTimestampMs(v) || 1;
            if (!out[k] || ms > out[k]) out[k] = ms;
        });
    }
    return pruneTombstoneObject(out);
}

export function normalizeRemoteHistoryItems(items) {
    if (!Array.isArray(items)) return [];
    const out = [];
    for (const item of items) {
        if (!item || typeof item !== 'object') continue;
        const url = item.url || '';
        if (!url && !item.id) continue;
        const lastVisit = Math.max(
            parseTimestampMs(item.lastVisit),
            parseTimestampMs(item.timestamp),
            parseTimestampMs(item.visitedAt)
        ) || Date.now();
        const visits = Math.max(
            Number(item.visits) || 0,
            Number(item.visitCount) || 0,
            1
        );
        out.push({
            ...item,
            id: item.id || `${url}_${lastVisit}`,
            url,
            title: item.title || url || 'Untitled',
            lastVisit,
            visits
        });
    }
    return out;
}

export function shouldApplyRemoteSettings({
    isInitialLogin = false,
    isFirstSyncOfSession = false,
    localSettingsDirty = false,
    localSettingsUpdatedAt = 0,
    remoteSettingsUpdatedAt = 0
} = {}) {
    if (isInitialLogin) return true;
    if (localSettingsDirty) return false;
    if (remoteSettingsUpdatedAt > localSettingsUpdatedAt) return true;
    if (isFirstSyncOfSession && localSettingsUpdatedAt === 0 && remoteSettingsUpdatedAt === 0) return true;
    return false;
}

export function normalizeWallpaperForSync(uiSettings = {}) {
    const out = { ...uiSettings };
    const origWpUrl = typeof out.customWallpaperOriginalUrl === 'string' && /^https?:\/\//i.test(out.customWallpaperOriginalUrl)
        ? out.customWallpaperOriginalUrl
        : '';
    const directWpUrl = typeof out.customWallpaper === 'string' && /^https?:\/\//i.test(out.customWallpaper)
        ? out.customWallpaper
        : '';
    const canonicalWpUrl = origWpUrl || directWpUrl;
    if (out.customWallpaperSource === 'url' || canonicalWpUrl) {
        if (canonicalWpUrl) {
            out.customWallpaperSource = 'url';
            out.customWallpaper = canonicalWpUrl;
            out.customWallpaperOriginalUrl = canonicalWpUrl;
        }
    } else {
        delete out.customWallpaper;
        delete out.customWallpaperOriginalUrl;
    }
    return out;
}

export function diffSyncedPwas(remotePwas = [], localPwas = [], dismissedMap = {}) {
    if (!Array.isArray(remotePwas) || remotePwas.length === 0) return [];
    const localIds = new Set();
    const localOrigins = new Set();
    for (const p of (Array.isArray(localPwas) ? localPwas : [])) {
        if (!p) continue;
        if (p.id) localIds.add(String(p.id));
        if (p.origin) localOrigins.add(String(p.origin).toLowerCase());
        else if (p.startUrl) {
            try { localOrigins.add(new URL(p.startUrl).origin.toLowerCase()); } catch { /* ignore */ }
        }
    }
    const dismissed = dismissedMap && typeof dismissedMap === 'object' ? dismissedMap : {};
    const seen = new Set();
    const missing = [];
    for (const rp of remotePwas) {
        if (!rp || typeof rp !== 'object' || !rp.startUrl) continue;
        const id = String(rp.id || rp.origin || rp.startUrl);
        let origin = String(rp.origin || '').toLowerCase();
        if (!origin) {
            try { origin = new URL(rp.startUrl).origin.toLowerCase(); } catch { continue; }
        }
        if (seen.has(id) || seen.has(origin)) continue;
        if (localIds.has(id) || localOrigins.has(origin)) continue;
        if (dismissed[id] || dismissed[origin]) continue;
        seen.add(id);
        seen.add(origin);
        missing.push({
            id,
            name: rp.name || rp.shortName || origin,
            shortName: rp.shortName || rp.name || origin,
            startUrl: rp.startUrl,
            origin,
            scope: rp.scope || `${origin}/`,
            manifestUrl: rp.manifestUrl || '',
            iconUrl: rp.iconUrl || '',
            themeColor: rp.themeColor || '',
            backgroundColor: rp.backgroundColor || '',
            space: rp.space || 'personal'
        });
    }
    return missing;
}
