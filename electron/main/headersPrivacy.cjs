'use strict';

const RELATED_FIRST_PARTY_FAMILIES = [
    ['librus.pl', 'konto.librus.pl', 'synergia.librus.pl', 'api.librus.pl', 'portal.librus.pl'],
    ['google.com', 'youtube.com', 'youtu.be', 'googlevideo.com', 'ytimg.com', 'ggpht.com', 'youtube-nocookie.com', 'googleapis.com', 'gstatic.com', 'accounts.google.com', 'googleusercontent.com', 'gmail.com', 'doubleclick.net', 'googlesyndication.com', 'googleadservices.com'],
    ['microsoft.com', 'live.com', 'microsoftonline.com', 'office.com', 'office365.com'],
    ['allegro.pl', 'allegrostatic.com'],
    ['gov.pl', 'login.gov.pl', 'pz.gov.pl']
];

function extractHostname(urlOrHost) {
    if (!urlOrHost || typeof urlOrHost !== 'string') return '';
    const trimmed = urlOrHost.trim();
    if (!trimmed || trimmed === 'about:blank') return '';
    try {
        if (trimmed.includes('://')) {
            return new URL(trimmed).hostname.toLowerCase().replace(/\.$/, '');
        }
        return trimmed.toLowerCase().replace(/^www\./, '').replace(/\.$/, '');
    } catch (_) {
        return '';
    }
}

function getBaseDomain(urlOrHost) {
    const host = extractHostname(urlOrHost);
    if (!host) return '';
    const parts = host.split('.').filter(Boolean);
    if (parts.length <= 2) return host;
    const tld2 = parts.slice(-2).join('.');
    if (['co.uk', 'com.au', 'co.nz', 'co.jp', 'com.br', 'com.pl', 'org.pl', 'edu.pl', 'gov.pl'].includes(tld2)) {
        return parts.slice(-3).join('.');
    }
    return parts.slice(-2).join('.');
}

function areRelatedFirstPartyDomains(domainA, domainB) {
    const hostA = extractHostname(domainA);
    const hostB = extractHostname(domainB);
    if (!hostA || !hostB) return false;
    const baseA = getBaseDomain(hostA);
    const baseB = getBaseDomain(hostB);
    if (hostA === hostB || (baseA && baseA === baseB)) return true;

    const matchesEntry = (host, base, entry) => (
        host === entry || host.endsWith('.' + entry) || base === entry
    );
    return RELATED_FIRST_PARTY_FAMILIES.some((family) => (
        family.some((entry) => matchesEntry(hostA, baseA, entry)) &&
        family.some((entry) => matchesEntry(hostB, baseB, entry))
    ));
}

function isAuthOrSsoFlowUrl(targetUrl) {
    if (!targetUrl || typeof targetUrl !== 'string') return false;
    const lower = targetUrl.toLowerCase();
    return (
        lower.includes('/oauth') ||
        lower.includes('/authorize') ||
        lower.includes('/auth/') ||
        lower.includes('/signin') ||
        lower.includes('/login') ||
        lower.includes('/sso') ||
        lower.includes('/saml') ||
        lower.includes('/openid') ||
        lower.includes('/callback') ||
        lower.includes('login.gov.pl') ||
        lower.includes('login.microsoftonline.com') ||
        lower.includes('login.live.com') ||
        lower.includes('appleid.apple.com')
    );
}

function isCaptchaChallengeUrl(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') return false;
    const u = rawUrl.toLowerCase();
    return (
        u.includes('challenges.cloudflare.com') ||
        u.includes('/cdn-cgi/challenge-platform') ||
        u.includes('/cdn-cgi/turnstile') ||
        u.includes('cloudflare.com') ||
        u.includes('hcaptcha.com') ||
        u.includes('recaptcha.net') ||
        ((u.includes('google.com') || u.includes('gstatic.com')) && u.includes('/recaptcha')) ||
        u.includes('arkoselabs.com') ||
        u.includes('funcaptcha.com') ||
        u.includes('geetest.com') ||
        u.includes('mtcaptcha.com') ||
        u.includes('captcha-delivery.com') ||
        u.includes('datadome.co') ||
        u.includes('kasada.io') ||
        u.includes('perimeterx.net') ||
        u.includes('px-cdn.net')
    );
}

function isThirdPartyCookieRequest(requestUrl, referrerUrl, mainFrameUrl, initiatorUrl = '') {
    if (!requestUrl) return false;
    try {
        if (
            isCaptchaChallengeUrl(requestUrl) ||
            isCaptchaChallengeUrl(referrerUrl) ||
            isCaptchaChallengeUrl(initiatorUrl)
        ) {
            return false;
        }
        const reqHost = extractHostname(requestUrl);
        if (!reqHost) return false;

        // Critical Auth, Identity & Platform domains - NEVER block cookies or tokens for authentication flows!
        if (
            reqHost.includes('google.com') ||
            reqHost.includes('youtube.com') ||
            reqHost.includes('youtu.be') ||
            reqHost.includes('googlevideo.com') ||
            reqHost.includes('ytimg.com') ||
            reqHost.includes('ggpht.com') ||
            reqHost.includes('youtube-nocookie.com') ||
            reqHost.includes('gstatic.com') ||
            reqHost.includes('googleapis.com') ||
            reqHost.includes('googleusercontent.com') ||
            reqHost.includes('gmail.com') ||
            reqHost.includes('firebaseapp.com') ||
            reqHost.includes('firebaseinstallations.googleapis.com') ||
            reqHost.includes('appleid.apple.com') ||
            reqHost.includes('facebook.com') ||
            reqHost.includes('github.com') ||
            reqHost.includes('twitter.com') ||
            reqHost.includes('x.com') ||
            reqHost.includes('microsoft.com') ||
            reqHost.includes('microsoftonline.com') ||
            reqHost.includes('live.com') ||
            reqHost.includes('office.com') ||
            reqHost.includes('voxmedia.com') ||
            reqHost.includes('cloudflare.com') ||
            reqHost.includes('challenges.cloudflare.com') ||
            reqHost.includes('hcaptcha.com') ||
            reqHost.includes('recaptcha.net') ||
            reqHost.includes('turnstile') ||
            reqHost.includes('arkoselabs.com') ||
            reqHost.includes('funcaptcha.com') ||
            reqHost.includes('geetest.com') ||
            reqHost.includes('mtcaptcha.com') ||
            reqHost.includes('captcha-delivery.com') ||
            reqHost.includes('datadome.co') ||
            reqHost.includes('kasada.io') ||
            reqHost.includes('perimeterx.net') ||
            reqHost.includes('px-cdn.net')
        ) {
            return false;
        }

        const targetBase = getBaseDomain(reqHost);
        const contextUrls = [referrerUrl, mainFrameUrl, initiatorUrl].filter(Boolean);
        let hasKnownContext = false;

        for (const ctxUrl of contextUrls) {
            const ctxHost = extractHostname(ctxUrl);
            if (!ctxHost) continue;
            hasKnownContext = true;
            if (getBaseDomain(ctxHost) === targetBase || areRelatedFirstPartyDomains(reqHost, ctxHost)) {
                return false; // First-party or related SSO family request
            }
        }

        // If tab origin/referrer isn't established yet (e.g. early incognito navigation), do not strip
        if (!hasKnownContext) return false;

        return true;
    } catch (_) {
        return false;
    }
}


function isYouTubeOrigin(urlOrHost) {
    const host = extractHostname(urlOrHost);
    if (!host) return false;
    return (
        host === 'youtube.com' ||
        host.endsWith('.youtube.com') ||
        host === 'youtu.be' ||
        host.endsWith('.youtu.be') ||
        host === 'youtube-nocookie.com' ||
        host.endsWith('.youtube-nocookie.com')
    );
}


function deleteHeadersCaseInsensitive(headersObj, targetLowerName) {
    if (!headersObj) return;
    for (const key of Object.keys(headersObj)) {
        if (key.toLowerCase() === targetLowerName) {
            delete headersObj[key];
        }
    }
}

function getHeaderCaseInsensitive(headersObj, targetLowerName) {
    if (!headersObj) return { key: null, value: undefined };
    for (const key of Object.keys(headersObj)) {
        if (key.toLowerCase() === targetLowerName) {
            return { key, value: headersObj[key] };
        }
    }
    return { key: null, value: undefined };
}

function setHeaderCaseInsensitive(headersObj, preferredName, value) {
    if (!headersObj) return;
    deleteHeadersCaseInsensitive(headersObj, preferredName.toLowerCase());
    headersObj[preferredName] = value;
}

function buildChromeSecChUaHeader(existingHeaderVal, versionStr, defaultGreaseVer) {
    const raw = Array.isArray(existingHeaderVal) ? existingHeaderVal.join(', ') : String(existingHeaderVal || '');
    let greaseToken = '';
    if (raw) {
        const parts = raw.match(/"[^"]+"\s*;\s*v="[^"]+"/g) || [];
        for (const part of parts) {
            const lower = part.toLowerCase();
            if (lower.includes('not') && lower.includes('brand')) {
                greaseToken = part.replace(/\s*;\s*v=/, ';v=');
                break;
            }
        }
    }
    if (!greaseToken) {
        greaseToken = `"Not_A Brand";v="${defaultGreaseVer}"`;
    }
    return `"Google Chrome";v="${versionStr}", "Chromium";v="${versionStr}", ${greaseToken}`;
}


function applyPrivacySignalHeaders(requestHeaders, reqUrl, settingsStore) {
    if (!requestHeaders || typeof requestHeaders !== 'object') return;
    const urlStr = String(reqUrl || '');
    if (!urlStr.startsWith('http://') && !urlStr.startsWith('https://')) return;

    if (settingsStore?.gpc !== false) {
        setHeaderCaseInsensitive(requestHeaders, 'Sec-GPC', '1');
    } else {
        deleteHeadersCaseInsensitive(requestHeaders, 'sec-gpc');
    }

    if (settingsStore?.dnt !== false) {
        setHeaderCaseInsensitive(requestHeaders, 'DNT', '1');
    } else {
        deleteHeadersCaseInsensitive(requestHeaders, 'dnt');
    }
}

function createHeadersPrivacy(ctx) {
    const { webContents, isGoogleAuthUrl, CHROME_USER_AGENT, CHROME_VERSION, extensionDnrEngine } = ctx;

    const configuredSessions = new WeakSet();

    function resolveCookieRequestContext(details) {
        let ownerUrl = details.referrer || '';
        if (typeof details.webContentsId === 'number' && details.webContentsId > 0) {
            try {
                const wc = webContents.fromId(details.webContentsId);
                if (wc && !wc.isDestroyed()) {
                    const wcUrl = wc.getURL();
                    if (wcUrl && wcUrl !== 'about:blank') {
                        ownerUrl = wcUrl;
                    }
                }
            } catch (_) {}
        }
        if (!ownerUrl) ownerUrl = ctx.latestActiveWebviewUrl;

        const isGoogleAuth = (
            isGoogleAuthUrl(details.url) ||
            isGoogleAuthUrl(details.referrer) ||
            isGoogleAuthUrl(ownerUrl)
        );
        return { ownerUrl, isGoogleAuth };
    }


    function shouldStripThirdPartyCookies(details, context) {
        if (!ctx.settingsStore.block3rdParty) return false;
        if (!details || details.resourceType === 'mainFrame') return false;
        if (context.isGoogleAuth) return false;
        if (
            isCaptchaChallengeUrl(details.url) ||
            isCaptchaChallengeUrl(details.referrer) ||
            isCaptchaChallengeUrl(details.initiator)
        ) {
            return false;
        }

        const { ownerUrl } = context;
        if (
            isYouTubeOrigin(ownerUrl) ||
            isYouTubeOrigin(details.referrer) ||
            isYouTubeOrigin(details.initiator)
        ) {
            return false;
        }
        if (details.resourceType === 'subFrame' && (
            isAuthOrSsoFlowUrl(details.url) ||
            isAuthOrSsoFlowUrl(details.referrer) ||
            isAuthOrSsoFlowUrl(ownerUrl)
        )) {
            return false;
        }

        if (details.statusCode >= 300 && details.statusCode < 400) {
            return false;
        }

        const targetBase = getBaseDomain(details.url);
        if (targetBase && (
            targetBase === getBaseDomain(ownerUrl) ||
            targetBase === getBaseDomain(details.referrer) ||
            targetBase === getBaseDomain(details.initiator)
        )) {
            return false;
        }

        if (
            areRelatedFirstPartyDomains(details.url, ownerUrl) ||
            areRelatedFirstPartyDomains(details.url, details.referrer) ||
            areRelatedFirstPartyDomains(details.url, details.initiator)
        ) {
            return false;
        }

        return isThirdPartyCookieRequest(details.url, details.referrer, ownerUrl, details.initiator);
    }


    function setupHeadersHandler(sess) {
        if (!sess || !sess.webRequest) return;

        const secChUaPlatform = process.platform === 'linux' ? '"Linux"' : process.platform === 'darwin' ? '"macOS"' : '"Windows"';
        const chromeMajor = (process.versions.chrome || '134').split('.')[0];

        sess.webRequest.onBeforeSendHeaders((details, callback) => {
            deleteHeadersCaseInsensitive(details.requestHeaders, 'x-electron-version');

            const cookieCtx = resolveCookieRequestContext(details);

            // Provide clean Chrome desktop identity without duplicate mixed-case headers
            setHeaderCaseInsensitive(details.requestHeaders, 'User-Agent', CHROME_USER_AGENT);

            const reqUrl = String(details.url || '');
            const isTrustworthyOrigin = reqUrl.startsWith('https://') || /^http:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/i.test(reqUrl);
            const existingChUa = getHeaderCaseInsensitive(details.requestHeaders, 'sec-ch-ua');
            if (existingChUa.key || (isTrustworthyOrigin && details.method !== 'OPTIONS')) {
                const existingMobile = getHeaderCaseInsensitive(details.requestHeaders, 'sec-ch-ua-mobile');
                const existingPlatform = getHeaderCaseInsensitive(details.requestHeaders, 'sec-ch-ua-platform');
                setHeaderCaseInsensitive(
                    details.requestHeaders,
                    existingChUa.key || 'sec-ch-ua',
                    buildChromeSecChUaHeader(existingChUa.value, chromeMajor, '24')
                );
                setHeaderCaseInsensitive(details.requestHeaders, existingMobile.key || 'sec-ch-ua-mobile', '?0');
                setHeaderCaseInsensitive(details.requestHeaders, existingPlatform.key || 'sec-ch-ua-platform', secChUaPlatform);
            }

            const existingFullList = getHeaderCaseInsensitive(details.requestHeaders, 'sec-ch-ua-full-version-list');
            if (existingFullList.key) {
                setHeaderCaseInsensitive(
                    details.requestHeaders,
                    existingFullList.key,
                    buildChromeSecChUaHeader(existingFullList.value, CHROME_VERSION, '24.0.0.0')
                );
            }
            const existingFullVer = getHeaderCaseInsensitive(details.requestHeaders, 'sec-ch-ua-full-version');
            if (existingFullVer.key) {
                setHeaderCaseInsensitive(details.requestHeaders, existingFullVer.key, `"${CHROME_VERSION}"`);
            }

            applyPrivacySignalHeaders(details.requestHeaders, reqUrl, ctx.settingsStore);

            // Prompt SSR websites with the effective color scheme (including Windows OS dark mode)
            if (isTrustworthyOrigin && (details.resourceType === 'mainFrame' || details.resourceType === 'subFrame')) {
                try {
                    const scheme = typeof ctx.getEffectiveColorScheme === 'function'
                        ? ctx.getEffectiveColorScheme()
                        : 'dark';
                    const isExcluded = typeof ctx.isUrlExcludedFromDarkMode === 'function' && typeof ctx.resolveSmartDarkConfig === 'function'
                        ? ctx.isUrlExcludedFromDarkMode(reqUrl, ctx.resolveSmartDarkConfig().exclusions)
                        : false;
                    const headerScheme = (isExcluded && scheme === 'dark') ? 'light' : scheme;
                    setHeaderCaseInsensitive(details.requestHeaders, 'Sec-CH-Prefers-Color-Scheme', headerScheme);
                } catch (_) {}
            }

            // Top-level document navigations, SSO redirects, and first-party/related families must NEVER have cookies stripped
            if (shouldStripThirdPartyCookies(details, cookieCtx)) {
                deleteHeadersCaseInsensitive(details.requestHeaders, 'cookie');
            }

            extensionDnrEngine.applyRequestHeadersForSession(sess, details);

            callback({ cancel: false, requestHeaders: details.requestHeaders });
        });

        sess.webRequest.onHeadersReceived((details, callback) => {
            const responseHeaders = { ...details.responseHeaders };
            const cookieCtx = resolveCookieRequestContext(details);

            if (shouldStripThirdPartyCookies(details, cookieCtx)) {
                deleteHeadersCaseInsensitive(responseHeaders, 'set-cookie');
            }

            const isChallenge = isCaptchaChallengeUrl(details.url);
            if (ctx.localDialogPort && !cookieCtx.isGoogleAuth && !isChallenge) {
                for (const headerKey of Object.keys(responseHeaders)) {
                    const lowerKey = headerKey.toLowerCase();
                    if (lowerKey === 'content-security-policy' || lowerKey === 'content-security-policy-report-only') {
                        responseHeaders[headerKey] = responseHeaders[headerKey].map(val => {
                            if (/connect-src\s+/i.test(val)) {
                                return val.replace(/connect-src\s+([^;]+)/i, (match, sources) => {
                                    const additions = [];
                                    if (!sources.includes(`127.0.0.1:${ctx.localDialogPort}`)) additions.push(`http://127.0.0.1:${ctx.localDialogPort}`);
                                    if (!sources.includes('data:')) additions.push('data:');
                                    if (!sources.includes('blob:')) additions.push('blob:');
                                    return additions.length > 0 ? `connect-src ${sources.trim()} ${additions.join(' ')}` : match;
                                });
                            }
                            if (/default-src\s+/i.test(val)) {
                                return val + `; connect-src * 'self' data: blob: filesystem: http://127.0.0.1:${ctx.localDialogPort}`;
                            }
                            return val;
                        });
                    }
                }
            }
            extensionDnrEngine.applyResponseHeadersForSession(sess, details, responseHeaders);
            callback({ responseHeaders });
        });
    }


    return {
        configuredSessions,
        resolveCookieRequestContext,
        shouldStripThirdPartyCookies,
        setupHeadersHandler
    };
}

module.exports = {
    RELATED_FIRST_PARTY_FAMILIES,
    extractHostname,
    getBaseDomain,
    areRelatedFirstPartyDomains,
    isAuthOrSsoFlowUrl,
    isCaptchaChallengeUrl,
    isThirdPartyCookieRequest,
    isYouTubeOrigin,
    deleteHeadersCaseInsensitive,
    getHeaderCaseInsensitive,
    setHeaderCaseInsensitive,
    buildChromeSecChUaHeader,
    applyPrivacySignalHeaders,
    createHeadersPrivacy
};
