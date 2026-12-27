'use strict';

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { selectElectronTargets, pickLatestDesktopReleaseTag } = require('./electron-update-utils.cjs');

const ROOT = path.resolve(__dirname, '..');
const ELECTRON_RELEASES_URL = 'https://releases.electronjs.org/releases.json';

async function fetchElectronReleases() {
  try {
    const res = await fetch(ELECTRON_RELEASES_URL, {
      headers: { Accept: 'application/json', 'User-Agent': 'QBrowse-Electron-Updater/1.0' }
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (!Array.isArray(data) || data.length === 0) {
      throw new Error('Unexpected empty releases payload');
    }
    return { releases: data, source: 'releases.electronjs.org' };
  } catch (err) {
    console.error(`[check-electron-update] Primary feed failed (${err.message}); falling back to npm view.`);
    const npmBin = process.platform === 'win32' ? 'npm.cmd' : 'npm';
    const stdout = execFileSync(npmBin, ['view', 'electron', 'versions', '--json'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe']
    });
    const versions = JSON.parse(stdout);
    const list = Array.isArray(versions) ? versions.map((v) => ({ version: v, chrome: '' })) : [];
    return { releases: list, source: 'npm' };
  }
}

function readLatestDesktopTag() {
  try {
    const stdout = execFileSync('git', ['tag', '--list', 'v*'], {
      cwd: ROOT,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe']
    });
    const tags = stdout.split(/\r?\n/).filter(Boolean);
    return pickLatestDesktopReleaseTag(tags);
  } catch {
    return null;
  }
}

function appendGithubOutputs(outputs) {
  const outPath = process.env.GITHUB_OUTPUT;
  if (!outPath) return;
  const lines = Object.entries(outputs).map(([k, v]) => `${k}=${v == null ? '' : String(v)}`);
  fs.appendFileSync(outPath, `${lines.join('\n')}\n`, 'utf8');
}

async function main() {
  const writeGithubOutput = process.argv.includes('--github-output');
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const currentRaw = pkg?.devDependencies?.electron || pkg?.dependencies?.electron || '';
  const { releases, source } = await fetchElectronReleases();
  const { current, patchTarget, majorTarget } = selectElectronTargets(currentRaw, releases);
  if (!current) {
    throw new Error(`Could not parse current Electron version "${currentRaw}" from package.json.`);
  }
  const latestReleaseTag = readLatestDesktopTag() || '';

  const result = {
    source,
    current_version: current.raw,
    current_major: current.major,
    has_patch_update: Boolean(patchTarget),
    patch_version: patchTarget ? patchTarget.version : '',
    patch_chrome: patchTarget ? patchTarget.chrome : '',
    has_major_update: Boolean(majorTarget),
    major_version: majorTarget ? majorTarget.version : '',
    major_chrome: majorTarget ? majorTarget.chrome : '',
    latest_release_tag: latestReleaseTag
  };

  if (writeGithubOutput) {
    appendGithubOutputs(result);
  }
  console.log(JSON.stringify(result, null, 2));
}

main().catch((err) => {
  console.error('[check-electron-update] Failed:', err.message || err);
  process.exit(1);
});
