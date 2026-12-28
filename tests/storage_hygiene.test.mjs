import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
    parseVersionFromFilename,
    compareSemver,
    runStorageHygiene,
    getStorageHygieneStats,
    pruneOldUpdatesInDir,
} = require('../electron/main/storageHygiene.cjs');

async function makeFile(filePath, sizeBytes, mtimeMs) {
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    await fs.writeFile(filePath, Buffer.alloc(sizeBytes, 0x41));
    if (mtimeMs !== undefined) {
        const d = new Date(mtimeMs);
        await fs.utimes(filePath, d, d);
    }
}

async function withTempDirs(fn) {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'qbrowse-hygiene-test-'));
    const userDataDir = path.join(root, 'userData');
    const modelsDir = path.join(userDataDir, 'models');
    const localAppDataDir = path.join(root, 'localAppData');
    await fs.mkdir(modelsDir, { recursive: true });
    await fs.mkdir(localAppDataDir, { recursive: true });
    try {
        await fn({ root, userDataDir, modelsDir, localAppDataDir });
    } finally {
        await fs.rm(root, { recursive: true, force: true });
    }
}

const tests = [];
function test(name, fn) {
    tests.push({ name, fn });
}

test('parseVersionFromFilename and compareSemver handle release installer names', () => {
    assert.equal(parseVersionFromFilename('QBrowse-Setup-1.4.2.exe'), '1.4.2');
    assert.equal(parseVersionFromFilename('QBrowse-Setup-1.5.1-x64.exe'), '1.5.1');
    assert.equal(parseVersionFromFilename('qbrowse_1.6.6_amd64.deb'), '1.6.6');
    assert.equal(parseVersionFromFilename('QBrowse-1.6.7-x86_64.AppImage'), '1.6.7');
    assert.equal(parseVersionFromFilename('qbrowse-1.6.7.x86_64.rpm'), '1.6.7');
    assert.equal(parseVersionFromFilename('qbrowse-1.6.7-x64.pacman'), '1.6.7');
    assert.equal(parseVersionFromFilename('QBrowse-1.6.8-arm64.dmg'), '1.6.8');
    assert.equal(parseVersionFromFilename('random.bin'), null);
    assert.equal(compareSemver('1.6.7', '1.6.6'), 1);
    assert.equal(compareSemver('1.6.7', '1.6.7'), 0);
    assert.equal(compareSemver('1.5.9', '1.6.0'), -1);
});

test('removes legacy models_temp and stale model partials while keeping valid models', async () => {
    await withTempDirs(async ({ userDataDir, modelsDir }) => {
        const nowMs = Date.now();
        const twoDaysAgo = nowMs - 48 * 3600 * 1000;
        const oneHourAgo = nowMs - 3600 * 1000;

        await makeFile(path.join(userDataDir, 'models_temp', 'gemma-dup.gguf'), 4096, twoDaysAgo);
        await makeFile(path.join(modelsDir, 'Bielik.gguf'), 2048, twoDaysAgo);
        await makeFile(path.join(modelsDir, 'stale.gguf.downloading'), 1024, twoDaysAgo);
        await makeFile(path.join(modelsDir, 'stale.bin.tmp'), 512, twoDaysAgo);
        await makeFile(path.join(modelsDir, 'empty.gguf'), 0, oneHourAgo);
        await makeFile(path.join(modelsDir, 'fresh.gguf.downloading'), 256, oneHourAgo);

        const stats = await getStorageHygieneStats({ userDataDir, modelsDir, currentVersion: '1.6.7', nowMs });
        assert.equal(stats.modelsBytes, 2048);
        assert.equal(stats.reclaimableBreakdown.modelsTemp, 4096);
        assert.equal(stats.reclaimableBreakdown.modelPartials, 1024 + 512);

        const res = await runStorageHygiene({ userDataDir, modelsDir, currentVersion: '1.6.7', nowMs });
        assert.equal(res.freedBytes, 4096 + 1024 + 512);
        assert.equal(fsSync.existsSync(path.join(userDataDir, 'models_temp')), false);
        assert.equal(fsSync.existsSync(path.join(modelsDir, 'Bielik.gguf')), true);
        assert.equal(fsSync.existsSync(path.join(modelsDir, 'fresh.gguf.downloading')), true);
        assert.equal(fsSync.existsSync(path.join(modelsDir, 'stale.gguf.downloading')), false);
        assert.equal(fsSync.existsSync(path.join(modelsDir, 'stale.bin.tmp')), false);
        assert.equal(fsSync.existsSync(path.join(modelsDir, 'empty.gguf')), false);
    });
});

test('protects models_temp and partials when isDownloadingModel is true', async () => {
    await withTempDirs(async ({ userDataDir, modelsDir }) => {
        const old = Date.now() - 48 * 3600 * 1000;
        await makeFile(path.join(userDataDir, 'models_temp', 'active.gguf'), 1024, old);
        await makeFile(path.join(modelsDir, 'active.gguf.downloading'), 1024, old);

        const res = await runStorageHygiene({
            userDataDir,
            modelsDir,
            currentVersion: '1.6.7',
            isDownloadingModel: true,
        });
        assert.equal(res.freedBytes, 0);
        assert.equal(fsSync.existsSync(path.join(userDataDir, 'models_temp', 'active.gguf')), true);
        assert.equal(fsSync.existsSync(path.join(modelsDir, 'active.gguf.downloading')), true);
    });
});

test('prunes old and superseded installers in updates/ while keeping single newest > currentVersion', async () => {
    await withTempDirs(async ({ userDataDir, modelsDir }) => {
        const nowMs = Date.now();
        const old = nowMs - 24 * 3600 * 1000;
        const updatesDir = path.join(userDataDir, 'updates');

        await makeFile(path.join(updatesDir, 'QBrowse-Setup-1.4.2.exe'), 1000, old);
        await makeFile(path.join(updatesDir, 'QBrowse-Setup-1.6.7-x64.exe'), 1200, old);
        await makeFile(path.join(updatesDir, 'QBrowse-Setup-1.6.8-x64.exe'), 1500, old);
        await makeFile(path.join(updatesDir, 'QBrowse-Setup-1.6.9-x64.exe'), 1800, old);
        await makeFile(path.join(updatesDir, 'QBrowse-Setup-1.6.9-x64.exe.blockmap'), 200, old);
        await makeFile(path.join(updatesDir, 'QBrowse-Setup-1.6.9-x64.exe.part'), 300, old);

        const res = await runStorageHygiene({ userDataDir, modelsDir, currentVersion: '1.6.7', nowMs });
        assert.equal(res.categories.updates, 1000 + 1200 + 1500 + 300);
        assert.equal(fsSync.existsSync(path.join(updatesDir, 'QBrowse-Setup-1.4.2.exe')), false);
        assert.equal(fsSync.existsSync(path.join(updatesDir, 'QBrowse-Setup-1.6.7-x64.exe')), false);
        assert.equal(fsSync.existsSync(path.join(updatesDir, 'QBrowse-Setup-1.6.8-x64.exe')), false);
        assert.equal(fsSync.existsSync(path.join(updatesDir, 'QBrowse-Setup-1.6.9-x64.exe.part')), false);
        assert.equal(fsSync.existsSync(path.join(updatesDir, 'QBrowse-Setup-1.6.9-x64.exe')), true);
        assert.equal(fsSync.existsSync(path.join(updatesDir, 'QBrowse-Setup-1.6.9-x64.exe.blockmap')), true);
    });
});

test('cleans Windows qbrowse-updater cache, Crashpad dumps, and stale adblock .tmp files', async () => {
    await withTempDirs(async ({ userDataDir, modelsDir, localAppDataDir }) => {
        const nowMs = Date.now();
        const tenDaysAgo = nowMs - 10 * 24 * 3600 * 1000;
        const twentyDaysAgo = nowMs - 20 * 24 * 3600 * 1000;

        // Windows updater cache with old pending + root installer
        const updaterDir = path.join(localAppDataDir, 'qbrowse-updater');
        await makeFile(path.join(updaterDir, 'pending', 'QBrowse-Setup-1.6.7-x64.exe'), 1000, tenDaysAgo);
        await makeFile(path.join(updaterDir, 'installer.exe'), 2000, tenDaysAgo);

        // Crashpad: 6 recent + 1 very old (20d) -> keep 5 newest recent
        for (let i = 0; i < 6; i++) {
            await makeFile(
                path.join(userDataDir, 'Crashpad', 'reports', `crash-${i}.dmp`),
                100,
                nowMs - (i + 1) * 3600 * 1000
            );
        }
        await makeFile(path.join(userDataDir, 'Crashpad', 'completed', 'ancient.dmp'), 150, twentyDaysAgo);

        // Adblock cache: stale tmp removed, fresh tmp and bin kept
        await makeFile(path.join(userDataDir, 'adblock_cache', 'old.bin.tmp'), 400, tenDaysAgo);
        await makeFile(path.join(userDataDir, 'adblock_cache', 'fresh.bin.tmp'), 400, nowMs - 1000);
        await makeFile(path.join(userDataDir, 'adblock_cache', 'engine.bin'), 800, tenDaysAgo);

        const res = await runStorageHygiene({
            userDataDir,
            modelsDir,
            localAppDataDir,
            currentVersion: '1.6.7',
            platform: 'win32',
            nowMs,
        });
        assert.equal(res.categories.updaterCache, 3000);
        assert.equal(res.categories.crashpad, 250);
        assert.equal(res.categories.adblockTemp, 400);
        assert.equal(fsSync.existsSync(path.join(updaterDir, 'installer.exe')), false);
        assert.equal(fsSync.existsSync(path.join(userDataDir, 'Crashpad', 'reports', 'crash-0.dmp')), true);
        assert.equal(fsSync.existsSync(path.join(userDataDir, 'Crashpad', 'reports', 'crash-4.dmp')), true);
        assert.equal(fsSync.existsSync(path.join(userDataDir, 'Crashpad', 'reports', 'crash-5.dmp')), false);
        assert.equal(fsSync.existsSync(path.join(userDataDir, 'Crashpad', 'completed', 'ancient.dmp')), false);
        assert.equal(fsSync.existsSync(path.join(userDataDir, 'adblock_cache', 'fresh.bin.tmp')), true);
        assert.equal(fsSync.existsSync(path.join(userDataDir, 'adblock_cache', 'engine.bin')), true);
    });
});

test('pruneOldUpdatesInDir keeps newly downloaded installer and removes older ones', async () => {
    await withTempDirs(async ({ userDataDir }) => {
        const updatesDir = path.join(userDataDir, 'updates');
        await makeFile(path.join(updatesDir, 'QBrowse-Setup-1.6.6-x64.exe'), 100);
        await makeFile(path.join(updatesDir, 'QBrowse-Setup-1.6.8-x64.exe'), 200);
        await makeFile(path.join(updatesDir, 'QBrowse-Setup-1.6.9-x64.exe'), 300);

        const res = await pruneOldUpdatesInDir(updatesDir, 'QBrowse-Setup-1.6.9-x64.exe', '1.6.7');
        assert.equal(res.freedBytes, 300);
        assert.equal(fsSync.existsSync(path.join(updatesDir, 'QBrowse-Setup-1.6.6-x64.exe')), false);
        assert.equal(fsSync.existsSync(path.join(updatesDir, 'QBrowse-Setup-1.6.8-x64.exe')), false);
        assert.equal(fsSync.existsSync(path.join(updatesDir, 'QBrowse-Setup-1.6.9-x64.exe')), true);
    });
});

console.log('Running storage hygiene unit tests...');
for (const { name, fn } of tests) {
    await fn();
    console.log(`  PASS: ${name}`);
}
console.log(`${tests.length} storage hygiene tests passed.`);
