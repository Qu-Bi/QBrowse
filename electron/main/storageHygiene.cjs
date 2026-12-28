'use strict';

const fs = require('fs/promises');
const fsSync = require('fs');
const path = require('path');

const HOUR_MS = 3600 * 1000;
const DAY_MS = 24 * HOUR_MS;

const MODEL_TEMP_MAX_AGE_MS = DAY_MS;
const UPDATE_PART_MAX_AGE_MS = 12 * HOUR_MS;
const UPDATER_CACHE_INSTALLER_MAX_AGE_MS = 7 * DAY_MS;
const CRASHPAD_MAX_AGE_MS = 14 * DAY_MS;
const CRASHPAD_KEEP_NEWEST = 5;
const ADBLOCK_TMP_MAX_AGE_MS = 6 * HOUR_MS;

const INSTALLER_EXTENSIONS = [
    '.exe',
    '.msi',
    '.deb',
    '.rpm',
    '.appimage',
    '.pacman',
    '.dmg',
    '.zip',
    '.blockmap',
    '.yml',
];

const TEMP_EXTENSIONS = ['.downloading', '.part', '.tmp'];

/**
 * Extracts a numeric major.minor.patch tuple from an installer filename.
 * Handles formats like QBrowse-Setup-1.4.2.exe, qbrowse_1.6.6_amd64.deb,
 * QBrowse-1.6.6-x86_64.AppImage, QBrowse-1.6.6-arm64.dmg, etc.
 */
function parseVersionFromFilename(name) {
    if (!name || typeof name !== 'string') return null;
    const match = name.match(/(?:^|[^0-9])(\d+)\.(\d+)\.(\d+)(?:[^0-9]|$)/);
    if (!match) return null;
    return `${match[1]}.${match[2]}.${match[3]}`;
}

/**
 * Compares two semver strings (major.minor.patch). Returns -1, 0, or 1.
 */
function compareSemver(a, b) {
    if (!a || !b) return 0;
    const pa = String(a).split('.').map((n) => parseInt(n, 10) || 0);
    const pb = String(b).split('.').map((n) => parseInt(n, 10) || 0);
    for (let i = 0; i < 3; i++) {
        const na = pa[i] || 0;
        const nb = pb[i] || 0;
        if (na > nb) return 1;
        if (na < nb) return -1;
    }
    return 0;
}

function hasExtension(name, exts) {
    const lower = name.toLowerCase();
    return exts.some((ext) => lower.endsWith(ext));
}

function isInstallerFile(name) {
    return hasExtension(name, INSTALLER_EXTENSIONS);
}

function isTempFile(name) {
    return hasExtension(name, TEMP_EXTENSIONS);
}

/**
 * Safely computes recursive byte size of a file or directory, ignoring symlinks and missing paths.
 */
async function getDirSizeBytes(targetPath) {
    if (!targetPath) return 0;
    let total = 0;
    let rootStat;
    try {
        rootStat = await fs.lstat(targetPath);
    } catch (_) {
        return 0;
    }
    if (rootStat.isSymbolicLink()) return 0;
    if (!rootStat.isDirectory()) return rootStat.size || 0;

    let entries;
    try {
        entries = await fs.readdir(targetPath, { withFileTypes: true });
    } catch (_) {
        return 0;
    }

    for (const entry of entries) {
        if (entry.isSymbolicLink()) continue;
        const fullPath = path.join(targetPath, entry.name);
        if (entry.isDirectory()) {
            total += await getDirSizeBytes(fullPath);
        } else {
            try {
                const st = await fs.stat(fullPath);
                total += st.size || 0;
            } catch (_) {}
        }
    }
    return total;
}

async function listFilesSafe(dirPath) {
    if (!dirPath) return [];
    let entries;
    try {
        entries = await fs.readdir(dirPath, { withFileTypes: true });
    } catch (_) {
        return [];
    }
    const results = [];
    for (const entry of entries) {
        if (entry.isSymbolicLink()) continue;
        const fullPath = path.join(dirPath, entry.name);
        try {
            const st = await fs.stat(fullPath);
            if (st.isFile()) {
                results.push({
                    name: entry.name,
                    path: fullPath,
                    size: st.size || 0,
                    mtimeMs: st.mtimeMs || 0,
                });
            }
        } catch (_) {}
    }
    return results;
}

/**
 * Collects a plan of safe-to-delete files and directories without touching anything on disk.
 */
async function buildCleanupPlan(options = {}) {
    const {
        userDataDir,
        modelsDir,
        localAppDataDir,
        currentVersion,
        platform = process.platform,
        isDownloadingUpdate = false,
        isDownloadingModel = false,
        nowMs = Date.now(),
    } = options;

    const actions = []; // { category, type: 'file' | 'dir', path, bytes }

    const addAction = (category, type, targetPath, bytes) => {
        if (!targetPath) return;
        actions.push({ category, type, path: targetPath, bytes: Math.max(0, bytes || 0) });
    };

    // 1. Legacy models_temp/ folder
    if (!isDownloadingModel) {
        const tempDirs = new Set();
        if (userDataDir) tempDirs.add(path.join(userDataDir, 'models_temp'));
        if (modelsDir) tempDirs.add(path.join(path.dirname(modelsDir), 'models_temp'));
        for (const tempDir of tempDirs) {
            if (fsSync.existsSync(tempDir)) {
                const bytes = await getDirSizeBytes(tempDir);
                addAction('modelsTemp', 'dir', tempDir, bytes);
            }
        }
    }

    // 2. Stale partial/temp model files in modelsDir (never delete valid completed .gguf/.bin > 0 bytes)
    if (!isDownloadingModel && modelsDir) {
        const modelFiles = await listFilesSafe(modelsDir);
        for (const f of modelFiles) {
            const isStaleTemp = isTempFile(f.name) && (nowMs - f.mtimeMs > MODEL_TEMP_MAX_AGE_MS);
            const isZeroByte = f.size === 0;
            if (isStaleTemp || isZeroByte) {
                addAction('modelPartials', 'file', f.path, f.size);
            }
        }
    }

    // 3. Old update installers in <userData>/updates
    if (!isDownloadingUpdate && userDataDir) {
        const updatesDir = path.join(userDataDir, 'updates');
        const updateFiles = await listFilesSafe(updatesDir);
        const newerInstallers = [];

        for (const f of updateFiles) {
            if (isTempFile(f.name)) {
                if (nowMs - f.mtimeMs > UPDATE_PART_MAX_AGE_MS) {
                    addAction('updates', 'file', f.path, f.size);
                }
                continue;
            }
            if (!isInstallerFile(f.name)) continue;

            const ver = parseVersionFromFilename(f.name);
            if (!ver) continue;

            if (currentVersion && compareSemver(ver, currentVersion) <= 0) {
                addAction('updates', 'file', f.path, f.size);
            } else {
                newerInstallers.push({ ...f, version: ver });
            }
        }

        // Among installers newer than currentVersion, keep only the highest-version installer (+ matching .blockmap)
        if (newerInstallers.length > 0) {
            let highestVer = newerInstallers[0].version;
            for (const item of newerInstallers) {
                if (compareSemver(item.version, highestVer) > 0) {
                    highestVer = item.version;
                }
            }
            // Also keep only one primary installer file at highestVer
            const primaryAtHighest = newerInstallers
                .filter((i) => i.version === highestVer && !i.name.toLowerCase().endsWith('.blockmap') && !i.name.toLowerCase().endsWith('.yml'))
                .sort((a, b) => b.mtimeMs - a.mtimeMs);
            const keptPrimaryName = primaryAtHighest[0]?.name || null;

            for (const item of newerInstallers) {
                const lowerName = item.name.toLowerCase();
                if (compareSemver(item.version, highestVer) < 0) {
                    addAction('updates', 'file', item.path, item.size);
                } else if (keptPrimaryName) {
                    const isKeptPrimary = item.name === keptPrimaryName;
                    const isKeptBlockmap = lowerName === `${keptPrimaryName.toLowerCase()}.blockmap`;
                    const isYml = lowerName.endsWith('.yml');
                    if (!isKeptPrimary && !isKeptBlockmap && !isYml) {
                        addAction('updates', 'file', item.path, item.size);
                    }
                }
            }
        }
    }

    // 4. Windows electron-updater cache (<LOCALAPPDATA>/qbrowse-updater)
    if (platform === 'win32' && localAppDataDir && !isDownloadingUpdate) {
        const updaterCacheDir = path.join(localAppDataDir, 'qbrowse-updater');
        const pendingDir = path.join(updaterCacheDir, 'pending');
        const pendingFiles = await listFilesSafe(pendingDir);
        let hasNewerPending = false;
        let hadCurrentOrOldPending = false;

        for (const f of pendingFiles) {
            if (isTempFile(f.name)) {
                if (nowMs - f.mtimeMs > UPDATE_PART_MAX_AGE_MS) {
                    addAction('updaterCache', 'file', f.path, f.size);
                }
                continue;
            }
            if (!isInstallerFile(f.name)) continue;
            const ver = parseVersionFromFilename(f.name);
            if (ver && currentVersion && compareSemver(ver, currentVersion) <= 0) {
                hadCurrentOrOldPending = true;
                addAction('updaterCache', 'file', f.path, f.size);
            } else if (ver && currentVersion && compareSemver(ver, currentVersion) > 0) {
                hasNewerPending = true;
            }
        }

        const rootInstaller = path.join(updaterCacheDir, 'installer.exe');
        try {
            const st = await fs.stat(rootInstaller);
            if (st.isFile() && !hasNewerPending) {
                const isOld = nowMs - st.mtimeMs > UPDATER_CACHE_INSTALLER_MAX_AGE_MS;
                if (hadCurrentOrOldPending || isOld) {
                    addAction('updaterCache', 'file', rootInstaller, st.size || 0);
                }
            }
        } catch (_) {}
    }

    // 5. Old Crashpad minidumps (keep at most 5 newest and <= 14 days old)
    if (userDataDir) {
        const crashFiles = [];
        for (const sub of ['reports', 'completed']) {
            const dir = path.join(userDataDir, 'Crashpad', sub);
            const files = await listFilesSafe(dir);
            for (const f of files) {
                if (f.name.toLowerCase().endsWith('.dmp')) {
                    crashFiles.push(f);
                }
            }
        }
        crashFiles.sort((a, b) => b.mtimeMs - a.mtimeMs);
        crashFiles.forEach((f, idx) => {
            const tooMany = idx >= CRASHPAD_KEEP_NEWEST;
            const tooOld = (nowMs - f.mtimeMs) > CRASHPAD_MAX_AGE_MS;
            if (tooMany || tooOld) {
                addAction('crashpad', 'file', f.path, f.size);
            }
        });
    }

    // 6. Stale AdBlock temp files
    if (userDataDir) {
        const adblockDir = path.join(userDataDir, 'adblock_cache');
        const adblockFiles = await listFilesSafe(adblockDir);
        for (const f of adblockFiles) {
            if (f.name.toLowerCase().endsWith('.tmp') && (nowMs - f.mtimeMs > ADBLOCK_TMP_MAX_AGE_MS)) {
                addAction('adblockTemp', 'file', f.path, f.size);
            }
        }
    }

    return actions;
}

/**
 * Safely cleans leftover temporary files, old update installers, legacy models_temp,
 * stale updater cache, and old Crashpad dumps.
 */
async function runStorageHygiene(options = {}) {
    const categories = {
        updates: 0,
        modelsTemp: 0,
        modelPartials: 0,
        updaterCache: 0,
        crashpad: 0,
        adblockTemp: 0,
    };

    const actions = await buildCleanupPlan(options);
    let freedBytes = 0;
    let removedCount = 0;

    for (const action of actions) {
        try {
            if (action.type === 'dir') {
                await fs.rm(action.path, { recursive: true, force: true });
            } else {
                await fs.unlink(action.path);
            }
            freedBytes += action.bytes;
            removedCount += 1;
            if (action.category in categories) {
                categories[action.category] += action.bytes;
            }
        } catch (_) {
            // Skip locked or already-removed items cleanly
        }
    }

    return {
        freedBytes,
        removedCount,
        categories,
    };
}

/**
 * Non-destructively computes storage usage and reclaimable temporary file bytes.
 */
async function getStorageHygieneStats(options = {}) {
    const { userDataDir, modelsDir } = options;
    const reclaimableBreakdown = {
        updates: 0,
        modelsTemp: 0,
        modelPartials: 0,
        updaterCache: 0,
        crashpad: 0,
        adblockTemp: 0,
    };

    const actions = await buildCleanupPlan(options);
    let reclaimableBytes = 0;
    for (const action of actions) {
        reclaimableBytes += action.bytes;
        if (action.category in reclaimableBreakdown) {
            reclaimableBreakdown[action.category] += action.bytes;
        }
    }

    // Valid completed AI models size (exclude temp/partial files)
    let modelsBytes = 0;
    if (modelsDir) {
        const modelFiles = await listFilesSafe(modelsDir);
        for (const f of modelFiles) {
            if (!isTempFile(f.name) && f.size > 0) {
                modelsBytes += f.size;
            }
        }
    }

    // Browser cache size
    let browserCacheBytes = 0;
    let extensionsBytes = 0;
    let totalUserDataBytes = 0;
    if (userDataDir) {
        for (const sub of ['Partitions', 'Cache', 'Code Cache', 'Service Worker', 'GPUCache']) {
            browserCacheBytes += await getDirSizeBytes(path.join(userDataDir, sub));
        }
        extensionsBytes = await getDirSizeBytes(path.join(userDataDir, 'extensions'));
        totalUserDataBytes = await getDirSizeBytes(userDataDir);
    }

    return {
        reclaimableBytes,
        reclaimableBreakdown,
        modelsBytes,
        browserCacheBytes,
        extensionsBytes,
        totalUserDataBytes,
    };
}

/**
 * Removes older update installers in updatesDir after a new update download finishes.
 * Preserves keepFilename (and its matching .blockmap) and any installer newer than currentVersion.
 */
async function pruneOldUpdatesInDir(updatesDir, keepFilename, currentVersion) {
    if (!updatesDir) return { freedBytes: 0, removedCount: 0 };
    const files = await listFilesSafe(updatesDir);
    const keepLower = keepFilename ? keepFilename.toLowerCase() : null;
    const keepBlockmapLower = keepLower ? `${keepLower}.blockmap` : null;
    const keepVer = keepFilename ? parseVersionFromFilename(keepFilename) : null;

    let freedBytes = 0;
    let removedCount = 0;

    for (const f of files) {
        const lower = f.name.toLowerCase();
        if (keepLower && (lower === keepLower || lower === keepBlockmapLower)) continue;
        if (!isInstallerFile(f.name) && !isTempFile(f.name)) continue;

        const ver = parseVersionFromFilename(f.name);
        const shouldRemove =
            isTempFile(f.name) ||
            (ver && currentVersion && compareSemver(ver, currentVersion) <= 0) ||
            (ver && keepVer && compareSemver(ver, keepVer) < 0) ||
            (keepLower && ver && keepVer && compareSemver(ver, keepVer) === 0 && !lower.endsWith('.yml'));

        if (shouldRemove) {
            try {
                await fs.unlink(f.path);
                freedBytes += f.size;
                removedCount += 1;
            } catch (_) {}
        }
    }

    return { freedBytes, removedCount };
}

module.exports = {
    parseVersionFromFilename,
    compareSemver,
    getDirSizeBytes,
    runStorageHygiene,
    getStorageHygieneStats,
    pruneOldUpdatesInDir,
};
