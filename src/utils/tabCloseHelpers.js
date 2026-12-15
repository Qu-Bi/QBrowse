import { isTabForPin } from './pinnedAppHelpers.js';

export function isEmptyTabUrl(rawUrl) {
    const url = typeof rawUrl === 'string' ? rawUrl.trim().toLowerCase() : '';
    if (!url) return true;
    return (
        url === 'about:blank' ||
        url.startsWith('about:') ||
        url.startsWith('qbrowse://newtab') ||
        url.startsWith('qbrowse://home') ||
        url.startsWith('qbrowse://blank') ||
        url === 'chrome://newtab' ||
        url === 'edge://newtab'
    );
}

export function isTabWithContent(tab) {
    if (!tab || tab.isClosing) return false;
    return !isEmptyTabUrl(tab.url);
}

export function shouldCloseWindowOnLastTab({
    spaceTabs = [],
    spacePinnedTabs = [],
    focusedTab = null,
    closeWindowOnLastTab = true
} = {}) {
    if (closeWindowOnLastTab === false) return false;

    const aliveTabs = (Array.isArray(spaceTabs) ? spaceTabs : []).filter((t) => t && !t.isClosing);

    if (focusedTab && focusedTab.pinnedId && isTabWithContent(focusedTab)) {
        return false;
    }

    if (aliveTabs.length > 1) {
        return false;
    }

    const pins = Array.isArray(spacePinnedTabs) ? spacePinnedTabs : [];
    const hasPinnedTabOpen =
        pins.length > 0 &&
        aliveTabs.some((t) => isTabWithContent(t) && pins.some((p) => isTabForPin(t, p)));
    const hasRegularTabOpen = aliveTabs.some(
        (t) => isTabWithContent(t) && !(pins.length > 0 && pins.some((p) => isTabForPin(t, p)))
    );

    return !hasRegularTabOpen && !hasPinnedTabOpen;
}

export function requestCloseCurrentWindow() {
    if (typeof window === 'undefined') return false;
    if (window.electronAPI && typeof window.electronAPI.close === 'function') {
        window.electronAPI.close();
        return true;
    }
    if (window.electronAPI && typeof window.electronAPI.closeCurrentWindow === 'function') {
        window.electronAPI.closeCurrentWindow();
        return true;
    }
    window.close();
    return true;
}
