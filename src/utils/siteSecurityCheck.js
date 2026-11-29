/**
 * Pure, zero-telemetry URL & domain threat analyzer for QBrowse.
 * Runs 100% locally in-memory without any external network requests.
 */

const BRAND_CATALOG = [
    { name: 'paypal', domains: ['paypal.com', 'paypal.me'] },
    { name: 'google', domains: ['google.com', 'googleapis.com', 'googleusercontent.com', 'youtube.com', 'gmail.com', 'accounts.google.com'] },
    { name: 'microsoft', domains: ['microsoft.com', 'live.com', 'outlook.com', 'office.com', 'azure.com', 'microsoftonline.com'] },
    { name: 'apple', domains: ['apple.com', 'icloud.com', 'me.com'] },
    { name: 'amazon', domains: ['amazon.com', 'amazon.co.uk', 'amazon.de', 'amazon.ca', 'amazon.in', 'aws.amazon.com'] },
    { name: 'netflix', domains: ['netflix.com'] },
    { name: 'facebook', domains: ['facebook.com', 'fb.com', 'messenger.com'] },
    { name: 'instagram', domains: ['instagram.com'] },
    { name: 'whatsapp', domains: ['whatsapp.com'] },
    { name: 'linkedin', domains: ['linkedin.com'] },
    { name: 'github', domains: ['github.com', 'githubusercontent.com'] },
    { name: 'chase', domains: ['chase.com'] },
    { name: 'bankofamerica', domains: ['bankofamerica.com'] },
    { name: 'wellsfargo', domains: ['wellsfargo.com'] },
    { name: 'citibank', domains: ['citibank.com', 'citi.com'] },
    { name: 'coinbase', domains: ['coinbase.com'] },
    { name: 'binance', domains: ['binance.com', 'binance.us'] },
    { name: 'metamask', domains: ['metamask.io'] },
    { name: 'discord', domains: ['discord.com', 'discordapp.com'] },
    { name: 'steam', domains: ['steampowered.com', 'steamcommunity.com', 'steam.com'] },
    { name: 'dropbox', domains: ['dropbox.com'] },
    { name: 'adobe', domains: ['adobe.com'] },
    { name: 'spotify', domains: ['spotify.com'] },
    { name: 'ebay', domains: ['ebay.com'] },
    { name: 'walmart', domains: ['walmart.com'] },
    { name: 'fedex', domains: ['fedex.com'] },
    { name: 'dhl', domains: ['dhl.com'] },
    { name: 'usps', domains: ['usps.com'] },
    { name: 'telegram', domains: ['telegram.org', 't.me'] },
    { name: 'stripe', domains: ['stripe.com'] },
    { name: 'revolut', domains: ['revolut.com'] },
    { name: 'wise', domains: ['wise.com'] }
];

const HIGH_ABUSE_TLDS = new Set([
    'xyz', 'top', 'tk', 'ml', 'ga', 'cf', 'gq', 'buzz', 'club', 'icu',
    'work', 'click', 'link', 'cam', 'rest', 'bar', 'surf', 'monster',
    'loan', 'win', 'bid', 'vip', 'shop', 'online', 'site', 'website',
    'pw', 'cc', 'zip', 'mov'
]);

const URL_SHORTENERS = new Set([
    'bit.ly', 'tinyurl.com', 't.co', 'goo.gl', 'ow.ly', 'is.gd',
    'buff.ly', 'rebrand.ly', 'cutt.ly', 'rb.gy', 'shorturl.at',
    'tiny.cc', 'v.gd', 'lnkd.in', 't.ly', 's.id', 'short.io'
]);

const SENSITIVE_KEYWORDS = [
    'login', 'signin', 'sign-in', 'log-in', 'auth', 'authenticate',
    'account', 'password', 'passwd', 'bank', 'banking', 'payment',
    'pay', 'checkout', 'billing', 'wallet', 'card', 'verify',
    'verification', 'credential', 'oauth', 'sso', 'recover', 'unlock',
    'suspend', 'confirm', 'security-check'
];

const SECOND_LEVEL_TLDS = new Set([
    'co.uk', 'org.uk', 'ac.uk', 'gov.uk', 'co.jp', 'co.kr',
    'com.au', 'net.au', 'com.br', 'com.mx', 'co.in', 'com.sg'
]);

/**
 * Compute Levenshtein edit distance between two strings.
 */
function levenshtein(a, b) {
    if (a === b) return 0;
    const m = a.length;
    const n = b.length;
    if (m === 0) return n;
    if (n === 0) return m;

    const dp = Array.from({ length: n + 1 }, (_, i) => i);
    for (let i = 1; i <= m; i++) {
        let prev = dp[0];
        dp[0] = i;
        for (let j = 1; j <= n; j++) {
            const temp = dp[j];
            if (a[i - 1] === b[j - 1]) {
                dp[j] = prev;
            } else {
                dp[j] = 1 + Math.min(prev, dp[j], dp[j - 1]);
            }
            prev = temp;
        }
    }
    return dp[n];
}

/**
 * Normalize common leetspeak/homoglyph substitutions for typosquatting checks.
 */
function normalizeLookalikes(str) {
    return str
        .toLowerCase()
        .replace(/0/g, 'o')
        .replace(/1/g, 'l')
        .replace(/3/g, 'e')
        .replace(/4/g, 'a')
        .replace(/5/g, 's')
        .replace(/7/g, 't')
        .replace(/8/g, 'b')
        .replace(/vv/g, 'w')
        .replace(/rn/g, 'm');
}

/**
 * Extract registrable domain (eTLD+1 approximation) and subdomain labels.
 */
function parseDomainParts(hostname) {
    const clean = hostname.replace(/\.+$/, '').toLowerCase();
    const parts = clean.split('.').filter(Boolean);
    if (parts.length <= 2) {
        return {
            registrable: clean,
            sld: parts[0] || '',
            tld: parts[parts.length - 1] || '',
            subdomains: []
        };
    }

    const lastTwo = `${parts[parts.length - 2]}.${parts[parts.length - 1]}`;
    if (SECOND_LEVEL_TLDS.has(lastTwo) && parts.length >= 3) {
        return {
            registrable: parts.slice(-3).join('.'),
            sld: parts[parts.length - 3],
            tld: lastTwo,
            subdomains: parts.slice(0, -3)
        };
    }

    return {
        registrable: parts.slice(-2).join('.'),
        sld: parts[parts.length - 2],
        tld: parts[parts.length - 1],
        subdomains: parts.slice(0, -2)
    };
}

function isIpv4(host) {
    const parts = host.split('.');
    if (parts.length !== 4) return false;
    return parts.every(p => /^\d{1,3}$/.test(p) && Number(p) >= 0 && Number(p) <= 255);
}

function isPrivateIp(host) {
    if (host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host === '::1') return true;
    if (/^10\./.test(host) || /^192\.168\./.test(host)) return true;
    if (/^172\.(1[6-9]|2\d|3[01])\./.test(host)) return true;
    return false;
}

function isNumericOrHexIp(host) {
    return /^(0x[0-9a-f]+|\d{8,10})$/i.test(host);
}

function hasMixedScriptOrNonAscii(rawHost) {
    if (!rawHost) return false;
    // Any non-ASCII character in raw hostname (e.g. Cyrillic 'а', Greek 'ο')
    return /[^\x00-\x7F]/.test(rawHost);
}

function findSensitiveKeywords(text) {
    const lower = text.toLowerCase();
    return SENSITIVE_KEYWORDS.filter(kw => lower.includes(kw));
}

/**
 * Analyze a URL locally for phishing, spoofing, typosquatting, and transport risks.
 * @param {string} rawUrl
 * @returns {{
 *   level: 'safe' | 'caution' | 'suspicious' | 'danger',
 *   score: number,
 *   summary: string,
 *   checks: Array<{ id: string, label: string, status: 'pass' | 'warn' | 'fail', detail: string }>,
 *   warnings: string[]
 * }}
 */
export function analyzeSiteSecurity(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') {
        return {
            level: 'caution',
            score: 50,
            summary: 'No URL provided to analyze.',
            checks: [],
            warnings: ['No active URL detected.']
        };
    }

    const trimmed = rawUrl.trim();
    if (trimmed.startsWith('qbrowse://') || trimmed.startsWith('about:') || trimmed.startsWith('chrome://')) {
        return {
            level: 'safe',
            score: 100,
            summary: 'Internal browser page.',
            checks: [
                { id: 'internal', label: 'Internal Page', status: 'pass', detail: 'Served locally by QBrowse.' }
            ],
            warnings: []
        };
    }

    if (trimmed.startsWith('file://')) {
        return {
            level: 'safe',
            score: 95,
            summary: 'Local file opened from your device.',
            checks: [
                { id: 'local-file', label: 'Local File', status: 'pass', detail: 'No remote network transport.' }
            ],
            warnings: []
        };
    }

    // Extract raw authority before URL() punycode-encodes non-ASCII hostnames
    const authorityMatch = trimmed.match(/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\/([^/?#]+)/);
    const rawAuthority = authorityMatch ? authorityMatch[1] : trimmed.split('/')[0];
    const rawHostOnly = rawAuthority.includes('@') ? rawAuthority.split('@').pop() : rawAuthority;
    const rawHostNoPort = rawHostOnly.replace(/:\d+$/, '');

    let parsed;
    try {
        const normalizedInput = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed) ? trimmed : `https://${trimmed}`;
        parsed = new URL(normalizedInput);
    } catch {
        return {
            level: 'caution',
            score: 50,
            summary: 'Malformed or unrecognized URL format.',
            checks: [
                { id: 'url-parse', label: 'URL Format', status: 'warn', detail: 'Could not parse URL structure.' }
            ],
            warnings: ['URL format could not be parsed cleanly.']
        };
    }

    const protocol = parsed.protocol.toLowerCase();
    const hostname = parsed.hostname.toLowerCase();
    const fullLower = `${hostname}${parsed.pathname}${parsed.search}`.toLowerCase();
    const { registrable, sld, tld, subdomains } = parseDomainParts(hostname);

    let penalty = 0;
    const checks = [];
    const warnings = [];

    // 1. Credential-masking @ URL check
    if (parsed.username || parsed.password || rawAuthority.includes('@')) {
        penalty += 55;
        checks.push({
            id: 'at-masking',
            label: 'Credential Masking (@)',
            status: 'fail',
            detail: `URL contains "@" authority trickery targeting "${hostname}".`
        });
        warnings.push(`Deceptive "@" in URL: browser actually connects to "${hostname}", not the text before "@".`);
    } else {
        checks.push({
            id: 'at-masking',
            label: 'URL Authority',
            status: 'pass',
            detail: 'No "@" credential-masking detected.'
        });
    }

    // 2. Punycode / IDN Homograph Spoofing
    const hasPunycode = hostname.split('.').some(label => label.startsWith('xn--'));
    const hasNonAscii = hasMixedScriptOrNonAscii(rawHostNoPort);
    if (hasPunycode || hasNonAscii) {
        penalty += 45;
        checks.push({
            id: 'idn-homograph',
            label: 'IDN / Homograph',
            status: 'fail',
            detail: hasPunycode
                ? `Punycode domain (${hostname}) may disguise lookalike characters.`
                : 'Non-ASCII / mixed-script characters detected in domain name.'
        });
        warnings.push('Possible IDN homograph attack: domain uses Punycode or non-ASCII lookalike characters.');
    } else {
        checks.push({
            id: 'idn-homograph',
            label: 'Character Script',
            status: 'pass',
            detail: 'Standard ASCII domain characters.'
        });
    }

    // 3. Raw IP / Obfuscated IP Host
    const isRawIp = isIpv4(hostname) || hostname.startsWith('[') || isNumericOrHexIp(hostname);
    const isLocal = isPrivateIp(hostname);
    if (isRawIp) {
        if (isLocal) {
            penalty += 10;
            checks.push({
                id: 'raw-ip',
                label: 'Host Type',
                status: 'warn',
                detail: `Local/private IP address (${hostname}).`
            });
        } else {
            penalty += 35;
            checks.push({
                id: 'raw-ip',
                label: 'Raw IP Host',
                status: 'fail',
                detail: `Site uses a raw IP address (${hostname}) instead of a domain name.`
            });
            warnings.push(`Raw IP host (${hostname}): legitimate services rarely ask for logins on bare IP addresses.`);
        }
    }

    // 4. Brand Impersonation / Typosquatting
    let brandHit = null;
    if (!isRawIp && sld) {
        const cleanHost = hostname.replace(/^www\./, '');
        for (const brand of BRAND_CATALOG) {
            const isOfficial = brand.domains.some(
                d => cleanHost === d || cleanHost.endsWith(`.${d}`)
            );
            if (isOfficial) {
                brandHit = { type: 'official', brand: brand.name };
                break;
            }

            // Check brand name embedded in subdomain or hyphenated phishing domain
            const subdomainStr = subdomains.join('.');
            const hasBrandInSubdomain = subdomainStr.includes(brand.name);
            const hasBrandInHyphenSld = sld.includes(brand.name) && sld !== brand.name;

            if (hasBrandInSubdomain || hasBrandInHyphenSld) {
                brandHit = {
                    type: 'impersonation',
                    brand: brand.name,
                    reason: hasBrandInSubdomain
                        ? `Uses "${brand.name}" inside a subdomain on unrelated domain "${registrable}".`
                        : `Hyphenated/compound domain "${registrable}" embeds "${brand.name}".`
                };
                break;
            }

            // Check Levenshtein distance <= 2 on SLD (raw and lookalike-normalized)
            if (brand.name.length >= 4 && sld.length >= 3) {
                const distRaw = levenshtein(sld, brand.name);
                const distNorm = levenshtein(normalizeLookalikes(sld), brand.name);
                const minDist = Math.min(distRaw, distNorm);
                if (minDist <= 2 && sld !== brand.name && Math.abs(sld.length - brand.name.length) <= 2) {
                    brandHit = {
                        type: 'typosquat',
                        brand: brand.name,
                        reason: `Domain "${registrable}" closely mimics "${brand.domains[0]}" (typosquatting).`
                    };
                    break;
                }
            }
        }
    }

    if (brandHit && (brandHit.type === 'impersonation' || brandHit.type === 'typosquat')) {
        penalty += 60;
        checks.push({
            id: 'brand-spoof',
            label: 'Brand Impersonation',
            status: 'fail',
            detail: brandHit.reason
        });
        warnings.push(brandHit.reason);
    } else if (!isRawIp) {
        checks.push({
            id: 'brand-spoof',
            label: 'Domain Identity',
            status: 'pass',
            detail: brandHit?.type === 'official'
                ? `Matches official ${brandHit.brand} domain.`
                : 'No brand impersonation or typosquatting detected.'
        });
    }

    // 5. Transport Security (HTTPS vs HTTP) + Sensitive Paths
    const sensitiveMatches = findSensitiveKeywords(fullLower);
    if (protocol === 'http:' && !isLocal) {
        if (sensitiveMatches.length > 0) {
            penalty += 55;
            checks.push({
                id: 'transport',
                label: 'Transport Security',
                status: 'fail',
                detail: `Unencrypted HTTP on sensitive path (${sensitiveMatches.slice(0, 2).join(', ')}).`
            });
            warnings.push('Unencrypted HTTP page with login/payment keywords — credentials can be intercepted.');
        } else {
            penalty += 20;
            checks.push({
                id: 'transport',
                label: 'Transport Security',
                status: 'warn',
                detail: 'Connection is unencrypted (HTTP).'
            });
            warnings.push('Site uses unencrypted HTTP instead of HTTPS.');
        }
    } else if (protocol === 'https:') {
        checks.push({
            id: 'transport',
            label: 'HTTPS Transport',
            status: 'pass',
            detail: 'Encrypted HTTPS connection.'
        });
    }

    // 6. High-Abuse TLD + Auth/Finance Keywords
    const isHighAbuseTld = HIGH_ABUSE_TLDS.has(tld);
    if (isHighAbuseTld && sensitiveMatches.length > 0) {
        penalty += 40;
        checks.push({
            id: 'tld-risk',
            label: 'TLD & Intent',
            status: 'fail',
            detail: `High-abuse ".${tld}" TLD combined with auth/finance keywords (${sensitiveMatches.slice(0, 2).join(', ')}).`
        });
        warnings.push(`High-risk combination: ".${tld}" domain requesting ${sensitiveMatches[0]} / account action.`);
    } else if (isHighAbuseTld) {
        penalty += 12;
        checks.push({
            id: 'tld-risk',
            label: 'TLD Reputation',
            status: 'warn',
            detail: `Uses ".${tld}", a TLD frequently targeted for spam or phishing.`
        });
    }

    // 7. Excessive Subdomain Nesting
    if (!isRawIp && subdomains.length >= 3) {
        penalty += 25;
        checks.push({
            id: 'subdomain-depth',
            label: 'Subdomain Nesting',
            status: 'warn',
            detail: `${subdomains.length} nested subdomains (${hostname}).`
        });
        warnings.push(`Excessive subdomain nesting (${subdomains.length} levels) often used to obscure the real domain "${registrable}".`);
    }

    // 8. URL Shorteners
    const cleanRegistrable = registrable.replace(/^www\./, '');
    if (URL_SHORTENERS.has(cleanRegistrable) || URL_SHORTENERS.has(hostname)) {
        penalty += 18;
        checks.push({
            id: 'url-shortener',
            label: 'URL Shortener',
            status: 'warn',
            detail: `"${cleanRegistrable}" hides the final destination URL.`
        });
        warnings.push(`URL shortener (${cleanRegistrable}) masks the true destination.`);
    }

    const score = Math.max(0, Math.min(100, 100 - penalty));

    let level = 'safe';
    let summary = 'No phishing or URL spoofing indicators detected.';
    if (score <= 45) {
        level = 'danger';
        summary = 'High risk of phishing, impersonation, or credential theft.';
    } else if (score <= 70) {
        level = 'suspicious';
        summary = 'Suspicious URL characteristics detected. Proceed carefully.';
    } else if (score < 90) {
        level = 'caution';
        summary = 'Minor security notices found for this URL.';
    }

    return {
        level,
        score,
        summary,
        checks,
        warnings
    };
}

export default analyzeSiteSecurity;
