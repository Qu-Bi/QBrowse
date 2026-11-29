import { create } from 'zustand';
import useUIStore from './useUIStore';

let listenersInitialized = false;
let cleanupFns = [];

const useTorrentStore = create((set, get) => ({
    torrents: [],
    speedHistoryById: {},
    downloadsSubTab: 'files', // 'files' | 'torrents'
    isAdding: false,
    error: null,

    setDownloadsSubTab: (tab) => set({ downloadsSubTab: tab === 'torrents' ? 'torrents' : 'files' }),

    initListeners: () => {
        if (listenersInitialized) return () => {};
        listenersInitialized = true;

        const api = typeof window !== 'undefined' ? window.electronAPI : null;
        const unsubs = [];

        if (api?.onTorrentListUpdated) {
            const unsub = api.onTorrentListUpdated((items) => {
                const list = Array.isArray(items) ? items : [];
                set((state) => {
                    const nextHist = { ...state.speedHistoryById };
                    const activeIds = new Set();
                    for (const item of list) {
                        if (!item || item.id == null) continue;
                        activeIds.add(item.id);
                        const prev = Array.isArray(nextHist[item.id]) ? nextHist[item.id] : [0];
                        if (!item.paused && (item.state === 'downloading' || item.state === 'initializing')) {
                            nextHist[item.id] = [...prev.slice(-47), Math.max(0, Number(item.download_speed_bps) || 0)];
                        } else if (!nextHist[item.id]) {
                            nextHist[item.id] = [0];
                        }
                    }
                    for (const k of Object.keys(nextHist)) {
                        if (!activeIds.has(Number(k))) delete nextHist[k];
                    }
                    return { torrents: list, speedHistoryById: nextHist };
                });
            });
            if (typeof unsub === 'function') unsubs.push(unsub);
        }

        if (api?.onTorrentIncoming) {
            const unsub = api.onTorrentIncoming((payload) => {
                set({ downloadsSubTab: 'torrents' });
                const ui = useUIStore.getState();
                ui.setIsRightPanelOpen?.(true);
                ui.setRightPanelTab?.('downloads');
                const label = payload?.torrent?.name || payload?.fileName || 'Torrent';
                ui.showToast?.(`Added torrent: ${label}`);
            });
            if (typeof unsub === 'function') unsubs.push(unsub);
        }

        if (api?.onTorrentTorBlocked) {
            const unsub = api.onTorrentTorBlocked(() => {
                useUIStore.getState().showToast?.('Torrents are blocked in Tor Space to protect your anonymity.');
            });
            if (typeof unsub === 'function') unsubs.push(unsub);
        }

        cleanupFns = unsubs;
        get().refreshTorrents();

        return () => {
            cleanupFns.forEach((fn) => {
                try { fn(); } catch (_) {}
            });
            cleanupFns = [];
            listenersInitialized = false;
        };
    },

    refreshTorrents: async () => {
        try {
            const res = await window.electronAPI?.torrentList?.();
            if (Array.isArray(res)) {
                set({ torrents: res });
            }
        } catch (_) {}
    },

    addMagnet: async (uri) => {
        const trimmed = String(uri || '').trim();
        if (!trimmed) return { ok: false, error: 'Empty magnet link' };
        set({ isAdding: true, error: null });
        try {
            const torrent = await window.electronAPI?.torrentAddMagnet?.(trimmed);
            set({ isAdding: false, downloadsSubTab: 'torrents' });
            return { ok: true, torrent };
        } catch (err) {
            const msg = err?.message || 'Failed to add magnet';
            set({ isAdding: false, error: msg });
            useUIStore.getState().showToast?.(msg);
            return { ok: false, error: msg };
        }
    },

    pickAndAddTorrentFile: async () => {
        set({ isAdding: true, error: null });
        try {
            const res = await window.electronAPI?.torrentPickFile?.();
            set({ isAdding: false });
            if (res && !res.canceled) {
                set({ downloadsSubTab: 'torrents' });
            }
            return res;
        } catch (err) {
            const msg = err?.message || 'Failed to open torrent file';
            set({ isAdding: false, error: msg });
            useUIStore.getState().showToast?.(msg);
            return { canceled: true, error: msg };
        }
    },

    pauseTorrent: async (id) => {
        try { await window.electronAPI?.torrentPause?.(id); } catch (_) {}
    },

    resumeTorrent: async (id) => {
        try { await window.electronAPI?.torrentResume?.(id); } catch (_) {}
    },

    removeTorrent: async (id, deleteFiles = false) => {
        try { await window.electronAPI?.torrentRemove?.(id, deleteFiles); } catch (_) {}
    },

    setTorrentFiles: async (id, fileIndices) => {
        try { await window.electronAPI?.torrentSetFiles?.(id, fileIndices); } catch (_) {}
    }
}));

export default useTorrentStore;
