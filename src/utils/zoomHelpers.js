export function normalizeZoomHost(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') return '';
    const trimmed = rawUrl.trim();
    if (!trimmed) return '';
    if (
        trimmed === 'about:blank' ||
        trimmed.startsWith('about:') ||
        trimmed.startsWith('qbrowse://') ||
        trimmed.startsWith('file://') ||
        trimmed.startsWith('chrome-extension://')
    ) {
        return '';
    }
    try {
        const parsed = new URL(trimmed);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
            return '';
        }
        return parsed.hostname.toLowerCase().replace(/^www\./, '');
    } catch {
        return '';
    }
}

export function resolveZoomForUrl(rawUrl, zoomByHost = {}, fallbackZoom = 100) {
    const host = normalizeZoomHost(rawUrl);
    if (host && zoomByHost && typeof zoomByHost === 'object') {
        const val = zoomByHost[host];
        if (typeof val === 'number' && Number.isFinite(val) && val >= 25 && val <= 500) {
            return Math.round(val);
        }
    }
    return (typeof fallbackZoom === 'number' && Number.isFinite(fallbackZoom)) ? Math.round(fallbackZoom) : 100;
}

export function isDiscreteMouseWheelEvent(e, pinchActive = false) {
    if (!e || typeof e !== 'object') return false;
    if (e.deltaMode !== 0) return true;
    if (pinchActive) return false;
    const wdY = typeof e.wheelDeltaY === 'number' ? Math.abs(e.wheelDeltaY) : 0;
    if (wdY >= 120 && wdY % 120 === 0) return true;
    const absDy = Math.abs(Number(e.deltaY) || 0);
    const absDx = Math.abs(Number(e.deltaX) || 0);
    if (absDy >= 50 && Number.isInteger(e.deltaY) && absDx === 0) return true;
    return false;
}
