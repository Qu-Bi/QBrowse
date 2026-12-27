import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  parseSemver,
  compareSemver,
  classifyElectronUpdate,
  selectElectronTargets,
  pickLatestDesktopReleaseTag,
  upsertSecurityRefreshNote
} = require('../scripts/electron-update-utils.cjs');

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`  PASS: ${name}`);
}

console.log('Running Electron update helper unit tests...');

test('parseSemver accepts stable ranges and rejects prereleases', () => {
  assert.deepEqual(parseSemver('^45.7.0'), { major: 45, minor: 7, patch: 0, raw: '45.7.0' });
  assert.deepEqual(parseSemver('v45.7.2'), { major: 45, minor: 7, patch: 2, raw: '45.7.2' });
  assert.deepEqual(parseSemver('~46.0.1'), { major: 46, minor: 0, patch: 1, raw: '46.0.1' });
  assert.equal(parseSemver('46.0.0-alpha.1'), null);
  assert.equal(parseSemver('46.0.0-beta.3'), null);
  assert.equal(parseSemver('46.0.0-nightly.20261227'), null);
  assert.equal(parseSemver('latest'), null);
  assert.equal(parseSemver(null), null);
});

test('compareSemver and classifyElectronUpdate order and categorize versions accurately', () => {
  assert.equal(compareSemver('45.7.0', '45.7.1'), -1);
  assert.equal(compareSemver('45.7.2', '45.7.2'), 0);
  assert.equal(compareSemver('46.0.0', '45.9.9'), 1);

  assert.equal(classifyElectronUpdate('^45.7.0', '45.7.0').kind, 'none');
  assert.equal(classifyElectronUpdate('^45.7.0', '45.6.9').kind, 'none');
  assert.equal(classifyElectronUpdate('^45.7.0', '45.7.3').kind, 'patch_or_minor');
  assert.equal(classifyElectronUpdate('^45.7.0', '45.8.0').kind, 'patch_or_minor');
  assert.equal(classifyElectronUpdate('^45.7.0', '46.0.0').kind, 'major');
});

test('selectElectronTargets finds same-major patch alongside newer major line and ignores prereleases', () => {
  const releases = [
    { version: '45.6.0', chrome: '146.0.7600.1' },
    { version: '45.7.0', chrome: '146.0.7600.10' },
    { version: '45.7.2', chrome: '146.0.7600.42' },
    { version: '45.7.3-beta.1', chrome: '146.0.7600.99' },
    { version: '45.8.0', chrome: '146.0.7600.55' },
    { version: '46.0.0', chrome: '148.0.7700.1' },
    { version: '46.1.2', chrome: '148.0.7700.28' },
    { version: '47.0.0-alpha.1', chrome: '150.0.7800.1' }
  ];

  const targets = selectElectronTargets('^45.7.0', releases);
  assert.equal(targets.current.raw, '45.7.0');
  assert.deepEqual(targets.patchTarget, { version: '45.8.0', chrome: '146.0.7600.55' });
  assert.deepEqual(targets.majorTarget, { version: '46.1.2', chrome: '148.0.7700.28' });

  const upToDate = selectElectronTargets('46.1.2', releases);
  assert.equal(upToDate.patchTarget, null);
  assert.equal(upToDate.majorTarget, null);
});

test('pickLatestDesktopReleaseTag ignores android-testing and prerelease tags', () => {
  const tags = ['android-testing', 'v1.6.4', 'v1.6.6', 'v1.6.5', 'v1.7.0-beta.1', 'v1.6.10', 'release-old'];
  assert.equal(pickLatestDesktopReleaseTag(tags), 'v1.6.10');
  assert.equal(pickLatestDesktopReleaseTag(['android-testing', 'v1.7.0-rc.1']), null);
  assert.equal(pickLatestDesktopReleaseTag([]), null);
});

test('upsertSecurityRefreshNote appends once and replaces cleanly on repeated refreshes', () => {
  const initial = '### Downloads\n- Windows\n- Linux\n';
  const first = upsertSecurityRefreshNote(initial, {
    tag: 'v1.6.6',
    electronVersion: '45.7.1',
    chromeVersion: '146.0.7600.25',
    dateIso: '2026-12-27'
  });
  assert.match(first, /Electron v45\.7\.1/);
  assert.match(first, /Chromium 146\.0\.7600\.25/);
  assert.equal((first.match(/<!-- electron-security-refresh -->/g) || []).length, 1);

  const second = upsertSecurityRefreshNote(first, {
    tag: 'v1.6.6',
    electronVersion: '45.7.2',
    chromeVersion: '146.0.7600.42',
    dateIso: '2026-12-31'
  });
  assert.match(second, /Electron v45\.7\.2/);
  assert.doesNotMatch(second, /45\.7\.1/);
  assert.equal((second.match(/<!-- electron-security-refresh -->/g) || []).length, 1);
  assert.match(second, /### Downloads/);
});

console.log(`All ${passed} Electron update helper tests passed.`);
