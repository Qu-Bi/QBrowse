'use strict';

const fs = require('fs');
const path = require('path');

function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

function waitForMainWindow(BrowserWindow, getMainWindow) {
    return new Promise((resolve) => {
        const deadline = Date.now() + 20000;
        const check = () => {
            const mw = typeof getMainWindow === 'function' ? getMainWindow() : null;
            const win = mw && !mw.isDestroyed()
                ? mw
                : BrowserWindow.getAllWindows().find((w) => w && !w.isDestroyed());
            if (win && win.webContents && !win.webContents.isDestroyed()) {
                if (!win.webContents.isLoading()) {
                    return resolve(win);
                }
                let settled = false;
                const finish = () => {
                    if (settled) return;
                    settled = true;
                    resolve(win);
                };
                win.webContents.once('did-finish-load', finish);
                win.webContents.once('did-fail-load', finish);
                setTimeout(finish, Math.max(500, deadline - Date.now()));
                return;
            }
            if (Date.now() >= deadline) return resolve(null);
            setTimeout(check, 150);
        };
        check();
    });
}

async function captureFrame(win, outDir, filename) {
    const img = await win.webContents.capturePage();
    if (!img || img.isEmpty()) {
        throw new Error(`Captured empty image for ${filename}`);
    }
    const png = img.toPNG();
    const outPath = path.join(outDir, filename);
    fs.writeFileSync(outPath, png);
    const size = img.getSize();
    return { filename, width: size.width, height: size.height, bytes: png.length };
}

async function runShowcaseCapture({ app, BrowserWindow, getMainWindow }) {
    const outDir = process.env.QBROWSE_SHOWCASE_OUT_DIR
        ? path.resolve(process.env.QBROWSE_SHOWCASE_OUT_DIR)
        : path.resolve(__dirname, '../../website/public/showcase');

    fs.mkdirSync(outDir, { recursive: true });
    const captured = [];
    let ok = false;

    try {
        const win = await waitForMainWindow(BrowserWindow, getMainWindow);
        if (!win) {
            throw new Error('Main window did not become ready in time');
        }

        win.setContentSize(1440, 900);
        win.center();
        win.show();
        win.focus();

        // Wait for React hydration, fonts, and Twilight Liquid Glass wallpaper decode
        await sleep(1600);

        // Clean stale unused captures so website shows the right screenshot or interactive mockup
        for (const stale of ['spaces-split.png', 'settings-glass.png', 'toolhub-ai.png', 'torrent-hub.png']) {
            try { fs.unlinkSync(path.join(outDir, stale)); } catch (_) {}
        }

        // Seed clean default showcase state (no quick links, no greeting, classic sidebar)
        await win.webContents.executeJavaScript(`
            (() => {
                try {
                    localStorage.setItem('qbrowse_setup_complete', 'true');
                    localStorage.setItem('qbrowse_tutorial_done', 'true');
                    localStorage.setItem('qbrowse_dismiss_default_browser', 'true');
                } catch (_) {}

                const ui = window.__uiStore?.getState?.();
                const tab = window.__tabStore?.getState?.();

                if (ui) {
                    ui.finishBoot?.();
                    ui.completeFirstBoot?.();
                    ui.setSetupComplete?.(true);
                    ui.setTutorialDone?.(true);
                    ui.closeModal?.(true);
                    ui.closePopover?.();
                    ui.setIsRightPanelOpen?.(false);
                    ui.closeTabMap?.(true);
                    ui.closeReaderMode?.(true);
                    ui.setTheme?.('dark');
                    ui.setSettingsBatch?.({
                        customWallpaper: null,
                        sidebarStyle: 'classic',
                        homeShowClock: true,
                        homeShowDate: true,
                        homeShowSearchBar: true,
                        homeShowGreeting: false,
                        homeShowQuickLinks: false,
                        tabPresentation: 'pills',
                        adblockBrowserNags: true,
                        adblockAnnoyances: true
                    });
                }

                if (tab) {
                    const now = Date.now();
                    tab.setActiveSpace?.('personal');
                    tab.setPrivateTabs?.([
                        { id: 'sc-home', title: 'New Tab', url: 'about:blank', active: true, lastActiveAt: now },
                        { id: 'sc-arch', title: 'QBrowse Architecture', url: 'about:blank', active: false, lastActiveAt: now - 10000 },
                        { id: 'sc-rust', title: 'Rust Shield Specs', url: 'about:blank', active: false, lastActiveAt: now - 20000 },
                        { id: 'sc-design', title: 'Liquid Glass System', url: 'about:blank', active: false, lastActiveAt: now - 30000 }
                    ]);
                    tab.setWorkTabs?.([
                        { id: 'sc-pr', title: 'PR #128 · Shield Nags', url: 'about:blank', active: true, lastActiveAt: now },
                        { id: 'sc-ci', title: 'CI Build Pipeline', url: 'about:blank', active: false, lastActiveAt: now - 5000 }
                    ]);
                }
            })()
        `, true);

        await sleep(1200);

        // 1. Hero — Clean default Home Screen (classic sidebar, NO bookmarks, NO greeting)
        captured.push(await captureFrame(win, outDir, 'hero-desktop.png'));

        // 2. Story 01 — Rich Tab Map showing all 4 isolated Spaces framed cleanly
        await win.webContents.executeJavaScript(`
            (() => {
                const mkThumb = (title, sub, accent, layoutType) => {
                    const header = '<rect x="0" y="0" width="280" height="18" fill="rgba(255,255,255,0.04)"/>'
                        + '<circle cx="11" cy="9" r="2.5" fill="' + accent + '" opacity="0.85"/>'
                        + '<rect x="20" y="6.5" width="90" height="5" rx="2.5" fill="rgba(255,255,255,0.14)"/>'
                        + '<rect x="230" y="6.5" width="38" height="5" rx="2.5" fill="' + accent + '" opacity="0.28"/>';
                    let body = '';
                    if (layoutType === 'hero') {
                        body = '<rect x="18" y="34" width="128" height="9" rx="3" fill="rgba(255,255,255,0.78)"/>'
                            + '<rect x="18" y="48" width="92" height="7" rx="3" fill="' + accent + '" opacity="0.82"/>'
                            + '<rect x="18" y="62" width="150" height="4" rx="2" fill="rgba(255,255,255,0.22)"/>'
                            + '<rect x="18" y="71" width="122" height="4" rx="2" fill="rgba(255,255,255,0.16)"/>'
                            + '<rect x="18" y="84" width="60" height="14" rx="7" fill="' + accent + '" opacity="0.88"/>'
                            + '<rect x="190" y="32" width="72" height="62" rx="8" fill="rgba(255,255,255,0.05)" stroke="rgba(255,255,255,0.12)"/>'
                            + '<path d="M198 76 L216 58 L230 68 L254 44" stroke="' + accent + '" stroke-width="2" fill="none" stroke-linecap="round"/>';
                    } else if (layoutType === 'docs') {
                        body = '<rect x="14" y="28" width="48" height="70" rx="5" fill="rgba(255,255,255,0.04)"/>'
                            + '<rect x="22" y="38" width="32" height="4" rx="2" fill="' + accent + '" opacity="0.7"/>'
                            + '<rect x="22" y="48" width="28" height="4" rx="2" fill="rgba(255,255,255,0.18)"/>'
                            + '<rect x="22" y="58" width="30" height="4" rx="2" fill="rgba(255,255,255,0.18)"/>'
                            + '<rect x="74" y="30" width="110" height="8" rx="3" fill="rgba(255,255,255,0.72)"/>'
                            + '<rect x="74" y="45" width="184" height="4" rx="2" fill="rgba(255,255,255,0.2)"/>'
                            + '<rect x="74" y="54" width="168" height="4" rx="2" fill="rgba(255,255,255,0.16)"/>'
                            + '<rect x="74" y="67" width="184" height="28" rx="6" fill="rgba(0,0,0,0.35)" stroke="rgba(255,255,255,0.08)"/>'
                            + '<rect x="84" y="75" width="90" height="4" rx="2" fill="' + accent + '" opacity="0.72"/>'
                            + '<rect x="84" y="83" width="132" height="4" rx="2" fill="rgba(255,255,255,0.25)"/>';
                    } else if (layoutType === 'board') {
                        body = '<rect x="14" y="28" width="78" height="68" rx="6" fill="rgba(255,255,255,0.04)" stroke="rgba(255,255,255,0.08)"/>'
                            + '<rect x="22" y="38" width="62" height="16" rx="4" fill="rgba(255,255,255,0.08)"/>'
                            + '<rect x="22" y="60" width="62" height="16" rx="4" fill="rgba(255,255,255,0.06)"/>'
                            + '<rect x="101" y="28" width="78" height="68" rx="6" fill="rgba(255,255,255,0.04)" stroke="' + accent + '" stroke-opacity="0.4"/>'
                            + '<rect x="109" y="38" width="62" height="20" rx="4" fill="' + accent + '" fill-opacity="0.22"/>'
                            + '<rect x="109" y="64" width="62" height="14" rx="4" fill="rgba(255,255,255,0.07)"/>'
                            + '<rect x="188" y="28" width="78" height="68" rx="6" fill="rgba(255,255,255,0.04)" stroke="rgba(255,255,255,0.08)"/>'
                            + '<rect x="196" y="38" width="62" height="16" rx="4" fill="rgba(52,211,153,0.18)"/>';
                    } else {
                        body = '<circle cx="140" cy="54" r="24" fill="' + accent + '" opacity="0.16" stroke="' + accent + '" stroke-opacity="0.45"/>'
                            + '<rect x="86" y="84" width="108" height="6" rx="3" fill="rgba(255,255,255,0.5)"/>'
                            + '<rect x="106" y="94" width="68" height="4" rx="2" fill="' + accent + '" opacity="0.65"/>';
                    }
                    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="280" height="108" viewBox="0 0 280 108">'
                        + '<defs>'
                        + '<linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">'
                        + '<stop offset="0%" stop-color="#11131e"/>'
                        + '<stop offset="100%" stop-color="#090a10"/>'
                        + '</linearGradient>'
                        + '<radialGradient id="gl" cx="22%" cy="20%" r="72%">'
                        + '<stop offset="0%" stop-color="' + accent + '" stop-opacity="0.22"/>'
                        + '<stop offset="100%" stop-color="' + accent + '" stop-opacity="0"/>'
                        + '</radialGradient>'
                        + '</defs>'
                        + '<rect width="280" height="108" fill="url(#bg)"/>'
                        + '<rect width="280" height="108" fill="url(#gl)"/>'
                        + header + body
                        + '</svg>';
                    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
                };

                const tab = window.__tabStore?.getState?.();
                const now = Date.now();
                if (tab) {
                    tab.setActiveSpace?.('personal');
                    tab.setPrivateTabs?.([
                        { id: 'sc-home', title: 'QBrowse — Workspace', url: 'https://qbrowse.app', active: true, lastActiveAt: now, thumbnail: mkThumb('QBrowse', 'qbrowse.app', '#d4bc94', 'hero') },
                        { id: 'sc-arch', title: 'Rust Core Architecture', url: 'https://docs.rs/adblock', active: false, lastActiveAt: now - 120000, thumbnail: mkThumb('Docs', 'docs.rs', '#d4bc94', 'docs') },
                        { id: 'sc-design', title: 'Liquid Glass Tokens', url: 'https://qbrowse.app/design', active: false, lastActiveAt: now - 300000, thumbnail: mkThumb('Design', 'qbrowse.app', '#d4bc94', 'board') }
                    ]);
                    tab.setWorkTabs?.([
                        { id: 'sc-pr', title: 'PR #128 · Shield Nags', url: 'https://github.com/Qu-Bi/QBrowse/pull/128', active: true, lastActiveAt: now - 60000, thumbnail: mkThumb('GitHub', 'github.com', '#60a5fa', 'docs') },
                        { id: 'sc-linear', title: 'Release Roadmap v1.7', url: 'https://linear.app/qbrowse', active: false, lastActiveAt: now - 420000, thumbnail: mkThumb('Linear', 'linear.app', '#60a5fa', 'board') }
                    ]);
                    tab.setGhostTabs?.([
                        { id: 'sc-ghost', title: 'Private Search', url: 'https://duckduckgo.com', active: true, lastActiveAt: now - 180000, thumbnail: mkThumb('Search', 'duckduckgo.com', '#a855f7', 'orbit') }
                    ]);
                    tab.setTorTabs?.([
                        { id: 'sc-tor', title: 'Tor Circuit Check', url: 'https://check.torproject.org', active: true, lastActiveAt: now - 240000, thumbnail: mkThumb('Tor', 'check.torproject.org', '#c084fc', 'orbit') }
                    ]);
                }
                window.__uiStore?.getState?.().openTabMap?.();
            })()
        `, true);
        await sleep(500);
        await win.webContents.executeJavaScript(`
            window.dispatchEvent(new KeyboardEvent('keydown', { key: '0' }));
        `, true);
        await sleep(900);
        // Re-apply clean showcase titles (prevents offline DNS errors from overwriting tab titles in the screenshot)
        await win.webContents.executeJavaScript(`
            (() => {
                const titleMap = {
                    'sc-home': 'QBrowse — Workspace',
                    'sc-arch': 'Rust Core Architecture',
                    'sc-design': 'Liquid Glass Tokens',
                    'sc-pr': 'PR #128 · Shield Nags',
                    'sc-linear': 'Release Roadmap v1.7',
                    'sc-ghost': 'Private Search',
                    'sc-tor': 'Tor Circuit Check'
                };
                if (window.__tabStore?.setState) {
                    const st = window.__tabStore.getState();
                    const patch = (arr) => Array.isArray(arr) ? arr.map(t => titleMap[t.id] ? { ...t, title: titleMap[t.id] } : t) : arr;
                    const apply = () => window.__tabStore.setState({
                        privateTabs: patch(window.__tabStore.getState().privateTabs),
                        workTabs: patch(window.__tabStore.getState().workTabs),
                        ghostTabs: patch(window.__tabStore.getState().ghostTabs),
                        torTabs: patch(window.__tabStore.getState().torTabs)
                    });
                    apply();
                    window.__scTitleTimer = setInterval(apply, 80);
                }
            })()
        `, true);
        await sleep(220);
        captured.push(await captureFrame(win, outDir, 'spaces-tabmap.png'));
        await win.webContents.executeJavaScript(`if (window.__scTitleTimer) clearInterval(window.__scTitleTimer);`, true);

        // 3. Story 02 — Real 2-column Split View
        await win.webContents.executeJavaScript(`
            (() => {
                const ui = window.__uiStore?.getState?.();
                const tab = window.__tabStore?.getState?.();
                ui?.closeTabMap?.(true);
                if (tab) {
                    const now = Date.now();
                    tab.setActiveSpace?.('personal');
                    tab.setPrivateTabs?.([
                        { id: 'sc-left', title: 'QBrowse Home', url: 'about:blank', active: true, lastActiveAt: now },
                        { id: 'sc-right', title: 'Design Notes', url: 'about:blank', active: false, lastActiveAt: now - 1000 }
                    ]);
                }
                if (window.__uiStore?.setState) {
                    window.__uiStore.setState({
                        isSplitView: true,
                        splitOrientation: 'horizontal',
                        splitRightTabId: 'sc-right',
                        splitPaneTabIds: ['sc-right', null, null],
                        focusedPane: 0
                    });
                }
            })()
        `, true);
        await sleep(850);
        captured.push(await captureFrame(win, outDir, 'split-view.png'));

        // 4. Story 03 — Settings -> Appearance & Themes (Liquid Glass)
        await win.webContents.executeJavaScript(`
            (() => {
                const ui = window.__uiStore?.getState?.();
                if (window.__uiStore?.setState) {
                    window.__uiStore.setState({
                        isSplitView: false,
                        splitRightTabId: null,
                        splitPaneTabIds: [null, null, null]
                    });
                }
                ui?.openModal?.('settings');
                ui?.setSettingsTab?.('appearance');
            })()
        `, true);
        await sleep(900);
        captured.push(await captureFrame(win, outDir, 'appearance-glass.png'));

        // 5. Bento — UNLOCKED QVault with realistic mock credentials & live TOTP
        await win.webContents.executeJavaScript(`
            (() => {
                const ui = window.__uiStore?.getState?.();
                ui?.closeModal?.(true);
                // Prevent background IPC vault status/password polls from clearing mock items during screenshot
                const mockVaultItems = [
                    {
                        id: 'mock-1',
                        title: 'GitHub',
                        rawTitle: 'GitHub',
                        url: 'https://github.com',
                        username: 'qu@qubi.uk',
                        password: 'demo-password-not-real-1',
                        itemType: 'login',
                        notes: '',
                        totpSecret: 'JBSWY3DPEHPK3PXP'
                    },
                    {
                        id: 'mock-2',
                        title: 'Proton Mail',
                        rawTitle: 'Proton Mail',
                        url: 'https://mail.proton.me',
                        username: 'hello@qubi.uk',
                        password: 'demo-password-not-real-2',
                        itemType: 'login',
                        notes: '',
                        totpSecret: 'JBSWY3DPEHPK3PXR'
                    },
                    {
                        id: 'mock-3',
                        title: 'Cloudflare',
                        rawTitle: 'Cloudflare',
                        url: 'https://dash.cloudflare.com',
                        username: 'ops@qubi.uk',
                        password: 'demo-password-not-real-3',
                        itemType: 'login',
                        notes: ''
                    },
                    {
                        id: 'mock-4',
                        title: 'Linear',
                        rawTitle: 'Linear',
                        url: 'https://linear.app',
                        username: 'dev@qubi.uk',
                        password: 'demo-password-not-real-4',
                        itemType: 'login',
                        notes: ''
                    }
                ];
                if (window.electronAPI) {
                    window.electronAPI.getVaultStatus = async () => ({
                        initialized: true,
                        unlocked: true,
                        hasPin: true,
                        hasWindowsHello: true,
                        itemCount: mockVaultItems.length
                    });
                    window.electronAPI.getPasswords = async () => mockVaultItems;
                }
                if (window.__vaultStore?.setState) {
                    window.__vaultStore.setState({
                        isVaultInitialized: true,
                        isUnlocked: true,
                        isLoading: false,
                        error: null,
                        vaultItemCount: mockVaultItems.length,
                        hasPin: true,
                        hasWindowsHello: true,
                        passwords: mockVaultItems
                    });
                }
                ui?.openPopover?.('vault');
            })()
        `, true);
        await sleep(500);
        await win.webContents.executeJavaScript(`
            (() => {
                if (window.__vaultStore?.setState) {
                    const mockVaultItems = [
                        { id: 'mock-1', title: 'GitHub', rawTitle: 'GitHub', url: 'https://github.com', username: 'qu@qubi.uk', password: 'demo-password-not-real-1', itemType: 'login', notes: '', totpSecret: 'JBSWY3DPEHPK3PXP' },
                        { id: 'mock-2', title: 'Proton Mail', rawTitle: 'Proton Mail', url: 'https://mail.proton.me', username: 'hello@qubi.uk', password: 'demo-password-not-real-2', itemType: 'login', notes: '', totpSecret: 'JBSWY3DPEHPK3PXR' },
                        { id: 'mock-3', title: 'Cloudflare', rawTitle: 'Cloudflare', url: 'https://dash.cloudflare.com', username: 'ops@qubi.uk', password: 'demo-password-not-real-3', itemType: 'login', notes: '' },
                        { id: 'mock-4', title: 'Linear', rawTitle: 'Linear', url: 'https://linear.app', username: 'dev@qubi.uk', password: 'demo-password-not-real-4', itemType: 'login', notes: '' }
                    ];
                    window.__vaultStore.setState({
                        isVaultInitialized: true,
                        isUnlocked: true,
                        isLoading: false,
                        error: null,
                        vaultItemCount: mockVaultItems.length,
                        hasPin: true,
                        hasWindowsHello: true,
                        passwords: mockVaultItems
                    });
                }
            })()
        `, true);
        await sleep(450);
        captured.push(await captureFrame(win, outDir, 'qvault-sync.png'));

        // 6. Bento — Userscripts & Developer Mode
        await win.webContents.executeJavaScript(`
            (() => {
                const ui = window.__uiStore?.getState?.();
                ui?.closePopover?.();
                ui?.openModal?.('settings');
                ui?.setSettingsTab?.('userscripts');
            })()
        `, true);
        await sleep(800);
        captured.push(await captureFrame(win, outDir, 'extensions-userscripts.png'));

        // 7. Bento — Magazine-quality Reader Mode with inline SVG cover, highlight & rich typography
        await win.webContents.executeJavaScript(`
            (() => {
                const ui = window.__uiStore?.getState?.();
                ui?.closeModal?.(true);
                ui?.setReaderSetting?.('readerTheme', 'midnight');
                ui?.setReaderSetting?.('readerFont', 'serif');
                ui?.setReaderSetting?.('readerWidth', 'balanced');
                ui?.setReaderSetting?.('readerFontSize', 18);

                const coverSvg = '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="360" viewBox="0 0 1200 360">'
                    + '<defs>'
                    + '<linearGradient id="cb" x1="0" y1="0" x2="1" y2="1">'
                    + '<stop offset="0%" stop-color="#111524"/>'
                    + '<stop offset="50%" stop-color="#1d2236"/>'
                    + '<stop offset="100%" stop-color="#0b0e18"/>'
                    + '</linearGradient>'
                    + '<radialGradient id="cg1" cx="25%" cy="30%" r="55%">'
                    + '<stop offset="0%" stop-color="#d4bc94" stop-opacity="0.34"/>'
                    + '<stop offset="100%" stop-color="#d4bc94" stop-opacity="0"/>'
                    + '</radialGradient>'
                    + '<radialGradient id="cg2" cx="80%" cy="70%" r="55%">'
                    + '<stop offset="0%" stop-color="#60a5fa" stop-opacity="0.28"/>'
                    + '<stop offset="100%" stop-color="#60a5fa" stop-opacity="0"/>'
                    + '</radialGradient>'
                    + '</defs>'
                    + '<rect width="1200" height="360" rx="18" fill="url(#cb)"/>'
                    + '<rect width="1200" height="360" rx="18" fill="url(#cg1)"/>'
                    + '<rect width="1200" height="360" rx="18" fill="url(#cg2)"/>'
                    + '<path d="M-40 280 Q 280 120, 620 220 T 1260 110" fill="none" stroke="#d4bc94" stroke-opacity="0.38" stroke-width="2.5"/>'
                    + '<path d="M-40 315 Q 340 165, 700 265 T 1260 175" fill="none" stroke="#ffffff" stroke-opacity="0.16" stroke-width="1.5"/>'
                    + '<rect x="52" y="274" width="210" height="34" rx="17" fill="rgba(255,255,255,0.08)" stroke="rgba(255,255,255,0.18)"/>'
                    + '<text x="74" y="296" font-family="ui-monospace, monospace" font-size="13" fill="#d4bc94" letter-spacing="1.6">ARCHITECTURE · ESSAY</text>'
                    + '</svg>';
                const coverUri = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(coverSvg);

                ui?.openReaderMode?.({
                    url: 'https://qbrowse.app/blog/calm-liquid-glass',
                    title: 'Designing Calm Software with Liquid Glass',
                    byline: 'QBrowse Editorial',
                    siteName: 'qbrowse.app',
                    wordCount: 840,
                    readingTimeMinutes: 5,
                    ttsBlocks: [
                        'Modern browsers accumulate visual noise over years of bolted-on toolbars, promotional popups, and fragmented extension icons.',
                        'By pairing Chromium rendering with a 15-crate in-process Rust core, QBrowse handles adblocking, CNAME uncloaking, SQLite WAL storage, Tor routing, and AES-256-GCM sync without background bloat.'
                    ],
                    contentHtml:
                        '<figure style="margin:0 0 28px 0;"><img src="' + coverUri + '" alt="Liquid Glass waves" style="width:100%;border-radius:14px;display:block;border:1px solid rgba(255,255,255,0.12);"/></figure>'
                        + '<p>Modern browsers accumulate visual noise over years of bolted-on toolbars, promotional popups, and fragmented extension icons. QBrowse starts from the opposite premise: <mark class="qbrowse-highlight" style="background:rgba(212,188,148,0.28);color:inherit;padding:2px 6px;border-radius:5px;">clarity and privacy should feel effortless by default</mark>.</p>'
                        + '<h2>Isolated Spaces &amp; Native Rust</h2>'
                        + '<p>By pairing Chromium rendering with a 15-crate in-process Rust core, QBrowse handles adblocking, CNAME uncloaking, SQLite WAL storage, Tor routing, and AES-256-GCM sync without spinning up extra background daemons.</p>'
                        + '<ul>'
                        + '<li><strong>Zero cross-site bleed:</strong> Personal, Work, Ghost, and Tor Spaces each own isolated partitions, cookies, and storage jars.</li>'
                        + '<li><strong>Hardware-aware translucency:</strong> Liquid Glass adapts blur density automatically between Ultra, Balanced, and Eco laptops.</li>'
                        + '<li><strong>Local-first AI &amp; Vault:</strong> Run GGUF models with llama.cpp and keep credentials locked with AES-256-GCM + passkeys.</li>'
                        + '</ul>'
                        + '<blockquote>A calm browser removes noise so only the work worth keeping stays on screen.</blockquote>'
                        + '<p>Every overlay respects dark and bright themes, dynamic accent palettes, and keyboard-first workflows — from Ctrl+E Tab Map to instant Split View grids.</p>'
                });
            })()
        `, true);
        await sleep(900);
        captured.push(await captureFrame(win, outDir, 'reader-mode.png'));

        ok = true;
        console.log(`QBROWSE_SHOWCASE_RESULT:${JSON.stringify({ ok: true, outDir, captured })}`);
    } catch (err) {
        console.error('SHOWCASE_CAPTURE_ERROR:', err);
        console.log(`QBROWSE_SHOWCASE_RESULT:${JSON.stringify({ ok: false, error: err.message, captured })}`);
    } finally {
        process.exitCode = ok ? 0 : 1;
        setTimeout(() => process.exit(ok ? 0 : 1), 1500).unref();
        app.quit();
    }
}

module.exports = { runShowcaseCapture };
