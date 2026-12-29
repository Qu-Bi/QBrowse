import useUIStore from '../store/useUIStore';
import useTabStore from '../store/useTabStore';
import useSyncStore from '../store/useSyncStore';
import useExtensionStore from '../store/useExtensionStore';

function sanitizeChunkFile(raw) {
    if (!raw || typeof raw !== 'string') return 'unknown';
    const clean = raw.split('?')[0].split('#')[0].replace(/\\/g, '/');
    const parts = clean.split('/').filter(Boolean);
    return (parts[parts.length - 1] || clean).slice(0, 80);
}

function getAppConfigSnapshot() {
    try {
        const ui = useUIStore.getState();
        const tabsState = useTabStore.getState();
        const extState = useExtensionStore?.getState?.();
        const allTabs = Object.values(tabsState?.tabsBySpace || {}).flat();
        const sleepingTabs = allTabs.filter((t) => t?.isSleeping).length;
        const s = ui?.settings || {};
        return {
            performanceMode: ui?.performanceMode || s.performanceMode || 'auto',
            activePerformanceTier: ui?.activePerformanceTier || 'balanced',
            uiGlassBlur: s.uiGlassBlur ?? 24,
            glassEnabled: s.glassEnabled !== false,
            wallpaperType: s.wallpaperType || 'preset',
            wallpaperBlur: s.wallpaperBlur ?? 0,
            tabLayout: s.tabLayout || 'sidebar',
            sidebarStyle: s.sidebarStyle || 'classic',
            tabCount: allTabs.length,
            sleepingTabCount: sleepingTabs,
            extensionsCount: Array.isArray(extState?.extensions) ? extState.extensions.length : 0,
            adblockEnabled: s.adblockEnabled !== false,
            torEnabled: Boolean(s.torEnabled),
        };
    } catch (_) {
        return {};
    }
}

/**
 * Starts the opt-in renderer performance collector.
 * Automatically pauses rAF sampling when document.hidden is true.
 */
export function startRendererPerfCollector({ onLiveUpdate } = {}) {
    let stopped = false;
    let rafId = null;
    let lastFrameTs = 0;

    let frameDeltas = [];
    let frameBuckets = { total: 0, gt20: 0, gt33: 0, gt50: 0, gt100: 0, gt250: 0 };
    let slowFrames = [];
    let loafs = [];
    let inputLatencies = [];
    let errors = [];
    let storeUpdateCounter = 0;
    let lastFlushTs = performance.now();
    let latestFps = 0;
    let latestLow1Fps = 0;

    const tickRaf = (now) => {
        if (stopped || document.hidden) {
            rafId = null;
            lastFrameTs = 0;
            return;
        }
        if (lastFrameTs > 0) {
            const dt = now - lastFrameTs;
            if (dt > 0 && dt < 5000) {
                frameDeltas.push(dt);
                frameBuckets.total += 1;
                if (dt > 20) frameBuckets.gt20 += 1;
                if (dt > 33) frameBuckets.gt33 += 1;
                if (dt > 50) frameBuckets.gt50 += 1;
                if (dt > 100) frameBuckets.gt100 += 1;
                if (dt > 250) frameBuckets.gt250 += 1;
                if (dt > 33 && slowFrames.length < 60) {
                    slowFrames.push({ ts: Date.now(), durationMs: dt });
                }
            }
        }
        lastFrameTs = now;
        rafId = requestAnimationFrame(tickRaf);
    };

    const startRaf = () => {
        if (!stopped && !document.hidden && rafId === null) {
            lastFrameTs = 0;
            rafId = requestAnimationFrame(tickRaf);
        }
    };

    const onVisibilityChange = () => {
        if (document.hidden) {
            if (rafId !== null) {
                cancelAnimationFrame(rafId);
                rafId = null;
            }
            lastFrameTs = 0;
        } else {
            startRaf();
        }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    startRaf();

    // Lightweight store churn counters (no allocations inside subscribers)
    const unsubUI = useUIStore.subscribe(() => { storeUpdateCounter += 1; });
    const unsubTab = useTabStore.subscribe(() => { storeUpdateCounter += 1; });
    const unsubSync = useSyncStore.subscribe(() => { storeUpdateCounter += 1; });

    // PerformanceObservers
    const observers = [];
    const registerObserver = (type, opts, cb) => {
        if (typeof PerformanceObserver === 'undefined') return false;
        try {
            const obs = new PerformanceObserver(cb);
            obs.observe({ type, buffered: false, ...opts });
            observers.push(obs);
            return true;
        } catch (_) {
            return false;
        }
    };

    const hasLoaf = registerObserver('long-animation-frame', {}, (list) => {
        for (const entry of list.getEntries()) {
            const firstScript = Array.isArray(entry.scripts) && entry.scripts.length > 0 ? entry.scripts[0] : null;
            loafs.push({
                ts: Date.now(),
                type: 'loaf',
                durationMs: entry.duration || 0,
                blockingMs: entry.blockingDuration || 0,
                file: sanitizeChunkFile(firstScript?.sourceURL || ''),
                fn: firstScript?.sourceFunctionName || 'anonymous',
                invoker: firstScript?.invoker || '',
            });
            if (loafs.length > 80) loafs.shift();
        }
    });

    if (!hasLoaf) {
        registerObserver('longtask', {}, (list) => {
            for (const entry of list.getEntries()) {
                loafs.push({
                    ts: Date.now(),
                    type: 'longtask',
                    durationMs: entry.duration || 0,
                    blockingMs: Math.max(0, (entry.duration || 0) - 50),
                    file: 'unknown',
                    fn: entry.name || 'self',
                    invoker: '',
                });
                if (loafs.length > 80) loafs.shift();
            }
        });
    }

    registerObserver('event', { durationThreshold: 16 }, (list) => {
        for (const entry of list.getEntries()) {
            inputLatencies.push({
                ts: Date.now(),
                name: entry.name || 'event',
                durationMs: entry.duration || 0,
                processingDelayMs: entry.processingStart ? Math.max(0, entry.processingStart - entry.startTime) : 0,
                targetTag: entry.target?.tagName ? String(entry.target.tagName).toLowerCase() : '',
            });
            if (inputLatencies.length > 80) inputLatencies.shift();
        }
    });

    const onError = (e) => {
        errors.push({
            ts: Date.now(),
            kind: 'error',
            message: String(e?.message || 'Error'),
            file: sanitizeChunkFile(e?.filename || ''),
            line: e?.lineno || 0,
        });
        if (errors.length > 40) errors.shift();
    };
    const onUnhandledRejection = (e) => {
        errors.push({
            ts: Date.now(),
            kind: 'unhandledrejection',
            message: String(e?.reason?.message || e?.reason || 'Unhandled rejection'),
            file: 'unknown',
            line: 0,
        });
        if (errors.length > 40) errors.shift();
    };
    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onUnhandledRejection);

    const computeFpsFromDeltas = (deltas) => {
        if (!deltas.length) return { fps: 0, low1Fps: 0 };
        const sum = deltas.reduce((a, b) => a + b, 0);
        const avgMs = sum / deltas.length;
        const sorted = deltas.slice().sort((a, b) => b - a);
        const topCount = Math.max(1, Math.ceil(sorted.length * 0.01));
        const lowSum = sorted.slice(0, topCount).reduce((a, b) => a + b, 0);
        const lowAvgMs = lowSum / topCount;
        return {
            fps: avgMs > 0 ? Math.min(240, 1000 / avgMs) : 0,
            low1Fps: lowAvgMs > 0 ? Math.min(240, 1000 / lowAvgMs) : 0,
        };
    };

    const flush = () => {
        if (stopped) return;
        const now = performance.now();
        const elapsedSec = Math.max(0.5, (now - lastFlushTs) / 1000);
        lastFlushTs = now;

        const { fps, low1Fps } = computeFpsFromDeltas(frameDeltas);
        latestFps = fps;
        latestLow1Fps = low1Fps;

        const jsHeapMB = performance?.memory?.usedJSHeapSize
            ? performance.memory.usedJSHeapSize / (1024 * 1024)
            : 0;

        let activeAnimations = 0;
        try {
            activeAnimations = typeof document.getAnimations === 'function' ? document.getAnimations().length : 0;
        } catch (_) {}

        const batch = {
            fps,
            low1Fps,
            frameBuckets,
            slowFrames,
            loafs,
            inputLatencies,
            errors,
            domNodes: document.getElementsByTagName('*').length,
            activeAnimations,
            webviewCount: document.getElementsByTagName('webview').length,
            jsHeapMB,
            storeUpdatesPerSec: storeUpdateCounter / elapsedSec,
            appConfig: getAppConfigSnapshot(),
        };

        // Reset rolling buffers
        frameDeltas = [];
        frameBuckets = { total: 0, gt20: 0, gt33: 0, gt50: 0, gt100: 0, gt250: 0 };
        slowFrames = [];
        loafs = [];
        inputLatencies = [];
        errors = [];
        storeUpdateCounter = 0;

        window.electronAPI?.perfDebugPushBatch?.(batch)?.catch?.(() => {});
        if (typeof onLiveUpdate === 'function') {
            onLiveUpdate({ fps: Math.round(latestFps), low1Fps: Math.round(latestLow1Fps) });
        }
    };

    const flushInterval = setInterval(flush, 4000);

    const triggerLagMark = async (note = '') => {
        const snapshot = {
            fps: Math.round(latestFps),
            low1Fps: Math.round(latestLow1Fps),
            domNodes: document.getElementsByTagName('*').length,
            webviewCount: document.getElementsByTagName('webview').length,
        };
        flush();
        return window.electronAPI?.perfDebugMarkLag?.({ note, rendererSnapshot: snapshot });
    };

    return {
        triggerLagMark,
        cleanup: () => {
            stopped = true;
            clearInterval(flushInterval);
            if (rafId !== null) cancelAnimationFrame(rafId);
            document.removeEventListener('visibilitychange', onVisibilityChange);
            window.removeEventListener('error', onError);
            window.removeEventListener('unhandledrejection', onUnhandledRejection);
            observers.forEach((o) => { try { o.disconnect(); } catch (_) {} });
            unsubUI();
            unsubTab();
            unsubSync();
        },
    };
}
