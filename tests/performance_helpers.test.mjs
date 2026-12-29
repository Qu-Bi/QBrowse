import assert from 'node:assert/strict';
import {
  parseLinuxPssKb,
  getAdaptiveRendererProcessLimit,
  shouldEnableBfcacheForHost,
  shouldSuspendTabInSpace,
  getAdaptiveLiveWebviewLimit,
  isWebviewBackedUrl,
  selectTabsToSuspendForLiveLimit,
  evaluateMemoryPressure,
  shouldDisableBackgroundEcoQos,
  isLowRamIgpuHost,
  getAdaptiveRasterThreads,
  getAdaptiveGpuMemLimitMB
} from '../src/utils/performanceHelpers.js';

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`  PASS: ${name}`);
}

console.log('Running performance helpers unit tests...');

test('parseLinuxPssKb extracts Pss KiB from smaps_rollup and ignores invalid input', () => {
  const sample = [
    '55a123000000-7ffde0000000 ---p 00000000 00:00 0  [rollup]',
    'Rss:              283400 kB',
    'Pss:              142816 kB',
    'Pss_Anon:          98400 kB',
    'Shared_Clean:     112000 kB',
    'Private_Dirty:     98400 kB'
  ].join('\n');

  assert.equal(parseLinuxPssKb(sample), 142816);
  assert.equal(parseLinuxPssKb('Pss:   51200 kb\n'), 51200);
  assert.equal(parseLinuxPssKb('Rss: 120000 kB\n'), null);
  assert.equal(parseLinuxPssKb('Pss: 0 kB\n'), null);
  assert.equal(parseLinuxPssKb(''), null);
  assert.equal(parseLinuxPssKb(null), null);
});

test('getAdaptiveRendererProcessLimit places 6.7 GiB Vega 8 laptop in 4-process bucket', () => {
  assert.equal(getAdaptiveRendererProcessLimit(4.0), 4);
  assert.equal(getAdaptiveRendererProcessLimit(6.7), 4);
  assert.equal(getAdaptiveRendererProcessLimit(7.8), 4);
  assert.equal(getAdaptiveRendererProcessLimit(8.0), 4);
  assert.equal(getAdaptiveRendererProcessLimit(8.5), 4);
  assert.equal(getAdaptiveRendererProcessLimit(11.9), 8);
  assert.equal(getAdaptiveRendererProcessLimit(14.5), 8);
  assert.equal(getAdaptiveRendererProcessLimit(15.6), 12);
  assert.equal(getAdaptiveRendererProcessLimit(32.0), 12);
  assert.equal(getAdaptiveRendererProcessLimit(NaN), 8);
});

test('shouldEnableBfcacheForHost disables on <= 8.5 GiB or eco mode unless overridden', () => {
  assert.equal(shouldEnableBfcacheForHost({ totalMemGB: 6.7, perfMode: 'balanced' }), false);
  assert.equal(shouldEnableBfcacheForHost({ totalMemGB: 8.0, perfMode: 'auto' }), false);
  assert.equal(shouldEnableBfcacheForHost({ totalMemGB: 16.0, perfMode: 'eco' }), false);
  assert.equal(shouldEnableBfcacheForHost({ totalMemGB: 16.0, perfMode: 'balanced' }), true);
  assert.equal(shouldEnableBfcacheForHost({ totalMemGB: 16.0, perfMode: 'ultra' }), true);
  assert.equal(shouldEnableBfcacheForHost({ totalMemGB: 6.7, perfMode: 'eco', userFlag: 'enabled' }), true);
  assert.equal(shouldEnableBfcacheForHost({ totalMemGB: 32.0, perfMode: 'ultra', userFlag: 'disabled' }), false);
});

test('shouldSuspendTabInSpace sleeps active tab inside an inactive Space while protecting active Space', () => {
  const now = 2_000_000;
  const timeout = 15 * 60 * 1000;
  const staleTab = {
    id: 'gmail-1',
    url: 'https://mail.google.com/mail/u/0/#inbox',
    active: true,
    suspended: false,
    lastActiveAt: now - timeout - 1000
  };

  // Same Space -> immune because it is the visible active tab
  assert.equal(
    shouldSuspendTabInSpace({ tab: staleTab, spaceId: 'personal', activeSpace: 'personal', now, suspendTimeoutMs: timeout }),
    false
  );

  // Different Space -> MUST sleep once idle timeout passes
  assert.equal(
    shouldSuspendTabInSpace({ tab: staleTab, spaceId: 'personal', activeSpace: 'work', now, suspendTimeoutMs: timeout }),
    true
  );

  // Freshly left inactive-space tab -> stays awake until timeout
  assert.equal(
    shouldSuspendTabInSpace({
      tab: { ...staleTab, lastActiveAt: now - 60_000 },
      spaceId: 'personal',
      activeSpace: 'work',
      now,
      suspendTimeoutMs: timeout
    }),
    false
  );

  // Split pane visible in active Space -> protected
  assert.equal(
    shouldSuspendTabInSpace({
      tab: { ...staleTab, active: false },
      spaceId: 'work',
      activeSpace: 'work',
      splitTabIds: new Set(['gmail-1']),
      now,
      suspendTimeoutMs: timeout
    }),
    false
  );

  // Audible / audio-grace / pinned / downloading / internal pages remain protected
  assert.equal(
    shouldSuspendTabInSpace({ tab: { ...staleTab, isAudible: true }, spaceId: 'personal', activeSpace: 'work', now, suspendTimeoutMs: timeout }),
    false
  );
  assert.equal(
    shouldSuspendTabInSpace({ tab: { ...staleTab, lastAudibleAt: now - 60_000 }, spaceId: 'personal', activeSpace: 'work', now, suspendTimeoutMs: timeout }),
    false
  );
  assert.equal(
    shouldSuspendTabInSpace({ tab: { ...staleTab, isPinned: true }, spaceId: 'personal', activeSpace: 'work', now, suspendTimeoutMs: timeout }),
    false
  );
  assert.equal(
    shouldSuspendTabInSpace({ tab: { ...staleTab, isPinned: true }, spaceId: 'personal', activeSpace: 'work', now, suspendTimeoutMs: 0, audioGraceMs: 0, allowPinnedSuspend: true }),
    true
  );
  assert.equal(
    shouldSuspendTabInSpace({ tab: { ...staleTab, isDownloading: true }, spaceId: 'personal', activeSpace: 'work', now, suspendTimeoutMs: timeout }),
    false
  );
  assert.equal(
    shouldSuspendTabInSpace({ tab: { ...staleTab, url: 'qbrowse://newtab' }, spaceId: 'personal', activeSpace: 'work', now, suspendTimeoutMs: timeout }),
    false
  );
  assert.equal(
    shouldSuspendTabInSpace({ tab: { ...staleTab, suspended: true }, spaceId: 'personal', activeSpace: 'work', now, suspendTimeoutMs: timeout }),
    false
  );
});

test('getAdaptiveLiveWebviewLimit caps low/mid RAM hosts without capping 16+ GiB', () => {
  assert.equal(getAdaptiveLiveWebviewLimit({ totalMemGB: 4.0, activeTier: 'eco' }), 4);
  assert.equal(getAdaptiveLiveWebviewLimit({ totalMemGB: 7.7, activeTier: 'eco' }), 4);
  assert.equal(getAdaptiveLiveWebviewLimit({ totalMemGB: 7.7, activeTier: 'balanced' }), 6);
  assert.equal(getAdaptiveLiveWebviewLimit({ totalMemGB: 8.5, activeTier: 'ultra' }), 8);
  assert.equal(getAdaptiveLiveWebviewLimit({ totalMemGB: 12.0, activeTier: 'balanced' }), 10);
  assert.equal(getAdaptiveLiveWebviewLimit({ totalMemGB: 12.0, activeTier: 'ultra' }), 14);
  assert.equal(getAdaptiveLiveWebviewLimit({ totalMemGB: 16.0, activeTier: 'eco' }), 6);
  assert.equal(getAdaptiveLiveWebviewLimit({ totalMemGB: 16.0, activeTier: 'balanced' }), null);
  assert.equal(getAdaptiveLiveWebviewLimit({ totalMemGB: 32.0, activeTier: 'ultra' }), null);
});

test('selectTabsToSuspendForLiveLimit suspends oldest unprotected tabs first', () => {
  assert.equal(isWebviewBackedUrl('https://example.com'), true);
  assert.equal(isWebviewBackedUrl('about:blank'), false);
  assert.equal(isWebviewBackedUrl('qbrowse://newtab'), false);
  assert.equal(isWebviewBackedUrl(''), false);

  const now = 5_000_000;
  const spaceEntries = [
    ['personal', [
      { id: 'active-p', url: 'https://a.com', active: true, lastActiveAt: now - 10_000 },
      { id: 'old-p', url: 'https://b.com', active: false, lastActiveAt: now - 900_000 },
      { id: 'mid-p', url: 'https://c.com', active: false, lastActiveAt: now - 300_000 },
      { id: 'audible-p', url: 'https://d.com', active: false, isAudible: true, lastActiveAt: now - 999_000 },
      { id: 'pinned-p', url: 'https://e.com', active: false, isPinned: true, lastActiveAt: now - 998_000 },
      { id: 'blank-p', url: 'about:blank', active: false, lastActiveAt: now - 999_999 },
      { id: 'already-sleep', url: 'https://f.com', active: false, suspended: true, lastActiveAt: now - 999_999 },
    ]],
    ['work', [
      { id: 'oldest-w', url: 'https://g.com', active: true, lastActiveAt: now - 950_000 },
      { id: 'newer-w', url: 'https://h.com', active: false, lastActiveAt: now - 100_000 },
    ]]
  ];

  // Live count = 7 (active-p, old-p, mid-p, audible-p, pinned-p, oldest-w, newer-w)
  // Cap = 5 => suspend 2 oldest unprotected tabs: oldest-w, then old-p
  const toSuspend = selectTabsToSuspendForLiveLimit({
    spaceEntries,
    activeSpace: 'personal',
    maxLiveWebviews: 5,
    now
  });
  assert.deepEqual(toSuspend, ['oldest-w', 'old-p']);

  // Already within cap => none suspended
  assert.deepEqual(selectTabsToSuspendForLiveLimit({
    spaceEntries,
    activeSpace: 'personal',
    maxLiveWebviews: 7,
    now
  }), []);
});

test('evaluateMemoryPressure triggers earlier on 8 GB hosts', () => {
  const lowOk = evaluateMemoryPressure({ totalMemMB: 7864, freeMemMB: 1600, totalQBrowseMB: 1500 });
  assert.equal(lowOk.shouldTrigger, false);
  assert.equal(lowOk.capMB, 2200);

  const lowFree = evaluateMemoryPressure({ totalMemMB: 7864, freeMemMB: 850, totalQBrowseMB: 1400 });
  assert.equal(lowFree.shouldTrigger, true);
  assert.equal(lowFree.isCritical, false);
  assert.equal(lowFree.reason, 'low-free-ram');

  const critical = evaluateMemoryPressure({ totalMemMB: 7864, freeMemMB: 450, totalQBrowseMB: 1400 });
  assert.equal(critical.shouldTrigger, true);
  assert.equal(critical.isCritical, true);
  assert.equal(critical.reason, 'critical-free-ram');

  const appCap = evaluateMemoryPressure({ totalMemMB: 7864, freeMemMB: 1800, totalQBrowseMB: 2400 });
  assert.equal(appCap.shouldTrigger, true);
  assert.equal(appCap.reason, 'app-cap');

  const desktopOk = evaluateMemoryPressure({ totalMemMB: 32768, freeMemMB: 12000, totalQBrowseMB: 2800 });
  assert.equal(desktopOk.shouldTrigger, false);
  assert.equal(desktopOk.capMB, 4096);
});

test('shouldDisableBackgroundEcoQos keeps EcoQoS on <= 8.5 GiB laptops and Eco mode', () => {
  assert.equal(shouldDisableBackgroundEcoQos({ totalMemGB: 7.7, perfMode: 'balanced' }), false);
  assert.equal(shouldDisableBackgroundEcoQos({ totalMemGB: 8.5, perfMode: 'auto' }), false);
  assert.equal(shouldDisableBackgroundEcoQos({ totalMemGB: 16.0, perfMode: 'eco' }), false);
  assert.equal(shouldDisableBackgroundEcoQos({ totalMemGB: 16.0, perfMode: 'balanced' }), true);
  assert.equal(shouldDisableBackgroundEcoQos({ totalMemGB: 32.0, perfMode: 'ultra' }), true);
});

test('isLowRamIgpuHost matches only <= 8.5 GiB hosts without a dedicated GPU', () => {
  assert.equal(isLowRamIgpuHost({ totalMemGB: 7.7, isDedicatedGpu: false }), true);
  assert.equal(isLowRamIgpuHost({ totalMemGB: 8.5, isDedicatedGpu: false }), true);
  assert.equal(isLowRamIgpuHost({ totalMemGB: 7.7, isDedicatedGpu: true }), false);
  assert.equal(isLowRamIgpuHost({ totalMemGB: 16.0, isDedicatedGpu: false }), false);
  assert.equal(isLowRamIgpuHost({ totalMemGB: 32.0, isDedicatedGpu: true }), false);
  assert.equal(isLowRamIgpuHost(null), false);
  assert.equal(isLowRamIgpuHost({}), false);
});

test('getAdaptiveRasterThreads and getAdaptiveGpuMemLimitMB scale cleanly', () => {
  assert.equal(getAdaptiveRasterThreads({ cpuCores: 8, totalMemGB: 7.7, perfMode: 'balanced' }), 2);
  assert.equal(getAdaptiveRasterThreads({ cpuCores: 12, totalMemGB: 16.0, perfMode: 'eco' }), 2);
  assert.equal(getAdaptiveRasterThreads({ cpuCores: 8, totalMemGB: 16.0, perfMode: 'balanced' }), 4);
  assert.equal(getAdaptiveRasterThreads({ cpuCores: 4, totalMemGB: 16.0, perfMode: 'balanced' }), 2);

  assert.equal(getAdaptiveGpuMemLimitMB({ totalMemGB: 7.7, perfMode: 'balanced' }), 160);
  assert.equal(getAdaptiveGpuMemLimitMB({ totalMemGB: 7.7, perfMode: 'eco' }), 128);
  assert.equal(getAdaptiveGpuMemLimitMB({ totalMemGB: 16.0, perfMode: 'balanced' }), 256);
  assert.equal(getAdaptiveGpuMemLimitMB({ totalMemGB: 16.0, perfMode: 'ultra' }), null);
});

console.log(`All ${passed} performance helper tests passed.`);
