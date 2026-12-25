'use strict';

const path = require('path');
const fs = require('fs');
const { execFileSync } = require('child_process');

/**
 * Ad-hoc code-signs the macOS .app bundle on Apple Silicon when no Apple Developer
 * signing certificate (CSC_LINK) is configured. Apple Silicon refuses to launch
 * completely unsigned Mach-O binaries; ad-hoc signing (`--sign -`) allows launching
 * after clearing the Gatekeeper quarantine attribute (`xattr -cr`).
 */
exports.default = async function afterSign(context) {
  if (context.electronPlatformName !== 'darwin') {
    return;
  }

  // Never override real Developer ID signing when a certificate is provided.
  if (process.env.CSC_LINK) {
    console.log('[macos-adhoc-sign] CSC_LINK detected; keeping Developer ID signature.');
    return;
  }

  const appName = context.packager.appInfo.productFilename;
  const appPath = path.join(context.appOutDir, `${appName}.app`);

  if (!fs.existsSync(appPath)) {
    throw new Error(`[macos-adhoc-sign] App bundle not found at: ${appPath}`);
  }

  console.log(`[macos-adhoc-sign] Applying ad-hoc signature to ${appPath}...`);
  execFileSync('codesign', ['--force', '--deep', '--sign', '-', appPath], {
    stdio: 'inherit',
  });
  console.log('[macos-adhoc-sign] Ad-hoc signature applied successfully.');
};
