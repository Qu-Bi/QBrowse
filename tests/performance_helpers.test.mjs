import assert from 'node:assert/strict';
import {
  parseLinuxPssKb,
  getAdaptiveRendererProcessLimit,
  shouldEnableBfcacheForHost,
  shouldSuspendTabInSpace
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

console.log(`All ${passed} performance helper tests passed.`);
