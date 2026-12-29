'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const OUTPUT_DIR = path.join(ROOT, 'dist_electron_perf');

function main() {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
    const version = pkg.version || '0.0.0';

    console.log(`[perf-debug-build] Building QBrowse PerfDebug v${version} (portable Windows x64)...`);
    execSync('npm run build', { cwd: ROOT, stdio: 'inherit' });

    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qbrowse-perf-build-'));
    const tempFlagFile = path.join(tempDir, 'perf-debug-mode.json');
    const tempConfigPath = path.join(tempDir, 'electron-builder.perf.json');

    const flagPayload = {
        enabled: true,
        profile: 'weak-pc-diagnostic',
        version,
        builtAt: new Date().toISOString(),
    };
    fs.writeFileSync(tempFlagFile, JSON.stringify(flagPayload, null, 2), 'utf8');

    const baseBuild = JSON.parse(JSON.stringify(pkg.build || {}));
    const perfBuildConfig = {
        ...baseBuild,
        publish: null,
        directories: {
            ...(baseBuild.directories || {}),
            output: OUTPUT_DIR,
        },
        extraResources: [
            ...(Array.isArray(baseBuild.extraResources) ? baseBuild.extraResources : []),
            {
                from: tempFlagFile,
                to: 'perf-debug-mode.json',
            },
        ],
        win: {
            ...(baseBuild.win || {}),
            target: [
                {
                    target: 'portable',
                    arch: ['x64'],
                },
            ],
        },
        portable: {
            artifactName: 'QBrowse-PerfDebug-${version}-x64.exe',
        },
    };
    fs.writeFileSync(tempConfigPath, JSON.stringify(perfBuildConfig, null, 2), 'utf8');

    try {
        execSync(
            `npx electron-builder build --win portable --x64 --publish never --config "${tempConfigPath}"`,
            { cwd: ROOT, stdio: 'inherit' }
        );
    } finally {
        try {
            fs.rmSync(tempDir, { recursive: true, force: true });
        } catch (_) {}
    }

    const expectedExe = path.join(OUTPUT_DIR, `QBrowse-PerfDebug-${version}-x64.exe`);
    if (!fs.existsSync(expectedExe)) {
        throw new Error(`Expected portable executable was not created: ${expectedExe}`);
    }
    const sizeMB = (fs.statSync(expectedExe).size / (1024 * 1024)).toFixed(1);
    console.log(`[perf-debug-build] SUCCESS: ${expectedExe} (${sizeMB} MB)`);
}

main();
