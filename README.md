<div align="center">
  <img src="icon.png" alt="QBrowse" width="96" height="96" />
  <h1>QBrowse</h1>
  <p>Chromium/Electron desktop browser with an in-process Rust (<code>napi-rs</code>) native core, plus an Android companion app sharing Rust crates via JNI.</p>

  [![Release](https://img.shields.io/badge/Release-v1.7.0-blue.svg)](https://github.com/Qu-Bi/QBrowse/releases/tag/v1.7.0)
  [![Platforms](https://img.shields.io/badge/Platforms-Windows%20%7C%20Linux%20%7C%20macOS-lightgrey.svg)](#downloads)
  [![WinGet](https://img.shields.io/badge/WinGet-QuBI.QBrowse-0078D4.svg)](#windows)
  [![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

  <p>
    <a href="#preview">Preview</a> ·
    <a href="#feature-overview">Features</a> ·
    <a href="#architecture-and-workspace-layout">Architecture</a> ·
    <a href="#key-shortcuts">Shortcuts</a> ·
    <a href="#downloads">Downloads</a> ·
    <a href="#building-from-source-and-tests">Build & Tests</a>
  </p>
</div>

---

## Preview

<p align="center">
  <img src="docs/screenshots/hero-desktop.png" alt="QBrowse Desktop — Liquid Glass Workspace" width="100%" />
</p>

---

## Feature Overview

### Workspaces, Tabs, and Layouts
- **Isolated Spaces**: Separate persistent Chromium partitions (cookies, cache, and storage) per workspace (`Personal`, `Work`, or custom spaces), alongside ephemeral `Ghost` and `Tor` spaces that leave no history or site permissions on disk.
- **Tab Management**: Tab Folders, drag-and-drop Pinned Apps with stacked popups, Split View (2-column, 2-row, 2x2 quad, and pane swapping), Tab Map (`Ctrl+E`), and a `Ctrl+Tab` switcher with space context.
- **Configurable Chrome & Presets**: Sidebar modes (`Classic`, `Floating`, `Hidden`), Top Tabs strip, 7 layout presets (`Balanced`, `Developer`, `Modern Arc`, `Ergonomic Flow`, `Minimal Focus`, `Privacy Sentinel`, `Horizon`), and Preset Studio.
- **Personalization & i18n**: Home page customization (clock style/format, greeting, quick links), custom wallpapers, custom fonts, and 12 UI languages (`de`, `en`, `es`, `fr`, `it`, `ja`, `ko`, `pl`, `pt`, `ru`, `uk`, `zh`).
- **Desktop Web Apps (PWAs)**: Install websites as standalone desktop apps with isolated windows, custom icons, saved per-app window bounds, and a dedicated Web Apps manager in Settings.

### Privacy, Shield, and Tor
- **Rust Shield (`qbrowse-shield`)**: Network-level `adblock-rust` filtering with custom filter list imports, CNAME uncloaking, third-party tracking cookie stripping (with SSO/first-party allowlisting), HTTPS-Only upgrades, cosmetic rule injection, and per-site toggles.
- **Built-in Tor (`qbrowse-tor`)**: On-demand Tor process isolated to the Tor space, with bootstrap tracking, live 3-hop circuit inspection (Guard, Middle, Exit node IP and country), SOCKS5h exit IP verification, and `NEWNYM` circuit rotation.
- **Site Controls**: Per-origin permission persistence in SQLite, cookie inspector, and a glass device chooser for WebHID, WebUSB, WebSerial, and WebBluetooth devices.

### Extensions and Userscripts
- **Chrome Extensions (`qbrowse-extensions`)**: Install from the Chrome Web Store via CRX2/CRX3 parsing and Zip-Slip-safe extraction, or load unpacked directories in Developer Mode with Service Worker inspection. Supports MV2 and MV3 APIs including `declarativeNetRequest` (uBlock Origin Lite), `chrome.userScripts`, `chrome.cookies`, `chrome.storage`, and extension popout windows.
- **Native Userscripts Engine**: Built-in `.user.js` runtime supporting `GM_*` and `GM.*` APIs, `@require` and `@resource` caching, `GM_xmlhttpRequest`, `@run-at` timing, per-script `@match`/`@exclude` overrides, and cross-tab `GM_setValue`/`GM_getTabs` synchronization. Includes one-click install previews for GreasyFork, OpenUserJS, and GitHub with a `QBrowse | Extension | Ask` routing setting.

### Page Tools, Viewers, and Tool Hub
- **Site Colors Studio**: Per-domain color palettes applied via RAF-batched bucket stylesheets in Whole Site or Pick Element mode, covering backgrounds, text, borders, selections, and form controls.
- **Smart Dark Reader**: Dynamic dark theme injection with native-dark page detection, URL anti-flicker locking, media exclusion, and a per-domain whitelist.
- **Reading & Annotation Tools**: Article extraction and sanitized Reader Mode (`qbrowse-reader` + `@mozilla/readability`), local Read Aloud TTS, Element Eraser, persistent page highlighter and sticky annotations, and a Screenshot/Snipping bar.
- **Built-in Viewers**: Integrated PDF viewer (`pdfjs-dist`) and local file, directory, and media server (`qbrowse-media`) supporting range streaming and path autocomplete.
- **Tool Hub & GitHub Work Mode**: Right-hand drawer housing space-scoped Notes, Clipboard history, Local AI chat, concurrent Downloads with speed graphs, and Torrents, plus live GitHub PR and issue tracking (`qbrowse-github`).

### Built-in BitTorrent Client
- Native Rust BitTorrent engine (`qbrowse-torrent` backed by `librqbit`) integrated into Tool Hub.
- Supports magnet links and `.torrent` files, DHT, LSD, UPnP, uTP, bandwidth limits, proxy and blocklist configuration, fastresume persistence, live speed graphs, and per-torrent Files, Peers, and Info tabs.

### Local AI
- Managed local `llama.cpp` server with configurable CPU threads, context size, GPU offload layers (`-ngl`), and sampling temperature.
- Built-in model presets for Gemma 4 E2B (with vision `mmproj`), Gemma 4 E4B (with vision), Qwen 3.5 4B (with vision), and Bielik 11B v3.1, plus custom GGUF and `mmproj` file selection.
- Supports image paste, PDF and DOCX text extraction (`qbrowse-ai`), local Whisper speech-to-text and TTS (`@xenova/transformers`), and optional DuckDuckGo search context.

### QVault and QSync
- **QVault (`qbrowse-vault`)**: Local AES-256-GCM credential vault with master password, PIN lockout protection, Windows Hello biometric unlock, TOTP 2FA code generation, WebAuthn hardware security key / passkey support (`qbrowse-sys`), and CSV/JSON import from Bitwarden, Proton Pass, 1Password, Chrome, and Firefox.
- **QSync (`qbrowse-sync`)**: Client-side AES-256-GCM encryption with PBKDF2-HMAC-SHA256 (100,000 iterations) and Brotli compression before upload. Syncs spaces, bookmarks, vault entries, extensions, userscripts, custom fonts, and settings, alongside portable `.qsync` backups and a sign-out local data wipe option.

### Android Companion App (Alpha)
- Native Kotlin and Jetpack Compose browser in [`android/`](android/) sharing `qbrowse-shield`, `qbrowse-reader`, `qbrowse-sync`, `qbrowse-vault`, and `qbrowse-torrent` through the `qbrowse-mobile-ffi` JNI bridge.

---

## Architecture and Workspace Layout

```text
├── src/            React + Tailwind + Zustand renderer UI, i18n bundles, and page utilities
├── electron/       Electron main process, preloads, MV3 shims, and napi-rs bridge
├── rust/crates/    15-crate Rust workspace compiled into native desktop & Android libraries
├── android/        Kotlin / Jetpack Compose Android client and Gradle project
├── scripts/        Build scripts for Rust N-API, Android JNI, preloads, WinGet, and installer
└── tests/          Rust core parity suite (plus test_linux_updater.cjs in repo root)
```

### Rust Crates (`rust/Cargo.toml`)

| Crate | Responsibility |
| :--- | :--- |
| [`qbrowse-storage`](rust/crates/qbrowse-storage) | SQLite WAL + FTS5 history, bookmarks, search bangs, site permissions, and settings |
| [`qbrowse-sync`](rust/crates/qbrowse-sync) | Client-side AES-256-GCM encryption, PBKDF2 key derivation, and Brotli compression |
| [`qbrowse-shield`](rust/crates/qbrowse-shield) | `adblock-rust` filtering, CNAME uncloaking, header/cookie stripping, HTTPS upgrades, and dark mode heuristics |
| [`qbrowse-reader`](rust/crates/qbrowse-reader) | Article extraction, HTML sanitization (`ammonia`), and TTS block segmentation |
| [`qbrowse-github`](rust/crates/qbrowse-github) | GitHub API and Work Mode helpers for live PR and issue tracking |
| [`qbrowse-vault`](rust/crates/qbrowse-vault) | AES-256-GCM vault crypto, TOTP, passkeys, Windows Hello, and multi-format CSV/JSON importers |
| [`qbrowse-media`](rust/crates/qbrowse-media) | Directory listing, path autocomplete, file hashing, GIF parsing, and range-request serving |
| [`qbrowse-sys`](rust/crates/qbrowse-sys) | Windows WebAuthn/system APIs, telemetry, semver parsing, and Linux package/AppImage update helpers |
| [`qbrowse-ai`](rust/crates/qbrowse-ai) | PDF (`lopdf`) and DOCX text extraction, OCR helpers, resumable model downloads, and `llama.cpp` health checks |
| [`qbrowse-tor`](rust/crates/qbrowse-tor) | Tor bundle extraction, `torrc` generation, control port circuit/bootstrap inspection, and `NEWNYM` rotation |
| [`qbrowse-torrent`](rust/crates/qbrowse-torrent) | Native BitTorrent session, magnet/file ingestion, peer/file inspection, and bandwidth controls |
| [`qbrowse-extensions`](rust/crates/qbrowse-extensions) | CRX2/CRX3 header parsing, Zip-Slip-safe archive extraction, and manifest/i18n inspection |
| [`qbrowse-napi`](rust/crates/qbrowse-napi) | `napi-rs` bindings exposing the desktop Rust subsystems to Electron |
| [`qbrowse-mobile-ffi`](rust/crates/qbrowse-mobile-ffi) | JNI bindings exposing shield, reader, sync, vault, and torrent crates to Android |
| [`qbrowse-installer`](rust/crates/qbrowse-installer) | Standalone Windows native web installer (`QBrowse-Web-Setup.exe`) with SHA-512 verification |

---

## Key Shortcuts

Shortcuts are customizable in Settings. Selected defaults from [`src/utils/shortcutRegistry.js`](src/utils/shortcutRegistry.js) (`Ctrl` maps to `Cmd` on macOS):

| Shortcut | Action |
| :--- | :--- |
| `Ctrl+K` / `Ctrl+L` | Open Command Omnibox / Focus Address Bar |
| `Ctrl+B` / `Ctrl+J` | Toggle Sidebar / Toggle Tool Hub |
| `Ctrl+\` / `Ctrl+Shift+\` | Toggle Split View / Cycle 2-Col, 2-Row, 2x2 Layout |
| `Ctrl+Alt+\` | Swap Split Panes |
| `Ctrl+E` | Open Tab Map (Mission Control) |
| `Ctrl+Alt+R` | Toggle Reader Mode |
| `Ctrl+Shift+P` | Open Site Recolor Studio |
| `Ctrl+Shift+X` | Toggle Element Eraser |
| `Ctrl+Shift+S` | Open Screenshot & Snipping Bar |
| `Alt+R` | Toggle Read Aloud Assistant |
| `Ctrl+Alt+F` | Toggle Frameless / Zen Mode |
| `Ctrl+Shift+N` | New Private / Tor Window |

---

## Downloads

Prebuilt installers and packages are published on [GitHub Releases](https://github.com/Qu-Bi/QBrowse/releases/latest).

| Platform | Recommended | Alternatives / Package Manager |
| :--- | :--- | :--- |
| **Windows** (`x64`) | **Web Installer** (`QBrowse-Web-Setup-*.exe`) — native Rust installer with SHA-512 verification | **Offline Installer** (`QBrowse-Setup-*-x64.exe`) · `winget install QuBI.QBrowse` |
| **macOS** (Apple Silicon) | **DMG** (`QBrowse-*-arm64.dmg`) — Touch ID support for QVault | `brew install --cask --no-quarantine qu-bi/tap/qbrowse` |
| **Linux** (`x64`) | **`.deb`** (Debian/Ubuntu/Kali) · **`.AppImage`** (universal, atomic auto-updates) | **`.rpm`** (Fedora/RHEL/openSUSE) · **`.pacman`** (Arch/Manjaro/EndeavourOS; AUR `qbrowse-bin` coming soon) |

> **macOS Gatekeeper note:** Builds are currently **ad-hoc signed** (no Apple Developer ID notarization). After dragging `QBrowse.app` into `/Applications`, run this once in Terminal if macOS Gatekeeper reports it as damaged or unverified:
> ```bash
> xattr -cr /Applications/QBrowse.app
> ```
>
> **In the GitHub Assets list:** You can ignore `.yml`, `.blockmap`, and macOS `.zip` files — those are used automatically by the in-app updater.

---

## Building from Source and Tests

### Prerequisites
- **Node.js 22+** and `npm`
- **Rust toolchain** (stable via `rustup`)
  - **Windows**: Visual Studio Build Tools with MSVC C++ workload
  - **Linux**: `build-essential` and `pkg-config` (`libarchive-tools` and `rpm` required when packaging Linux installers)

### Development & Packaging

```bash
git clone https://github.com/Qu-Bi/QBrowse.git
cd QBrowse
npm install

# Run in development (builds Rust N-API module, preloads, Vite dev server, and Electron)
npm run electron:dev

# Or build everything and launch production bundle
npm run electron:start
```

Build individual targets:

```bash
npm run build:rust       # Compile Rust N-API library into electron/native/
npm run build:win        # Package Windows NSIS offline installer
npm run build:installer  # Compile custom Rust Web Installer (Windows)
npm run build:linux      # Package Linux .AppImage, .deb, .rpm, and .pacman
npm run build:mac        # Package macOS Apple Silicon (arm64) .dmg and .zip
```

### Tests

```bash
cargo test --workspace --release --manifest-path rust/Cargo.toml
node tests/verify_rust_parity.cjs
node test_linux_updater.cjs
```

---

## Security and License

- **Security Policy**: Supported versions and private vulnerability reporting instructions are in [SECURITY.md](SECURITY.md).
- **License**: [MIT License](LICENSE).
