import { create } from 'zustand';
import useUIStore from './useUIStore';
import { registerStore, getStore } from './storeRegistry';
import { t } from '../i18n/index';

const defaultCircuit = [
    { role: 'Guard (Entry)', name: 'GuardRelay-DE', country: 'Germany', ip: '185.220.101.42', latency: '48ms' },
    { role: 'Middle Relay', name: 'RelayNode-NL', country: 'Netherlands', ip: '194.126.177.10', latency: '92ms' },
    { role: 'Exit Relay', name: 'ExitNode-CH', country: 'Switzerland', ip: '185.220.101.5', latency: '150ms', isExit: true }
];

const useTorStore = create((set, get) => ({
    isTorEnabled: typeof window !== 'undefined' ? localStorage.getItem('qbrowse_tor_enabled') === 'true' : false,
    status: 'stopped', // 'stopped' | 'downloading' | 'starting' | 'connected' | 'error'
    bootstrapProgress: 0,
    downloadProgress: 0,
    socksPort: 9050,
    controlPort: 9051,
    verifiedExitIp: null,
    isTorVerified: false,
    securityLevel: 'standard', // 'standard' | 'safer' | 'safest'
    hasLocalBinary: false,
    lastError: null,
    isCheckingIp: false,
    isRequestingCircuit: false,
    circuitNodes: defaultCircuit,
    listenersInitialized: false,

    toggleTorEnabled: async (forcedValue, options = {}) => {
        const current = get().isTorEnabled;
        const next = typeof forcedValue === 'boolean' ? forcedValue : !current;
        set({ isTorEnabled: next });
        try {
            localStorage.setItem('qbrowse_tor_enabled', String(next));
        } catch (_) {}

        try {
            const tabStore = getStore('tab');
            const currentSpace = tabStore?.getState?.().activeSpace;
            const shouldSwitchSpace = options.switchSpace !== false;

            if (next) {
                const targetSpace = options.targetSpace || (shouldSwitchSpace ? 'tor' : (currentSpace === 'ghost' ? 'tor' : null));
                if (targetSpace && currentSpace !== targetSpace && tabStore) {
                    tabStore.getState().setActiveSpace(targetSpace);
                }
                if (get().status !== 'connected' && get().status !== 'starting' && get().status !== 'downloading') {
                    get().startTor();
                } else if (!targetSpace || currentSpace === targetSpace) {
                    useUIStore.getState().showToast(t('stores.tor.modeEnabled', 'Tor Mode: Enabled'));
                }
            } else {
                const fallbackSpace = options.fallbackSpace || 'ghost';
                if (currentSpace === 'tor' && tabStore) {
                    tabStore.getState().setActiveSpace(fallbackSpace);
                    useUIStore.getState().showToast(fallbackSpace === 'ghost' ? t('stores.tor.switchedToGhost', 'Switched to Ghost Mode') : t('stores.tor.spaceDeactivated', 'Tor Space: Deactivated'));
                } else {
                    useUIStore.getState().showToast(t('stores.tor.switchedPrivateToGhost', 'Switched private mode to Ghost'));
                }
                if (get().status === 'connected' || get().status === 'starting') {
                    await get().stopTor({ keepSpace: true, silentToast: currentSpace === 'tor' });
                }
            }
        } catch (err) {
            console.error('[TorStore] toggleTorEnabled error:', err);
        }
    },

    fetchStatus: async () => {
        if (!window.electronAPI?.torGetStatus) return;
        try {
            const data = await window.electronAPI.torGetStatus();
            set({
                status: data.status,
                bootstrapProgress: data.bootstrapProgress,
                socksPort: data.socksPort,
                controlPort: data.controlPort,
                verifiedExitIp: data.verifiedExitIp,
                securityLevel: data.securityLevel || 'standard',
                hasLocalBinary: data.hasLocalBinary,
                lastError: data.lastError
            });
            if (data.status === 'connected') {
                set({ isTorEnabled: true });
                get().fetchCircuit();
                get().checkExitIp();
            } else {
                const tabStore = getStore('tab');
                if (tabStore?.getState?.().activeSpace === 'tor' && data.status !== 'starting' && data.status !== 'downloading') {
                    get().startTor();
                }
            }
        } catch (err) {
            console.warn('[TorStore] Failed to fetch status:', err);
        }
    },

    startTor: async () => {
        if (!window.electronAPI?.torStart) {
            useUIStore.getState().showToast(t('stores.tor.notSupportedPreview', 'Tor not supported in browser preview'));
            return;
        }
        if (get().status === 'starting' || get().status === 'downloading') return;

        set({ isTorEnabled: true, status: 'starting', bootstrapProgress: 10, lastError: null });
        try {
            localStorage.setItem('qbrowse_tor_enabled', 'true');
        } catch (_) {}
        useUIStore.getState().showToast(t('stores.tor.connecting', 'Connecting to Tor Onion Network...'));

        try {
            const res = await window.electronAPI.torStart();
            if (res.success) {
                set({ isTorEnabled: true, status: 'connected', bootstrapProgress: 100, socksPort: res.socksPort || 9050 });
                useUIStore.getState().showToast(t('stores.tor.connected', 'Connected to Tor Network!'));
                get().checkExitIp();
                get().fetchCircuit();
            } else {
                set({ status: 'error', lastError: res.error || 'Failed to start Tor' });
                const reason = res.error || t('stores.tor.connectionFailed', 'Connection failed');
                useUIStore.getState().showToast(t('stores.tor.errorWithReason', { error: reason }, `Tor error: ${reason}`));
            }
        } catch (err) {
            set({ status: 'error', lastError: err.message });
            useUIStore.getState().showToast(t('stores.tor.failedWithReason', { error: err.message }, `Tor failed: ${err.message}`));
        }
    },

    stopTor: async (options = {}) => {
        if (!window.electronAPI?.torStop) return;
        try {
            await window.electronAPI.torStop();
            if (window.electronAPI?.clearTorSession) {
                window.electronAPI.clearTorSession().catch(() => {});
            }
            const nextState = { status: 'stopped', bootstrapProgress: 0, verifiedExitIp: null, isTorVerified: false };
            if (options.disableTorMode) {
                nextState.isTorEnabled = false;
                try {
                    localStorage.setItem('qbrowse_tor_enabled', 'false');
                } catch (_) {}
            }
            set(nextState);
            if (!options.silentToast) {
                useUIStore.getState().showToast(t('stores.tor.disconnected', 'Tor Network disconnected'));
            }
            if (!options.keepSpace) {
                const tabStore = getStore('tab');
                if (tabStore?.getState?.().activeSpace === 'tor') {
                    const fallback = options.fallbackSpace || tabStore.getState().lastNormalSpace || 'personal';
                    tabStore.getState().setActiveSpace(fallback);
                }
            }
        } catch (err) {
            console.error('[TorStore] Stop error:', err);
        }
    },

    newCircuit: async () => {
        if (!window.electronAPI?.torNewCircuit) return;
        if (get().isRequestingCircuit) return;

        set({ isRequestingCircuit: true });
        useUIStore.getState().showToast(t('stores.tor.requestingNewIdentity', 'Requesting new Tor identity...'));

        try {
            const res = await window.electronAPI.torNewCircuit();
            if (res?.success) {
                if (res.exitIp && res.exitIp !== 'Unknown') {
                    set({ 
                        verifiedExitIp: res.exitIp, 
                        isTorVerified: !!res.isTor 
                    });
                }
                if (Array.isArray(res.circuitNodes) && res.circuitNodes.length > 0) {
                    set({ circuitNodes: res.circuitNodes });
                }
                const target = res.exitIp || t('stores.tor.circuitRefreshed', 'Circuit refreshed');
                useUIStore.getState().showToast(t('stores.tor.newIdentityActive', { target }, `New Tor identity active: ${target}`));
            } else if (res?.rateLimited) {
                useUIStore.getState().showToast(t('stores.tor.rateLimitWait', 'Tor rate limit: wait 10s between new identities'));
            } else {
                const msg = res?.message || t('stores.tor.errorRequestingCircuit', 'Error requesting circuit');
                useUIStore.getState().showToast(t('stores.tor.newIdentityStatus', { message: msg }, `New identity: ${msg}`));
            }
        } catch (err) {
            useUIStore.getState().showToast(t('stores.tor.circuitError', { error: err.message }, `Circuit error: ${err.message}`));
        } finally {
            set({ isRequestingCircuit: false });
        }
    },

    checkExitIp: async () => {
        if (!window.electronAPI?.torCheckIp) return;
        set({ isCheckingIp: true });
        try {
            const data = await window.electronAPI.torCheckIp();
            set({
                verifiedExitIp: data.ip,
                isTorVerified: !!data.isTor,
                isCheckingIp: false
            });
            if (data.isTor) {
                // Update exit node IP in circuit HUD
                set(state => ({
                    circuitNodes: state.circuitNodes.map((n, i) => i === 2 ? { ...n, ip: data.ip, name: `TorExit-${data.ip.split('.')[0]}` } : n)
                }));
            }
            return data;
        } catch (err) {
            set({ isCheckingIp: false });
        }
    },

    fetchCircuit: async () => {
        if (!window.electronAPI?.torGetCircuit) return;
        try {
            const nodes = await window.electronAPI.torGetCircuit();
            if (Array.isArray(nodes) && nodes.length > 0) {
                set({ circuitNodes: nodes });
            }
        } catch (err) {
            console.warn('[TorStore] Circuit fetch error:', err);
        }
    },

    downloadBinary: async () => {
        if (!window.electronAPI?.torDownloadBinary) return;
        set({ status: 'downloading', downloadProgress: 0, lastError: null });
        useUIStore.getState().showToast(t('stores.tor.downloadingBundle', 'Downloading official Tor Expert Bundle...'));

        try {
            const res = await window.electronAPI.torDownloadBinary();
            if (res.success) {
                set({ status: 'stopped', hasLocalBinary: true, downloadProgress: 100 });
                useUIStore.getState().showToast(t('stores.tor.bundleInstalledLaunching', 'Tor Bundle installed successfully! Launching...'));
                get().startTor();
            } else {
                set({ status: 'error', lastError: res.error });
                useUIStore.getState().showToast(t('stores.tor.downloadFailed', { error: res.error }, `Download failed: ${res.error}`));
            }
        } catch (err) {
            set({ status: 'error', lastError: err.message });
            useUIStore.getState().showToast(t('stores.tor.installFailed', { error: err.message }, `Install failed: ${err.message}`));
        }
    },

    setSecurityLevel: (level) => {
        if (window.electronAPI?.torSetSecurityLevel) {
            window.electronAPI.torSetSecurityLevel(level);
        }
        set({ securityLevel: level });
        const labels = {
            standard: t('stores.tor.secStandard', 'Standard: All browser features enabled'),
            safer: t('stores.tor.secSafer', 'Safer: Audio/Video disabled on HTTP, WebGL disabled'),
            safest: t('stores.tor.secSafest', 'Safest: JavaScript completely disabled, icons & MathML disabled')
        };
        useUIStore.getState().showToast(t('stores.tor.securityLevelToast', { label: labels[level] || level }, `Tor Security Level: ${labels[level] || level}`));
    },

    init: () => {
        if (get().listenersInitialized || !window.electronAPI) return;
        set({ listenersInitialized: true });

        window.electronAPI.onTorStatus?.(async (status) => {
            set({ status });
            if (status === 'connected') {
                get().checkExitIp();
                get().fetchCircuit();
            } else if (status === 'stopped') {
                set({ bootstrapProgress: 0, verifiedExitIp: null, isTorVerified: false });
            }
        });

        window.electronAPI.onTorBootstrap?.((progress) => {
            set({ bootstrapProgress: progress });
        });

        window.electronAPI.onTorDownloadProgress?.((progress) => {
            set({ downloadProgress: progress });
        });

        get().fetchStatus();
    }
}));

registerStore('tor', useTorStore);

if (typeof window !== 'undefined') {
    window.__torStore = useTorStore;
}

export default useTorStore;
