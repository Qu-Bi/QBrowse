'use strict';

const REFRESH_START_MARKER = '<!-- electron-security-refresh -->';
const REFRESH_END_MARKER = '<!-- /electron-security-refresh -->';

/**
 * Parses a strict stable semver string (rejects prereleases like -alpha/-beta/-nightly).
 * Accepts optional leading `v`, `^`, or `~`.
 */
function parseSemver(raw) {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  const match = trimmed.match(/^[v^~]?(\d+)\.(\d+)\.(\d+)$/);
  if (!match) return null;
  const major = Number.parseInt(match[1], 10);
  const minor = Number.parseInt(match[2], 10);
  const patch = Number.parseInt(match[3], 10);
  if (![major, minor, patch].every((n) => Number.isFinite(n) && n >= 0)) return null;
  return { major, minor, patch, raw: `${major}.${minor}.${patch}` };
}

function compareSemver(a, b) {
  const pa = typeof a === 'string' ? parseSemver(a) : a;
  const pb = typeof b === 'string' ? parseSemver(b) : b;
  if (!pa && !pb) return 0;
  if (!pa) return -1;
  if (!pb) return 1;
  if (pa.major !== pb.major) return pa.major < pb.major ? -1 : 1;
  if (pa.minor !== pb.minor) return pa.minor < pb.minor ? -1 : 1;
  if (pa.patch !== pb.patch) return pa.patch < pb.patch ? -1 : 1;
  return 0;
}

function classifyElectronUpdate(currentVersion, latestVersion) {
  const current = parseSemver(currentVersion);
  const latest = parseSemver(latestVersion);
  if (!current || !latest || compareSemver(latest, current) <= 0) {
    return { kind: 'none', current, latest };
  }
  if (latest.major > current.major) {
    return { kind: 'major', current, latest };
  }
  return { kind: 'patch_or_minor', current, latest };
}

/**
 * Scans Electron release entries (`{ version, chrome }`), ignoring prereleases,
 * and returns the highest same-major update (`patchTarget`) and highest newer-major
 * update (`majorTarget`).
 */
function selectElectronTargets(currentVersion, releases) {
  const current = parseSemver(currentVersion);
  let patchTarget = null;
  let patchParsed = null;
  let majorTarget = null;
  let majorParsed = null;

  if (current && Array.isArray(releases)) {
    for (const entry of releases) {
      const versionStr = typeof entry === 'string' ? entry : entry?.version;
      const parsed = parseSemver(versionStr);
      if (!parsed) continue;
      if (compareSemver(parsed, current) <= 0) continue;

      const chrome = typeof entry === 'object' && entry?.chrome ? String(entry.chrome) : '';
      if (parsed.major === current.major) {
        if (!patchParsed || compareSemver(parsed, patchParsed) > 0) {
          patchParsed = parsed;
          patchTarget = { version: parsed.raw, chrome };
        }
      } else if (parsed.major > current.major) {
        if (!majorParsed || compareSemver(parsed, majorParsed) > 0) {
          majorParsed = parsed;
          majorTarget = { version: parsed.raw, chrome };
        }
      }
    }
  }

  return { current, patchTarget, majorTarget };
}

/**
 * Filters git tag names strictly matching `vX.Y.Z` (ignoring `android-testing`
 * or prerelease tags) and returns the highest semver tag or `null`.
 */
function pickLatestDesktopReleaseTag(tags) {
  if (!Array.isArray(tags)) return null;
  let bestTag = null;
  let bestParsed = null;
  for (const tag of tags) {
    if (typeof tag !== 'string') continue;
    const trimmed = tag.trim();
    if (!/^v\d+\.\d+\.\d+$/.test(trimmed)) continue;
    const parsed = parseSemver(trimmed);
    if (!parsed) continue;
    if (!bestParsed || compareSemver(parsed, bestParsed) > 0) {
      bestParsed = parsed;
      bestTag = trimmed;
    }
  }
  return bestTag;
}

/**
 * Idempotently inserts or replaces the Electron security refresh marker block
 * in a GitHub Release body so repeated refreshes never duplicate lines.
 */
function upsertSecurityRefreshNote(body, { tag, electronVersion, chromeVersion, dateIso } = {}) {
  const safeBody = typeof body === 'string' ? body : '';
  const dateLabel = dateIso || new Date().toISOString().slice(0, 10);
  const chromeLabel = chromeVersion ? `Chromium ${chromeVersion}` : 'latest Chromium';
  const tagLabel = tag ? `\`${tag}\`` : 'latest release';
  const block = [
    REFRESH_START_MARKER,
    `> **Security Refresh (${dateLabel}):** Release installers for ${tagLabel} were rebuilt with **Electron v${electronVersion}** (${chromeLabel}) and verified via CI runtime smoke tests.`,
    REFRESH_END_MARKER
  ].join('\n');

  const markerRegex = new RegExp(
    `${REFRESH_START_MARKER.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[\\s\\S]*?${REFRESH_END_MARKER.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`,
    'm'
  );
  if (markerRegex.test(safeBody)) {
    return safeBody.replace(markerRegex, block);
  }
  const trimmedEnd = safeBody.replace(/\s+$/, '');
  return trimmedEnd ? `${trimmedEnd}\n\n${block}\n` : `${block}\n`;
}

module.exports = {
  REFRESH_START_MARKER,
  REFRESH_END_MARKER,
  parseSemver,
  compareSemver,
  classifyElectronUpdate,
  selectElectronTargets,
  pickLatestDesktopReleaseTag,
  upsertSecurityRefreshNote
};
