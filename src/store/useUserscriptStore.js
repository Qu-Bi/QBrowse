import { create } from 'zustand';
import { registerStore, getStore } from './storeRegistry';

let listenersInit = false;
const recentlyDeletedScriptIds = new Map();

const markScriptRecentlyDeleted = (id) => {
    if (!id) return;
    recentlyDeletedScriptIds.set(String(id), Date.now() + 30000);
};

const isScriptRecentlyDeleted = (id) => {
    if (!id) return false;
    const key = String(id);
    const exp = recentlyDeletedScriptIds.get(key);
    if (!exp) return false;
    if (Date.now() > exp) {
        recentlyDeletedScriptIds.delete(key);
        return false;
    }
    return true;
};

const triggerUserscriptsSyncPush = (delayMs = 1500) => {
    const syncStoreRef = getStore('sync');
    const syncState = syncStoreRef?.getState?.();
    if (!syncState || syncState.syncCategories?.userscripts === false) return;
    syncState.triggerDebouncedSync?.(delayMs);
};

const useUserscriptStore = create((set, get) => ({
    scripts: [],
    config: {
        enabled: true,
        allowInPrivate: false,
        interceptInstall: true,
        installTarget: 'builtin'
    },
    pendingInstallPrompt: null,
    isLoading: false,
    isReconcilingSync: false,

    initListeners: () => {
        if (listenersInit) return () => {};
        listenersInit = true;
        const api = typeof window !== 'undefined' ? window.electronAPI : null;
        const unsubs = [];
        if (api?.onUserscriptsChanged) {
            unsubs.push(api.onUserscriptsChanged((list) => {
                set({ scripts: Array.isArray(list) ? list : [] });
            }));
        }
        if (api?.onUserscriptsConfigChanged) {
            unsubs.push(api.onUserscriptsConfigChanged((cfg) => {
                if (cfg && typeof cfg === 'object') set({ config: cfg });
            }));
        }
        if (api?.onUserscriptInstallPrompt) {
            unsubs.push(api.onUserscriptInstallPrompt((payload) => {
                if (payload?.ok && payload.code) {
                    set({ pendingInstallPrompt: payload });
                }
            }));
        }
        get().fetchScripts();
        get().fetchConfig();
        return () => {
            unsubs.forEach((u) => { try { if (typeof u === 'function') u(); } catch (_) {} });
            listenersInit = false;
        };
    },

    fetchScripts: async () => {
        const api = typeof window !== 'undefined' ? window.electronAPI : null;
        if (!api?.userscriptsList) return [];
        set({ isLoading: true });
        try {
            const list = await api.userscriptsList();
            set({ scripts: Array.isArray(list) ? list : [], isLoading: false });
            return list || [];
        } catch (_) {
            set({ isLoading: false });
            return [];
        }
    },

    fetchConfig: async () => {
        const api = typeof window !== 'undefined' ? window.electronAPI : null;
        if (!api?.userscriptsGetConfig) return get().config;
        try {
            const cfg = await api.userscriptsGetConfig();
            if (cfg && typeof cfg === 'object') set({ config: cfg });
            return cfg;
        } catch (_) {
            return get().config;
        }
    },

    setConfig: async (patch) => {
        const api = typeof window !== 'undefined' ? window.electronAPI : null;
        if (!api?.userscriptsSetConfig) return get().config;
        const cfg = await api.userscriptsSetConfig(patch);
        if (cfg && typeof cfg === 'object') set({ config: cfg });
        return cfg;
    },

    fetchFromUrl: async (url) => {
        const api = typeof window !== 'undefined' ? window.electronAPI : null;
        if (!api?.userscriptsFetchUrl) return { ok: false, error: 'Unavailable' };
        return await api.userscriptsFetchUrl(url);
    },

    setPendingInstallPrompt: (payload) => set({ pendingInstallPrompt: payload }),
    dismissInstallPrompt: () => set({ pendingInstallPrompt: null }),

    saveScript: async (payload = {}) => {
        const api = typeof window !== 'undefined' ? window.electronAPI : null;
        if (!api?.userscriptsSave) return { ok: false };
        if (payload?.id) recentlyDeletedScriptIds.delete(String(payload.id));
        const res = await api.userscriptsSave(payload);
        if (res?.ok) {
            await get().fetchScripts();
            if (!get().isReconcilingSync) triggerUserscriptsSyncPush();
        }
        return res;
    },

    updateScript: async (id) => {
        const api = typeof window !== 'undefined' ? window.electronAPI : null;
        if (!api?.userscriptsUpdateScript) return { ok: false };
        const res = await api.userscriptsUpdateScript(id);
        if (res?.ok) {
            await get().fetchScripts();
            if (!get().isReconcilingSync) triggerUserscriptsSyncPush();
        }
        return res;
    },

    updateScriptSettings: async (id, settings) => {
        const api = typeof window !== 'undefined' ? window.electronAPI : null;
        if (!api?.userscriptsUpdateSettings) return { ok: false };
        const res = await api.userscriptsUpdateSettings({ id, ...settings });
        if (res?.ok) {
            await get().fetchScripts();
            if (!get().isReconcilingSync) triggerUserscriptsSyncPush();
        }
        return res;
    },

    getScriptStorage: async (id) => {
        const api = typeof window !== 'undefined' ? window.electronAPI : null;
        if (!api?.userscriptsGetStorage) return {};
        return await api.userscriptsGetStorage(id);
    },

    clearScriptStorage: async (id) => {
        const api = typeof window !== 'undefined' ? window.electronAPI : null;
        if (!api?.userscriptsClearStorage) return { ok: false };
        return await api.userscriptsClearStorage(id);
    },

    toggleScript: async (id, enabled) => {
        const api = typeof window !== 'undefined' ? window.electronAPI : null;
        if (!api?.userscriptsToggle) return { ok: false };
        const res = await api.userscriptsToggle(id, enabled);
        if (res?.ok) {
            set((state) => ({
                scripts: state.scripts.map((s) => (s.id === id ? { ...s, enabled: Boolean(enabled) } : s))
            }));
            if (!get().isReconcilingSync) triggerUserscriptsSyncPush();
        }
        return res;
    },

    deleteScript: async (id) => {
        const api = typeof window !== 'undefined' ? window.electronAPI : null;
        if (!api?.userscriptsDelete) return { ok: false };
        markScriptRecentlyDeleted(id);
        const res = await api.userscriptsDelete(id);
        if (res?.ok) {
            set((state) => ({
                scripts: state.scripts.filter((s) => s.id !== id)
            }));
            if (!get().isReconcilingSync) triggerUserscriptsSyncPush(600);
        }
        return res;
    },

    importFromFile: async () => {
        const api = typeof window !== 'undefined' ? window.electronAPI : null;
        if (!api?.userscriptsImportFile) return { ok: false };
        const res = await api.userscriptsImportFile();
        if (res?.ok) {
            await get().fetchScripts();
            if (!get().isReconcilingSync) triggerUserscriptsSyncPush();
        }
        return res;
    },

    reconcileSyncedUserscripts: async (remoteScripts) => {
        if (!Array.isArray(remoteScripts) || remoteScripts.length === 0) return;
        const api = typeof window !== 'undefined' ? window.electronAPI : null;
        if (!api?.userscriptsSave) return;
        set({ isReconcilingSync: true });
        try {
            let local = get().scripts;
            if (!local.length) {
                local = await get().fetchScripts();
            }
            let changed = false;
            for (const item of remoteScripts) {
                if (!item || typeof item.code !== 'string' || !item.code.trim()) continue;
                if (isScriptRecentlyDeleted(item.id)) continue;

                const match = local.find((s) =>
                    (item.id && s.id === item.id) ||
                    (item.sourceUrl && s.sourceUrl && s.sourceUrl === item.sourceUrl) ||
                    (s.meta?.name && item.name && s.meta.name === item.name && (s.meta.namespace || '') === (item.namespace || ''))
                );

                if (!match) {
                    const res = await api.userscriptsSave({
                        code: item.code,
                        enabled: item.enabled !== false,
                        sourceUrl: item.sourceUrl || '',
                        customMatches: Array.isArray(item.customMatches) ? item.customMatches : [],
                        customExcludes: Array.isArray(item.customExcludes) ? item.customExcludes : [],
                        runAtOverride: item.runAtOverride || 'auto'
                    });
                    if (res?.ok) changed = true;
                } else {
                    const remoteUpdated = Number(item.updatedAt) || 0;
                    const localUpdated = Number(match.updatedAt) || 0;
                    const differs =
                        match.code !== item.code ||
                        (match.enabled !== false) !== (item.enabled !== false) ||
                        JSON.stringify(match.customMatches || []) !== JSON.stringify(item.customMatches || []) ||
                        JSON.stringify(match.customExcludes || []) !== JSON.stringify(item.customExcludes || []) ||
                        (match.runAtOverride || 'auto') !== (item.runAtOverride || 'auto');
                    if (remoteUpdated > localUpdated && differs) {
                        const res = await api.userscriptsSave({
                            id: match.id,
                            code: item.code,
                            enabled: item.enabled !== false,
                            sourceUrl: item.sourceUrl || match.sourceUrl || '',
                            customMatches: Array.isArray(item.customMatches) ? item.customMatches : [],
                            customExcludes: Array.isArray(item.customExcludes) ? item.customExcludes : [],
                            runAtOverride: item.runAtOverride || 'auto'
                        });
                        if (res?.ok) changed = true;
                    }
                }
            }
            if (changed) {
                await get().fetchScripts();
            }
        } catch (err) {
            console.error('[useUserscriptStore] reconcileSyncedUserscripts failed:', err);
        } finally {
            set({ isReconcilingSync: false });
        }
    },

    exportScriptToFile: async (id) => {
        const api = typeof window !== 'undefined' ? window.electronAPI : null;
        if (!api?.userscriptsExportFile) return { ok: false };
        return await api.userscriptsExportFile(id);
    },

    downloadRaw: async (url) => {
        const api = typeof window !== 'undefined' ? window.electronAPI : null;
        if (!api?.userscriptsDownloadRaw) return { ok: false };
        return await api.userscriptsDownloadRaw(url);
    },

    openInTab: async (url) => {
        const api = typeof window !== 'undefined' ? window.electronAPI : null;
        if (!api?.userscriptsOpenInTab) return { ok: false };
        return await api.userscriptsOpenInTab(url);
    }
}));

registerStore('userscript', useUserscriptStore);

export default useUserscriptStore;
