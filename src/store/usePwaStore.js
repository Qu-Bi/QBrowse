import { create } from 'zustand';

let listenerAttached = false;
const DISMISSED_SYNCED_PWAS_KEY = 'qbrowse_dismissed_synced_pwas_v1';

function readDismissedSyncedPwas() {
    try {
        const raw = localStorage.getItem(DISMISSED_SYNCED_PWAS_KEY);
        const parsed = raw ? JSON.parse(raw) : {};
        return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
        return {};
    }
}

const usePwaStore = create((set, get) => ({
    installedPwas: [],
    installModalDraft: null, // { name, shortName, startUrl, origin, scope, manifestUrl, iconUrl, themeColor, backgroundColor }
    pendingSyncedPwas: [],

    initPwaStore: async () => {
        const api = typeof window !== 'undefined' ? window.electronAPI : null;
        if (!api?.pwaList) return;
        if (!listenerAttached && api.onPwaListChanged) {
            listenerAttached = true;
            api.onPwaListChanged((list) => {
                if (Array.isArray(list)) {
                    set({ installedPwas: list });
                }
            });
        }
        try {
            const list = await api.pwaList();
            if (Array.isArray(list)) {
                set({ installedPwas: list });
            }
        } catch (_) {}
    },

    openInstallModal: (draft) => {
        if (!draft?.startUrl) return;
        set({ installModalDraft: draft });
    },

    closeInstallModal: () => set({ installModalDraft: null }),

    findInstalledForUrl: (rawUrl) => {
        if (!rawUrl || typeof rawUrl !== 'string') return null;
        let origin = '';
        try {
            origin = new URL(rawUrl).origin;
        } catch {
            return null;
        }
        return (get().installedPwas || []).find((p) => p && (rawUrl.startsWith(p.scope || p.origin) || p.origin === origin)) || null;
    },

    installPwa: async (payload) => {
        const api = typeof window !== 'undefined' ? window.electronAPI : null;
        if (!api?.pwaInstall) return { ok: false, error: 'PWA engine unavailable' };
        const res = await api.pwaInstall(payload);
        if (res?.ok) {
            const list = await api.pwaList?.().catch(() => null);
            if (Array.isArray(list)) set({ installedPwas: list });
            set({ installModalDraft: null });
        }
        return res;
    },

    updatePwa: async (pwaId, patch) => {
        const api = typeof window !== 'undefined' ? window.electronAPI : null;
        if (!api?.pwaUpdate) return { ok: false, error: 'PWA engine unavailable' };
        const res = await api.pwaUpdate(pwaId, patch);
        if (res?.ok && res.pwa) {
            set((state) => ({
                installedPwas: (state.installedPwas || []).map((p) => (p.id === pwaId ? { ...p, ...res.pwa } : p))
            }));
        }
        return res;
    },

    clearPwaData: async (pwaId) => {
        const api = typeof window !== 'undefined' ? window.electronAPI : null;
        if (!api?.pwaClearData) return { ok: false, error: 'PWA engine unavailable' };
        return await api.pwaClearData(pwaId);
    },

    uninstallPwa: async (pwaId) => {
        const api = typeof window !== 'undefined' ? window.electronAPI : null;
        if (!api?.pwaUninstall) return { ok: false, error: 'PWA engine unavailable' };
        const res = await api.pwaUninstall(pwaId);
        if (res?.ok) {
            set((state) => ({
                installedPwas: (state.installedPwas || []).filter((p) => p.id !== pwaId)
            }));
        }
        return res;
    },

    launchPwa: async (pwaId) => {
        const api = typeof window !== 'undefined' ? window.electronAPI : null;
        if (!api?.pwaLaunch) return { ok: false, error: 'PWA engine unavailable' };
        return await api.pwaLaunch(pwaId);
    },

    getDismissedSyncedPwaIds: () => readDismissedSyncedPwas(),

    setPendingSyncedPwas: (list) => {
        set({ pendingSyncedPwas: Array.isArray(list) ? list : [] });
    },

    dismissSyncedPwas: (ids = [], persist = true) => {
        if (persist && Array.isArray(ids) && ids.length > 0) {
            const current = readDismissedSyncedPwas();
            const now = Date.now();
            ids.forEach((id) => {
                if (id) current[String(id)] = now;
            });
            try { localStorage.setItem(DISMISSED_SYNCED_PWAS_KEY, JSON.stringify(current)); } catch { /* ignore */ }
        }
        set({ pendingSyncedPwas: [] });
    },

    installSyncedPwas: async (pwas = [], profileId = 'default') => {
        const results = [];
        for (const p of (Array.isArray(pwas) ? pwas : [])) {
            const res = await get().installPwa({
                name: p.name || p.shortName || p.origin,
                shortName: p.shortName || p.name || p.origin,
                startUrl: p.startUrl,
                origin: p.origin,
                scope: p.scope || `${p.origin}/`,
                manifestUrl: p.manifestUrl || '',
                iconUrl: p.iconUrl || '',
                themeColor: p.themeColor || '',
                backgroundColor: p.backgroundColor || '',
                profileId,
                createDesktopShortcut: true
            });
            results.push({ id: p.id, ok: Boolean(res?.ok), error: res?.error });
        }
        set({ pendingSyncedPwas: [] });
        return results;
    }
}));

export default usePwaStore;
