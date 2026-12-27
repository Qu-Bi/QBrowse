'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const RESULT_PREFIX = 'QBROWSE_SMOKE_RESULT:';

function writeStepSummary(markdown) {
  const summaryPath = process.env.GITHUB_STEP_SUMMARY;
  if (!summaryPath) return;
  try {
    fs.appendFileSync(summaryPath, `${markdown}\n`, 'utf8');
  } catch (_) {}
}

function main() {
  const electronBinary = require('electron');
  const tempUserData = fs.mkdtempSync(path.join(os.tmpdir(), 'qbrowse-smoke-'));
  const useXvfb = process.platform === 'linux' && (!process.env.DISPLAY || process.env.CI === 'true');

  const electronArgs = ['.'];
  if (process.platform === 'linux' && (process.env.CI === 'true' || useXvfb)) {
    electronArgs.unshift('--no-sandbox');
  }

  let command = electronBinary;
  let args = electronArgs;
  if (useXvfb) {
    command = 'xvfb-run';
    args = ['--auto-servernum', '--server-args=-screen 0 1280x800x24', electronBinary, ...electronArgs];
  }

  const env = {
    ...process.env,
    QBROWSE_SMOKE_TEST: '1',
    QBROWSE_SMOKE_USER_DATA: tempUserData
  };

  console.log(`[smoke-test] Running: ${command} ${args.join(' ')}`);
  let res;
  try {
    res = spawnSync(command, args, {
      cwd: ROOT,
      env,
      encoding: 'utf8',
      timeout: 45000,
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
    console.error(`[smoke-test] Spawn error: ${res.error.message}`);
    process.exit(1);
  }

  const lines = stdout.split(/\r?\n/);
  const resultLine = lines.find((line) => line.startsWith(RESULT_PREFIX));
  if (!resultLine) {
    console.error(`[smoke-test] Missing ${RESULT_PREFIX} payload (exit status: ${res.status}, signal: ${res.signal || 'none'}).`);
    process.exit(1);
  }

  let result;
  try {
    result = JSON.parse(resultLine.slice(RESULT_PREFIX.length));
  } catch (err) {
    console.error(`[smoke-test] Failed to parse smoke result JSON: ${err.message}`);
    process.exit(1);
  }

  const summaryLine = `Electron v${result.electronVersion} | Chromium ${result.chromeVersion} | Rust N-API: ${result.rustAvailable ? 'OK' : 'FAIL'} | UI: ${result.uiRendered ? 'OK' : 'FAIL'} | Preload: ${result.preloadOk ? 'OK' : 'FAIL'} | WebView: ${result.webviewReady ? 'OK' : `FAIL (${result.webviewDetail})`} | Errors: ${(result.smokeErrors || []).length} | RAM: ${result.totalWorkingSetMB} MB | ${result.elapsedMs} ms`;
  console.log(`[smoke-test] ${summaryLine}`);

  writeStepSummary([
    '### Electron Runtime Smoke Test',
    `- **Status:** ${result.smokeOk ? 'PASS' : 'FAIL'}`,
    `- **Runtime:** Electron \`v${result.electronVersion}\` · Chromium \`${result.chromeVersion}\` · Node \`v${result.nodeVersion}\``,
    `- **Checks:** Rust N-API \`${result.rustAvailable}\` · UI \`${result.uiRendered}\` · Preload \`${result.preloadOk}\` · WebView \`${result.webviewReady}\` (\`${result.webviewDetail}\`)`,
    `- **Errors:** ${(result.smokeErrors || []).length === 0 ? 'None' : result.smokeErrors.join('; ')}`
  ].join('\n'));

  if (!result.smokeOk || res.status !== 0) {
    process.exit(1);
  }
}

main();
