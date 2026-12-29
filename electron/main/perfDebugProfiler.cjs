'use strict';

const fs = require('fs');
const fsp = require('fs/promises');
const os = require('os');
const path = require('path');
const { performance, monitorEventLoopDelay } = require('perf_hooks');

const MAX_TIMELINE_SAMPLES = 1800; // 1 hour @ 2s
const MAX_SLOW_IPC_CALLS = 200;
const MAX_LOAFS = 150;
const MAX_INPUT_LATENCIES = 150;
const MAX_SLOW_FRAMES = 150;
const MAX_RENDERER_ERRORS = 100;
const MAX_PROCESS_EVENTS = 120;
const MAX_LAG_MARKS = 60;
const MAX_LOG_FILES = 10;
const MAX_LOG_AGE_MS = 7 * 24 * 3600 * 1000;
const SLOW_IPC_THRESHOLD_MS = 16;

function round1(val) {
    if (!Number.isFinite(val)) return 0;
    return Math.round(val * 10) / 10;
}

function round2(val) {
    if (!Number.isFinite(val)) return 0;
    return Math.round(val * 100) / 100;
}

function percentile(values, p) {
    if (!Array.isArray(values) || values.length === 0) return 0;
    const sorted = values.slice().sort((a, b) => a - b);
    const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
    return sorted[idx];
}

function average(values) {
    if (!Array.isArray(values) || values.length === 0) return 0;
    let sum = 0;
    for (let i = 0; i < values.length; i++) sum += values[i];
    return sum / values.length;
}

/**
 * Checks whether performance diagnostic mode is enabled.
 */
function isPerfDebugEnabled(opts = {}) {
    const env = opts.env || process.env;
    const argv = opts.argv || process.argv;
    const resourcesPath = opts.resourcesPath !== undefined ? opts.resourcesPath : (process.resourcesPath || '');
    if (env && env.QBROWSE_PERF_DEBUG === '1') return true;
    if (Array.isArray(argv) && argv.includes('--perf-debug')) return true;
    if (resourcesPath) {
        try {
            if (fs.existsSync(path.join(resourcesPath, 'perf-debug-mode.json'))) {
                return true;
            }
        } catch (_) {}
    }
    return false;
}

/**
 * Strips URLs, queries, fragments, and user directories down to a safe basename/chunk identifier.
 */
function sanitizeSourcePath(raw) {
    if (!raw || typeof raw !== 'string') return 'unknown';
    let s = raw.trim();
    if (!s) return 'unknown';

    // Strip query strings and hashes
    s = s.split('?')[0].split('#')[0];

    // Replace file:// and http(s):// origins
    s = s.replace(/^[a-zA-Z]+:\/\/[^/\\]*/i, '');

    // Extract basename across both Windows and POSIX separators
    const normalized = s.replace(/\\/g, '/');
    const parts = normalized.split('/').filter(Boolean);
    const base = parts.length > 0 ? parts[parts.length - 1] : normalized;

    // Avoid leaking long opaque strings or emails
    return base.replace(/[\r\n\t]/g, ' ').slice(0, 80) || 'unknown';
}

function sanitizeMessage(raw, maxLen = 200) {
    if (!raw || typeof raw !== 'string') return '';
    return raw
        .replace(/https?:\/\/[^\s)]+/gi, '<url>')
        .replace(/[A-Za-z]:\\Users\\[^\\/\s]+/gi, '<user>')
        .replace(/\/home\/[^/\s]+/gi, '<user>')
        .replace(/\/Users\/[^/\s]+/gi, '<user>')
        .replace(/[\r\n\t]+/g, ' ')
        .trim()
        .slice(0, maxLen);
}

function pushCapped(arr, item, max) {
    arr.push(item);
    if (arr.length > max) {
        arr.splice(0, arr.length - max);
    }
}

function mergeTopSlowest(target, incoming, max) {
    if (!Array.isArray(incoming) || incoming.length === 0) return;
    for (const item of incoming) {
        if (!item || typeof item !== 'object') continue;
        target.push(item);
    }
    if (target.length > max) {
        target.sort((a, b) => (b.durationMs || b.duration || 0) - (a.durationMs || a.duration || 0));
        target.length = max;
    }
}

function pruneOldLogs(logsDir, nowMs = Date.now()) {
    try {
        if (!fs.existsSync(logsDir)) return;
        const entries = fs.readdirSync(logsDir, { withFileTypes: true });
        const files = [];
        for (const e of entries) {
            if (!e.isFile()) continue;
            if (!e.name.endsWith('.jsonl') && !e.name.endsWith('.json')) continue;
            const fullPath = path.join(logsDir, e.name);
            try {
                const st = fs.statSync(fullPath);
                files.push({ path: fullPath, mtimeMs: st.mtimeMs || 0 });
            } catch (_) {}
        }
        files.sort((a, b) => b.mtimeMs - a.mtimeMs);
        files.forEach((f, idx) => {
            if (idx >= MAX_LOG_FILES || (nowMs - f.mtimeMs) > MAX_LOG_AGE_MS) {
                try { fs.unlinkSync(f.path); } catch (_) {}
            }
        });
    } catch (_) {}
}

/**
 * Computes human- and AI-readable summary statistics and bottleneck hints.
 */
function computeReportSummary({
    system = {},
    timeline = [],
    ipcStats = {},
    slowIpcCalls = [],
    loafs = [],
    inputLatencies = [],
    rendererErrors = [],
    lagMarks = [],
    processEvents = [],
    frameTotals = null,
} = {}) {
    const durationSec = timeline.length >= 2
        ? round1((timeline[timeline.length - 1].ts - timeline[0].ts) / 1000)
        : 0;

    const cpuValues = timeline.map((s) => s.totalCpuPct || 0);
    const totalRamValues = timeline.map((s) => s.totalRamMB || 0);
    const gpuRamValues = timeline.map((s) => s.byType?.GPU?.ramMB || 0);
    const mainRamValues = timeline.map((s) => s.byType?.Browser?.ramMB || 0);
    const tabRamValues = timeline.map((s) => s.byType?.Tab?.ramMB || 0);
    const elMaxValues = timeline.map((s) => s.eventLoop?.maxMs || 0);
    const elP95Values = timeline.map((s) => s.eventLoop?.p95Ms || 0);
    const elP50Values = timeline.map((s) => s.eventLoop?.p50Ms || 0);
    const elP99Values = timeline.map((s) => s.eventLoop?.p99Ms || 0);
    const wakeupValues = timeline.map((s) => s.idleWakeupsPerSec || 0);
    const freeRamValues = timeline.map((s) => s.freeRamGB).filter((v) => Number.isFinite(v));

    const fpsValues = timeline
        .map((s) => s.renderer?.fps)
        .filter((v) => Number.isFinite(v) && v > 0);
    const low1FpsValues = timeline
        .map((s) => s.renderer?.low1Fps)
        .filter((v) => Number.isFinite(v) && v > 0);

    const frameBuckets = frameTotals || timeline.reduce((acc, s) => {
        const fb = s.renderer?.frameBuckets;
        if (fb) {
            acc.gt20 += fb.gt20 || 0;
            acc.gt33 += fb.gt33 || 0;
            acc.gt50 += fb.gt50 || 0;
            acc.gt100 += fb.gt100 || 0;
            acc.gt250 += fb.gt250 || 0;
            acc.total += fb.total || 0;
        }
        return acc;
    }, { total: 0, gt20: 0, gt33: 0, gt50: 0, gt100: 0, gt250: 0 });

    const inputDurations = inputLatencies.map((e) => e.durationMs || 0).filter((v) => v > 0);

    // Top IPC channels
    const ipcEntries = Object.entries(ipcStats).map(([channel, st]) => ({
        channel,
        count: st.count || 0,
        totalMs: round2(st.totalMs || 0),
        maxMs: round2(st.maxMs || 0),
        avgMs: st.count ? round2((st.totalMs || 0) / st.count) : 0,
        errors: st.errors || 0,
    }));
    const topIpcByTotalMs = ipcEntries.slice().sort((a, b) => b.totalMs - a.totalMs).slice(0, 15);
    const topIpcByCount = ipcEntries.slice().sort((a, b) => b.count - a.count).slice(0, 15);
    const totalIpcCalls = ipcEntries.reduce((sum, e) => sum + e.count, 0);
    const ipcCallsPerSec = durationSec > 0 ? round1(totalIpcCalls / durationSec) : 0;

    // Top LoAF script culprits
    const culpritMap = new Map();
    for (const l of loafs) {
        const key = `${sanitizeSourcePath(l.file)}::${l.fn || 'anonymous'}`;
        const cur = culpritMap.get(key) || { file: sanitizeSourcePath(l.file), fn: l.fn || 'anonymous', count: 0, totalMs: 0, maxMs: 0 };
        const dur = l.durationMs || l.duration || 0;
        cur.count += 1;
        cur.totalMs += dur;
        if (dur > cur.maxMs) cur.maxMs = dur;
        culpritMap.set(key, cur);
    }
    const topLoafCulprits = [...culpritMap.values()]
        .map((c) => ({ ...c, totalMs: round1(c.totalMs), maxMs: round1(c.maxMs) }))
        .sort((a, b) => b.totalMs - a.totalMs)
        .slice(0, 15);

    const avgCpuPct = round1(average(cpuValues));
    const p95CpuPct = round1(percentile(cpuValues, 95));
    const maxCpuPct = round1(cpuValues.length ? Math.max(...cpuValues) : 0);
    const avgTotalRamMB = round1(average(totalRamValues));
    const peakTotalRamMB = round1(totalRamValues.length ? Math.max(...totalRamValues) : 0);
    const avgGpuRamMB = round1(average(gpuRamValues));
    const peakGpuRamMB = round1(gpuRamValues.length ? Math.max(...gpuRamValues) : 0);
    const avgMainRamMB = round1(average(mainRamValues));
    const peakMainRamMB = round1(mainRamValues.length ? Math.max(...mainRamValues) : 0);
    const avgRendererRamMB = round1(average(tabRamValues));
    const peakRendererRamMB = round1(tabRamValues.length ? Math.max(...tabRamValues) : 0);
    const avgFps = round1(average(fpsValues));
    const low1Fps = round1(low1FpsValues.length ? average(low1FpsValues) : 0);
    const elP50Ms = round2(percentile(elP50Values, 50));
    const elP95Ms = round2(percentile(elP95Values, 95));
    const elP99Ms = round2(percentile(elP99Values, 99));
    const elMaxMs = round2(elMaxValues.length ? Math.max(...elMaxValues) : 0);
    const avgWakeupsPerSec = round1(average(wakeupValues));
    const minFreeRamGB = freeRamValues.length ? round2(Math.min(...freeRamValues)) : null;
    const totalSystemRamGB = system.totalMemGB || null;
    const inputP95Ms = round1(percentile(inputDurations, 95));
    const inputMaxMs = round1(inputDurations.length ? Math.max(...inputDurations) : 0);

    // Automated bottleneck detection hints
    const bottleneckHints = [];
    const gpuFeatureStatus = system.gpuFeatureStatus || {};
    const gpuCombined = `${system.gpu?.glRenderer || ''} ${system.gpu?.driverVendor || ''} ${system.gpu?.description || ''} ${system.hardwareProfile?.gpuRenderer || ''}`;

    if (system.hardwareProfile?.isSoftwareGpu || /swiftshader|llvmpipe|basic render|software/i.test(gpuCombined)) {
        bottleneckHints.push({
            code: 'SOFTWARE_GPU_FALLBACK',
            severity: 'high',
            detail: 'Chromium appears to be using software rendering instead of hardware GPU acceleration.',
        });
    }
    if (
        gpuFeatureStatus.gpu_compositing &&
        /disabled|unavailable|software/i.test(String(gpuFeatureStatus.gpu_compositing))
    ) {
        bottleneckHints.push({
            code: 'GPU_ACCELERATION_DISABLED',
            severity: 'high',
            detail: `gpu_compositing status is "${gpuFeatureStatus.gpu_compositing}".`,
        });
    }
    if (peakGpuRamMB >= 650) {
        bottleneckHints.push({
            code: 'HIGH_GPU_MEMORY',
            severity: 'medium',
            detail: `Peak GPU process RAM reached ${peakGpuRamMB} MB.`,
        });
    }
    if (elMaxMs >= 100 || elP95Ms >= 50) {
        bottleneckHints.push({
            code: 'MAIN_EVENT_LOOP_STALL',
            severity: elMaxMs >= 250 ? 'high' : 'medium',
            detail: `Main process event loop lag p95=${elP95Ms}ms, max=${elMaxMs}ms.`,
        });
    }
    if (frameBuckets.gt50 >= 10 || (low1Fps > 0 && low1Fps < 30)) {
        bottleneckHints.push({
            code: 'UI_FRAME_JANK',
            severity: frameBuckets.gt100 >= 10 || (low1Fps > 0 && low1Fps < 20) ? 'high' : 'medium',
            detail: `1% low FPS=${low1Fps}, frames >50ms=${frameBuckets.gt50}, >100ms=${frameBuckets.gt100}.`,
        });
    }
    if (inputP95Ms >= 100 || inputMaxMs >= 200) {
        bottleneckHints.push({
            code: 'HIGH_INPUT_LATENCY',
            severity: inputMaxMs >= 300 ? 'high' : 'medium',
            detail: `Input latency p95=${inputP95Ms}ms, max=${inputMaxMs}ms.`,
        });
    }
    if (ipcCallsPerSec >= 40 || slowIpcCalls.some((c) => c.durationMs >= 100)) {
        bottleneckHints.push({
            code: 'HIGH_IPC_CHURN',
            severity: 'medium',
            detail: `IPC rate=${ipcCallsPerSec}/s, slow calls (>=16ms)=${slowIpcCalls.length}.`,
        });
    }
    if (minFreeRamGB !== null && totalSystemRamGB !== null && (minFreeRamGB < 0.8 || (minFreeRamGB / totalSystemRamGB) < 0.12)) {
        bottleneckHints.push({
            code: 'LOW_SYSTEM_RAM_PRESSURE',
            severity: 'high',
            detail: `System free RAM dropped to ${minFreeRamGB} GB out of ${totalSystemRamGB} GB.`,
        });
    }
    if (avgWakeupsPerSec >= 150) {
        bottleneckHints.push({
            code: 'EXCESSIVE_IDLE_WAKEUPS',
            severity: 'low',
            detail: `Average process idle wakeups/sec=${avgWakeupsPerSec}.`,
        });
    }

    return {
        durationSec,
        sampleCount: timeline.length,
        lagMarkCount: lagMarks.length,
        rendererErrorCount: rendererErrors.length,
        processEventCount: processEvents.length,
        cpu: { avgPct: avgCpuPct, p95Pct: p95CpuPct, maxPct: maxCpuPct },
        ramMB: {
            avgTotal: avgTotalRamMB,
            peakTotal: peakTotalRamMB,
            avgGpu: avgGpuRamMB,
            peakGpu: peakGpuRamMB,
            avgMain: avgMainRamMB,
            peakMain: peakMainRamMB,
            avgRenderer: avgRendererRamMB,
            peakRenderer: peakRendererRamMB,
        },
        systemFreeRamMinGB: minFreeRamGB,
        fps: { avg: avgFps, low1: low1Fps, frameBuckets },
        eventLoopMs: { p50: elP50Ms, p95: elP95Ms, p99: elP99Ms, max: elMaxMs },
        inputLatencyMs: { p95: inputP95Ms, max: inputMaxMs, sampleCount: inputDurations.length },
        ipc: { totalCalls: totalIpcCalls, callsPerSec: ipcCallsPerSec, slowCallCount: slowIpcCalls.length },
        idleWakeupsPerSecAvg: avgWakeupsPerSec,
        topIpcByTotalMs,
        topIpcByCount,
        topLoafCulprits,
        bottleneckHints,
    };
}

function createNoopProfiler() {
    return {
        enabled: false,
        markMilestone: () => {},
        installIpcProfiler: () => {},
        start: async () => {},
        attachWindowObservers: () => {},
        ingestRendererBatch: () => {},
        markLag: () => ({ ok: false, enabled: false }),
        getStatus: () => ({ enabled: false }),
        exportReport: async () => ({ ok: false, enabled: false }),
        getLogsDir: () => null,
        stopAndFinalize: () => {},
    };
}

function createPerfDebugProfiler({
    app,
    screen,
    powerMonitor,
    shell,
    performanceEngine,
    rustBridge,
    getSettingsSnapshot,
    enabledOverride,
} = {}) {
    const enabled = enabledOverride !== undefined ? Boolean(enabledOverride) : isPerfDebugEnabled();
    if (!enabled) {
        return createNoopProfiler();
    }

    const processStartMs = performance.now();
    const sessionStartedAt = Date.now();
    const startupMilestones = {};
    const timeline = [];
    const ipcStats = Object.create(null);
    const slowIpcCalls = [];
    const loafs = [];
    const inputLatencies = [];
    const slowFrames = [];
    const rendererErrors = [];
    const processEvents = [];
    const lagMarks = [];
    const frameTotals = { total: 0, gt20: 0, gt33: 0, gt50: 0, gt100: 0, gt250: 0 };

    let systemSnapshot = {};
    let latestAppConfig = {};
    let latestRendererStats = null;
    let logsDir = null;
    let jsonlPath = null;
    let pendingJsonlLines = [];
    let sampleTimer = null;
    let flushTimer = null;
    let elDelay = null;
    let isStarted = false;
    let isFinalized = false;
    let ipcInstalled = false;

    function markMilestone(name) {
        if (!name || startupMilestones[name] !== undefined) return;
        startupMilestones[name] = round1(performance.now() - processStartMs);
    }

    function recordIpcCall(channel, durationMs, hadError = false) {
        if (!channel || channel.startsWith('perf-debug-')) return;
        let entry = ipcStats[channel];
        if (!entry) {
            entry = { count: 0, totalMs: 0, maxMs: 0, errors: 0 };
            ipcStats[channel] = entry;
        }
        entry.count += 1;
        entry.totalMs += durationMs;
        if (durationMs > entry.maxMs) entry.maxMs = durationMs;
        if (hadError) entry.errors += 1;

        if (durationMs >= SLOW_IPC_THRESHOLD_MS) {
            pushCapped(slowIpcCalls, {
                ts: Date.now(),
                channel,
                durationMs: round2(durationMs),
                error: Boolean(hadError),
            }, MAX_SLOW_IPC_CALLS);
        }
    }

    function installIpcProfiler(ipcMain) {
        if (!ipcMain || ipcInstalled) return;
        ipcInstalled = true;

        const origHandle = ipcMain.handle.bind(ipcMain);
        ipcMain.handle = (channel, listener) => {
            if (typeof channel === 'string' && channel.startsWith('perf-debug-')) {
                return origHandle(channel, listener);
            }
            return origHandle(channel, async (...args) => {
                const start = performance.now();
                try {
                    const result = await listener(...args);
                    recordIpcCall(channel, performance.now() - start, false);
                    return result;
                } catch (err) {
                    recordIpcCall(channel, performance.now() - start, true);
                    throw err;
                }
            });
        };

        const origOn = ipcMain.on.bind(ipcMain);
        ipcMain.on = (channel, listener) => {
            if (typeof channel === 'string' && channel.startsWith('perf-debug-')) {
                return origOn(channel, listener);
            }
            return origOn(channel, (...args) => {
                const start = performance.now();
                try {
                    const res = listener(...args);
                    recordIpcCall(channel, performance.now() - start, false);
                    return res;
                } catch (err) {
                    recordIpcCall(channel, performance.now() - start, true);
                    throw err;
                }
            });
        };
    }

    function queueJsonl(record) {
        if (!jsonlPath) return;
        try {
            pendingJsonlLines.push(JSON.stringify(record));
        } catch (_) {}
    }

    function flushJsonlSync() {
        if (!jsonlPath || pendingJsonlLines.length === 0) return;
        const payload = `${pendingJsonlLines.join('\n')}\n`;
        pendingJsonlLines = [];
        try {
            fs.appendFileSync(jsonlPath, payload, 'utf8');
        } catch (_) {}
    }

    function flushJsonlAsync() {
        if (!jsonlPath || pendingJsonlLines.length === 0) return;
        const payload = `${pendingJsonlLines.join('\n')}\n`;
        pendingJsonlLines = [];
        fsp.appendFile(jsonlPath, payload, 'utf8').catch(() => {});
    }

    function collectSample() {
        let metrics = [];
        try {
            metrics = typeof app?.getAppMetrics === 'function' ? app.getAppMetrics() : [];
        } catch (_) {}

        let totalCpuPct = 0;
        let totalRamKB = 0;
        let idleWakeupsPerSec = 0;
        const byType = {};

        for (const m of metrics) {
            const type = m.type || 'Other';
            const cpu = Number(m.cpu?.percentCPUUsage || 0);
            const wsKB = Number(m.memory?.workingSetSize || 0);
            const wakeups = Number(m.cpu?.idleWakeupsPerSecond || 0);
            totalCpuPct += cpu;
            totalRamKB += wsKB;
            idleWakeupsPerSec += wakeups;

            if (!byType[type]) {
                byType[type] = { count: 0, cpuPct: 0, ramMB: 0 };
            }
            byType[type].count += 1;
            byType[type].cpuPct = round1(byType[type].cpuPct + cpu);
            byType[type].ramMB = round1(byType[type].ramMB + wsKB / 1024);
        }

        const mem = process.memoryUsage();
        let eventLoop = { p50Ms: 0, p95Ms: 0, p99Ms: 0, maxMs: 0 };
        if (elDelay) {
            eventLoop = {
                p50Ms: round2(elDelay.percentile(50) / 1e6),
                p95Ms: round2(elDelay.percentile(95) / 1e6),
                p99Ms: round2(elDelay.percentile(99) / 1e6),
                maxMs: round2(elDelay.max / 1e6),
            };
            elDelay.reset();
        }

        const sample = {
            ts: Date.now(),
            totalCpuPct: round1(totalCpuPct),
            totalRamMB: round1(totalRamKB / 1024),
            processCount: metrics.length,
            idleWakeupsPerSec: round1(idleWakeupsPerSec),
            freeRamGB: round2(os.freemem() / (1024 * 1024 * 1024)),
            mainMem: {
                rssMB: round1(mem.rss / (1024 * 1024)),
                heapUsedMB: round1(mem.heapUsed / (1024 * 1024)),
            },
            eventLoop,
            byType,
            renderer: latestRendererStats ? {
                fps: latestRendererStats.fps,
                low1Fps: latestRendererStats.low1Fps,
                frameBuckets: latestRendererStats.frameBuckets,
                domNodes: latestRendererStats.domNodes,
                activeAnimations: latestRendererStats.activeAnimations,
                runningAnimations: latestRendererStats.runningAnimations,
                webviewCount: latestRendererStats.webviewCount,
                jsHeapMB: latestRendererStats.jsHeapMB,
                storeUpdatesPerSec: latestRendererStats.storeUpdatesPerSec,
            } : null,
        };

        pushCapped(timeline, sample, MAX_TIMELINE_SAMPLES);
        queueJsonl({ kind: 'sample', ...sample });
        latestRendererStats = null;
        return sample;
    }

    async function collectSystemSnapshot() {
        const cpus = os.cpus() || [];
        let gpuInfo = null;
        let gpuFeatureStatus = null;
        try {
            if (typeof app?.getGPUInfo === 'function') {
                gpuInfo = await app.getGPUInfo('complete');
            }
        } catch (_) {
            try {
                if (typeof app?.getGPUInfo === 'function') {
                    gpuInfo = await app.getGPUInfo('basic');
                }
            } catch (_) {}
        }
        try {
            if (typeof app?.getGPUFeatureStatus === 'function') {
                gpuFeatureStatus = app.getGPUFeatureStatus();
            }
        } catch (_) {}

        let isOnBattery = false;
        try {
            if (typeof powerMonitor?.isOnBatteryPower === 'function') {
                isOnBattery = Boolean(powerMonitor.isOnBatteryPower());
            }
        } catch (_) {}

        let displays = [];
        try {
            if (typeof screen?.getAllDisplays === 'function') {
                displays = screen.getAllDisplays().map((d) => ({
                    width: d.bounds?.width,
                    height: d.bounds?.height,
                    scaleFactor: d.scaleFactor,
                    refreshRate: d.displayFrequency || null,
                }));
            }
        } catch (_) {}

        const hardwareProfile = performanceEngine?.detectHardwareProfile
            ? performanceEngine.detectHardwareProfile(gpuInfo, isOnBattery)
            : null;

        const firstGpu = Array.isArray(gpuInfo?.gpuDevice) ? gpuInfo.gpuDevice[0] : null;
        const aux = gpuInfo?.auxAttributes || {};

        let rustInfo = null;
        try {
            if (rustBridge?.isAvailable?.()) {
                rustInfo = { available: true, version: rustBridge.getVersion?.() || 'ok' };
            } else {
                rustInfo = { available: false };
            }
        } catch (_) {
            rustInfo = { available: false };
        }

        const settingsSnap = typeof getSettingsSnapshot === 'function' ? getSettingsSnapshot() : null;

        systemSnapshot = {
            appVersion: typeof app?.getVersion === 'function' ? app.getVersion() : 'unknown',
            electron: process.versions.electron,
            chrome: process.versions.chrome,
            node: process.versions.node,
            v8: process.versions.v8,
            platform: process.platform,
            arch: process.arch,
            osRelease: os.release(),
            cpuModel: cpus[0]?.model || 'unknown',
            cpuCores: cpus.length,
            cpuSpeedMhz: cpus[0]?.speed || 0,
            totalMemGB: round2(os.totalmem() / (1024 * 1024 * 1024)),
            freeMemGBAtStart: round2(os.freemem() / (1024 * 1024 * 1024)),
            isOnBattery,
            displays,
            gpu: {
                driverVendor: firstGpu?.driverVendor || null,
                driverVersion: firstGpu?.driverVersion || null,
                description: firstGpu?.description || null,
                vendorId: firstGpu?.vendorId || null,
                deviceId: firstGpu?.deviceId || null,
                glVendor: aux.glVendor || null,
                glRenderer: aux.glRenderer || null,
                angleImplementation: aux.glImplementationParts || null,
            },
            gpuFeatureStatus,
            hardwareProfile,
            rust: rustInfo,
            initialSettings: settingsSnap || undefined,
        };

        queueJsonl({ kind: 'system', ts: Date.now(), system: systemSnapshot });
    }

    async function start({ userDataDir } = {}) {
        if (isStarted) return;
        isStarted = true;

        if (userDataDir) {
            logsDir = path.join(userDataDir, 'perf-logs');
            try {
                fs.mkdirSync(logsDir, { recursive: true });
                pruneOldLogs(logsDir);
                const stamp = new Date(sessionStartedAt).toISOString().replace(/[:.]/g, '-');
                jsonlPath = path.join(logsDir, `session-${stamp}.jsonl`);
            } catch (_) {}
        }

        try {
            elDelay = monitorEventLoopDelay({ resolution: 20 });
            elDelay.enable();
        } catch (_) {}

        await collectSystemSnapshot();
        collectSample();

        sampleTimer = setInterval(collectSample, 2000);
        if (typeof sampleTimer.unref === 'function') sampleTimer.unref();

        flushTimer = setInterval(flushJsonlAsync, 10000);
        if (typeof flushTimer.unref === 'function') flushTimer.unref();

        console.log(`[PerfDebug] Diagnostic profiler active. Logs dir: ${logsDir || '(memory-only)'}`);
    }

    function attachWindowObservers(win) {
        if (!win || win.isDestroyed?.()) return;
        const recordEvent = (type, extra = {}) => {
            const ev = { ts: Date.now(), type, ...extra };
            pushCapped(processEvents, ev, MAX_PROCESS_EVENTS);
            queueJsonl({ kind: 'event', ...ev });
        };

        win.on('unresponsive', () => recordEvent('window-unresponsive'));
        win.on('responsive', () => recordEvent('window-responsive'));
        win.on('minimize', () => recordEvent('window-minimize'));
        win.on('restore', () => recordEvent('window-restore'));
        win.on('focus', () => recordEvent('window-focus'));
        win.on('blur', () => recordEvent('window-blur'));

        if (win.webContents && !win.webContents.isDestroyed?.()) {
            win.webContents.on('render-process-gone', (_e, details) => {
                recordEvent('render-process-gone', {
                    reason: details?.reason || 'unknown',
                    exitCode: details?.exitCode ?? null,
                });
            });
        }
    }

    function ingestRendererBatch(batch) {
        if (!batch || typeof batch !== 'object') return;

        if (batch.frameBuckets) {
            frameTotals.total += batch.frameBuckets.total || 0;
            frameTotals.gt20 += batch.frameBuckets.gt20 || 0;
            frameTotals.gt33 += batch.frameBuckets.gt33 || 0;
            frameTotals.gt50 += batch.frameBuckets.gt50 || 0;
            frameTotals.gt100 += batch.frameBuckets.gt100 || 0;
            frameTotals.gt250 += batch.frameBuckets.gt250 || 0;
        }

        latestRendererStats = {
            fps: round1(batch.fps || 0),
            low1Fps: round1(batch.low1Fps || 0),
            frameBuckets: batch.frameBuckets || null,
            domNodes: batch.domNodes || 0,
            activeAnimations: batch.activeAnimations || 0,
            runningAnimations: batch.runningAnimations || 0,
            webviewCount: batch.webviewCount || 0,
            jsHeapMB: round1(batch.jsHeapMB || 0),
            storeUpdatesPerSec: round1(batch.storeUpdatesPerSec || 0),
        };

        if (Array.isArray(batch.loafs)) {
            const cleaned = batch.loafs.map((l) => ({
                ts: l.ts || Date.now(),
                durationMs: round1(l.durationMs || 0),
                blockingMs: round1(l.blockingMs || 0),
                renderMs: round1(l.renderMs || 0),
                scriptMs: round1(l.scriptMs || 0),
                scriptCount: Number(l.scriptCount) || 0,
                file: sanitizeSourcePath(l.file),
                fn: String(l.fn || 'anonymous').slice(0, 60),
                invoker: String(l.invoker || '').slice(0, 60),
                type: l.type || 'loaf',
            }));
            mergeTopSlowest(loafs, cleaned, MAX_LOAFS);
        }

        if (Array.isArray(batch.inputLatencies)) {
            const cleaned = batch.inputLatencies.map((e) => ({
                ts: e.ts || Date.now(),
                name: String(e.name || 'event').slice(0, 32),
                durationMs: round1(e.durationMs || 0),
                processingDelayMs: round1(e.processingDelayMs || 0),
                targetTag: String(e.targetTag || '').slice(0, 24),
            }));
            mergeTopSlowest(inputLatencies, cleaned, MAX_INPUT_LATENCIES);
        }

        if (Array.isArray(batch.slowFrames)) {
            const cleaned = batch.slowFrames.map((f) => ({
                ts: f.ts || Date.now(),
                durationMs: round1(f.durationMs || 0),
            }));
            mergeTopSlowest(slowFrames, cleaned, MAX_SLOW_FRAMES);
        }

        if (Array.isArray(batch.errors)) {
            for (const err of batch.errors) {
                pushCapped(rendererErrors, {
                    ts: err.ts || Date.now(),
                    kind: String(err.kind || 'error').slice(0, 24),
                    message: sanitizeMessage(err.message),
                    file: sanitizeSourcePath(err.file),
                    line: Number(err.line) || 0,
                }, MAX_RENDERER_ERRORS);
            }
        }

        if (batch.appConfig && typeof batch.appConfig === 'object') {
            latestAppConfig = { ...batch.appConfig };
        }
    }

    function markLag(note = '', rendererSnapshot = null) {
        const now = Date.now();
        const recentSamples = timeline.slice(-6);
        const recentSlowIpc = slowIpcCalls.filter((c) => now - c.ts <= 10000).slice(-25);
        const recentLoafs = loafs.filter((l) => now - l.ts <= 10000).slice(-20);
        const mark = {
            ts: now,
            note: sanitizeMessage(note, 160),
            rendererSnapshot: rendererSnapshot || null,
            recentSamples,
            recentSlowIpc,
            recentLoafs,
        };
        pushCapped(lagMarks, mark, MAX_LAG_MARKS);
        queueJsonl({ kind: 'lag_mark', ...mark });
        flushJsonlSync();
        return { ok: true, lagMarkCount: lagMarks.length, ts: now };
    }

    function buildReport() {
        const summary = computeReportSummary({
            system: systemSnapshot,
            timeline,
            ipcStats,
            slowIpcCalls,
            loafs,
            inputLatencies,
            rendererErrors,
            lagMarks,
            processEvents,
            frameTotals,
        });

        return {
            schemaVersion: 1,
            generatedAt: new Date().toISOString(),
            sessionStartedAt: new Date(sessionStartedAt).toISOString(),
            summary,
            startupMilestones,
            system: systemSnapshot,
            appConfig: latestAppConfig,
            lagMarks,
            topIpcByTotalMs: summary.topIpcByTotalMs,
            topIpcByCount: summary.topIpcByCount,
            slowIpcCalls: slowIpcCalls.slice().sort((a, b) => b.durationMs - a.durationMs),
            topLoafCulprits: summary.topLoafCulprits,
            loafs: loafs.slice().sort((a, b) => b.durationMs - a.durationMs),
            slowFrames: slowFrames.slice().sort((a, b) => b.durationMs - a.durationMs),
            inputLatencies: inputLatencies.slice().sort((a, b) => b.durationMs - a.durationMs),
            processEvents,
            rendererErrors,
            timeline,
        };
    }

    async function exportReport({ toDesktop = true, revealInExplorer = true } = {}) {
        flushJsonlSync();
        const report = buildReport();
        const stamp = new Date().toISOString().replace(/[:.]/g, '-');
        const filename = `QBrowse-PerfReport-${stamp}.json`;
        const json = JSON.stringify(report, null, 2);

        let logFilePath = null;
        if (logsDir) {
            try {
                fs.mkdirSync(logsDir, { recursive: true });
                logFilePath = path.join(logsDir, filename);
                await fsp.writeFile(logFilePath, json, 'utf8');
            } catch (_) {}
        }

        let exportedPath = logFilePath;
        if (toDesktop && typeof app?.getPath === 'function') {
            try {
                const desktopDir = app.getPath('desktop');
                if (desktopDir) {
                    const desktopPath = path.join(desktopDir, filename);
                    await fsp.writeFile(desktopPath, json, 'utf8');
                    exportedPath = desktopPath;
                }
            } catch (_) {}
        }

        if (revealInExplorer && exportedPath && typeof shell?.showItemInFolder === 'function') {
            try { shell.showItemInFolder(exportedPath); } catch (_) {}
        }

        return {
            ok: Boolean(exportedPath),
            filename,
            path: exportedPath,
            logsPath: logFilePath,
            summary: report.summary,
        };
    }

    function getStatus() {
        const last = timeline[timeline.length - 1] || null;
        return {
            enabled: true,
            sessionStartedAt,
            sampleCount: timeline.length,
            lagMarkCount: lagMarks.length,
            latestCpuPct: last?.totalCpuPct || 0,
            latestRamMB: last?.totalRamMB || 0,
            latestGpuRamMB: last?.byType?.GPU?.ramMB || 0,
            latestEventLoopMaxMs: last?.eventLoop?.maxMs || 0,
            logsDir,
        };
    }

    function stopAndFinalize() {
        if (isFinalized) return;
        isFinalized = true;
        if (sampleTimer) { clearInterval(sampleTimer); sampleTimer = null; }
        if (flushTimer) { clearInterval(flushTimer); flushTimer = null; }
        if (elDelay) {
            try { elDelay.disable(); } catch (_) {}
            elDelay = null;
        }
        try {
            collectSample();
            flushJsonlSync();
            if (logsDir) {
                const report = buildReport();
                const stamp = new Date().toISOString().replace(/[:.]/g, '-');
                const outPath = path.join(logsDir, `QBrowse-PerfReport-auto-${stamp}.json`);
                fs.writeFileSync(outPath, JSON.stringify(report, null, 2), 'utf8');
            }
        } catch (_) {}
    }

    return {
        enabled: true,
        markMilestone,
        installIpcProfiler,
        start,
        attachWindowObservers,
        ingestRendererBatch,
        markLag,
        getStatus,
        exportReport,
        getLogsDir: () => logsDir,
        stopAndFinalize,
    };
}

module.exports = {
    isPerfDebugEnabled,
    sanitizeSourcePath,
    computeReportSummary,
    createPerfDebugProfiler,
};
