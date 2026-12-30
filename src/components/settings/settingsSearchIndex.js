/**
 * Structured Settings search catalog & element-highlighting helpers.
 * Keeps all settings visible during search and highlights matching cards in place.
 */

export const normalizeSearchText = (value) => {
    if (value === null || value === undefined) return '';
    return String(value)
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/ł/g, 'l')
        .replace(/\s+/g, ' ')
        .trim();
};

/**
 * Check whether a normalized query matches a candidate text blob.
 * Supports multi-word AND matching (every token must appear in candidate).
 */
export const matchesSettingQuery = (query, ...candidates) => {
    const normQuery = normalizeSearchText(query);
    if (!normQuery) return false;
    const tokens = normQuery.split(' ').filter(Boolean);
    if (tokens.length === 0) return false;
    const haystack = normalizeSearchText(candidates.filter(Boolean).join(' '));
    if (!haystack) return false;
    return tokens.every((tok) => haystack.includes(tok));
};

export const SETTINGS_CATALOG = [
    // --- Personalization ---
    {
        id: 'appearance.theme',
        tabId: 'appearance',
        subTab: 'theme',
        titleKey: 'cfg.appearance.themeTitle',
        fallbackTitle: 'Theme & Appearance',
        keywords: ['theme', 'dark', 'light', 'bright', 'motyw', 'ciemny', 'jasny', 'accent', 'color', 'kolor', 'palette', 'highlight']
    },
    {
        id: 'appearance.presets',
        tabId: 'appearance',
        subTab: 'presets',
        titleKey: 'cfg.appearance.subTabs.presets',
        fallbackTitle: 'Experience Presets',
        keywords: ['preset', 'presets', 'studio', 'balanced', 'minimal', 'max', 'profile', 'presety']
    },
    {
        id: 'appearance.wallpaper',
        tabId: 'appearance',
        subTab: 'wallpaper',
        titleKey: 'cfg.appearance.wallpaperTitle',
        fallbackTitle: 'Wallpaper & Backdrop',
        keywords: ['wallpaper', 'background', 'tapeta', 'tlo', 'video', 'gif', 'live wallpaper', 'dimming', 'blur', 'unsplash']
    },
    {
        id: 'appearance.smartDark',
        tabId: 'appearance',
        subTab: 'smartDark',
        titleKey: 'cfg.appearance.smartDarkTitle',
        fallbackTitle: 'Smart Dark Mode',
        keywords: ['smart dark', 'force dark', 'invert', 'whitelist', 'exclusion', 'ciemny tryb', 'wykluczenia', 'strony']
    },
    {
        id: 'appearance.glass',
        tabId: 'appearance',
        subTab: 'effects',
        titleKey: 'cfg.appearance.glassTitle',
        fallbackTitle: 'Liquid Glass & Blur',
        keywords: ['glass', 'liquid glass', 'blur', 'rozmycie', 'szklo', 'translucency', 'opacity', 'przezroczystosc', 'effects']
    },
    {
        id: 'appearance.swipeAnim',
        tabId: 'appearance',
        subTab: 'effects',
        titleKey: 'cfg.appearance.swipeAnimTitle',
        fallbackTitle: 'Space Swipe Animations',
        keywords: ['swipe', 'animation', 'animacje', 'przestrzenie', 'przesuwanie', 'motion']
    },
    {
        id: 'appearance.faviconGlow',
        tabId: 'appearance',
        subTab: 'effects',
        titleKey: 'cfg.appearance.faviconGlowTitle',
        fallbackTitle: 'Active Tab Favicon Glow',
        keywords: ['favicon', 'glow', 'poświata', 'ikona', 'active tab']
    },
    {
        id: 'layout.panels',
        tabId: 'layout',
        subTab: 'panels',
        titleKey: 'cfg.layout.spatialTitle',
        fallbackTitle: 'Spatial Positioning',
        keywords: ['sidebar', 'pasek boczny', 'top bar', 'bottom bar', 'toolhub', 'panel', 'layout', 'uklad', 'home', 'clock', 'zegar']
    },
    {
        id: 'layout.window',
        tabId: 'layout',
        subTab: 'window',
        titleKey: 'cfg.layout.subTabs.window',
        fallbackTitle: 'Window & Style',
        keywords: ['window', 'curvature', 'rounded', 'sharp', 'cohesive', 'omnibox', 'window controls', 'compact', 'density', 'pills', 'cards', 'styl', 'okno']
    },
    {
        id: 'layout.visualTabSwitcher',
        tabId: 'layout',
        subTab: 'behavior',
        titleKey: 'cfg.appearance.visualTabSwitcherTitle',
        fallbackTitle: 'Visual Tab Switcher (Ctrl+Tab)',
        keywords: ['ctrl+tab', 'ctrl tab', 'tab switcher', 'visual tab switcher', 'visual switcher', 'switcher', 'carousel', 'overlay', 'przelacznik', 'karty', 'karuzela', 'instant']
    },
    {
        id: 'layout.tabOrder',
        tabId: 'layout',
        subTab: 'behavior',
        titleKey: 'cfg.layout.tabOrderTitle',
        fallbackTitle: 'Tab Switching Order (Ctrl+Tab)',
        keywords: ['ctrl+tab', 'ctrl tab', 'tab order', 'mru', 'recently used', 'sidebar order', 'kolejnosc kart', 'switcher']
    },
    {
        id: 'layout.restoreTabs',
        tabId: 'layout',
        subTab: 'behavior',
        titleKey: 'cfg.layout.restoreTabsTitle',
        fallbackTitle: 'Remember Open Websites on Close',
        keywords: ['restore', 'remember', 'session', 'startup', 'przywracanie', 'sesja', 'karty', 'pamietaj']
    },
    {
        id: 'layout.closeLastTab',
        tabId: 'layout',
        subTab: 'behavior',
        titleKey: 'cfg.layout.closeLastTabTitle',
        fallbackTitle: 'Close Window on Last Tab (Ctrl+W)',
        keywords: ['ctrl+w', 'close window', 'last tab', 'zamknij okno', 'ostatnia karta']
    },
    {
        id: 'layout.touchpad',
        tabId: 'layout',
        subTab: 'behavior',
        titleKey: 'cfg.layout.invertTouchpadSwipeTitle',
        fallbackTitle: 'Touchpad Swipe Navigation',
        keywords: ['touchpad', 'gesture', 'swipe', 'invert', 'back', 'forward', 'gesty', 'gładzik']
    },
    {
        id: 'typography.fonts',
        tabId: 'typography',
        subTab: null,
        titleKey: 'cfg.typography.title',
        fallbackTitle: 'Typography & Fonts',
        keywords: ['font', 'fonts', 'typography', 'czcionka', 'czcionki', 'google font', 'scale', 'size', 'letter spacing', 'weight']
    },
    {
        id: 'spaces.manage',
        tabId: 'spaces',
        subTab: null,
        titleKey: 'settings.tabs.spaces',
        fallbackTitle: 'Workspaces',
        keywords: ['spaces', 'workspaces', 'personal', 'work', 'przestrzenie', 'robocze', 'osobiste', 'praca', 'reorder']
    },

    // --- Browsing ---
    {
        id: 'search.engines',
        tabId: 'search',
        subTab: null,
        titleKey: 'settings.tabs.search',
        fallbackTitle: 'Search & Omnibox',
        keywords: ['search', 'engine', 'wyszukiwarka', 'google', 'duckduckgo', 'bing', 'brave', 'ecosia', 'bangs', 'omnibox', 'suggestions', 'autocomplete']
    },
    {
        id: 'shortcuts.keymap',
        tabId: 'shortcuts',
        subTab: null,
        titleKey: 'settings.tabs.shortcuts',
        fallbackTitle: 'Keyboard Shortcuts',
        keywords: ['keyboard', 'shortcuts', 'hotkeys', 'keybinds', 'skroty', 'klawiszowe', 'remap', 'ctrl', 'cmd']
    },
    {
        id: 'downloads.prefs',
        tabId: 'downloads',
        subTab: null,
        titleKey: 'settings.tabs.downloads',
        fallbackTitle: 'Downloads & Media',
        keywords: ['downloads', 'pobieranie', 'folder', 'ask', 'media', 'player', 'pdf', 'shelf', 'pliki']
    },
    {
        id: 'apps.pwa',
        tabId: 'apps',
        subTab: null,
        titleKey: 'settings.tabs.apps',
        fallbackTitle: 'Web Apps (PWAs)',
        keywords: ['pwa', 'apps', 'aplikacje', 'web apps', 'install', 'zainstaluj', 'standalone', 'shortcut']
    },
    {
        id: 'language.locale',
        tabId: 'language',
        subTab: null,
        titleKey: 'settings.tabs.language',
        fallbackTitle: 'Language & Region',
        keywords: ['language', 'jezyk', 'translation', 'tlumaczenie', 'locale', 'region', 'polish', 'english', 'german', 'french', 'spanish']
    },
    {
        id: 'accessibility.a11y',
        tabId: 'accessibility',
        subTab: null,
        titleKey: 'settings.tabs.accessibility',
        fallbackTitle: 'Accessibility',
        keywords: ['accessibility', 'dostepnosc', 'reduced motion', 'dyslexia', 'high contrast', 'kontrast', 'focus rings', 'caret', 'captions', 'mono audio', 'zoom']
    },

    // --- Privacy & Security ---
    {
        id: 'privacy.gpc',
        tabId: 'privacy',
        subTab: 'protection',
        titleKey: 'cfg.privacy.gpcTitle',
        fallbackTitle: 'Global Privacy Control (GPC)',
        keywords: ['gpc', 'global privacy control', 'privacy signal', 'sec-gpc', 'sygnal prywatnosci', 'tracking', 'sledzenie']
    },
    {
        id: 'privacy.dnt',
        tabId: 'privacy',
        subTab: 'protection',
        titleKey: 'cfg.privacy.dntTitle',
        fallbackTitle: 'Do Not Track (DNT)',
        keywords: ['dnt', 'do not track', 'nie sledz', 'privacy signal', 'header']
    },
    {
        id: 'privacy.protection',
        tabId: 'privacy',
        subTab: 'protection',
        titleKey: 'settings.tabs.privacy',
        fallbackTitle: 'Privacy & Security',
        keywords: ['privacy', 'security', 'prywatnosc', 'bezpieczenstwo', 'https', 'webrtc', 'sandbox', 'isolation', 'leak']
    },
    {
        id: 'privacy.dns',
        tabId: 'privacy',
        subTab: 'dns',
        titleKey: 'cfg.privacy.dnsTitle',
        fallbackTitle: 'DNS over HTTPS (DoH)',
        keywords: ['dns', 'doh', 'cloudflare', 'quad9', 'adguard', 'google', 'resolver', 'szyfrowany dns']
    },
    {
        id: 'privacy.network',
        tabId: 'privacy',
        subTab: 'network',
        titleKey: 'cfg.privacy.subTabs.network',
        fallbackTitle: 'Network & Telemetry',
        keywords: ['network', 'siec', 'offline', 'favicon', 'telemetry', 'telemetria', 'background', 'auto update']
    },
    {
        id: 'privacy.vault',
        tabId: 'privacy',
        subTab: 'vault',
        titleKey: 'cfg.privacy.subTabs.vault',
        fallbackTitle: 'Vault & Passkeys',
        keywords: ['vault', 'qvault', 'bitwarden', 'password', 'hasla', 'passkey', 'autofill', 'sejf', 'never save']
    },
    {
        id: 'privacy.data',
        tabId: 'privacy',
        subTab: 'data',
        titleKey: 'cfg.privacy.subTabs.data',
        fallbackTitle: 'Tor, Sync & Browsing Data',
        keywords: ['tor', 'onion', 'sync', 'qsync', 'cloud', 'chmura', 'clear', 'wyczysc', 'history', 'historia', 'cache', 'ghost', 'incognito']
    },
    {
        id: 'adblock.shields',
        tabId: 'adblock',
        subTab: null,
        titleKey: 'settings.tabs.adblock',
        fallbackTitle: 'Shields & AdBlock',
        keywords: ['adblock', 'shields', 'tarcze', 'reklamy', 'ads', 'trackers', 'easylist', 'ublock', 'blocklist', 'allowlist', 'whitelist', 'dnr']
    },
    {
        id: 'adblock.browserNags',
        tabId: 'adblock',
        subTab: null,
        titleKey: 'cfg.adblock.browserNagsTitle',
        fallbackTitle: 'Browser & Sign-In Nags',
        keywords: ['duckduckgo', 'chrome', 'edge', 'browser nag', 'nags', 'annoyances', 'popup', 'popupy', 'sign in with google', 'upsell', 'app banner']
    },
    {
        id: 'cookies.perms',
        tabId: 'cookies',
        subTab: null,
        titleKey: 'settings.tabs.cookies',
        fallbackTitle: 'Cookies & Permissions',
        keywords: ['cookies', 'ciasteczka', 'permissions', 'uprawnienia', 'camera', 'kamera', 'microphone', 'mikrofon', 'location', 'lokalizacja', 'notifications', 'powiadomienia']
    },

    // --- Power Tools ---
    {
        id: 'engine.performance',
        tabId: 'engine',
        subTab: null,
        titleKey: 'settings.tabs.engine',
        fallbackTitle: 'Engine & Performance',
        keywords: ['engine', 'performance', 'wydajnosc', 'silnik', 'eco', 'balanced', 'ultra', 'ram', 'memory', 'pamiec', 'sleep', 'usypianie', 'bfcache', 'gpu', 'battery', 'cpu']
    },
    {
        id: 'ai.gemma',
        tabId: 'ai',
        subTab: null,
        titleKey: 'settings.tabs.ai',
        fallbackTitle: 'AI & Gemma Engine',
        keywords: ['ai', 'gemma', 'llama', 'llm', 'model', 'chat', 'summarize', 'podsumuj', 'local ai', 'gpu layers', 'threads']
    },
    {
        id: 'workmode.github',
        tabId: 'workmode',
        subTab: null,
        titleKey: 'settings.tabs.workmode',
        fallbackTitle: 'Work Mode & GitHub',
        keywords: ['github', 'work mode', 'tryb pracy', 'pr', 'pull requests', 'issues', 'token', 'pat', 'git', 'notifications']
    },
    {
        id: 'userscripts.dev',
        tabId: 'userscripts',
        subTab: null,
        titleKey: 'settings.tabs.userscripts',
        fallbackTitle: 'Userscripts & Dev',
        keywords: ['userscripts', 'skrypty', 'tampermonkey', 'greasyfork', 'developer', 'extensions', 'rozszerzenia', 'violentmonkey']
    },

    // --- System ---
    {
        id: 'about.system',
        tabId: 'about',
        subTab: null,
        titleKey: 'settings.tabs.about',
        fallbackTitle: 'About & System Info',
        keywords: ['about', 'o programie', 'version', 'wersja', 'update', 'aktualizacja', 'default browser', 'domyslna przegladarka', 'pdf', 'diagnostics', 'hygiene', 'cache', 'storage']
    }
];

/**
 * Search the structured catalog and return sorted matches + per-tab counts.
 */
export const searchSettingsCatalog = (query, tFn = null) => {
    const normQuery = normalizeSearchText(query);
    if (!normQuery) {
        return { matches: [], matchesByTab: {} };
    }

    const resolveTitle = (entry) => {
        if (typeof tFn === 'function' && entry.titleKey) {
            const val = tFn(entry.titleKey, null, entry.fallbackTitle);
            if (val && val !== entry.titleKey) return val;
        }
        return entry.fallbackTitle;
    };

    const matches = [];
    const matchesByTab = {};

    for (const entry of SETTINGS_CATALOG) {
        const title = resolveTitle(entry);
        const normTitle = normalizeSearchText(title);
        const kwText = (entry.keywords || []).join(' ');

        if (!matchesSettingQuery(normQuery, title, entry.fallbackTitle, kwText, entry.tabId, entry.subTab || '')) {
            continue;
        }

        let score = 10;
        if (normTitle === normQuery) score += 100;
        else if (normTitle.startsWith(normQuery)) score += 60;
        else if (normTitle.includes(normQuery)) score += 40;
        if (normalizeSearchText(entry.fallbackTitle).includes(normQuery)) score += 25;
        if ((entry.keywords || []).some((kw) => normalizeSearchText(kw) === normQuery)) score += 35;

        matches.push({
            ...entry,
            title,
            score
        });

        matchesByTab[entry.tabId] = (matchesByTab[entry.tabId] || 0) + 1;
    }

    matches.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title));

    return { matches, matchesByTab };
};
