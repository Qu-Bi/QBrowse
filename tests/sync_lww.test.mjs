import assert from 'node:assert/strict';
import {
  parseTimestampMs,
  mergeVaultTombstones,
  shouldApplyRemoteSettings,
  normalizeWallpaperForSync,
  diffSyncedPwas,
  normalizeDevicePlatform,
  getPlatformDisplayLabel,
  buildDefaultDeviceName,
  resolveEffectiveDeviceName,
  isPushedTabForDevice,
  resolvePushWriteTarget
} from '../src/store/sync/syncHelpers.js';

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`  PASS: ${name}`);
}

console.log('Running sync LWW & helper unit tests...');

test('parseTimestampMs handles numbers, numeric strings, ISO strings, and invalid values', () => {
  assert.equal(parseTimestampMs(1700000000000), 1700000000000);
  assert.equal(parseTimestampMs('1700000000000'), 1700000000000);
  assert.equal(parseTimestampMs('2026-12-25T10:00:00.000Z'), Date.parse('2026-12-25T10:00:00.000Z'));
  assert.equal(parseTimestampMs(0), 0);
  assert.equal(parseTimestampMs(''), 0);
  assert.equal(parseTimestampMs('not-a-date'), 0);
});

test('shouldApplyRemoteSettings enforces LWW, initial login override, and dirty local guard', () => {
  assert.equal(
    shouldApplyRemoteSettings({ isInitialLogin: true, localSettingsDirty: true, localSettingsUpdatedAt: 999, remoteSettingsUpdatedAt: 100 }),
    true
  );
  assert.equal(
    shouldApplyRemoteSettings({ isInitialLogin: false, localSettingsDirty: true, localSettingsUpdatedAt: 100, remoteSettingsUpdatedAt: 999 }),
    false
  );
  assert.equal(
    shouldApplyRemoteSettings({ isInitialLogin: false, localSettingsDirty: false, localSettingsUpdatedAt: 100, remoteSettingsUpdatedAt: 500 }),
    true
  );
  assert.equal(
    shouldApplyRemoteSettings({ isInitialLogin: false, localSettingsDirty: false, localSettingsUpdatedAt: 500, remoteSettingsUpdatedAt: 100 }),
    false
  );
  assert.equal(
    shouldApplyRemoteSettings({ isInitialLogin: false, isFirstSyncOfSession: true, localSettingsDirty: false, localSettingsUpdatedAt: 0, remoteSettingsUpdatedAt: 0 }),
    true
  );
});

test('normalizeWallpaperForSync preserves canonical URL wallpapers and strips local file paths', () => {
  const urlWp = normalizeWallpaperForSync({
    customWallpaperSource: 'file',
    customWallpaper: 'https://example.com/bg.webp',
    customWallpaperOriginalUrl: ''
  });
  assert.equal(urlWp.customWallpaperSource, 'url');
  assert.equal(urlWp.customWallpaper, 'https://example.com/bg.webp');
  assert.equal(urlWp.customWallpaperOriginalUrl, 'https://example.com/bg.webp');

  const localWp = normalizeWallpaperForSync({
    customWallpaperSource: 'file',
    customWallpaper: 'qbrowse-media://local/wp.png',
    customWallpaperOriginalUrl: ''
  });
  assert.equal('customWallpaper' in localWp, false);
  assert.equal('customWallpaperOriginalUrl' in localWp, false);
});

test('mergeVaultTombstones keeps newest timestamps across ids and stable keys', () => {
  const merged = mergeVaultTombstones(
    { deletedIds: { a: 100, b: 200 }, deletedKeys: { 'k1': 50 } },
    { deletedIds: { a: 300, c: 150 }, deletedKeys: { 'k1': 25, 'k2': 400 } }
  );
  assert.deepEqual(merged.deletedIds, { a: 300, b: 200, c: 150 });
  assert.deepEqual(merged.deletedKeys, { k1: 50, k2: 400 });
});

test('diffSyncedPwas filters already-installed and dismissed PWAs', () => {
  const remote = [
    { id: 'app1', name: 'Linear', startUrl: 'https://linear.app/', origin: 'https://linear.app' },
    { id: 'app2', name: 'Notion', startUrl: 'https://www.notion.so/', origin: 'https://www.notion.so' },
    { id: 'app3', name: 'Figma', startUrl: 'https://figma.com/', origin: 'https://figma.com' }
  ];
  const local = [{ id: 'other', origin: 'https://linear.app' }];
  const dismissed = { app2: 1700000000000 };
  const missing = diffSyncedPwas(remote, local, dismissed);
  assert.equal(missing.length, 1);
  assert.equal(missing[0].name, 'Figma');
});

test('normalizeDevicePlatform and getPlatformDisplayLabel distinguish Windows, Linux, macOS, and Android', () => {
  assert.equal(normalizeDevicePlatform('win32', 'abc', 'DESKTOP-1'), 'windows');
  assert.equal(normalizeDevicePlatform('linux', 'def', 'workstation'), 'linux');
  assert.equal(normalizeDevicePlatform('darwin', 'ghi', 'Mac'), 'macos');
  assert.equal(normalizeDevicePlatform('', 'android_12345', 'Device'), 'android');
  assert.equal(normalizeDevicePlatform('', 'xyz', 'archlinux-box'), 'linux');
  assert.equal(normalizeDevicePlatform('', 'xyz', 'QBrowse Android'), 'android');
  assert.equal(getPlatformDisplayLabel('windows'), 'Windows');
  assert.equal(getPlatformDisplayLabel('linux'), 'Linux');
  assert.equal(getPlatformDisplayLabel('macos'), 'macOS');
  assert.equal(getPlatformDisplayLabel('android'), 'Android');
});

test('buildDefaultDeviceName and resolveEffectiveDeviceName format clearly without duplication', () => {
  assert.equal(buildDefaultDeviceName({ platform: 'win32', hostname: 'GAMING-PC' }), 'GAMING-PC (Windows)');
  assert.equal(buildDefaultDeviceName({ platform: 'linux', hostname: 'archbox' }), 'archbox (Linux)');
  assert.equal(buildDefaultDeviceName({ platform: 'darwin', hostname: 'MacBook-Pro.local' }), 'MacBook-Pro');
  assert.equal(buildDefaultDeviceName({ platform: 'linux', hostname: '' }), 'Linux PC');
  assert.equal(buildDefaultDeviceName({ platform: 'win32', hostname: 'localhost' }), 'Windows PC');
  assert.equal(
    resolveEffectiveDeviceName({ deviceId: 'd1', deviceName: 'Windows PC' }, { d1: 'Main Gaming Rig' }),
    'Main Gaming Rig'
  );
  assert.equal(
    resolveEffectiveDeviceName({ deviceId: 'd1', deviceName: 'archbox (Linux)' }, {}),
    'archbox (Linux)'
  );
});

test('isPushedTabForDevice filters self-echo and targeted device routing', () => {
  assert.equal(isPushedTabForDevice({ fromDeviceId: 'devA', targetDeviceId: null }, 'devA'), false);
  assert.equal(isPushedTabForDevice({ fromDeviceId: 'devB', targetDeviceId: null }, 'devA'), true);
  assert.equal(isPushedTabForDevice({ fromDeviceId: 'devB', targetDeviceId: 'devA' }, 'devA'), true);
  assert.equal(isPushedTabForDevice({ fromDeviceId: 'devB', targetDeviceId: 'devC' }, 'devA'), false);
  assert.equal(isPushedTabForDevice({ fromDeviceId: 'devB', targetDeviceId: 'android_abc' }, 'abc', ['android_abc']), true);
  assert.equal(isPushedTabForDevice({ fromDeviceId: 'android_abc', targetDeviceId: null }, 'abc', ['android_abc']), false);
  assert.equal(isPushedTabForDevice({ fromDeviceId: 'pc-1', targetDeviceId: 'android_abc123' }, 'laptop-2'), false);
  assert.equal(isPushedTabForDevice({ fromDeviceId: 'pc-1', targetDeviceId: 'android_abc123' }, 'android_abc123'), true);
});

test('resolvePushWriteTarget isolates targeted device pushes to deviceInbox and broadcasts to pushedTabs', () => {
  assert.deepEqual(resolvePushWriteTarget(null), { mode: 'broadcast', targetDeviceId: null, field: 'pushedTabs' });
  assert.deepEqual(resolvePushWriteTarget(undefined), { mode: 'broadcast', targetDeviceId: null, field: 'pushedTabs' });
  assert.deepEqual(resolvePushWriteTarget({ deviceId: 'android_abc123', deviceName: 'Pixel' }), {
    mode: 'device',
    targetDeviceId: 'android_abc123',
    field: 'deviceInbox'
  });
  assert.deepEqual(resolvePushWriteTarget('laptop-2'), {
    mode: 'device',
    targetDeviceId: 'laptop-2',
    field: 'deviceInbox'
  });
  assert.deepEqual(resolvePushWriteTarget({ deviceName: 'Broken' }), { mode: 'invalid', targetDeviceId: null, field: null });
  assert.deepEqual(resolvePushWriteTarget('   '), { mode: 'invalid', targetDeviceId: null, field: null });
});

console.log(`${passed} sync unit tests passed.`);
