'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'website', 'public', 'showcase');
const RESULT_PREFIX = 'QBROWSE_SHOWCASE_RESULT:';

function main() {
    const distIndex = path.join(ROOT, 'dist', 'index.html');
    if (!fs.existsSync(distIndex)) {
        console.log('[showcase] dist/index.html missing — running npx vite build...');
        const build = spawnSync('npx', ['vite', 'build'], { cwd: ROOT, stdio: 'inherit', shell: true });
        if (build.status !== 0) process.exit(build.status || 1);
    }

    const electronBinary = require('electron');
    const tempUserData = fs.mkdtempSync(path.join(os.tmpdir(), 'qbrowse-showcase-'));

    const env = {
        ...process.env,
        QBROWSE_SHOWCASE_CAPTURE: '1',
        QBROWSE_SHOWCASE_USER_DATA: tempUserData,
        QBROWSE_SHOWCASE_OUT_DIR: OUT_DIR
    };

    console.log(`[showcase] Launching isolated QBrowse -> ${OUT_DIR}`);
    let res;
    try {
        res = spawnSync(electronBinary, ['.'], {
            cwd: ROOT,
            env,
            encoding: 'utf8',
            timeout: 90000,
            maxBuffer: 10 * 1024 * 1024
        });
    } finally {
        try {
            fs.rmSync(tempUserData, { recursive: true, force: true });
        } catch (_) {}
    }

    const stdout = res.stdout || '';
    const stderr = res.stderr || '';
    if (stdout.trim()) console.log(stdout.trim());
    if (stderr.trim()) console.error(stderr.trim());

    if (res.error) {
        console.error(`[showcase] Spawn error: ${res.error.message}`);
        process.exit(1);
    }

    const line = stdout.split(/\r?\n/).find((l) => l.startsWith(RESULT_PREFIX));
    if (!line) {
        console.error(`[showcase] Missing ${RESULT_PREFIX} (exit ${res.status}).`);
        process.exit(1);
    }

    const result = JSON.parse(line.slice(RESULT_PREFIX.length));
    if (!result.ok) {
        console.error(`[showcase] Capture failed: ${result.error}`);
        process.exit(1);
    }

    console.log(`[showcase] Captured ${result.captured.length} clean screenshots:`);
    for (const item of result.captured) {
        console.log(`  - ${item.filename} (${item.width}x${item.height}, ${(item.bytes / 1024).toFixed(0)} KB)`);
    }
}

main();
