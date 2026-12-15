import { create } from 'zustand';
import useUIStore from './useUIStore';
import { playDownloadCompleteChime } from '../utils/bootAudio';

let listenersInitialized = false;
let cleanupFns = [];

const useTorrentStore = create((set, get) => ({
    torrents: [],
    sessionStats: null,
    peerStatsById: {},
    speedHistoryById: {},
    downloadsSubTab: 'files', // 'files' | 'torrents'
    isAdding: false,
    pendingPrompt: null, // { type: 'magnet' | 'file', uri?, filePath?, fileName? }
    error: null,

    setDownloadsSubTab: (tab) => set({ downloadsSubTab: tab === 'torrents' ? 'torrents' : 'files' }),
    setPendingPrompt: (prompt) => set({ pendingPrompt: prompt || null }),
    clearPendingPrompt: () => set({ pendingPrompt: null }),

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

        if (api?.onTorrentSessionStatsUpdated) {
            const unsub = api.onTorrentSessionStatsUpdated((stats) => {
                set({ sessionStats: stats || null });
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

        if (api?.onTorrentIncomingPrompt) {
            const unsub = api.onTorrentIncomingPrompt((payload) => {
                set({ downloadsSubTab: 'torrents', pendingPrompt: payload || null });
                const ui = useUIStore.getState();
                ui.setIsRightPanelOpen?.(true);
                ui.setRightPanelTab?.('downloads');
            });
            if (typeof unsub === 'function') unsubs.push(unsub);
        }

        if (api?.onTorrentCompleted) {
            const unsub = api.onTorrentCompleted((payload) => {
                const ui = useUIStore.getState();
                if (ui.settings?.downloadSound) {
                    try { playDownloadCompleteChime(); } catch (_) {}
                }
                const label = payload?.name || 'Torrent';
                ui.showToast?.(`Torrent complete: ${label}`);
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
            const stats = await window.electronAPI?.torrentSessionStats?.();
            if (stats) {
                set({ sessionStats: stats });
            }
        } catch (_) {}
    },

    fetchPeerStats: async (id, includeAll = false) => {
        try {
            const res = await window.electronAPI?.torrentPeerStats?.(id, includeAll);
            if (res) {
                set((state) => ({
                    peerStatsById: { ...state.peerStatsById, [id]: res }
                }));
            }
            return res;
        } catch (_) {
            return null;
        }
    },

    inspectMagnet: async (uri) => {
        const trimmed = String(uri || '').trim();
        if (!trimmed) return null;
        return await window.electronAPI?.torrentAddMagnet?.(trimmed, null, null, false, { listOnly: true });
    },

    inspectTorrentFile: async (filePath) => {
        if (!filePath) return null;
        return await window.electronAPI?.torrentAddFile?.(filePath, null, null, false, { listOnly: true });
    },

    addMagnet: async (uri, opts = {}) => {
        const trimmed = String(uri || '').trim();
        if (!trimmed) return { ok: false, error: 'Empty magnet link' };
        set({ isAdding: true, error: null });
        try {
            const torrent = await window.electronAPI?.torrentAddMagnet?.(
                trimmed,
                opts.outputDir || null,
                opts.onlyFiles || null,
                opts.paused,
                opts.extraOpts || null
            );
            set({ isAdding: false, downloadsSubTab: 'torrents', pendingPrompt: null });
            return { ok: true, torrent };
        } catch (err) {
            const msg = err?.message || 'Failed to add magnet';
            set({ isAdding: false, error: msg });
            useUIStore.getState().showToast?.(msg);
            return { ok: false, error: msg };
        }
    },

    addTorrentFile: async (filePath, opts = {}) => {
        if (!filePath) return { ok: false, error: 'Missing torrent file path' };
        set({ isAdding: true, error: null });
        try {
            const torrent = await window.electronAPI?.torrentAddFile?.(
                filePath,
                opts.outputDir || null,
                opts.onlyFiles || null,
                opts.paused,
                opts.extraOpts || null
            );
            set({ isAdding: false, downloadsSubTab: 'torrents', pendingPrompt: null });
            return { ok: true, torrent };
        } catch (err) {
            const msg = err?.message || 'Failed to open torrent file';
            set({ isAdding: false, error: msg });
            useUIStore.getState().showToast?.(msg);
            return { ok: false, error: msg };
        }
    },

    pickAndAddTorrentFile: async () => {
        const askOptions = Boolean(useUIStore.getState().settings?.torrentAskOptionsOnAdd);
        if (askOptions && window.electronAPI?.torrentPickFilePath) {
            const res = await window.electronAPI.torrentPickFilePath();
            if (res && !res.canceled && res.filePath) {
                set({
                    downloadsSubTab: 'torrents',
                    pendingPrompt: { type: 'file', filePath: res.filePath, defaultOutputDir: res.defaultOutputDir }
                });
            }
            return res;
        }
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

    pauseAllTorrents: async () => {
        try { await window.electronAPI?.torrentPauseAll?.(); } catch (_) {}
    },

    resumeAllTorrents: async () => {
        try { await window.electronAPI?.torrentResumeAll?.(); } catch (_) {}
    },

    removeTorrent: async (id, deleteFiles = false) => {
        try { await window.electronAPI?.torrentRemove?.(id, deleteFiles); } catch (_) {}
    },

    setTorrentFiles: async (id, fileIndices) => {
        try { await window.electronAPI?.torrentSetFiles?.(id, fileIndices); } catch (_) {}
    },

    applyConfig: async () => {
        try {
            const res = await window.electronAPI?.torrentApplyConfig?.();
            await get().refreshTorrents();
            return res;
        } catch (err) {
            return { ok: false, error: err?.message || 'Failed to apply torrent config' };
        }
    }
}));

export default useTorrentStore;
