'use strict';

/**
 * QBrowse Shield — Browser-Nag & Annoyance Blocker
 * Surgically blocks intrusive browser upsells ("Try DuckDuckGo Browser",
 * "Switch to Chrome", "Use Microsoft Edge", YouTube mealbar upsells,
 * and generic app-install banners) without breaking auth, Gmail, or CAPTCHAs.
 */

const BROWSER_NAG_FILTER_SOURCES = [
    {
        id: 'ublock-annoyances-overlays',
        name: 'uBlock Annoyances - Overlays',
        url: 'https://raw.githubusercontent.com/uBlockOrigin/uAssets/master/filters/annoyances-overlays.txt'
    },
    {
        id: 'ublock-annoyances-others',
        name: 'uBlock Annoyances - Others',
        url: 'https://raw.githubusercontent.com/uBlockOrigin/uAssets/master/filters/annoyances-others.txt'
    }
];

const PROTECTED_GOOGLE_HOSTS = new Set([
    'mail.google.com',
    'gmail.com',
    'accounts.google.com',
    'docs.google.com',
    'drive.google.com',
    'calendar.google.com',
    'meet.google.com',
    'chat.google.com',
    'console.cloud.google.com',
    'play.google.com',
    'pay.google.com',
    'myaccount.google.com',
    'workspace.google.com',
    'chromewebstore.google.com'
]);

const GOOGLE_SEARCH_HOST_RE = /^(?:www\.)?google\.(?:com|pl|de|fr|es|it|nl|se|no|dk|fi|pt|cz|sk|hu|ro|bg|gr|at|ch|be|ie|ca|com\.au|co\.uk|co\.jp|co\.kr|co\.in|com\.br|com\.mx|com\.ua|ru)$/i;

function normalizeHost(rawHost) {
    return String(rawHost || '').trim().toLowerCase().replace(/\.$/, '');
}

function isBrowserNagsEnabled(settings) {
    return settings?.adblockBrowserNags !== false;
}

function isProtectedGoogleWorkspaceHost(rawHost) {
    const h = normalizeHost(rawHost);
    if (!h) return false;
    if (PROTECTED_GOOGLE_HOSTS.has(h)) return true;
    for (const p of PROTECTED_GOOGLE_HOSTS) {
        if (h.endsWith('.' + p)) return true;
    }
    return false;
}

function isGoogleSearchHost(rawHost) {
    const h = normalizeHost(rawHost);
    if (!h || isProtectedGoogleWorkspaceHost(h)) return false;
    return GOOGLE_SEARCH_HOST_RE.test(h);
}

function getEffectiveFilterSources(settings, baseSources = []) {
    const base = Array.isArray(baseSources) ? baseSources : [];
    if (!isBrowserNagsEnabled(settings)) {
        return [...base];
    }
    const existingIds = new Set(base.map((s) => s && s.id));
    const additions = BROWSER_NAG_FILTER_SOURCES.filter((s) => !existingIds.has(s.id));
    return [...base, ...additions];
}

function isBlockedBrowserNagRequest(url, reqHost, refHost, settings) {
    if (!isBrowserNagsEnabled(settings) || !url) return false;
    const u = String(url).toLowerCase();
    const h = normalizeHost(reqHost);
    const ref = normalizeHost(refHost);

    // Strictly preserve authentication, Gmail, and login flows
    if (
        isProtectedGoogleWorkspaceHost(h) ||
        u.includes('accounts.google.com') ||
        u.includes('mail.google.com') ||
        u.includes('/oauth') ||
        u.includes('/signin') ||
        u.includes('/login')
    ) {
        return false;
    }

    // Google Search "Switch to Chrome" / "Sign in to Google" callout iframe
    if (h === 'ogs.google.com' && u.includes('/widget/callout')) {
        return true;
    }

    // DuckDuckGo browser/extension promo assets & widgets
    if (
        (h === 'duckduckgo.com' || h.endsWith('.duckduckgo.com')) &&
        (u.includes('/promo/') || u.includes('browser_promo') || u.includes('extension_promo'))
    ) {
        return true;
    }

    // Avoid blocking legitimate calls originating from protected Workspace tabs
    if (isProtectedGoogleWorkspaceHost(ref)) {
        return false;
    }

    return false;
}

function getBrowserNagCosmeticCss(host, settings) {
    if (!isBrowserNagsEnabled(settings) || !host) return '';
    const h = normalizeHost(host).replace(/^www\./, '');

    if (isProtectedGoogleWorkspaceHost(host)) {
        return '';
    }

    if (h === 'duckduckgo.com' || h.endsWith('.duckduckgo.com')) {
        return `
            .js-badge-link, .badge-link--serp, .header--aside__msg, .ddg-extension-hide,
            .js-side-pm, [data-testid="browser-promo"], [data-testid="serp-promo"],
            [data-testid="extension-cta"], [class*="BrowserPromo"], [class*="browser-promo"],
            .modal--popout.js-badge-modal, .onboarding-ed, .js-onboarding-ed,
            div[class*="atb-newtab"], section[class*="download-cta"], .js-ddg-promo {
                display: none !important;
                visibility: hidden !important;
                pointer-events: none !important;
            }
        `;
    }

    if (isGoogleSearchHost(host)) {
        return `
            iframe[name="callout"], iframe[src*="ogs.google.com/widget/callout"],
            div[role="dialog"][aria-label*="Chrome"], div[role="dialog"][aria-label*="Google"],
            promo-throttler, mobile-promo, .gb_Wa, .gb_Xa,
            [data-ogsr-up] ~ div[role="dialog"], g-snackbar[data-ved]:has(a[href*="chrome"]) {
                display: none !important;
                visibility: hidden !important;
                pointer-events: none !important;
            }
        `;
    }

    if (h === 'bing.com' || h.endsWith('.bing.com')) {
        return `
            #b_notificationContainer_bop, #bnp_container, .b_promobanner, #id_ms_edge_promo,
            [id*="edge_promo"], [class*="edgePromo"], .hp_sw_pad [data-id*="Edge"], .b_edge_promo {
                display: none !important;
                visibility: hidden !important;
                pointer-events: none !important;
            }
        `;
    }

    if (h === 'youtube.com' || h.endsWith('.youtube.com')) {
        return `
            ytd-mealbar-promo-renderer, tp-yt-paper-dialog:has(yt-mealbar-promo-renderer),
            yt-upsell-dialog-renderer, tp-yt-paper-dialog:has(yt-upsell-dialog-renderer) {
                display: none !important;
                visibility: hidden !important;
                pointer-events: none !important;
            }
        `;
    }

    // Do not apply generic selectors to other google.* subdomains
    if (h === 'google.com' || h.endsWith('.google.com')) {
        return '';
    }

    // Universal non-Google/non-YouTube browser & app-install nags
    return `
        #smartbanner, .smartbanner, [data-testid="app-install-banner"],
        shreddit-async-loader[bundlename="bottom_bar_xpromo"], xpromo-app-selector,
        div[class*="chrome-promo"], div[class*="browser-upsell"], div[id*="browser-upsell"] {
            display: none !important;
            visibility: hidden !important;
            pointer-events: none !important;
        }
    `;
}

module.exports = {
    BROWSER_NAG_FILTER_SOURCES,
    isBrowserNagsEnabled,
    isProtectedGoogleWorkspaceHost,
    isGoogleSearchHost,
    getEffectiveFilterSources,
    isBlockedBrowserNagRequest,
    getBrowserNagCosmeticCss
};
