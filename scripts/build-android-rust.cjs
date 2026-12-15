const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const RUST_MANIFEST = path.join(ROOT, 'rust', 'Cargo.toml');
const JNI_LIBS_DIR = path.join(ROOT, 'android', 'app', 'src', 'main', 'jniLibs');

function resolveNdkHome() {
  for (const key of ['ANDROID_NDK_HOME', 'ANDROID_NDK_ROOT', 'NDK_HOME']) {
    if (process.env[key] && fs.existsSync(process.env[key])) {
      return process.env[key];
    }
  }
  const sdkRoot =
    process.env.ANDROID_HOME ||
    process.env.ANDROID_SDK_ROOT ||
    (process.platform === 'win32'
      ? path.join(process.env.LOCALAPPDATA || '', 'Android', 'Sdk')
      : path.join(process.env.HOME || '', 'Android', 'Sdk'));
  const ndkRoot = path.join(sdkRoot, 'ndk');
  if (fs.existsSync(ndkRoot)) {
    const versions = fs
      .readdirSync(ndkRoot)
      .filter((d) => fs.statSync(path.join(ndkRoot, d)).isDirectory())
      .sort()
      .reverse();
    if (versions.length > 0) {
      return path.join(ndkRoot, versions[0]);
    }
  }
  return null;
}

function main() {
  const ndkHome = resolveNdkHome();
  if (!ndkHome) {
    console.error('[build-android-rust] Android NDK not found. Install via `android sdk install ndk/27.3.13750724`.');
    process.exit(1);
  }

  fs.mkdirSync(JNI_LIBS_DIR, { recursive: true });
  const env = {
    ...process.env,
    ANDROID_NDK_HOME: ndkHome,
    ANDROID_NDK_ROOT: ndkHome,
  };

  const args = [
    'ndk',
    '-t',
    'arm64-v8a',
    '-t',
    'x86_64',
    '-P',
    '26',
    '-o',
    JNI_LIBS_DIR,
    'build',
    '--profile',
    'release-mobile',
    '-p',
    'qbrowse-mobile-ffi',
  ];

  console.log(`[build-android-rust] Using NDK: ${ndkHome}`);
  console.log(`[build-android-rust] Running: cargo ${args.join(' ')}`);

  const res = spawnSync('cargo', args, {
    cwd: path.join(ROOT, 'rust'),
    stdio: 'inherit',
    env,
  });

  if (res.status !== 0) {
    process.exit(res.status || 1);
  }
  console.log(`[build-android-rust] Built JNI libs into ${JNI_LIBS_DIR}`);
}

main();
