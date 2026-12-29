import { create } from 'zustand';
import { registerStore, getStore } from './storeRegistry';
import useTabStore from './useTabStore';
import useProfileStore from './useProfileStore';

/**
 * Extracts a 32-character Chrome Web Store extension ID ([a-p]{32})
 * from either a raw ID or a Chrome Web Store URL.
 */
export function extractCwsExtensionId(extIdOrUrl) {
    if (!extIdOrUrl || typeof extIdOrUrl !== 'string') return null;
    const trimmed = extIdOrUrl.trim();
    if (/^[a-p]{32}$/i.test(trimmed)) {
        return trimmed.toLowerCase();
    }
    const detailMatch = trimmed.match(
        /chrome(?:webstore\.google|\.google)\.com\/(?:webstore\/)?detail\/(?:[^/]+\/)?([a-p]{32})(?:[/?#]|$)/i
    );
    if (detailMatch?.[1]) {
        return detailMatch[1].toLowerCase();
    }
    const fallbackMatch = trimmed.match(/\b([a-p]{32})\b/i);
    return fallbackMatch?.[1] ? fallbackMatch[1].toLowerCase() : null;
}

const getActiveProfileId = (explicitProfileId) => {
    if (explicitProfileId) return explicitProfileId;
    return useProfileStore.getState?.().activeProfileId || 'default';
};

let _extSyncTabsTimer = null;
let _lastSyncedExtTabSig = '';
let _pendingExtSyncPayload = [];
let _pendingExtSyncSig = '';

const isCwsExtensionEntry = (ext, fallbackId) => {
    if (ext?.source === 'cws') return true;
    const candidate = ext?.id || fallbackId;
    return typeof candidate === 'string' && /^[a-p]{32}$/i.test(candidate.trim());
};

const triggerExtensionsSyncPush = (delayMs = 5000) => {
    const syncStoreRef = getStore('sync');
    const syncState = syncStoreRef?.getState?.();
    if (!syncState || syncState.syncCategories?.extensions === false) return;
    syncState.triggerDebouncedSync?.(delayMs);
};

const TOMBSTONE_STORAGE_KEY = 'qbrowse_removed_extensions_v1';
const EXTENSIONS_UPDATED_AT_KEY = 'qbrowse_extensions_updated_at';
const TOMBSTONE_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

let listenersInitialized = false;
let cleanupListeners = [];

function readExtensionTombstones() {
    const out = {};
    try {
        if (typeof localStorage === 'undefined') return out;
        const raw = localStorage.getItem(TOMBSTONE_STORAGE_KEY);
        if (!raw) return out;
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object') return out;
        const now = Date.now();
        for (const [id, ts] of Object.entries(parsed)) {
            const num = Number(ts);
            if (id && Number.isFinite(num) && now - num < TOMBSTONE_TTL_MS) {
                out[String(id).toLowerCase()] = num;
            }
        }
    } catch (_) {}
    return out;
}

function writeExtensionTombstones(map) {
    try {
        if (typeof localStorage === 'undefined') return;
        localStorage.setItem(TOMBSTONE_STORAGE_KEY, JSON.stringify(map || {}));
    } catch (_) {}
}

export function getExtensionTombstones() {
    return readExtensionTombstones();
}

export function getLocalExtensionsUpdatedAt() {
    try {
        if (typeof localStorage === 'undefined') return 0;
        return Number(localStorage.getItem(EXTENSIONS_UPDATED_AT_KEY)) || 0;
    } catch (_) {
        return 0;
    }
}

export function touchLocalExtensionsUpdatedAt(ts = Date.now()) {
    try {
        if (typeof localStorage === 'undefined') return;
        localStorage.setItem(EXTENSIONS_UPDATED_AT_KEY, String(ts));
    } catch (_) {}
}

const markExtRecentlyRemoved = (extId) => {
    const key = extractCwsExtensionId(extId) || (extId ? String(extId).toLowerCase() : null);
    if (!key) return;
    const map = readExtensionTombstones();
    const now = Date.now();
    map[key] = now;
    writeExtensionTombstones(map);
    touchLocalExtensionsUpdatedAt(now);
};

const clearExtTombstone = (extId) => {
    const key = extractCwsExtensionId(extId) || (extId ? String(extId).toLowerCase() : null);
    if (!key) return;
    const map = readExtensionTombstones();
    if (key in map) {
        delete map[key];
        writeExtensionTombstones(map);
    }
};

const isExtRecentlyRemoved = (extId, remoteUpdatedAtMs = 0) => {
    const key = extractCwsExtensionId(extId) || (extId ? String(extId).toLowerCase() : null);
    if (!key) return false;
    const map = readExtensionTombstones();
    const deletedAt = map[key];
    if (!deletedAt) return false;
    if (remoteUpdatedAtMs && remoteUpdatedAtMs > deletedAt) {
        // Remote explicitly updated/re-added AFTER our local deletion
        delete map[key];
        writeExtensionTombstones(map);
        return false;
    }
    return true;
};

const useExtensionStore = create((set, get) => ({
    extensions: [],
    actionStates: {},
    contextMenus: [],
    activePopupExtId: null,
    activePopout: null,
    pendingInstall: null,
    isInstalling: false,
    installError: null,
    isReconcilingSync: false,
    developerMode: false,

    initListeners: () => {
        if (listenersInitialized) {
            return () => {};
        }
        listenersInitialized = true;

        const api = typeof window !== 'undefined' ? window.electronAPI : null;
        const unsubs = [];

        if (api?.onExtListChanged) {
            const unsub = api.onExtListChanged((payload) => {
                if (payload && !Array.isArray(payload) && payload.profileId && payload.profileId !== getActiveProfileId()) {
                    return;
                }
                const list = Array.isArray(payload) ? payload : (Array.isArray(payload?.extensions) ? payload.extensions : []);
                set({ extensions: list });
            });
            if (typeof unsub === 'function') unsubs.push(unsub);
        }

        if (api?.onExtActionStateChanged) {
            const unsub = api.onExtActionStateChanged((payload) => {
                if (!payload?.extId) return;
                set((state) => ({
                    actionStates: {
                        ...state.actionStates,
                        [payload.extId]: {
                            ...(state.actionStates[payload.extId] || {}),
                            ...(payload.actionState || payload)
                        }
                    }
                }));
            });
            if (typeof unsub === 'function') unsubs.push(unsub);
        }

        if (api?.onExtContextMenusChanged) {
            const unsub = api.onExtContextMenusChanged((payload) => {
                const menus = Array.isArray(payload) ? payload : (Array.isArray(payload?.menus) ? payload.menus : []);
                set({ contextMenus: menus });
            });
            if (typeof unsub === 'function') unsubs.push(unsub);
        }

        if (api?.onExtPopoutOpen) {
            const unsub = api.onExtPopoutOpen((payload) => {
                if (payload?.winId) {
                    set({ activePopout: payload });
                }
            });
            if (typeof unsub === 'function') unsubs.push(unsub);
        }

        if (api?.onExtPopoutUpdate) {
            const unsub = api.onExtPopoutUpdate((payload) => {
                if (!payload?.winId) return;
                set((state) => {
                    if (!state.activePopout || state.activePopout.winId !== payload.winId) return state;
                    return { activePopout: { ...state.activePopout, ...payload } };
                });
            });
            if (typeof unsub === 'function') unsubs.push(unsub);
        }

        if (api?.onExtPopoutClose) {
            const unsub = api.onExtPopoutClose((payload) => {
                set((state) => {
                    if (!state.activePopout) return state;
                    if (!payload?.winId || state.activePopout.winId === payload.winId) {
                        return { activePopout: null };
                    }
                    return state;
                });
            });
            if (typeof unsub === 'function') unsubs.push(unsub);
        }

        if (api?.onExtDevModeChanged) {
            const unsub = api.onExtDevModeChanged((payload) => {
                set({ developerMode: Boolean(payload?.developerMode) });
            });
            if (typeof unsub === 'function') unsubs.push(unsub);
        }

        cleanupListeners = unsubs;
        get().refreshExtensions();
        get().fetchDeveloperMode();

        return () => {
            cleanupListeners.forEach((fn) => {
                try { fn(); } catch (_) {}
            });
            cleanupListeners = [];
            listenersInitialized = false;
        };
    },

    refreshExtensions: async (profileId) => {
        const api = typeof window !== 'undefined' ? window.electronAPI : null;
        const pid = getActiveProfileId(profileId);
        try {
            if (api?.extList) {
                const res = await api.extList(pid);
                const list = Array.isArray(res) ? res : (Array.isArray(res?.extensions) ? res.extensions : []);
                set({ extensions: list });
                return list;
            }
        } catch (err) {
            console.error('[useExtensionStore] refreshExtensions failed:', err);
        }
        return get().extensions;
    },

    previewCwsInstall: async (extIdOrUrl, profileId) => {
        const extId = extractCwsExtensionId(extIdOrUrl);
        if (!extId) {
            const msg = 'Invalid Chrome Web Store URL or Extension ID';
            set({ installError: msg, isInstalling: false });
            return { ok: false, error: msg };
        }

        const pid = getActiveProfileId(profileId);
        clearExtTombstone(extId);
        set({ isInstalling: true, installError: null });

        try {
            const api = typeof window !== 'undefined' ? window.electronAPI : null;
            if (!api?.extPreviewCws) {
                const msg = 'Extension runtime is not available yet';
                set({ installError: msg, isInstalling: false });
                return { ok: false, error: msg };
            }
            const res = await api.extPreviewCws(extId, pid);
            if (res?.error || res?.ok === false) {
                const msg = res.error || 'Failed to fetch extension metadata';
                set({ installError: msg, isInstalling: false });
                return { ok: false, error: msg };
            }
            const pending = {
                id: extId,
                profileId: pid,
                ...(res?.manifest || res?.extension || res || {})
            };
            pending.id = pending.id || extId;
            set({ pendingInstall: pending, isInstalling: false, installError: null });
            return { ok: true, pendingInstall: pending };
        } catch (err) {
            const msg = err?.message || 'Failed to preview extension';
            set({ installError: msg, isInstalling: false });
            return { ok: false, error: msg };
        }
    },

    confirmCwsInstall: async () => {
        const pending = get().pendingInstall;
        if (!pending?.id) return { ok: false, error: 'No pending installation' };

        clearExtTombstone(pending.id);
        set({ isInstalling: true, installError: null });
        try {
            const api = typeof window !== 'undefined' ? window.electronAPI : null;
            if (!api?.extConfirmInstallCws) {
                const msg = 'Extension installer is not available';
                set({ installError: msg, isInstalling: false });
                return { ok: false, error: msg };
            }
            const res = await api.extConfirmInstallCws(
                pending.id,
                pending.stagedPath,
                getActiveProfileId(pending.profileId)
            );
            if (res?.error || res?.ok === false) {
                const msg = res.error || 'Failed to install extension';
                set({ installError: msg, isInstalling: false });
                return { ok: false, error: msg };
            }
            set({ pendingInstall: null, isInstalling: false, installError: null });
            await get().refreshExtensions(pending.profileId);
            if (!get().isReconcilingSync) {
                triggerExtensionsSyncPush();
            }
            return { ok: true };
        } catch (err) {
            const msg = err?.message || 'Failed to install extension';
            set({ installError: msg, isInstalling: false });
            return { ok: false, error: msg };
        }
    },

    cancelCwsInstall: () => {
        set({ pendingInstall: null, installError: null, isInstalling: false });
    },

    pickAndInstallUnpacked: async (profileId) => {
        const pid = getActiveProfileId(profileId);
        set({ isInstalling: true, installError: null });
        try {
            const api = typeof window !== 'undefined' ? window.electronAPI : null;
            if (!api?.extPickUnpackedFolder || !api?.extInstallUnpacked) {
                set({ isInstalling: false, installError: 'Unpacked extension loader is not available' });
                return { ok: false };
            }
            const pickRes = await api.extPickUnpackedFolder();
            if (!pickRes || pickRes.canceled || !pickRes.path) {
                set({ isInstalling: false });
                return { ok: false, canceled: true };
            }
            const res = await api.extInstallUnpacked(pickRes.path, pid);
            if (res?.error || res?.ok === false) {
                set({ isInstalling: false, installError: res.error || 'Failed to load unpacked extension' });
                return { ok: false, error: res.error };
            }
            const installedId = res?.extension?.id || res?.id;
            if (installedId) clearExtTombstone(installedId);
            set({ isInstalling: false, installError: null });
            await get().refreshExtensions(pid);
            return { ok: true, extension: res?.extension || res };
        } catch (err) {
            const msg = err?.message || 'Failed to load unpacked extension';
            set({ isInstalling: false, installError: msg });
            return { ok: false, error: msg };
        }
    },

    setEnabled: async (extId, enabled, profileId) => {
        const pid = getActiveProfileId(profileId);
        const targetExt = get().extensions.find((ext) => ext.id === extId);
        set((state) => ({
            extensions: state.extensions.map((ext) =>
                ext.id === extId ? { ...ext, enabled } : ext
            ),
            activePopupExtId: !enabled && state.activePopupExtId === extId ? null : state.activePopupExtId
        }));
        try {
            const api = typeof window !== 'undefined' ? window.electronAPI : null;
            if (api?.extSetEnabled) {
                await api.extSetEnabled(extId, enabled, pid);
                await get().refreshExtensions(pid);
            }
            if (!get().isReconcilingSync && isCwsExtensionEntry(targetExt, extId)) {
                triggerExtensionsSyncPush();
            }
        } catch (err) {
            console.error('[useExtensionStore] setEnabled failed:', err);
        }
    },

    setPinned: async (extId, pinned, profileId) => {
        const pid = getActiveProfileId(profileId);
        const targetExt = get().extensions.find((ext) => ext.id === extId);
        set((state) => ({
            extensions: state.extensions.map((ext) =>
                ext.id === extId ? { ...ext, pinned } : ext
            )
        }));
        try {
            const api = typeof window !== 'undefined' ? window.electronAPI : null;
            if (api?.extSetPinned) {
                await api.extSetPinned(extId, pinned, pid);
                await get().refreshExtensions(pid);
            }
            if (!get().isReconcilingSync && isCwsExtensionEntry(targetExt, extId)) {
                triggerExtensionsSyncPush();
            }
        } catch (err) {
            console.error('[useExtensionStore] setPinned failed:', err);
        }
    },

    reloadExtension: async (extId, profileId) => {
        const pid = getActiveProfileId(profileId);
        try {
            const api = typeof window !== 'undefined' ? window.electronAPI : null;
            if (api?.extReload) {
                await api.extReload(extId, pid);
                await get().refreshExtensions(pid);
            }
        } catch (err) {
            console.error('[useExtensionStore] reloadExtension failed:', err);
        }
    },

    removeExtension: async (extId, profileId) => {
        const pid = getActiveProfileId(profileId);
        const targetExt = get().extensions.find((ext) => ext.id === extId);
        const cwsId = extractCwsExtensionId(targetExt?.id || targetExt?.cwsId || extId);
        markExtRecentlyRemoved(extId);
        if (cwsId) markExtRecentlyRemoved(cwsId);
        set((state) => ({
            extensions: state.extensions.filter((ext) => ext.id !== extId),
            activePopupExtId: state.activePopupExtId === extId ? null : state.activePopupExtId
        }));
        try {
            const api = typeof window !== 'undefined' ? window.electronAPI : null;
            let res = null;
            if (api?.extRemove) {
                res = await api.extRemove(extId, pid);
                await get().refreshExtensions(pid);
            }
            if (!get().isReconcilingSync && (cwsId || isCwsExtensionEntry(targetExt, extId))) {
                touchLocalExtensionsUpdatedAt(Date.now());
                triggerExtensionsSyncPush(400);
            }
            return { ok: Boolean(res?.removed !== false), removed: Boolean(res?.removed) };
        } catch (err) {
            console.error('[useExtensionStore] removeExtension failed:', err);
            await get().refreshExtensions(pid);
            return { ok: false, error: err?.message || 'Failed to remove extension' };
        }
    },

    reconcileSyncedExtensions: async (syncedList, profileId, remoteUpdatedAtMs = 0) => {
        if (!Array.isArray(syncedList)) return;
        const pid = getActiveProfileId(profileId);
        const api = typeof window !== 'undefined' ? window.electronAPI : null;
        const localUpdatedAtMs = getLocalExtensionsUpdatedAt();
        const remoteIsNewer = !remoteUpdatedAtMs || remoteUpdatedAtMs >= localUpdatedAtMs;
        set({ isReconcilingSync: true });
        try {
            const localList = get().extensions || [];
            const localMap = new Map(
                localList.map((ext) => [String(ext?.id || '').toLowerCase(), ext])
            );
            const remoteIds = new Set();
            let changedAny = false;
            for (const item of syncedList) {
                const cwsId = extractCwsExtensionId(item?.id);
                if (!cwsId) continue;
                remoteIds.add(cwsId);
                const desiredEnabled = item.enabled !== false;
                const desiredPinned = Boolean(item.pinned);
                const local = localMap.get(cwsId);
                if (!local) {
                    if (isExtRecentlyRemoved(cwsId, remoteUpdatedAtMs)) continue;
                    if (api?.extInstallCwsDirect) {
                        try {
                            await api.extInstallCwsDirect(cwsId, { enabled: desiredEnabled, pinned: desiredPinned }, pid);
                            clearExtTombstone(cwsId);
                            changedAny = true;
                        } catch (err) {
                            console.error(`[useExtensionStore] reconcileSyncedExtensions install failed for ${cwsId}:`, err);
                        }
                    }
                } else {
                    if ((local.enabled !== false) !== desiredEnabled) {
                        await get().setEnabled(local.id, desiredEnabled);
                    }
                    if (Boolean(local.pinned) !== desiredPinned) {
                        await get().setPinned(local.id, desiredPinned);
                    }
                }
            }
            // If remote snapshot is newer than our last local mutation, remove local CWS extensions deleted remotely
            if (remoteIsNewer && remoteUpdatedAtMs > 0 && api?.extRemove) {
                for (const local of localList) {
                    const localCwsId = extractCwsExtensionId(local?.id);
                    if (!localCwsId) continue;
                    if (!remoteIds.has(localCwsId)) {
                        try {
                            await api.extRemove(local.id, pid);
                            markExtRecentlyRemoved(localCwsId);
                            changedAny = true;
                        } catch (err) {
                            console.error(`[useExtensionStore] reconcileSyncedExtensions remove failed for ${localCwsId}:`, err);
                        }
                    }
                }
            }
            if (changedAny) {
                await get().refreshExtensions(pid);
                if (remoteUpdatedAtMs > 0) {
                    touchLocalExtensionsUpdatedAt(remoteUpdatedAtMs);
                }
            }
        } finally {
            set({ isReconcilingSync: false });
        }
    },

    openExtensionPopup: (extId) => {
        set({ activePopupExtId: extId || null });
    },

    closeExtensionPopup: () => {
        set({ activePopupExtId: null });
    },

    dismissActivePopout: (winId) => {
        const cur = get().activePopout;
        const targetId = winId ?? cur?.winId;
        if (cur && cur.winId === targetId) {
            set({ activePopout: null });
        }
        if (targetId != null) {
            window.electronAPI?.extPopoutClosed?.(targetId)?.catch?.(() => {});
        }
    },

    openOptionsPage: (extId, profileId) => {
        const pid = getActiveProfileId(profileId);
        const ext = get().extensions.find((e) => e.id === extId);
        if (!ext) return;
        const rawOpt = ext.optionsPage ? String(ext.optionsPage) : '';
        const optionsUrl = ext.optionsUrl || (rawOpt
            ? (rawOpt.startsWith('chrome-extension://') ? rawOpt : `chrome-extension://${ext.runtimeId || ext.id}/${rawOpt.replace(/^[./]+/, '')}`)
            : null);
        if (optionsUrl) {
            useTabStore.getState().handleNewTab(optionsUrl, true);
        } else if (window.electronAPI?.extOpenOptions) {
            window.electronAPI.extOpenOptions(extId, pid);
        }
    },

    fetchDeveloperMode: async () => {
        try {
            const res = await window.electronAPI?.extGetDevMode?.();
            if (res && typeof res.developerMode === 'boolean') {
                set({ developerMode: res.developerMode });
            }
        } catch (_) {}
    },

    setDeveloperMode: async (enabled) => {
        try {
            const res = await window.electronAPI?.extSetDevMode?.(Boolean(enabled));
            if (res && typeof res.developerMode === 'boolean') {
                set({ developerMode: res.developerMode });
            } else {
                set({ developerMode: Boolean(enabled) });
            }
            return res;
        } catch (e) {
            return { ok: false, error: e.message };
        }
    },

    setAllowUserScripts: async (extId, allow, profileId) => {
        const pid = getActiveProfileId(profileId);
        try {
            const res = await window.electronAPI?.extSetAllowUserScripts?.(extId, Boolean(allow), pid);
            if (res?.ok) {
                set((state) => ({
                    extensions: state.extensions.map((e) => e.id === extId ? { ...e, allowUserScripts: Boolean(allow) } : e)
                }));
            }
            return res;
        } catch (e) {
            return { ok: false, error: e.message };
        }
    },

    inspectServiceWorker: async (extId, profileId) => {
        const pid = getActiveProfileId(profileId);
        try {
            return await window.electronAPI?.extInspectSw?.(extId, pid);
        } catch (e) {
            return { ok: false, error: e.message };
        }
    },

    syncTabsToMain: (tabs) => {
        try {
            const api = typeof window !== 'undefined' ? window.electronAPI : null;
            if (!api?.extSyncTabs) return;

            const exts = get().extensions;
            if (!Array.isArray(exts) || exts.length === 0) {
                if (_extSyncTabsTimer) {
                    clearTimeout(_extSyncTabsTimer);
                    _extSyncTabsTimer = null;
                }
                if (_lastSyncedExtTabSig !== '') {
                    _lastSyncedExtTabSig = '';
                    api.extSyncTabs(null, []);
                }
                return;
            }

            const payload = Array.isArray(tabs)
                ? tabs.map((t, index) => {
                    let wcId = typeof t.webContentsId === 'number' ? t.webContentsId : null;
                    if (!wcId && typeof window !== 'undefined' && window.qbrowseWebviews) {
                        try {
                            const wv = window.qbrowseWebviews[t.id];
                            if (wv && typeof wv.getWebContentsId === 'function') {
                                wcId = wv.getWebContentsId();
                            }
                        } catch (_) {}
                    }
                    return {
                        id: typeof wcId === 'number' ? wcId : (index + 1),
                        qbrowseTabId: t.id,
                        index,
                        url: t.url || 'about:blank',
                        title: t.title || '',
                        active: Boolean(t.active),
                        pinned: Boolean(t.pinned),
                        favIconUrl: t.favicon || ''
                    };
                })
                : [];

            const sig = payload
                .map(p => `${p.id}|${p.qbrowseTabId}|${p.url}|${p.title}|${p.active ? 1 : 0}|${p.pinned ? 1 : 0}`)
                .join('\n');
            if (sig === _lastSyncedExtTabSig) return;

            _pendingExtSyncPayload = payload;
            _pendingExtSyncSig = sig;
            if (_extSyncTabsTimer) clearTimeout(_extSyncTabsTimer);
            _extSyncTabsTimer = setTimeout(() => {
                _extSyncTabsTimer = null;
                const liveExts = get().extensions;
                if (!Array.isArray(liveExts) || liveExts.length === 0) {
                    _lastSyncedExtTabSig = '';
                    return;
                }
                if (_pendingExtSyncSig !== _lastSyncedExtTabSig) {
                    _lastSyncedExtTabSig = _pendingExtSyncSig;
                    api.extSyncTabs(null, _pendingExtSyncPayload);
                }
            }, 200);
        } catch (_) {}
    }
}));

registerStore('extension', useExtensionStore);

export default useExtensionStore;
