# Contributing to QBrowse

Thank you for your interest in contributing to **QBrowse**! Whether you are reporting a bug, proposing a feature, improving translations, or submitting a pull request, your help is appreciated.

## Ways to Contribute

- **Report Bugs:** Open an issue using the [Bug Report template](.github/ISSUE_TEMPLATE/bug_report.yml).
- **Suggest Features:** Open an issue using the [Feature Request template](.github/ISSUE_TEMPLATE/feature_request.yml).
- **Submit Code or Docs:** Fork the repository, make your changes on a branch, and open a pull request.
- **Translations:** Help keep our 12 supported locales (`de`, `en`, `es`, `fr`, `it`, `ja`, `ko`, `pl`, `pt`, `ru`, `uk`, `zh`) accurate and up to date in `src/i18n/`.

> **Security Vulnerabilities:** Please do **not** open a public issue for security bugs. Follow the instructions in [SECURITY.md](SECURITY.md) instead.

---

## Repository Layout

```text
├── src/            React 18 + Tailwind CSS + Zustand desktop UI & i18n
├── electron/       Electron main process, preloads, MV3 shims, and napi-rs bridge
├── rust/crates/    Shared Rust workspace (desktop N-API & Android JNI crates)
├── android/        Native Kotlin + Jetpack Compose Android companion app
├── scripts/        Build scripts for Rust, preloads, installers, and WinGet
└── tests/          Cross-platform Rust core parity tests
```

---

## Prerequisites

- **Node.js 22+** and `npm`
- **Rust toolchain** (stable via `rustup`)
  - **Windows:** Visual Studio Build Tools with the MSVC C++ workload
  - **Linux:** `build-essential`, `pkg-config` (`libarchive-tools` and `rpm` for Linux packaging)
- **Android (optional):** Android Studio / JDK 17+ for `android/` changes

---

## Getting Started

```bash
git clone https://github.com/Qu-Bi/QBrowse.git
cd QBrowse
npm install

# Run desktop app in development (builds Rust N-API, preloads, Vite dev server, Electron)
npm run electron:dev

# Or build production bundles and start Electron
npm run electron:start
```

---

## Verification & Tests

Run the checks relevant to the areas you modified before opening a pull request:

```bash
# Full desktop build (Rust + preload + Vite)
npm run build

# Individual desktop steps
npm run build:rust
npm run build:preload

# Rust workspace unit tests
cargo test --workspace --release --manifest-path rust/Cargo.toml

# Parity & Linux updater tests
node tests/verify_rust_parity.cjs
node test_linux_updater.cjs
```

For Android changes:

```bash
./android/gradlew -p android testDebugUnitTest assembleDebug --no-daemon
```

---

## Code & Design Conventions

- **Liquid Glass Surfaces:** Keep overlays, menus, popovers, and dialogs consistent with QBrowse's Liquid Glass helpers (`src/utils/liquidGlassStyles.js` on Desktop, `GlassSheetContainer` / `GlassModalDialog` on Android) rather than flat opaque popups or native browser dialogs.
- **Theme & Accent Parity:** Support both Light and Dark themes (`isBright` / `.theme-light` and dynamic `--accent` CSS variables on Desktop; `SurfaceMode.LIQUID_GLASS`, `ECO`, and `AMOLED` on Android).
- **Internationalization:** Route new user-facing desktop strings through `useTranslation()` (`src/i18n/index.js`).
- **Privacy First & QSync Compatibility:** Respect Space isolation (`Personal`, `Work`, `Ghost`, `Tor`) and keep QSync envelope changes compatible across Desktop and Android.

---

## Pull Request Process

1. Create a focused branch from `main` (e.g. `fix/zoom-scroll` or `feat/pwa-shortcuts`).
2. Keep commits clear and scoped to a single change.
3. Run the relevant build and test checks above.
4. Open a pull request against `main` and fill out the [PR template](.github/PULL_REQUEST_TEMPLATE.md).
5. Participate respectfully according to our [Code of Conduct](CODE_OF_CONDUCT.md).
