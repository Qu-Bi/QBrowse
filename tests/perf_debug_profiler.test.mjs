import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
    isPerfDebugEnabled,
    sanitizeSourcePath,
    computeReportSummary,
    createPerfDebugProfiler,
} = require('../electron/main/perfDebugProfiler.cjs');

const tests = [];
function test(name, fn) {
    tests.push({ name, fn });
}

test('isPerfDebugEnabled respects env, argv, and flag file', async () => {
    const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'qbrowse-perf-flag-'));
    try {
        assert.equal(isPerfDebugEnabled({ env: {}, argv: [], resourcesPath: tmp }), false);
        assert.equal(isPerfDebugEnabled({ env: { QBROWSE_PERF_DEBUG: '1' }, argv: [], resourcesPath: tmp }), true);
        assert.equal(isPerfDebugEnabled({ env: {}, argv: ['node', 'main.cjs', '--perf-debug'], resourcesPath: tmp }), true);
        await fs.writeFile(path.join(tmp, 'perf-debug-mode.json'), '{"enabled":true}', 'utf8');
        assert.equal(isPerfDebugEnabled({ env: {}, argv: [], resourcesPath: tmp }), true);
    } finally {
        await fs.rm(tmp, { recursive: true, force: true });
    }
});

test('sanitizeSourcePath strips origins, user paths, and query strings', () => {
    assert.equal(sanitizeSourcePath('file:///C:/Users/alice/QBrowse/dist/assets/index-DdvzJwSe.js?v=1#top'), 'index-DdvzJwSe.js');
    assert.equal(sanitizeSourcePath('https://secret.example.com/private/path/app.js?token=123'), 'app.js');
    assert.equal(sanitizeSourcePath('C:\\Users\\bob\\app\\electron\\main.cjs'), 'main.cjs');
    assert.equal(sanitizeSourcePath(''), 'unknown');
});

test('disabled profiler is a clean no-op', () => {
    const p = createPerfDebugProfiler({ enabledOverride: false });
    assert.equal(p.enabled, false);
    assert.equal(p.getStatus().enabled, false);
    assert.equal(p.markLag('x').enabled, false);
});

test('installIpcProfiler records timings, flags slow calls, and ignores perf-debug-* channels', async () => {
    const handlers = new Map();
    const fakeIpc = {
        handle(ch, fn) { handlers.set(ch, fn); },
        on(ch, fn) { handlers.set(`on:${ch}`, fn); },
    };

    const profiler = createPerfDebugProfiler({ enabledOverride: true });
    profiler.installIpcProfiler(fakeIpc);

    fakeIpc.handle('test-slow', async (_e, secret) => {
        await new Promise((r) => setTimeout(r, 28));
        return `ok:${secret}`;
    });
    fakeIpc.handle('perf-debug-self', async () => 'self');

    const res = await handlers.get('test-slow')({}, 'super-secret-password');
    assert.equal(res, 'ok:super-secret-password');
    await handlers.get('perf-debug-self')({});

    const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'qbrowse-perf-ipc-'));
    try {
        const fakeApp = { getPath: () => tmp, getVersion: () => '1.6.7', getAppMetrics: () => [] };
        const p2 = createPerfDebugProfiler({ app: fakeApp, enabledOverride: true });
        const h2 = new Map();
        p2.installIpcProfiler({ handle: (c, f) => h2.set(c, f), on: () => {} });
        h2.set('wrap', null);
        const ipc2 = { handle: (c, f) => h2.set(c, f), on: () => {} };
        p2.installIpcProfiler(ipc2);
        // Use a fresh profiler directly
        const h3 = new Map();
        const p3 = createPerfDebugProfiler({ app: fakeApp, enabledOverride: true });
        const ipc3 = { handle: (c, f) => h3.set(c, f), on: () => {} };
        p3.installIpcProfiler(ipc3);
        ipc3.handle('slow-channel', async () => {
            await new Promise((r) => setTimeout(r, 25));
            return 42;
        });
        ipc3.handle('perf-debug-ignore', async () => 1);
        assert.equal(await h3.get('slow-channel')({}, 'secret-arg-xyz'), 42);
        assert.equal(await h3.get('perf-debug-ignore')({}), 1);

        await p3.start({ userDataDir: tmp });
        const exp = await p3.exportReport({ toDesktop: false, revealInExplorer: false });
        assert.equal(exp.ok, true);
        const raw = await fs.readFile(exp.path, 'utf8');
        assert.equal(raw.includes('secret-arg-xyz'), false);
        const parsed = JSON.parse(raw);
        assert.equal(parsed.topIpcByCount.some((c) => c.channel === 'slow-channel'), true);
        assert.equal(parsed.topIpcByCount.some((c) => c.channel === 'perf-debug-ignore'), false);
        assert.equal(parsed.slowIpcCalls.length >= 1, true);
        p3.stopAndFinalize();
    } finally {
        await fs.rm(tmp, { recursive: true, force: true });
    }
});

test('computeReportSummary flags weak-PC bottlenecks accurately', () => {
    const summary = computeReportSummary({
        system: {
            totalMemGB: 4,
            gpu: { glRenderer: 'Google SwiftShader' },
            gpuFeatureStatus: { gpu_compositing: 'disabled_software' },
            hardwareProfile: { isSoftwareGpu: true },
        },
        timeline: [
            {
                ts: 1000,
                totalCpuPct: 80,
                totalRamMB: 1800,
                freeRamGB: 0.4,
                idleWakeupsPerSec: 220,
                eventLoop: { p50Ms: 12, p95Ms: 85, p99Ms: 180, maxMs: 310 },
                byType: { GPU: { ramMB: 720, cpuPct: 30, count: 1 } },
                renderer: { fps: 22, low1Fps: 14, frameBuckets: { total: 40, gt20: 30, gt33: 20, gt50: 15, gt100: 11, gt250: 2 } },
            },
            {
                ts: 11000,
                totalCpuPct: 90,
                totalRamMB: 2100,
                freeRamGB: 0.35,
                idleWakeupsPerSec: 180,
                eventLoop: { p50Ms: 15, p95Ms: 95, p99Ms: 190, maxMs: 120 },
                byType: { GPU: { ramMB: 680, cpuPct: 35, count: 1 } },
                renderer: { fps: 25, low1Fps: 16, frameBuckets: { total: 40, gt20: 25, gt33: 18, gt50: 10, gt100: 4, gt250: 0 } },
            },
        ],
        ipcStats: { 'rust-search-history-async': { count: 600, totalMs: 2500, maxMs: 140, errors: 0 } },
        slowIpcCalls: [{ ts: 2000, channel: 'rust-search-history-async', durationMs: 140, error: false }],
        loafs: [{ ts: 2000, file: 'file:///C:/Users/me/index.js', fn: 'render', durationMs: 120 }],
        inputLatencies: [{ ts: 2000, name: 'click', durationMs: 320 }],
        rendererErrors: [],
        lagMarks: [{ ts: 5000 }],
        processEvents: [],
    });

    const codes = new Set(summary.bottleneckHints.map((h) => h.code));
    assert.equal(codes.has('SOFTWARE_GPU_FALLBACK'), true);
    assert.equal(codes.has('GPU_ACCELERATION_DISABLED'), true);
    assert.equal(codes.has('HIGH_GPU_MEMORY'), true);
    assert.equal(codes.has('MAIN_EVENT_LOOP_STALL'), true);
    assert.equal(codes.has('UI_FRAME_JANK'), true);
    assert.equal(codes.has('HIGH_INPUT_LATENCY'), true);
    assert.equal(codes.has('HIGH_IPC_CHURN'), true);
    assert.equal(codes.has('LOW_SYSTEM_RAM_PRESSURE'), true);
    assert.equal(codes.has('EXCESSIVE_IDLE_WAKEUPS'), true);
    assert.equal(summary.topLoafCulprits[0].file, 'index.js');
});

test('exportReport writes valid JSON report and prunes old log files', async () => {
    const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'qbrowse-perf-prune-'));
    const logsDir = path.join(tmp, 'perf-logs');
    await fs.mkdir(logsDir, { recursive: true });
    const oldTime = new Date(Date.now() - 10 * 24 * 3600 * 1000);
    for (let i = 0; i < 12; i++) {
        const f = path.join(logsDir, `session-old-${i}.jsonl`);
        await fs.writeFile(f, '{"kind":"sample"}\n', 'utf8');
        await fs.utimes(f, oldTime, oldTime);
    }

    const fakeApp = {
        getPath: (name) => (name === 'desktop' ? path.join(tmp, 'desktop') : tmp),
        getVersion: () => '1.6.7',
        getAppMetrics: () => [{ type: 'Browser', cpu: { percentCPUUsage: 5 }, memory: { workingSetSize: 102400 } }],
    };
    await fs.mkdir(path.join(tmp, 'desktop'), { recursive: true });

    try {
        const p = createPerfDebugProfiler({ app: fakeApp, enabledOverride: true });
        await p.start({ userDataDir: tmp });
        p.ingestRendererBatch({
            fps: 55,
            low1Fps: 30,
            activeAnimations: 24,
            runningAnimations: 3,
            loafs: [
                {
                    ts: Date.now(),
                    type: 'loaf',
                    durationMs: 140,
                    blockingMs: 0,
                    renderMs: 128.5,
                    scriptMs: 0,
                    scriptCount: 0,
                    file: 'compositor-or-render',
                    fn: 'render/paint/gpu',
                },
            ],
        });
        const afterPrune = (await fs.readdir(logsDir)).filter((n) => n.endsWith('.jsonl'));
        assert.equal(afterPrune.length <= 1, true);

        const exp = await p.exportReport({ toDesktop: true, revealInExplorer: false });
        assert.equal(exp.ok, true);
        assert.equal(fsSync.existsSync(exp.path), true);
        const exported = JSON.parse(await fs.readFile(exp.path, 'utf8'));
        assert.equal(exported.loafs[0].renderMs, 128.5);
        assert.equal(exported.loafs[0].scriptMs, 0);
        assert.equal(exported.loafs[0].scriptCount, 0);
        assert.equal(exported.loafs[0].file, 'compositor-or-render');
        p.stopAndFinalize();
    } finally {
        await fs.rm(tmp, { recursive: true, force: true });
    }
});

console.log('Running perf debug profiler unit tests...');
for (const { name, fn } of tests) {
    await fn();
    console.log(`  PASS: ${name}`);
}
console.log(`${tests.length} perf debug profiler tests passed.`);
