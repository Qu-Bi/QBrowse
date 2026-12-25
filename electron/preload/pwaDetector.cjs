/**
 * QBrowse Web App Manifest (PWA) detector preload module.
 * Runs inside guest <webview> contexts and reports installable manifests to the host.
 */
module.exports = function initPwaDetector(ctx) {
    const { ipcRenderer } = ctx || {};
    if (!ipcRenderer || typeof window === 'undefined' || typeof document === 'undefined') return;

    const isEligiblePage = () => {
        try {
            const loc = window.location;
            if (!loc) return false;
            if (loc.protocol === 'https:') return true;
            if (loc.protocol === 'http:' && (loc.hostname === 'localhost' || loc.hostname === '127.0.0.1')) return true;
            return false;
        } catch {
            return false;
        }
    };

    const resolveUrl = (raw, base) => {
        if (!raw || typeof raw !== 'string') return '';
        try {
            return new URL(raw, base || window.location.href).href;
        } catch {
            return '';
        }
    };

    const parseIconSize = (sizesStr) => {
        if (!sizesStr || typeof sizesStr !== 'string') return 0;
        let max = 0;
        for (const token of sizesStr.trim().split(/\s+/)) {
            if (token.toLowerCase() === 'any') return 512;
            const m = token.match(/^(\d+)x(\d+)$/i);
            if (m) {
                const area = Math.max(parseInt(m[1], 10) || 0, parseInt(m[2], 10) || 0);
                if (area > max) max = area;
            }
        }
        return max;
    };

    const pickBestIcon = (icons, baseUrl) => {
        if (Array.isArray(icons) && icons.length > 0) {
            let best = null;
            let bestScore = -1;
            for (const icon of icons) {
                if (!icon || !icon.src) continue;
                const url = resolveUrl(icon.src, baseUrl);
                if (!url) continue;
                const size = parseIconSize(icon.sizes);
                const type = String(icon.type || '').toLowerCase();
                const isPng = type.includes('png') || /\.png(\?|$)/i.test(url);
                const isSvg = type.includes('svg') || /\.svg(\?|$)/i.test(url);
                const isWebp = type.includes('webp') || /\.webp(\?|$)/i.test(url);
                const formatBonus = isPng ? 200 : (isWebp ? 100 : (isSvg ? 50 : 0));
                const score = Math.min(size || 64, 512) + formatBonus;
                if (score > bestScore) {
                    bestScore = score;
                    best = { url, size: size || 0, type: icon.type || '' };
                }
            }
            if (best) return best.url;
        }
        // Fallback to page link icons
        const selectors = [
            'link[rel="apple-touch-icon"]',
            'link[rel="apple-touch-icon-precomposed"]',
            'link[rel="icon"][sizes]',
            'link[rel="icon"]',
            'link[rel="shortcut icon"]'
        ];
        for (const sel of selectors) {
            const el = document.querySelector(sel);
            if (el && el.getAttribute('href')) {
                const url = resolveUrl(el.getAttribute('href'), window.location.href);
                if (url) return url;
            }
        }
        return `${window.location.origin}/favicon.ico`;
    };

    let lastSentKey = '';
    let detectTimer = null;

    async function detectManifest() {
        if (!isEligiblePage()) return;
        const manifestLink = document.querySelector('link[rel="manifest"]');
        if (!manifestLink || !manifestLink.getAttribute('href')) return;

        const manifestUrl = resolveUrl(manifestLink.getAttribute('href'), window.location.href);
        if (!manifestUrl) return;

        const key = `${window.location.origin}|${manifestUrl}`;
        if (key === lastSentKey) return;

        try {
            const res = await fetch(manifestUrl, {
                credentials: manifestLink.crossOrigin === 'use-credentials' ? 'include' : 'same-origin'
            });
            if (!res.ok) return;
            const data = await res.json();
            if (!data || typeof data !== 'object') return;

            const name = String(data.name || data.short_name || document.title || window.location.hostname).trim();
            const shortName = String(data.short_name || data.name || name).trim();
            const startUrl = resolveUrl(data.start_url || '/', manifestUrl) || window.location.href;
            let scope = resolveUrl(data.scope || './', startUrl);
            if (!scope) {
                try { scope = `${new URL(startUrl).origin}/`; } catch { scope = `${window.location.origin}/`; }
            }
            const iconUrl = pickBestIcon(data.icons, manifestUrl);
            const display = String(data.display || 'standalone').toLowerCase();
            const themeColor = typeof data.theme_color === 'string' ? data.theme_color : '';
            const backgroundColor = typeof data.background_color === 'string' ? data.background_color : '';

            lastSentKey = key;
            ipcRenderer.sendToHost('pwa-manifest-detected', {
                name,
                shortName,
                startUrl,
                scope,
                manifestUrl,
                iconUrl,
                display,
                themeColor,
                backgroundColor,
                origin: window.location.origin
            });
        } catch {
            // Silently ignore CORS/network/parse errors on invalid manifests
        }
    }

    const scheduleDetect = (delay = 600) => {
        if (detectTimer) clearTimeout(detectTimer);
        detectTimer = setTimeout(() => {
            detectTimer = null;
            detectManifest();
        }, delay);
    };

    if (document.readyState === 'complete' || document.readyState === 'interactive') {
        scheduleDetect(400);
    } else {
        window.addEventListener('DOMContentLoaded', () => scheduleDetect(400), { once: true });
    }
    window.addEventListener('load', () => scheduleDetect(250), { once: true });
    window.addEventListener('popstate', () => {
        lastSentKey = '';
        scheduleDetect(500);
    });
};
