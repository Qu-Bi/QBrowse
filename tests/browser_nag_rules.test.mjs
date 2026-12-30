import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
    BROWSER_NAG_FILTER_SOURCES,
    isBrowserNagsEnabled,
    isProtectedGoogleWorkspaceHost,
    isGoogleSearchHost,
    getEffectiveFilterSources,
    isBlockedBrowserNagRequest,
    getBrowserNagCosmeticCss
} = require('../electron/main/browserNagRules.cjs');

// Default enabled, explicit false disables
assert.equal(isBrowserNagsEnabled({}), true);
assert.equal(isBrowserNagsEnabled({ adblockBrowserNags: true }), true);
assert.equal(isBrowserNagsEnabled({ adblockBrowserNags: false }), false);

// Filter sources include uBlock overlays & others when enabled
const base = [{ id: 'easylist', url: 'https://easylist.to/easylist/easylist.txt' }];
const withNags = getEffectiveFilterSources({ adblockBrowserNags: true }, base);
assert.equal(withNags.length, base.length + BROWSER_NAG_FILTER_SOURCES.length);
assert.ok(withNags.some((s) => s.id === 'ublock-annoyances-overlays'));
assert.ok(withNags.some((s) => s.id === 'ublock-annoyances-others'));
const withoutNags = getEffectiveFilterSources({ adblockBrowserNags: false }, base);
assert.equal(withoutNags.length, base.length);

// Host classification protects Workspace & auth subdomains
assert.equal(isProtectedGoogleWorkspaceHost('mail.google.com'), true);
assert.equal(isProtectedGoogleWorkspaceHost('accounts.google.com'), true);
assert.equal(isProtectedGoogleWorkspaceHost('docs.google.com'), true);
assert.equal(isProtectedGoogleWorkspaceHost('www.google.com'), false);
assert.equal(isGoogleSearchHost('www.google.com'), true);
assert.equal(isGoogleSearchHost('www.google.pl'), true);
assert.equal(isGoogleSearchHost('mail.google.com'), false);

// Network request blocking
assert.equal(
    isBlockedBrowserNagRequest(
        'https://ogs.google.com/u/0/widget/callout?prid=19037050',
        'ogs.google.com',
        'www.google.com',
        { adblockBrowserNags: true }
    ),
    true
);
assert.equal(
    isBlockedBrowserNagRequest(
        'https://ogs.google.com/u/0/widget/callout?prid=19037050',
        'ogs.google.com',
        'www.google.com',
        { adblockBrowserNags: false }
    ),
    false
);
assert.equal(
    isBlockedBrowserNagRequest(
        'https://duckduckgo.com/promo/browser_promo.js',
        'duckduckgo.com',
        'duckduckgo.com',
        { adblockBrowserNags: true }
    ),
    true
);
assert.equal(
    isBlockedBrowserNagRequest(
        'https://accounts.google.com/signin/v2/identifier',
        'accounts.google.com',
        'www.google.com',
        { adblockBrowserNags: true }
    ),
    false
);
assert.equal(
    isBlockedBrowserNagRequest(
        'https://mail.google.com/mail/u/0/',
        'mail.google.com',
        'mail.google.com',
        { adblockBrowserNags: true }
    ),
    false
);

// Cosmetic CSS generation
const ddgCss = getBrowserNagCosmeticCss('duckduckgo.com', { adblockBrowserNags: true });
assert.ok(ddgCss.includes('[data-testid="browser-promo"]'));
assert.ok(ddgCss.includes('.js-badge-link'));

const googleCss = getBrowserNagCosmeticCss('www.google.pl', { adblockBrowserNags: true });
assert.ok(googleCss.includes('iframe[name="callout"]'));
assert.equal(getBrowserNagCosmeticCss('mail.google.com', { adblockBrowserNags: true }), '');
assert.equal(getBrowserNagCosmeticCss('accounts.google.com', { adblockBrowserNags: true }), '');

const bingCss = getBrowserNagCosmeticCss('www.bing.com', { adblockBrowserNags: true });
assert.ok(bingCss.includes('#b_notificationContainer_bop'));

const ytCss = getBrowserNagCosmeticCss('www.youtube.com', { adblockBrowserNags: true });
assert.ok(ytCss.includes('ytd-mealbar-promo-renderer'));
assert.equal(ytCss.includes('#movie_player'), false);

const genericCss = getBrowserNagCosmeticCss('example.com', { adblockBrowserNags: true });
assert.ok(genericCss.includes('#smartbanner'));

// Opt-out produces empty CSS everywhere
assert.equal(getBrowserNagCosmeticCss('duckduckgo.com', { adblockBrowserNags: false }), '');
assert.equal(getBrowserNagCosmeticCss('www.google.com', { adblockBrowserNags: false }), '');

console.log('browser_nag_rules.test.mjs: ALL PASSED');
