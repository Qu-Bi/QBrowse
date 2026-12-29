import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useShallow } from 'zustand/react/shallow';
import useTabStore from '../../store/useTabStore';
import useUIStore from '../../store/useUIStore';
import useHistoryStore from '../../store/useHistoryStore';
import useVaultStore, { extractDomain } from '../../store/useVaultStore';
import useProfileStore from '../../store/useProfileStore';
import useTorStore from '../../store/useTorStore';
import { useAnnotationStore, normalizeAnnotationUrl, HIGHLIGHT_COLORS } from '../../store/useAnnotationStore';
import { handleEscapeDismissal } from '../../hooks/useGlobalShortcuts';
import { checkIsArticle, CHECK_ARTICLE_DOM_SCRIPT } from '../../utils/readerExtractor';
import { X, StickyNote, Trash2, Copy, Check, ArrowLeft, ArrowRight } from 'lucide-react';
import { getLiquidGlassInlineStyle, getLiquidGlassSurfaceClasses } from '../common/ContextMenuProvider';
import FlagsPage from '../pages/FlagsPage';
import GhostGamePage from '../pages/GhostGamePage';
import LocalFileViewer from '../pages/LocalFileViewer';
import HelpLegalContent from '../common/HelpLegalContent';
import { resolveHelpLegalTabFromUrl } from '../../utils/helpLegalContent';
import DrmHandOffBanner from '../features/DrmHandOffBanner';
import WebviewErrorOverlay from '../common/WebviewErrorOverlay';
import { buildSearchEngineUrl } from '../../utils/searchEngines';
import { isLikelyDownloadUrl } from '../../utils/downloadHelpers';
import { playDisintegrationAnimation } from '../../utils/elementDisintegrator';
import { isUrlExcludedFromDarkMode } from '../../utils/darkModeWhitelist';
import { consumeHardwareNavEvent } from '../../utils/navDedup';
import { isLocalViewerUrl } from '../../utils/fileUrlHelpers';
import { useTranslation, t as tStatic } from '../../i18n/index';
import { normalizeZoomHost, resolveZoomForUrl } from '../../utils/zoomHelpers';
import {
    getSlotRectCss,
    getFocusedSlotIndex,
    resolveSplitSlotTabs,
    slotIndexToFocusedPane
} from '../../utils/splitLayoutHelpers';
import { isUrlAllowedInPin } from '../../utils/pinnedAppHelpers';

const normalizeUrlForCompare = (u) => {
    if (!u) return '';
    try {
        let str = String(u).trim();
        str = str.replace(/\/+$/, '');
        const parsed = new URL(str.includes('://') ? str : `http://${str}`);
        return `${parsed.protocol}//${parsed.hostname.toLowerCase().replace(/^www\./, '')}${parsed.pathname || ''}${parsed.search || ''}`;
    } catch (_) {
        return String(u).toLowerCase().trim().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/+$/, '');
    }
};

const isSameOrEquivalentUrl = (a, b) => {
    if (!a || !b) return false;
    if (a === b) return true;
    const normA = normalizeUrlForCompare(a);
    const normB = normalizeUrlForCompare(b);
    if (normA === normB) return true;
    const hostA = normA.replace(/^https?:\/\//, '').replace(/\/$/, '');
    const hostB = normB.replace(/^https?:\/\//, '').replace(/\/$/, '');
    return hostA === hostB;
};

// We extract WebViewItem so we can freeze its initial URL 
// and use imperative loadURL() to avoid React src update bugs
const WebViewItem = React.memo(({ tab, space, activeProfileId, isVisible, isActive, isFocusedPane, isSpaceActive, setSpaceTabs, zoomLevel, isForceDark, darkExclusions, theme: themeProp, paneRect, slotIndex, disableRectTransition, isReducedMotion, isClosingSecondary }) => {
    const { t } = useTranslation();
    const storeTheme = useUIStore(state => state.theme);
    const theme = themeProp || storeTheme;
    const wrapperRef = useRef(null);
    const wvRef = useRef(null);
    const isDomReadyRef = useRef(false);
    const slotIndexRef = useRef(slotIndex);
    slotIndexRef.current = slotIndex;
    const tabUrlRef = useRef(tab.url);
    tabUrlRef.current = tab.url;
    const isFocusedPaneRef = useRef(isFocusedPane);
    isFocusedPaneRef.current = isFocusedPane;

    const focusThisSplitPane = () => {
        const idx = slotIndexRef.current;
        if (idx === undefined || idx === null) return;
        const ui = useUIStore.getState();
        if (!ui.isSplitView) return;
        const targetPane = slotIndexToFocusedPane(idx);
        if (ui.focusedPane !== targetPane) {
            ui.setFocusedPane(targetPane);
        }
        const u = tabUrlRef.current || '';
        if (ui.currentUrl !== u) {
            ui.setCurrentUrl(u);
        }
    };
    const pendingScrollAnnotationRef = useRef(null);
    const torSecurityLevel = useTorStore(state => state.securityLevel);
    const torStatus = useTorStore(state => state.status);
    const torBootstrapProgress = useTorStore(state => state.bootstrapProgress);
    const isVaultUnlocked = useVaultStore(state => state.isUnlocked);
    const vaultPasswords = useVaultStore(state => state.passwords);
    const allowVaultInGhostTor = useVaultStore(state => state.allowVaultInGhostTor);
    const bypassedInsecureHosts = useTabStore(state => state.bypassedInsecureHosts);
    const allowInsecureHost = useTabStore(state => state.allowInsecureHost);

    const [isDrmDismissed, setIsDrmDismissed] = useState(false);
    const [genericDrmError, setGenericDrmError] = useState(null);
    const [loadError, setLoadError] = useState(null);
    const loadErrorRef = useRef(null);
    const failedUrlsRef = useRef(new Set());
    const [activeNoteCard, setActiveNoteCard] = useState(null);
    const [selectionPill, setSelectionPill] = useState(null);
    const selectionToolsMode = useUIStore(state => state.settings?.selectionToolsMode || 'popup');
    const [pillCopied, setPillCopied] = useState(false);
    const [swipeHud, setSwipeHud] = useState(null);
    const swipeClearTimerRef = useRef(null);
    const isPillActionPendingRef = useRef(false);
    const activeNoteCardRef = useRef(null);
    activeNoteCardRef.current = activeNoteCard;
    const prevHostRef = useRef('');
    const lastThumbCaptureRef = useRef({ url: '', at: 0 });
    const lastInjectedCssUrlRef = useRef('');
    const readerCheckTimersRef = useRef([]);
    const lastReaderResultRef = useRef({ url: '', isArticle: false });
    const lastSentColorSchemeRef = useRef({ wcId: null, scheme: null });

    const clearReaderCheckTimers = () => {
        if (readerCheckTimersRef.current.length > 0) {
            readerCheckTimersRef.current.forEach((id) => clearTimeout(id));
            readerCheckTimersRef.current = [];
        }
    };

    // HTML5 Video Fullscreen state
    const [isHtmlFullscreen, setIsHtmlFullscreen] = useState(false);
    const htmlFullscreenTabId = useUIStore(state => state.htmlFullscreenTabId);
    const isThisTabHtmlFullscreen = isHtmlFullscreen || htmlFullscreenTabId === tab.id;

    useEffect(() => {
        return () => {
            clearReaderCheckTimers();
            if (swipeClearTimerRef.current) {
                clearTimeout(swipeClearTimerRef.current);
            }
            const ui = useUIStore.getState();
            if (ui.htmlFullscreenTabId === tab.id) {
                ui.setHtmlFullscreen(tab.id, false);
            }
            if (ui.pipTabId === tab.id && wvRef.current && typeof wvRef.current.send === 'function') {
                try { wvRef.current.send('media-control-command', 'exit-pip'); } catch (_) {}
            }
            ui.clearMediaStateForTab?.(tab.id);
            useTabStore.getState().updateTabAudible?.(tab.id, false);
        };
    }, [tab.id]);

    // Active Tab Heartbeat & Activity Countdown Tracking
    useEffect(() => {
        if (!isActive || !isSpaceActive) return;

        // Immediately update tab activity when active
        useTabStore.getState().updateTabActivity(tab.id);

        // Keep 30s heartbeat interval while active
        const heartbeat = setInterval(() => {
            useTabStore.getState().updateTabActivity(tab.id);
        }, 30000);

        return () => {
            clearInterval(heartbeat);
            // In effect cleanup (when becoming inactive/switching away), touch activity so countdown starts at 0s
            useTabStore.getState().updateTabActivity(tab.id);
        };
    }, [isActive, isSpaceActive, tab.id]);

    const isBright = theme === 'light' && space !== 'ghost' && space !== 'tor';

    const cleanHost = React.useMemo(() => {
        try {
            if (!tab.url) return '';
            const u = new URL(tab.url.startsWith('http') ? tab.url : `https://${tab.url}`);
            return u.hostname.replace(/^www\./i, '');
        } catch (_) {
            return '';
        }
    }, [tab.url]);

    const isHttpWarning = React.useMemo(() => {
        if (!tab.url || !tab.url.startsWith('http://')) return false;
        try {
            const u = new URL(tab.url);
            if (u.hostname === 'localhost' || u.hostname === '127.0.0.1' || u.hostname.endsWith('.onion')) {
                return false;
            }
            const clean = u.hostname.toLowerCase();
            return !bypassedInsecureHosts.has(clean) && !bypassedInsecureHosts.has(clean.replace(/^www\./, ''));
        } catch (_) {
            return false;
        }
    }, [tab.url, bypassedInsecureHosts]);

    const activeError = React.useMemo(() => {
        if (loadError) return loadError;
        if (isHttpWarning) {
            return {
                errorCode: 'HTTP_INSECURE',
                errorDescription: 'ERR_UNENCRYPTED_HTTP',
                validatedURL: tab.url,
                isHttpWarning: true,
                time: Date.now()
            };
        }
        return null;
    }, [loadError, isHttpWarning, tab.url]);

    // Update tab title when error or insecure warning is active
    useEffect(() => {
        if (activeError) {
            const rawUrl = activeError.validatedURL || tab.url || '';
            let hostStr = '';
            try {
                if (rawUrl) {
                    const parsed = new URL(rawUrl.startsWith('http') ? rawUrl : `https://${rawUrl}`);
                    hostStr = parsed.hostname.replace(/^www\./i, '');
                }
            } catch (_) {
                hostStr = rawUrl.replace(/^https?:\/\//i, '').replace(/^www\./i, '').split('/')[0] || '';
            }
            const hostDisplay = hostStr || cleanHost;
            const isCertOrSsl = ['-113', '-107', '-200', '-201', '-202', '-203', '-204', '-205', '-206', '-207', '-208', '-210', '-211', '-212', '-213', '-214', '-217', '-501', '-502'].includes(String(activeError.errorCode));
            const titleText = activeError.errorCode === 'HTTP_INSECURE'
                ? tStatic('chrome.tabTitleInsecureHttp', { host: hostDisplay || tStatic('chrome.siteFallback', null, 'Site') }, `Insecure HTTP • ${hostDisplay || 'Site'}`)
                : (isCertOrSsl
                    ? tStatic('chrome.tabTitleInsecureSite', { host: hostDisplay || tStatic('chrome.securityWarningFallback', null, 'Security Warning') }, `Insecure Site • ${hostDisplay || 'Security Warning'}`)
                    : tStatic('chrome.tabTitleError', { host: hostDisplay || tStatic('chrome.connectionFailedFallback', null, 'Connection Failed') }, `Error • ${hostDisplay || 'Connection Failed'}`));
            if (tab.title !== titleText) {
                useTabStore.getState().updateTabTitle(tab.id, titleText);
            }
        }
    }, [activeError, cleanHost, tab.id, tab.title, tab.url]);

    const handleRetry = () => {
        const target = loadError?.validatedURL || tab.url;
        loadErrorRef.current = null;
        failedUrlsRef.current.clear();
        setLoadError(null);
        const wv = wvRef.current;
        if (wv && target && typeof wv.loadURL === 'function') {
            try {
                wv.loadURL(target).catch(() => {});
            } catch (_) {}
        }
    };

    const handleSearchWeb = () => {
        const rawUrl = activeError?.validatedURL || tab.url || '';
        let query = cleanHost || '';
        if (!query) {
            query = rawUrl.replace(/^https?:\/\//i, '').replace(/^www\./i, '').split('/')[0] || '';
        }
        const settings = useUIStore.getState().settings || {};
        const customEngines = settings.customSearchEngines || [];
        const searchEngine = settings.searchEngine || 'google';
        const targetSearchUrl = buildSearchEngineUrl(searchEngine, query || rawUrl, customEngines, space === 'tor');
        loadErrorRef.current = null;
        failedUrlsRef.current.clear();
        setLoadError(null);
        useTabStore.getState().handleNavigateTab(tab.id, targetSearchUrl);
    };

    const handleNavigateHome = () => {
        loadErrorRef.current = null;
        failedUrlsRef.current.clear();
        setLoadError(null);
        const defaultTitle = space === 'ghost'
            ? tStatic('chrome.newIncognitoTab', null, 'New Incognito Tab')
            : tStatic('nav.newTab', null, 'New Tab');
        useTabStore.getState().handleNavigateTab(tab.id, '', defaultTitle);
        useUIStore.getState().setCurrentUrl('');
        const wv = wvRef.current;
        if (wv && typeof wv.loadURL === 'function') {
            try {
                wv.loadURL('about:blank').catch(() => {});
            } catch (_) {}
        }
    };

    const handleProceedInsecure = async (targetUrl, host) => {
        const rawTarget = targetUrl || loadError?.validatedURL || tab.url;
        let resolvedHost = host;
        if (!resolvedHost && rawTarget) {
            try {
                resolvedHost = new URL(rawTarget.startsWith('http') ? rawTarget : `http://${rawTarget}`).hostname;
            } catch (_) {}
        }
        const hostname = (resolvedHost || cleanHost || '').toLowerCase().trim();
        if (hostname) {
            allowInsecureHost(hostname);
        }
        loadErrorRef.current = null;
        failedUrlsRef.current.clear();
        setLoadError(null);

        // Fallback to http:// if it was an SSL cipher mismatch or handshake failure on https://
        let finalUrl = rawTarget;
        const isSslFailure = loadError && ['-113', '-107', '-502'].includes(String(loadError.errorCode));
        if ((isSslFailure || !finalUrl.startsWith('http://')) && finalUrl && finalUrl.startsWith('https://')) {
            finalUrl = finalUrl.replace(/^https:\/\//i, 'http://');
        } else if (!finalUrl.includes('://')) {
            finalUrl = `http://${finalUrl}`;
        }

        if (finalUrl) {
            const loadingTitle = cleanHost || tStatic('common.loading', null, 'Loading...');
            setSpaceTabs(prev => prev.map(t => t.id === tab.id ? { ...t, url: finalUrl, title: loadingTitle } : t));
            useTabStore.getState().updateTabState(tab.id, { url: finalUrl, title: loadingTitle });
            if (isFocusedPaneRef.current) {
                useUIStore.getState().setCurrentUrl(finalUrl);
            }
        }

        const wv = wvRef.current;
        if (wv && typeof wv.loadURL === 'function') {
            try {
                wv.loadURL(finalUrl || tab.url).catch(() => {});
            } catch (_) {}
        }
    };

    useEffect(() => {
        if (loadErrorRef.current && isSameOrEquivalentUrl(loadErrorRef.current.validatedURL, tab.url)) {
            return;
        }
        loadErrorRef.current = null;
        setLoadError(null);
        try {
            const currentHost = tab.url ? new URL(tab.url).hostname : '';
            if (currentHost !== prevHostRef.current) {
                prevHostRef.current = currentHost;
                setIsDrmDismissed(false);
                setGenericDrmError(null);
            }
        } catch (_) {}
    }, [tab.url]);

    const [initialUrl] = useState(() => {
        let u = tab.url;
        if (!u || u === 'about:blank') return 'about:blank';
        if (u.startsWith('chrome-extension://')) {
            return u;
        }
        if (space === 'tor' && useTorStore.getState().status !== 'connected') {
            return 'about:blank';
        }
        if (u.startsWith('qbrowse://ai')) {
            return u.replace('qbrowse://ai', 'http://127.0.0.1:8080');
        }
        if (u.startsWith('qbrowse://')) {
            return 'about:blank';
        }
        if (isLocalViewerUrl(u)) {
            return 'about:blank';
        }
        // If it's an unencrypted HTTP URL and not yet bypassed, do not load initially — error overlay will render
        if (u.startsWith('http://')) {
            try {
                const host = new URL(u).hostname.toLowerCase();
                const bypassed = useTabStore.getState().bypassedInsecureHosts;
                if (host !== 'localhost' && host !== '127.0.0.1' && !host.endsWith('.onion')) {
                    if (!bypassed?.has(host) && !bypassed?.has(host.replace(/^www\./, ''))) {
                        return 'about:blank';
                    }
                }
            } catch (_) {}
        }
        if (!u.includes('://')) {
            return `https://${u}`;
        }
        return u;
    });

    // Track the URL currently being loaded or displayed so we never initiate duplicate loadURL calls
    const currentRequestedUrlRef = useRef(initialUrl);

    const isElementEraserActive = useUIStore(state => state.isElementEraserActive);
    const hiddenElementsByDomain = useUIStore(state => state.hiddenElementsByDomain);
    const eraserSessionRules = useUIStore(state => state.eraserSessionRules);

    const isSiteRecolorActive = useUIStore(state => state.isSiteRecolorActive);
    const isSiteRecolorPicking = useUIStore(state => state.isSiteRecolorPicking);
    const siteRecolorByDomain = useUIStore(state => state.siteRecolorByDomain);
    const recolorSessionByTab = useUIStore(state => state.recolorSessionByTab);
    const invertTouchpadSwipe = useUIStore(state => Boolean(state.settings?.invertTouchpadSwipe));

    useEffect(() => {
        const wv = wvRef.current;
        if (!wv || !isDomReadyRef.current) return;
        try {
            wv.send('qbrowse-touchpad-swipe-config', { invert: invertTouchpadSwipe });
        } catch (_) {}
    }, [invertTouchpadSwipe]);

    const pushRecolorConfigToWebview = (targetWv = wvRef.current) => {
        const wv = targetWv;
        if (!wv || !isDomReadyRef.current || !tab.url || tab.url === 'about:blank' || tab.url.startsWith('qbrowse://')) return;
        const isEphemeral = space === 'ghost' || space === 'tor';
        const cleanDomain = extractDomain(tab.url);
        const uiState = useUIStore.getState();
        const config = isEphemeral
            ? (uiState.recolorSessionByTab?.[tab.id] || null)
            : (cleanDomain ? (uiState.siteRecolorByDomain?.[cleanDomain] || null) : null);
        try {
            wv.send('qbrowse-recolor-apply-config', { config });
        } catch (_) {}
    };

    useEffect(() => {
        pushRecolorConfigToWebview();
    }, [siteRecolorByDomain, recolorSessionByTab, tab.url, tab.id, space]);

    useEffect(() => {
        const wv = wvRef.current;
        if (!wv || !isDomReadyRef.current) return;
        const shouldPick = Boolean(isSiteRecolorActive && isSiteRecolorPicking && isVisible);
        try {
            wv.send('qbrowse-recolor-toggle-picker', { active: shouldPick });
            if (shouldPick && typeof wv.focus === 'function') {
                wv.focus();
            }
        } catch (_) {}
    }, [isSiteRecolorActive, isSiteRecolorPicking, isVisible]);

    const pushEraserRulesToWebview = (targetWv = wvRef.current) => {
        const wv = targetWv;
        if (!wv || !isDomReadyRef.current || !tab.url || tab.url === 'about:blank' || tab.url.startsWith('qbrowse://')) return;
        const isEphemeral = space === 'ghost' || space === 'tor';
        const cleanDomain = extractDomain(tab.url);
        const uiState = useUIStore.getState();
        const rules = isEphemeral
            ? (uiState.eraserSessionRules?.[tab.id] || [])
            : (cleanDomain ? (uiState.hiddenElementsByDomain?.[cleanDomain] || []) : []);
        try {
            wv.send('qbrowse-eraser-apply-rules', { rules });
        } catch (_) {}
    };

    useEffect(() => {
        pushEraserRulesToWebview();
    }, [hiddenElementsByDomain, eraserSessionRules, tab.url, tab.id, space]);

    useEffect(() => {
        const wv = wvRef.current;
        if (!wv || !isDomReadyRef.current) return;
        try {
            wv.send('qbrowse-eraser-toggle', { active: Boolean(isElementEraserActive && isVisible) });
        } catch (_) {}
    }, [isElementEraserActive, isVisible]);

    const uint8ArrayToBase64 = (bytes) => {
        if (!bytes || !bytes.length) return '';
        let binary = '';
        const chunkSize = 0x8000;
        for (let i = 0; i < bytes.length; i += chunkSize) {
            const sub = bytes.subarray ? bytes.subarray(i, i + chunkSize) : bytes.slice(i, i + chunkSize);
            binary += String.fromCharCode.apply(null, sub);
        }
        return typeof btoa === 'function' ? btoa(binary) : '';
    };

    const saveCapturedThumbnail = async (tabId, img) => {
        if (!img || (typeof img.isEmpty === 'function' && img.isEmpty())) return null;
        const resized = typeof img.resize === 'function' ? img.resize({ width: 320 }) : img;
        let dataUrl = null;
        if (typeof resized.toJPEG === 'function') {
            try {
                const jpegBytes = resized.toJPEG(72);
                if (jpegBytes && jpegBytes.length > 0) {
                    const b64 = uint8ArrayToBase64(jpegBytes);
                    if (b64) dataUrl = `data:image/jpeg;base64,${b64}`;
                }
            } catch (_) {}
        }
        if (!dataUrl) {
            dataUrl = resized.toDataURL();
        }
        if (window.electronAPI?.saveTabThumbnail) {
            try {
                const thumbUrl = await window.electronAPI.saveTabThumbnail(tabId, dataUrl);
                if (thumbUrl) return thumbUrl;
            } catch (_) {}
        }
        return dataUrl;
    };

    const showSwitcher = useUIStore(state => state.showSwitcher);
    useEffect(() => {
        if (isActive && isSpaceActive && wvRef.current && isDomReadyRef.current && !tab.isClosing && tab.url && tab.url !== 'about:blank' && !tab.url.startsWith('qbrowse://')) {
            const now = Date.now();
            if (!showSwitcher && useUIStore.getState().activePerformanceTier === 'eco') {
                return undefined;
            }
            if (!showSwitcher && lastThumbCaptureRef.current.url === tab.url && now - lastThumbCaptureRef.current.at < 60000) {
                return undefined;
            }
            const runCapture = () => {
                const wv = wvRef.current;
                if (!wv || !isActive || tab.isClosing) return;
                lastThumbCaptureRef.current = { url: tab.url, at: Date.now() };
                try {
                    wv.capturePage().then(async (img) => {
                        if (tab.isClosing) return;
                        const thumbnail = await saveCapturedThumbnail(tab.id, img);
                        if (thumbnail && !tab.isClosing) {
                            useTabStore.getState().updateTabThumbnail(tab.id, thumbnail);
                        }
                    }).catch(() => {});
                } catch (_) {}
            };
            if (showSwitcher) {
                const timer = setTimeout(runCapture, 50);
                return () => clearTimeout(timer);
            }
            if (typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function') {
                const idleId = window.requestIdleCallback(runCapture, { timeout: 3000 });
                return () => {
                    if (typeof window.cancelIdleCallback === 'function') {
                        window.cancelIdleCallback(idleId);
                    }
                };
            }
            const timer = setTimeout(runCapture, 1500);
            return () => clearTimeout(timer);
        }
    }, [showSwitcher, isActive, isSpaceActive, tab.id, tab.isClosing, tab.url]);

    // Helper to push matching credentials (locked or unlocked) to webview
    const vaultProvider = useUIStore(state => state.settings?.vaultProvider || 'qvault');
    const pushVaultMatchesToWebview = async (targetWv = wvRef.current) => {
        const wv = targetWv;
        if (!wv || !isDomReadyRef.current || !tab.url || tab.url === 'about:blank' || tab.url.startsWith('qbrowse://')) return;
        const currentVaultProvider = useUIStore.getState().settings?.vaultProvider || 'qvault';
        if (currentVaultProvider.startsWith('ext:')) {
            try { wv.send('qvault-matching-credentials', []); } catch (_) {}
            return;
        }
        const vaultState = useVaultStore.getState();
        const isGhostOrTor = space === 'ghost' || space === 'tor';
        if (isGhostOrTor && !vaultState.allowVaultInGhostTor) {
            try { wv.send('qvault-matching-credentials', []); } catch (_) {}
            return;
        }
        if (vaultState.isUnlocked) {
            const matches = vaultState.getMatchingCredentials(tab.url);
            try {
                wv.send('qvault-matching-credentials', matches);
            } catch (_) {}
        } else {
            try {
                const res = await window.electronAPI?.getMatchingCredentials?.(tab.url);
                const lockedLogins = (res || [])
                    .filter(m => m.itemType !== 'passkey' && !m.passkeyData)
                    .map(m => ({
                        id: m.id,
                        title: m.title || '',
                        url: m.url || '',
                        username: m.username || '',
                        password: '',
                        locked: true
                    }));
                wv.send('qvault-matching-credentials', lockedLogins);
            } catch (_) {}
        }
    };

    // Push matching credentials to webview when vault unlocks or URL/space changes
    useEffect(() => {
        pushVaultMatchesToWebview();
    }, [isVaultUnlocked, vaultPasswords, allowVaultInGhostTor, vaultProvider, tab.url, space]);

    // CSS for custom scrollbars
    const customScrollbarCSS = `
        ::-webkit-scrollbar {
            width: 7px;
            height: 7px;
        }
        ::-webkit-scrollbar-track {
            background: rgba(0, 0, 0, 0.2);
            border-radius: 9999px;
        }
        ::-webkit-scrollbar-thumb {
            background: rgba(255, 255, 255, 0.2);
            border-radius: 9999px;
            border: 1px solid rgba(255, 255, 255, 0.05);
            transition: all 0.2s ease;
        }
        ::-webkit-scrollbar-thumb:hover {
            background: rgba(212, 188, 148, 0.8);
        }
        ::-webkit-scrollbar-corner {
            background: transparent;
        }
    `;

    // Expose webview to global registry for AI context extraction
    useEffect(() => {
        if (!window.qbrowseWebviews) window.qbrowseWebviews = {};
        if (wvRef.current) {
            window.qbrowseWebviews[tab.id] = wvRef.current;
        }
        return () => {
            if (window.qbrowseWebviews) {
                delete window.qbrowseWebviews[tab.id];
            }
        };
    }, [tab.id]);

    // Handle navigations from Omnibox and Tor connection
    useEffect(() => {
        const wv = wvRef.current;
        if (!wv) return;

        // If the tab is an empty new tab or about:blank, do not perform any web navigation
        if (!tab.url || tab.url === '' || tab.url === 'about:blank') {
            return;
        }

        // Internal pages (Flags, local file viewer, etc.) are handled by React components
        if (tab.url.startsWith('qbrowse://') && !tab.url.startsWith('qbrowse://ai')) {
            return;
        }
        if (isLocalViewerUrl(tab.url)) {
            // Blank out any previous webpage/audio when switching this tab to LocalFileViewer
            if (currentRequestedUrlRef.current && currentRequestedUrlRef.current !== 'about:blank' && typeof wv.loadURL === 'function') {
                currentRequestedUrlRef.current = 'about:blank';
                try {
                    wv.loadURL('about:blank').catch(() => {});
                } catch (_) {}
            }
            return;
        }

        // If there's an active load error for this URL or it recently failed, do NOT trigger duplicate loadURL loop
        if (loadErrorRef.current && isSameOrEquivalentUrl(loadErrorRef.current.validatedURL, tab.url)) {
            return;
        }
        if (failedUrlsRef.current.has(normalizeUrlForCompare(tab.url))) {
            return;
        }

        // If this URL is an unencrypted HTTP URL and not yet bypassed, do NOT load it in webview yet!
        // The HTTP Security Warning interstitial will be rendered instead.
        if (isHttpWarning) {
            return;
        }

        // In Tor space, wait until Tor is connected before loading destination
        if (space === 'tor' && torStatus !== 'connected') {
            return;
        }

        let targetUrl = tab.url;
        if (!targetUrl.includes('://')) {
            targetUrl = `https://${targetUrl}`;
        }
        
        let actualLoadUrl = targetUrl;
        if (actualLoadUrl.startsWith('qbrowse://ai')) {
            actualLoadUrl = actualLoadUrl.replace('qbrowse://ai', 'http://127.0.0.1:8080');
        }

        // Check if the webview is already displaying or loading this exact URL
        let currentWvUrl = '';
        try {
            if (typeof wv.getURL === 'function') {
                currentWvUrl = wv.getURL();
            }
        } catch (_) {}

        // If the webview itself just navigated to this URL (e.g. in-page hash/pushState or redirect), do NOT reload!
        if (currentRequestedUrlRef.current && (
            currentRequestedUrlRef.current === actualLoadUrl ||
            isSameOrEquivalentUrl(currentRequestedUrlRef.current, actualLoadUrl)
        )) {
            return;
        }

        if (currentWvUrl && (
            currentWvUrl === actualLoadUrl ||
            currentWvUrl === actualLoadUrl + '/' ||
            isSameOrEquivalentUrl(currentWvUrl, actualLoadUrl)
        )) {
            currentRequestedUrlRef.current = actualLoadUrl;
            return;
        }

        currentRequestedUrlRef.current = actualLoadUrl;

        const doLoad = () => {
            if (!wv) return;
            try {
                if (typeof wv.loadURL === 'function') {
                    wv.loadURL(actualLoadUrl).catch(() => {});
                }
            } catch (e) {
                // Ignore
            }
        };

        if (isDomReadyRef.current && typeof wv.loadURL === 'function') {
            doLoad();
        } else {
            wv.addEventListener('dom-ready', doLoad, { once: true });
        }
    }, [tab.url, torStatus, space, isHttpWarning, loadError]);

    // Setup Webview Event Listeners
    useEffect(() => {
        const wv = wvRef.current;
        if (!wv) return;

        const defaultFallbackTitle = space === 'ghost'
            ? tStatic('chrome.newIncognitoTab', null, 'New Incognito Tab')
            : tStatic('nav.newTab', null, 'New Tab');

        const handleNavigate = (e) => {
            if (e && e.isMainFrame === false) return;
            if (!e.url || e.url === 'about:blank') return;
            currentRequestedUrlRef.current = e.url;
            setSpaceTabs(prev => {
                const currentTab = prev.find(t => t.id === tab.id);
                if (currentTab && currentTab.url !== e.url) {
                    const history = currentTab.history || [];
                    const currentIdx = currentTab.historyIndex !== undefined ? currentTab.historyIndex : -1;
                    const newHistory = [...history.slice(0, currentIdx + 1), e.url];
                    const targetTitle = (e.url === 'about:blank' || !e.url) ? defaultFallbackTitle : (currentTab.title || defaultFallbackTitle);
                    return prev.map(t => t.id === tab.id ? { ...t, url: e.url, title: targetTitle, history: newHistory, historyIndex: newHistory.length - 1 } : t);
                }
                return prev;
            });
            if (isFocusedPaneRef.current) {
                useUIStore.getState().setCurrentUrl(e.url);
                useUIStore.getState().setIsReaderAvailable(false);
                if (useUIStore.getState().isReaderOpen) {
                    useUIStore.getState().closeReaderMode();
                }
                scheduleReaderChecks();
            }
            if (e.url !== 'about:blank' && space !== 'ghost' && space !== 'tor') {
                useHistoryStore.getState().addEntry(e.url, e.url, space); // Initial entry without title
            }
        };

        const handleTitleUpdate = (e) => {
            const rawTitle = e.title ? e.title.trim() : '';
            const newTitle = (rawTitle && rawTitle !== 'about:blank') ? rawTitle : defaultFallbackTitle;
            setSpaceTabs(prev => prev.map(t => t.id === tab.id ? { ...t, title: newTitle } : t));
            let currentUrl = '';
            try {
                if (wvRef.current && isDomReadyRef.current && typeof wvRef.current.getURL === 'function') {
                    currentUrl = wvRef.current.getURL();
                }
            } catch (_) {}
            if (currentUrl && currentUrl !== 'about:blank' && space !== 'ghost' && space !== 'tor') {
                useHistoryStore.getState().updateLatestTitle(currentUrl, newTitle, space);
            }
        };
        
        const checkReaderAvailability = () => {
            if (!isActive || !isSpaceActive || !wv || !isDomReadyRef.current || wv.hasCrashed || tab.isClosing) return;
            let currentUrl = tab.url || '';
            try {
                if (isDomReadyRef.current && typeof wv.getURL === 'function') {
                    const u = wv.getURL();
                    if (u) currentUrl = u;
                }
            } catch (_) {}

            if (!currentUrl || currentUrl === '' || currentUrl === 'about:blank' || currentUrl.startsWith('qbrowse://')) {
                lastReaderResultRef.current = { url: '', isArticle: false };
                useUIStore.getState().setIsReaderAvailable(false);
                return;
            }

            if (lastReaderResultRef.current.url === currentUrl && lastReaderResultRef.current.isArticle) {
                return;
            }

            try {
                if (isDomReadyRef.current && typeof wv.executeJavaScript === 'function') {
                    wv.executeJavaScript(CHECK_ARTICLE_DOM_SCRIPT).then(isArticle => {
                        const detected = Boolean(isArticle);
                        lastReaderResultRef.current = { url: currentUrl, isArticle: detected };
                        if (detected) {
                            clearReaderCheckTimers();
                        }
                        if (isActive && isSpaceActive) {
                            useUIStore.getState().setIsReaderAvailable(detected);
                        }
                    }).catch(() => {
                        if (isActive && isSpaceActive) {
                            useUIStore.getState().setIsReaderAvailable(false);
                        }
                    });
                }
            } catch(e) {}
        };

        const scheduleReaderChecks = () => {
            clearReaderCheckTimers();
            lastReaderResultRef.current = { url: '', isArticle: false };
            if (!isActive || !isSpaceActive) return;
            readerCheckTimersRef.current = [350, 1600].map((delay) =>
                setTimeout(() => {
                    if (isActive && isSpaceActive) {
                        checkReaderAvailability();
                    }
                }, delay)
            );
        };

        const sendAnnotationsToWebview = () => {
            if (!wv || !isDomReadyRef.current || !tab.url || tab.url === 'about:blank' || tab.url.startsWith('qbrowse://') || space === 'ghost' || space === 'tor') return;
            try {
                const annotations = useAnnotationStore.getState().getAnnotationsForUrl(tab.url, space);
                wv.send('qbrowse-apply-annotations', annotations);
                if (pendingScrollAnnotationRef.current) {
                    const pending = pendingScrollAnnotationRef.current;
                    const targetId = typeof pending === 'object' ? pending.id : pending;
                    const annPayload = (typeof pending === 'object' && pending.annotation) 
                        ? pending.annotation 
                        : (annotations.find(a => a.id === targetId) || useAnnotationStore.getState().annotations.find(a => a.id === targetId));
                    setTimeout(() => {
                        try {
                            if (wvRef.current) {
                                wvRef.current.send('qbrowse-scroll-to-annotation', { id: targetId, annotation: annPayload });
                            }
                        } catch (_) {}
                    }, 250);
                }
            } catch (_) {}
        };

        const sendVaultMatchesToWebview = () => {
            pushVaultMatchesToWebview(wv);
        };

        const handleDomReady = () => {
            isDomReadyRef.current = true;
            if (appliedFactorRef.current && typeof wv.setZoomFactor === 'function') {
                try { wv.setZoomFactor(appliedFactorRef.current); } catch (_) {}
            }
            try {
                wv.send('qbrowse-touchpad-swipe-config', {
                    invert: Boolean(useUIStore.getState().settings?.invertTouchpadSwipe)
                });
            } catch (_) {}
            try {
                useTabStore.getState().setTabNavigatedToDocument(tab.id);
            } catch (_) {}
            const cssUrlKey = tab.url || '';
            if (lastInjectedCssUrlRef.current !== cssUrlKey) {
                lastInjectedCssUrlRef.current = cssUrlKey;
                try { wv.insertCSS(customScrollbarCSS).catch(() => {}); } catch(e){}
                try {
                    const isSmooth = useUIStore.getState().settings?.smooth !== false;
                    if (isSmooth) {
                        wv.insertCSS(`html { scroll-behavior: smooth !important; }`).catch(() => {});
                    }
                } catch(e){}
                try {
                    const isCosmetic = useUIStore.getState().settings?.cosmetic !== false;
                    if (isCosmetic) {
                        wv.insertCSS(`.ad-container, .adsbygoogle, div[id^="google_ads_"], div[aria-label="Advertisement"], .ytd-ad-slot-renderer, .trc_rbox_outer, .OUTBRAIN, #taboola-below-article-thumbnails, [class*="reklama"], [id*="reklama"], [id*="Reklama"], [class*="Reklama"], .wp-header-panel, [class*="wp-header-panel"], [class*="bmjdxfegh"], [class*="screeningWallpaper"], [data-st-area*="reklama"], [data-vab-box], .cHJldmVudENC, .font-wp-native, [class*="Billboard"], [id*="Billboard"], [class*="Wallpaper"], [id*="Wallpaper"], [class*="Tapeta"], [id*="Tapeta"], [id^="wp-ad"], [class*="wp-ad"], [id^="gpt-ad"], [class*="gpt-ad"], [id^="ad-desktop"], [class*="ad-desktop"], [class*="AdSlot"], [class*="ad-slot"], [class*="ad_slot"] { display: none !important; height: 0 !important; visibility: hidden !important; opacity: 0 !important; pointer-events: none !important; }`).catch(() => {});
                        const currentTabUrl = tab.url ? tab.url.toLowerCase() : '';
                        if (currentTabUrl.includes('wp.pl')) {
                            wv.insertCSS(`body, html, #root, #app { background-image: none !important; } .wp-header-panel, [class*="wp-header-panel"], [class*="screeningWallpaper"] { display: none !important; height: 0 !important; } div[class^="_"] > style + div[class] { display: none !important; }`).catch(() => {});
                        }
                    }
                } catch(e) {}
            }

            sendAnnotationsToWebview();
            sendVaultMatchesToWebview();
            pushEraserRulesToWebview(wv);
            pushRecolorConfigToWebview(wv);
            if (useUIStore.getState().isElementEraserActive && isVisible) {
                try { wv.send('qbrowse-eraser-toggle', { active: true }); } catch (_) {}
            }
            if (useUIStore.getState().isSiteRecolorActive && useUIStore.getState().isSiteRecolorPicking && isVisible) {
                try { wv.send('qbrowse-recolor-toggle-picker', { active: true }); } catch (_) {}
            }
            try {
                wv.send('apply-a11y-settings', {
                    ...useUIStore.getState().settings,
                    a11yReducedMotion: Boolean(useUIStore.getState().settings?.a11yReducedMotion)
                });
            } catch (_) {}

            if (pendingScrollAnnotationRef.current) {
                const pending = pendingScrollAnnotationRef.current;
                const targetId = typeof pending === 'object' ? pending.id : pending;
                const annPayload = (typeof pending === 'object' && pending.annotation)
                    ? pending.annotation
                    : useAnnotationStore.getState().annotations.find(a => a.id === targetId);
                setTimeout(() => {
                    try {
                        if (wvRef.current) {
                            wvRef.current.send('qbrowse-scroll-to-annotation', { id: targetId, annotation: annPayload });
                        }
                    } catch (_) {}
                }, 350);
            }

            if (isActive && isSpaceActive) {
                scheduleReaderChecks();
            }
        };
        
        const handleEnterHtmlFullScreen = () => {
            setIsHtmlFullscreen(true);
            useUIStore.getState().setHtmlFullscreen(tab.id, true);
        };
        const handleLeaveHtmlFullScreen = () => {
            setIsHtmlFullscreen(false);
            useUIStore.getState().setHtmlFullscreen(tab.id, false);
        };

        const handleStopLoading = () => {
            if (isActive && isSpaceActive && !wv.hasCrashed && !tab.isClosing && tab.url && tab.url !== 'about:blank') {
                const now = Date.now();
                const isEcoTier = useUIStore.getState().activePerformanceTier === 'eco';
                if (!isEcoTier && (lastThumbCaptureRef.current.url !== tab.url || now - lastThumbCaptureRef.current.at >= 60000)) {
                    const captureThumb = () => {
                        if (!wvRef.current || !isActive || wvRef.current.hasCrashed || tab.isClosing) return;
                        lastThumbCaptureRef.current = { url: tab.url, at: Date.now() };
                        try {
                            wvRef.current.capturePage().then(async (img) => {
                                if (tab.isClosing) return;
                                const thumbnail = await saveCapturedThumbnail(tab.id, img);
                                if (thumbnail && !tab.isClosing) {
                                    useTabStore.getState().updateTabThumbnail(tab.id, thumbnail);
                                }
                            }).catch(()=>{});
                        } catch(e) {}
                    };
                    if (typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function') {
                        window.requestIdleCallback(captureThumb, { timeout: 3000 });
                    } else {
                        setTimeout(captureThumb, 1500);
                    }
                }

                // Check Reader Mode availability for active tab
                clearReaderCheckTimers();
                checkReaderAvailability();

                sendAnnotationsToWebview();
            }
        };

        const handleFailLoad = (e) => {
            if (!e || e.errorCode === -3 || e.isMainFrame === false) return; // Ignore aborted requests and subframes
            useTabStore.getState().updateTabAudible(tab.id, false);
            useUIStore.getState().clearMediaStateForTab?.(tab.id);
            if (space === 'tor') {
                const tor = useTorStore.getState();
                if (tor.status !== 'connected') {
                    return; // The bootstrap overlay / offline screen handles the UI
                }
            }
            wv.hasCrashed = true;
            const failedUrl = e.validatedURL || tab.url;
            const errObj = {
                errorCode: e.errorCode ?? -1,
                errorDescription: e.errorDescription || 'ERR_FAILED',
                validatedURL: failedUrl,
                time: Date.now()
            };
            loadErrorRef.current = errObj;
            failedUrlsRef.current.add(normalizeUrlForCompare(failedUrl));
            if (tab.url) {
                failedUrlsRef.current.add(normalizeUrlForCompare(tab.url));
            }
            setLoadError(errObj);

            let hostStr = '';
            try {
                if (failedUrl) {
                    const parsed = new URL(failedUrl.startsWith('http') ? failedUrl : `https://${failedUrl}`);
                    hostStr = parsed.hostname.replace(/^www\./i, '');
                }
            } catch (_) {
                hostStr = failedUrl.replace(/^https?:\/\//i, '').replace(/^www\./i, '').split('/')[0] || '';
            }
            const isCertOrSsl = ['-113', '-107', '-200', '-201', '-202', '-203', '-204', '-205', '-206', '-207', '-208', '-210', '-211', '-212', '-213', '-214', '-217', '-501', '-502'].includes(String(errObj.errorCode));
            const errorTitle = isCertOrSsl 
                ? tStatic('chrome.tabTitleInsecureSite', { host: hostStr || tStatic('chrome.securityWarningFallback', null, 'Security Warning') }, `Insecure Site • ${hostStr || 'Security Warning'}`)
                : tStatic('chrome.tabTitleError', { host: hostStr || tStatic('chrome.connectionFailedFallback', null, 'Connection Failed') }, `Error • ${hostStr || 'Connection Failed'}`);

            // Synchronize tab.url, title, and currentUrl so the omnibar and active tab do not stay stuck on the previous page
            if (failedUrl && failedUrl !== 'about:blank') {
                setSpaceTabs(prev => prev.map(t => t.id === tab.id ? { ...t, url: failedUrl, title: errorTitle } : t));
                useTabStore.getState().updateTabState(tab.id, { url: failedUrl, title: errorTitle });
                if (isFocusedPaneRef.current) {
                    useUIStore.getState().setCurrentUrl(failedUrl);
                }
            }
        };
        const updateNavState = () => {
            try {
                const canBack = typeof wv.canGoBack === 'function' ? wv.canGoBack() : false;
                const canFwd = typeof wv.canGoForward === 'function' ? wv.canGoForward() : false;
                useTabStore.getState().updateTabNavState(tab.id, canBack, canFwd);
            } catch(e) {}
        };

        const handleNavigateSafe = (e, isInPage = false) => {
            if (e && e.isMainFrame === false) return;
            // [WebView did-navigate silenced]
            wv.hasCrashed = false;
            wv.__hasAutoRecovered = false;
            loadErrorRef.current = null;
            if (e.url) {
                failedUrlsRef.current.delete(normalizeUrlForCompare(e.url));
            }
            setLoadError(null);
            setActiveNoteCard(null);
            if (!isInPage) {
                useTabStore.getState().updateTabAudible(tab.id, false);
                useUIStore.getState().clearMediaStateForTab?.(tab.id);
            }
            let displayUrl = e.url;
            if (displayUrl && displayUrl.startsWith('http://127.0.0.1:8080')) {
                displayUrl = displayUrl.replace('http://127.0.0.1:8080', 'qbrowse://ai');
            }
            handleNavigate({ ...e, url: displayUrl });
            updateNavState();
            sendVaultMatchesToWebview();
            useTabStore.getState().updateTabActivity(tab.id);
        };
        const handleNavigateInPage = (e) => {
            if (e && e.isMainFrame === false) return;
            // [WebView did-navigate-in-page silenced]
            handleNavigateSafe(e, true);
            if (isActive && isSpaceActive) {
                scheduleReaderChecks();
            }
        };

        const handleIpcMessage = (e) => {
            if (e.channel === 'smart-dark-status') {
                const status = e.args && e.args[0];
                if (status) {
                    useUIStore.getState().setTabSmartDarkStatus?.(tab.id, status);
                }
            } else if (e.channel === 'qbrowse-reader-available') {
                const isArticle = Boolean(e.args && e.args[0]);
                if (isActive && isSpaceActive) {
                    useUIStore.getState().setIsReaderAvailable(isArticle);
                }
            } else if (e.channel === 'webview-mouse-nav') {
                focusThisSplitPane();
                const action = e.args && e.args[0];
                if (!consumeHardwareNavEvent(action)) return;
                if (action === 'back' && wv.canGoBack && wv.canGoBack()) {
                    wv.goBack();
                } else if (action === 'forward' && wv.canGoForward && wv.canGoForward()) {
                    wv.goForward();
                }
            } else if (e.channel === 'touchpad-swipe-progress') {
                if (useUIStore.getState().settings?.touchpadSwipeNavigation === false) {
                    if (swipeClearTimerRef.current) clearTimeout(swipeClearTimerRef.current);
                    setSwipeHud(null);
                    return;
                }
                const payload = e.args && e.args[0];
                const direction = payload?.direction === 'forward' ? 'forward' : (payload?.direction === 'back' ? 'back' : null);
                const phase = payload?.phase;
                if (!direction || !phase) return;
                const canNavigate = direction === 'back'
                    ? Boolean(wv.canGoBack && wv.canGoBack())
                    : Boolean(wv.canGoForward && wv.canGoForward());
                if (!canNavigate) {
                    if (swipeClearTimerRef.current) clearTimeout(swipeClearTimerRef.current);
                    setSwipeHud(null);
                    return;
                }
                if (phase === 'move') {
                    const progress = Math.min(1, Math.max(0, Number(payload.progress) || 0));
                    setSwipeHud({ direction, progress, ready: progress >= 1 });
                    if (swipeClearTimerRef.current) clearTimeout(swipeClearTimerRef.current);
                    swipeClearTimerRef.current = setTimeout(() => {
                        setSwipeHud(null);
                    }, 500);
                } else if (phase === 'commit') {
                    if (swipeClearTimerRef.current) clearTimeout(swipeClearTimerRef.current);
                    setSwipeHud(null);
                    focusThisSplitPane();
                    if (direction === 'back') wv.goBack();
                    else wv.goForward();
                } else if (phase === 'cancel') {
                    if (swipeClearTimerRef.current) clearTimeout(swipeClearTimerRef.current);
                    setSwipeHud(null);
                }
            } else if (e.channel === 'qbrowse-drm-unsupported') {
                const errorData = e.args && e.args[0];
                setGenericDrmError(errorData || { keySystem: 'widevine' });
            } else if (e.channel === 'webview-zoom-wheel') {
                const dir = e.args && e.args[0];
                if (typeof dir === 'number') {
                    const ui = useUIStore.getState();
                    const host = normalizeZoomHost(tab.url);
                    if (dir > 0) ui.zoomIn(host);
                    else if (dir < 0) ui.zoomOut(host);
                }
            } else if (e.channel === 'webview-canvas-zoom-changed') {
                const pct = e.args && e.args[0];
                if (typeof pct === 'number') {
                    useUIStore.getState().showCanvasZoomHUD(pct);
                }
            } else if (e.channel === 'media-state-changed') {
                const data = e.args && e.args[0];
                if (data) {
                    const liveTab = useTabStore.getState().getTabsForSpace?.(space)?.find(t => t.id === tab.id);
                    if (!liveTab || liveTab.isClosing || liveTab.suspended || !liveTab.url || liveTab.url === 'about:blank') {
                        useUIStore.getState().clearMediaStateForTab?.(tab.id);
                        useTabStore.getState().updateTabAudible(tab.id, false);
                        return;
                    }
                    useUIStore.getState().updateTabMediaState?.(tab.id, data);
                    const isPlaying = Boolean(data.isPlaying && !data.cleared && data.hasMedia !== false);
                    let wvAudible = false;
                    try {
                        wvAudible = typeof wv.isCurrentlyAudible === 'function' ? Boolean(wv.isCurrentlyAudible()) : false;
                    } catch (_) {}
                    // Trust genuine unmuted playback or Chromium's native audio output; never mark muted tabs as playing audio
                    const nextAudible = !liveTab.isMuted && (isPlaying || (!data.cleared && wvAudible));
                    useTabStore.getState().updateTabAudible(tab.id, nextAudible);
                }
            } else if (e.channel === 'media-pip-changed') {
                const data = e.args && e.args[0];
                const isPipActive = Boolean(data && data.isPipActive);
                useUIStore.getState().setPipTabId?.(isPipActive ? tab.id : null, tab.id);
            } else if (e.channel === 'webauthn-credential-created') {
                if (space === 'ghost' || space === 'tor') return;
                const data = e.args && e.args[0];
                if (data) {
                    if (window.__qbrowseDebugLogs) console.log("[QVault WebAuthn] Received webauthn-credential-created in UI:", data.rpId || data.hostname);
                    const effectiveRpId = data.rpId || data.hostname;
                    useVaultStore.getState().addNewItem({
                        type: 'passkey',
                        title: effectiveRpId,
                        url: `https://${effectiveRpId}`,
                        username: data.username || '',
                        passkeyData: {
                            rpId: effectiveRpId,
                            rpName: data.rpName || '',
                            displayName: data.displayName || data.username || '',
                            userHandle: data.userHandle || null,
                            credentialId: data.credentialId,
                            publicKey: data.publicKey || null,
                            privateKey: data.privateKey || null,
                            backupEligible: data.backupEligible !== false,
                            transports: Array.isArray(data.transports) ? data.transports : ['hybrid', 'internal'],
                            created: Date.now()
                        }
                    }).then(() => {
                        if (window.__qbrowseDebugLogs) console.log("[QVault WebAuthn] Passkey saved successfully to vault for", effectiveRpId);
                        useUIStore.getState().showToast(tStatic('chrome.toastPasskeySaved', { host: effectiveRpId }, `Saved QVault passkey for ${effectiveRpId}!`));
                    }).catch(err => {
                        console.error("[QVault WebAuthn] Failed to save passkey:", err);
                        useUIStore.getState().showToast(tStatic('chrome.toastPasskeySaveFailed', { error: err.message }, `Failed to save passkey: ${err.message}`), 'error');
                    });
                }
            } else if (e.channel === 'webauthn-used') {
                const data = e.args && e.args[0];
                if (data) {
                    useUIStore.getState().showToast(tStatic('chrome.toastPasskeySignedIn', { host: data.hostname }, `Signed in to ${data.hostname} using QVault passkey!`));
                }
            } else if (e.channel === 'webauthn-no-passkey') {
                const data = e.args && e.args[0];
                if (data) {
                    useUIStore.getState().showToast(tStatic('chrome.toastPasskeyNotFound', { host: data.hostname }, `No QVault passkey found for ${data.hostname}`), 'info');
                }
            } else if (e.channel === 'qbrowse-eraser-exit-request') {
                useUIStore.getState().toggleElementEraser(false);
            } else if (e.channel === 'qbrowse-recolor-exit-picker') {
                useUIStore.getState().setSiteRecolorPicking(false);
            } else if (e.channel === 'qbrowse-recolor-undo-request') {
                const isEphemeral = space === 'ghost' || space === 'tor';
                const cleanDomain = extractDomain(tab.url);
                const ok = useUIStore.getState().undoLastSiteRecolorRule(cleanDomain, { ephemeral: isEphemeral, tabId: tab.id });
                if (ok) {
                    useUIStore.getState().showToast(tStatic('chrome.recolorUndoToast', null, 'Reverted last element color'));
                }
            } else if (e.channel === 'qbrowse-recolor-element-picked') {
                const payload = e.args && e.args[0];
                if (payload && payload.selector) {
                    const cleanDomain = extractDomain(tab.url);
                    useUIStore.getState().setRecolorPickedCandidate({
                        tabId: tab.id,
                        domain: cleanDomain,
                        ...payload
                    });
                    useUIStore.getState().setSiteRecolorPicking(false);
                }
            } else if (e.channel === 'qbrowse-eraser-undo-request') {
                const isEphemeral = space === 'ghost' || space === 'tor';
                const cleanDomain = extractDomain(tab.url);
                const ok = useUIStore.getState().removeLastHiddenElementRule(cleanDomain, { ephemeral: isEphemeral, tabId: tab.id });
                if (ok) {
                    useUIStore.getState().showToast(tStatic('chrome.eraserUndoToast', null, 'Restored last hidden item'));
                }
            } else if (e.channel === 'qbrowse-eraser-element-picked') {
                const payload = e.args && e.args[0];
                if (payload && payload.selector) {
                    (async () => {
                        let dataUrl = null;
                        try {
                            const r = payload.rect;
                            if (r && r.width > 1 && r.height > 1) {
                                if (typeof wv.capturePage === 'function') {
                                    const img = await wv.capturePage(r);
                                    if (img && typeof img.isEmpty === 'function' && !img.isEmpty()) {
                                        dataUrl = img.toDataURL();
                                    }
                                }
                                if (!dataUrl && window.electronAPI?.captureSliceDataUrl) {
                                    const wcId = typeof wv.getWebContentsId === 'function' ? wv.getWebContentsId() : null;
                                    dataUrl = await window.electronAPI.captureSliceDataUrl({ webContentsId: wcId, rect: r });
                                }
                            }
                        } catch (_) {}

                        let applied = false;
                        const applyRemoval = () => {
                            if (applied) return;
                            applied = true;
                            try { wv.send('qbrowse-eraser-commit'); } catch (_) {}
                            const isEphemeral = space === 'ghost' || space === 'tor';
                            const cleanDomain = extractDomain(tab.url);
                            useUIStore.getState().addHiddenElementRule(cleanDomain, payload, { ephemeral: isEphemeral, tabId: tab.id });
                            if (payload.unlockScroll) {
                                useUIStore.getState().showToast(tStatic('chrome.eraserUnlockedScrollToast', null, 'Element hidden & page scrolling unlocked'));
                            }
                        };
                        // Safety net: never leave the element on screen if the animation fails to start
                        setTimeout(applyRemoval, 900);

                        const uiState = useUIStore.getState();
                        const effectiveVisualTier = (uiState.activePerformanceTier === 'eco' && uiState.reduceVisualsOnEco === false)
                            ? 'balanced'
                            : (uiState.activePerformanceTier || 'balanced');
                        playDisintegrationAnimation({
                            container: wrapperRef.current,
                            imageDataUrl: dataUrl,
                            rect: payload.rect,
                            clickPoint: payload.clickPoint,
                            fallbackColors: payload.fallbackColors,
                            reducedMotion: Boolean(uiState.settings?.a11yReducedMotion || uiState.isSystemReducedMotion),
                            performanceTier: effectiveVisualTier,
                            onReady: applyRemoval
                        });
                    })();
                }
            } else if (e.channel === 'qbrowse-annotation-create') {
                if (space === 'ghost' || space === 'tor') return;
                const annData = e.args && e.args[0];
                if (annData) {
                    useAnnotationStore.getState().addAnnotation({
                        ...annData,
                        space: space || 'personal',
                        url: annData.url || tab.url,
                        title: annData.title || tab.title
                    });
                }
            } else if (e.channel === 'qbrowse-annotation-update') {
                if (space === 'ghost' || space === 'tor') return;
                const updateData = e.args && e.args[0];
                if (updateData && updateData.id) {
                    useAnnotationStore.getState().updateAnnotation(updateData.id, updateData);
                }
            } else if (e.channel === 'qbrowse-annotation-delete') {
                if (space === 'ghost' || space === 'tor') return;
                const deleteId = e.args && (e.args[0]?.id || e.args[0]);
                if (deleteId) {
                    if (pendingScrollAnnotationRef.current?.id === deleteId || pendingScrollAnnotationRef.current === deleteId) {
                        pendingScrollAnnotationRef.current = null;
                    }
                    if (activeNoteCardRef.current?.id === deleteId) {
                        setActiveNoteCard(null);
                    }
                    useAnnotationStore.getState().removeAnnotation(deleteId);
                }
            } else if (e.channel === 'qbrowse-open-note-card') {
                const cardData = e.args && e.args[0];
                if (cardData) {
                    setActiveNoteCard(cardData);
                }
            } else if (e.channel === 'qbrowse-update-note-anchor') {
                const updateData = e.args && e.args[0];
                if (updateData) {
                    setActiveNoteCard(prev => {
                        if (!prev || prev.id !== updateData.id) return prev;
                        return { ...prev, rect: updateData.rect };
                    });
                }
            } else if (e.channel === 'pwa-manifest-detected') {
                const manifest = e.args && e.args[0];
                if (manifest && manifest.startUrl) {
                    useTabStore.getState().updateTab?.(tab.id, { pwaManifest: manifest });
                }
            } else if (e.channel === 'webview-pane-interact') {
                focusThisSplitPane();
            } else if (e.channel === 'webview-page-clicked') {
                focusThisSplitPane();
                const ui = useUIStore.getState();
                ui.closeContextMenus();
                if (ui.activePopover) {
                    ui.closePopover();
                }
                if (ui.isTopBarOmniboxActive) {
                    ui.setIsTopBarOmniboxActive(false);
                }
                if (ui.isOmniboxOpen) {
                    ui.closeOmnibox();
                }
                if (ui.activePinnedStack) {
                    ui.closePinnedStack();
                }
                setSelectionPill(null);
                const currentCard = activeNoteCardRef.current;
                if (currentCard) {
                    const { id, note, color } = currentCard;
                    const noteText = (note || '').trim();
                    const existing = useAnnotationStore.getState().annotations.find(a => a.id === id);
                    if (existing && (existing.note !== noteText || existing.color !== color)) {
                        useAnnotationStore.getState().updateAnnotation(id, { note: noteText, color: color || 'accent' });
                        if (wv) {
                            try { wv.send('qbrowse-annotation-update', { id, note: noteText, color: color || 'accent' }); } catch (_) {}
                        }
                    }
                    setActiveNoteCard(null);
                    if (wv) {
                        try { wv.send('qbrowse-close-note-card'); } catch (_) {}
                    }
                }
            } else if (e.channel === 'qbrowse-show-selection-pill') {
                const mode = useUIStore.getState().settings?.selectionToolsMode || 'popup';
                if (mode === 'popup') {
                    const pillData = e.args && e.args[0];
                    if (pillData && pillData.rect) {
                        setSelectionPill(pillData);
                    }
                } else {
                    setSelectionPill(null);
                }
            } else if (e.channel === 'qbrowse-hide-selection-pill') {
                setSelectionPill(null);
            } else if (e.channel === 'qbrowse-close-note-card') {
                const currentCard = activeNoteCardRef.current;
                if (currentCard) {
                    const { id, note, color } = currentCard;
                    const noteText = (note || '').trim();
                    const existing = useAnnotationStore.getState().annotations.find(a => a.id === id);
                    if (existing && (existing.note !== noteText || existing.color !== color)) {
                        useAnnotationStore.getState().updateAnnotation(id, { note: noteText, color: color || 'accent' });
                        if (wv) {
                            try { wv.send('qbrowse-annotation-update', { id, note: noteText, color: color || 'accent' }); } catch (_) {}
                        }
                    }
                }
                setActiveNoteCard(null);
            } else if (e.channel === 'qvault-credentials-submitted') {
                if ((useUIStore.getState().settings?.vaultProvider || 'qvault').startsWith('ext:')) {
                    return;
                }
                const data = e.args && e.args[0];
                if (data && data.password) {
                    const vaultState = useVaultStore.getState();
                    const domain = extractDomain(data.domain || tab.url);

                    // 1. Never prompt to save in Ghost / Tor spaces for user privacy
                    const isGhostOrTor = space === 'ghost' || space === 'tor';
                    if (isGhostOrTor) {
                        if (window.__qbrowseDebugLogs) console.log('[QVault] Suppressing save password prompt in private space:', space);
                        return;
                    }

                    // 2. Check never-save domains list
                    if ((vaultState.neverSaveDomains || []).some(d => d === domain)) {
                        if (window.__qbrowseDebugLogs) console.log('[QVault] Domain excluded from password saving:', domain);
                        return;
                    }

                    // 3. Check if exact credential or updated password exists
                    let isUpdate = false;
                    let existingId = null;
                    if (vaultState.isUnlocked && Array.isArray(vaultState.passwords)) {
                        const existing = vaultState.passwords.find(p => {
                            const pDomain = extractDomain(p.url || p.title);
                            return pDomain === domain && (p.username || '').toLowerCase() === (data.username || '').toLowerCase();
                        });
                        if (existing) {
                            if (existing.password === data.password) {
                                if (window.__qbrowseDebugLogs) console.log('[QVault] Exact credential already saved in vault, ignoring prompt.');
                                return;
                            }
                            isUpdate = true;
                            existingId = existing.id;
                        }
                    }

                    // 4. Trigger floating Save/Update password banner
                    vaultState.setPendingSavePrompt({
                        tabId: tab.id,
                        domain: domain || data.domain,
                        url: data.url || tab.url,
                        username: data.username || '',
                        password: data.password || '',
                        isUpdate,
                        existingId
                    });
                }
            } else if (e.channel === 'extracted-read-aloud-text') {
                const payload = e.args && e.args[0];
                if (payload) {
                    window.dispatchEvent(new CustomEvent('qbrowse-extracted-tts-text', { detail: payload }));
                }
            } else if (e.channel === 'qbrowse-js-dialog') {
                const dialogData = e.args && e.args[0];
                if (dialogData) {
                    const origin = dialogData.origin || tab.url;
                    useUIStore.getState().setActiveDialog({
                        type: dialogData.dialogType || 'alert',
                        message: dialogData.message || '',
                        hostname: dialogData.hostname || extractDomain(tab.url),
                        origin: origin,
                        defaultValue: dialogData.defaultValue || '',
                        hasRepeatSpam: Boolean(dialogData.hasRepeatSpam),
                        webview: wv,
                        onConfirm: (val) => {
                            if (wv) {
                                try {
                                    wv.send('qbrowse-js-dialog-response', {
                                        dialogId: dialogData.dialogId,
                                        confirmed: true,
                                        value: val
                                    });
                                } catch (_) {}
                            }
                        },
                        onCancel: () => {
                            if (wv) {
                                try {
                                    wv.send('qbrowse-js-dialog-response', {
                                        dialogId: dialogData.dialogId,
                                        confirmed: false,
                                        value: null
                                    });
                                } catch (_) {}
                            }
                        }
                    });
                }
            }
        };

        const getLiveTab = () => {
            try {
                return useTabStore.getState().getTabsForSpace?.(space)?.find(t => t.id === tab.id) || null;
            } catch (_) {
                return null;
            }
        };

        const handleMediaPlay = () => {
            // Electron fires 'media-started-playing' even for muted autoplay / background GIF videos.
            // Only mark the tab audible if Chromium confirms actual audio output and the tab is alive & unmuted.
            const liveTab = getLiveTab();
            if (!liveTab || liveTab.isClosing || liveTab.suspended || !liveTab.url || liveTab.url === 'about:blank' || liveTab.isMuted) {
                return;
            }
            let currentlyAudible = false;
            try {
                currentlyAudible = typeof wv.isCurrentlyAudible === 'function' ? Boolean(wv.isCurrentlyAudible()) : false;
            } catch (_) {}
            if (currentlyAudible) {
                useTabStore.getState().updateTabAudible(tab.id, true);
            }
        };
        const handleMediaPause = () => {
            useTabStore.getState().updateTabAudible(tab.id, false);
            useUIStore.getState().updateTabMediaState?.(tab.id, { isPlaying: false });
        };
        const handleAudioStateChanged = (e) => {
            const liveTab = getLiveTab();
            if (!liveTab || liveTab.isClosing || liveTab.suspended || !liveTab.url || liveTab.url === 'about:blank') {
                useTabStore.getState().updateTabAudible(tab.id, false);
                useUIStore.getState().clearMediaStateForTab?.(tab.id);
                return;
            }
            let isAudible = false;
            if (e && typeof e.audible === 'boolean') {
                isAudible = e.audible;
            } else {
                try {
                    isAudible = typeof wv.isCurrentlyAudible === 'function' ? Boolean(wv.isCurrentlyAudible()) : false;
                } catch (_) {
                    isAudible = false;
                }
            }
            useTabStore.getState().updateTabAudible(tab.id, Boolean(isAudible && !liveTab.isMuted));
        };
        
        const handleDidStartLoading = () => {
            // [WebView did-start-loading silenced]
            if (loadErrorRef.current && isSameOrEquivalentUrl(loadErrorRef.current.validatedURL, tab.url)) {
                return;
            }
            loadErrorRef.current = null;
            setLoadError(null);
            if (isActive && isSpaceActive) {
                useUIStore.getState().setIsReaderAvailable(false);
            }
        };
        const handleDidStopLoading = (e) => {
            // [WebView did-stop-loading silenced]
            handleStopLoading(e);
            updateNavState();
        };
        const handleFailLoadLogged = (e) => {
            if (!e || e.isMainFrame === false) return;
            if (e.errorCode === -3) {
                // net::ERR_ABORTED: Normal Chromium lifecycle event when a page redirects (301/302/307),
                // JS navigates (window.location.replace), or provisional navigation cancels.
                // Must NEVER close the tab or treat as a fatal failure.
                return;
            }
            const isKnownAppProtocol = Boolean(e.validatedURL && window.electronAPI?.isAppProtocol?.(e.validatedURL));
            if (e.errorCode === -302 || isKnownAppProtocol) {
                // net::ERR_UNKNOWN_URL_SCHEME (-302): Handled via desktop application protocol handoff
                if (window.__qbrowseDebugLogs) console.log(`[WebView ${tab.id}] Handled ERR_UNKNOWN_URL_SCHEME for app protocol:`, e.validatedURL);
                if (e.validatedURL && window.electronAPI?.openAppProtocol) {
                    window.electronAPI.openAppProtocol(e.validatedURL);
                }
                if (tab.isOpenedByNewWindow && isKnownAppProtocol) {
                    useTabStore.getState().closeTab(tab.id, space);
                }
                return;
            }
            console.error(`[WebView ${tab.id}] did-fail-load. Code:`, e.errorCode, 'Desc:', e.errorDescription, 'URL:', e.validatedURL);
            handleFailLoad(e);
            updateNavState();
        };

        const handleRenderProcessGone = (e) => {
            const details = e?.details || e || {};
            console.warn(`[WebView ${tab.id}] render-process-gone:`, details);
            useTabStore.getState().updateTabAudible(tab.id, false);
            useUIStore.getState().clearMediaStateForTab?.(tab.id);
            if (details.reason === 'clean-exit') return;

            wv.hasCrashed = true;
            const errObj = {
                errorCode: -999,
                errorDescription: `ERR_RENDERER_${(details.reason || 'CRASHED').toUpperCase()}`,
                validatedURL: tab.url,
                time: Date.now()
            };
            loadErrorRef.current = errObj;
            setLoadError(errObj);

            // Attempt auto-recovery reload once for unexpected crashes
            if (details.reason === 'crashed' || details.reason === 'oom' || details.reason === 'abnormal-exit' || details.reason === 'killed') {
                if (!wv.__hasAutoRecovered) {
                    wv.__hasAutoRecovered = true;
                    setTimeout(() => {
                        try {
                            if (wvRef.current && typeof wvRef.current.loadURL === 'function' && tab.url && tab.url !== 'about:blank') {
                                if (window.__qbrowseDebugLogs) console.log(`[WebView ${tab.id}] Auto-recovering crashed render process...`);
                                wvRef.current.loadURL(tab.url).catch(() => {});
                            }
                        } catch (_) {}
                    }, 400);
                }
            }
        };

        const handleConsoleMessage = (e) => {
            // Keep third-party web page errors confined to DevTools unless explicit debug flag is enabled
            if (window.__qbrowseDebugWebviews && e.level === 3) {
                console.error(`[WebView ${tab.id}] CONSOLE:`, e.message);
            }
        };

        const handleNewWindow = (e) => {
            // Distinguish genuine OAuth/Auth popup requests from regular link clicks
            const featLower = (e.features || '').toLowerCase();
            const hasNoOpener = featLower.includes('noopener') || featLower.includes('noreferrer');
            const hasPopupDims = Boolean(featLower && (featLower.includes('width=') || featLower.includes('height=')));
            const isExplicitPopupFlag = Boolean(featLower && (featLower.includes('popup=true') || featLower.includes('popup=1')));
            let isGoogleOrIdpPopup = false;
            try {
                const rawUrl = String(e.url || '');
                if (rawUrl && rawUrl !== 'about:blank') {
                    const h = new URL(rawUrl).hostname.toLowerCase();
                    isGoogleOrIdpPopup = h.startsWith('accounts.google.') || h === 'oauth2.googleapis.com' || h.startsWith('consent.google.') || h === 'appleid.apple.com' || h === 'login.microsoftonline.com' || h === 'login.live.com';
                }
            } catch (_) {}
            const isPopupRequest = !hasNoOpener && (isExplicitPopupFlag || (hasPopupDims && e.disposition === 'new-popup') || (isGoogleOrIdpPopup && e.disposition !== 'background-tab'));

            // Let Electron's setWindowOpenHandler open the sleek native child popup window
            if (isPopupRequest) {
                return;
            }

            try { if (e.preventDefault) e.preventDefault(); } catch(err) {}
            if (e.url && e.url !== 'about:blank') {
                if (window.electronAPI?.isAppProtocol?.(e.url)) {
                    window.electronAPI.openAppProtocol(e.url);
                    return;
                }
                const isLikelyDownload = isLikelyDownloadUrl(e.url);
                // Direct download files stay in the background so the user's active page is not interrupted
                const makeActive = !isLikelyDownload && (e.disposition !== 'background-tab');
                useTabStore.getState().handleNewTab(e.url, makeActive, {
                    isOpenedByNewWindow: true,
                    openerTabId: tab.id,
                    isDownloadTab: isLikelyDownload
                });
            }
        };

        const handleWillNavigate = (e) => {
            if (!e?.url) return;
            if (window.electronAPI?.isAppProtocol?.(e.url)) {
                try { if (e.preventDefault) e.preventDefault(); } catch(_) {}
                window.electronAPI.openAppProtocol(e.url);
                return;
            }
            if (tab.pinnedId && /^https?:\/\//i.test(e.url)) {
                const pin = useTabStore.getState().getPinById?.(tab.pinnedId, space);
                if (pin && !isUrlAllowedInPin(e.url, pin)) {
                    try { if (e.preventDefault) e.preventDefault(); } catch(_) {}
                    useTabStore.getState().handleNewTab(e.url, true, {
                        isOpenedByNewWindow: true,
                        openerTabId: tab.id
                    });
                }
            }
        };

        const registerWcId = () => {
            try {
                if (wv && typeof wv.getWebContentsId === 'function') {
                    const wcId = wv.getWebContentsId();
                    if (wcId) {
                        useTabStore.getState().setTabWebContentsId(tab.id, wcId);
                    }
                }
            } catch (_) {}
        };
        registerWcId();

        const handleFoundInPage = (event) => {
            const res = event.result || event;
            if (isActive && isSpaceActive && res) {
                useUIStore.getState().setFindResults({
                    activeMatchOrdinal: res.activeMatchOrdinal || 0,
                    matches: res.matches || 0
                });
            }
        };

        const handleContextMenu = (e) => {
            if (e && typeof e.preventDefault === 'function') {
                e.preventDefault();
            }
            const params = e.params || {};
            const rect = wv.getBoundingClientRect();
            const hasImage = params.mediaType === 'image' || params.mediaType === 'canvas';
            const hasSelection = !!(params.selectionText && params.selectionText.trim());
            const payload = {
                type: 'webview',
                openedAt: Date.now(),
                x: params.x != null ? params.x : rect.left,
                y: params.y != null ? params.y : rect.top,
                rawX: params.x,
                rawY: params.y,
                localX: params.x != null ? Math.max(0, params.x - rect.left) : 0,
                localY: params.y != null ? Math.max(0, params.y - rect.top) : 0,
                tabId: tab.id,
                space,
                linkURL: params.linkURL || '',
                srcURL: params.srcURL || '',
                mediaType: params.mediaType || 'none',
                hasImage,
                hasSelection,
                selectionText: hasSelection ? params.selectionText.trim() : '',
                isEditable: !!params.isEditable,
                editFlags: params.editFlags || {},
                pageURL: params.pageURL || tab.url,
                title: tab.title,
                canGoBack: typeof wv.canGoBack === 'function' ? wv.canGoBack() : false,
                canGoForward: typeof wv.canGoForward === 'function' ? wv.canGoForward() : false
            };
            focusThisSplitPane();
            // Defer one frame so the guest RenderWidgetHost finishes the right-click event sequence
            // before ContextMenuProvider mounts its transparent backdrop over the <webview>.
            requestAnimationFrame(() => {
                useUIStore.getState().setContextMenu(payload);
            });
        };

        const onDomReady = () => {
            registerWcId();
            handleDomReady();
            updateNavState();
        };

        const handleDidStartNavigation = (e) => {
            if (!e || e.isMainFrame === false || !e.url) return;
            const existing = useUIStore.getState().smartDarkStatusByTab?.[tab.id];
            if (!existing?.url) return;
            try {
                const prevOrigin = new URL(existing.url).origin;
                const nextOrigin = new URL(e.url).origin;
                if (prevOrigin !== nextOrigin) {
                    useUIStore.getState().clearTabSmartDarkStatus?.(tab.id);
                    useTabStore.getState().updateTab?.(tab.id, { pwaManifest: null });
                }
            } catch (_) {
                useUIStore.getState().clearTabSmartDarkStatus?.(tab.id);
                useTabStore.getState().updateTab?.(tab.id, { pwaManifest: null });
            }
        };

        wv.addEventListener('did-attach', registerWcId);
        wv.addEventListener('did-start-navigation', handleDidStartNavigation);
        wv.addEventListener('context-menu', handleContextMenu);
        wv.addEventListener('found-in-page', handleFoundInPage);
        wv.addEventListener('did-start-loading', handleDidStartLoading);
        wv.addEventListener('did-navigate', handleNavigateSafe);
        wv.addEventListener('did-navigate-in-page', handleNavigateInPage);
        wv.addEventListener('did-fail-load', handleFailLoadLogged);
        wv.addEventListener('render-process-gone', handleRenderProcessGone);
        wv.addEventListener('crashed', handleRenderProcessGone);
        wv.addEventListener('plugin-crashed', handleRenderProcessGone);
        wv.addEventListener('page-title-updated', handleTitleUpdate);
        wv.addEventListener('dom-ready', onDomReady);
        wv.addEventListener('did-stop-loading', handleDidStopLoading);
        wv.addEventListener('enter-html-full-screen', handleEnterHtmlFullScreen);
        wv.addEventListener('leave-html-full-screen', handleLeaveHtmlFullScreen);
        wv.addEventListener('media-started-playing', handleMediaPlay);
        wv.addEventListener('media-paused', handleMediaPause);
        wv.addEventListener('audio-state-changed', handleAudioStateChanged);
        wv.addEventListener('console-message', handleConsoleMessage);
        wv.addEventListener('ipc-message', handleIpcMessage);
        wv.addEventListener('new-window', handleNewWindow);
        wv.addEventListener('will-navigate', handleWillNavigate);
        wv.addEventListener('focus', focusThisSplitPane);

        return () => {
            clearReaderCheckTimers();
            wv.removeEventListener('focus', focusThisSplitPane);
            wv.removeEventListener('did-attach', registerWcId);
            wv.removeEventListener('did-start-navigation', handleDidStartNavigation);
            wv.removeEventListener('context-menu', handleContextMenu);
            wv.removeEventListener('did-start-loading', handleDidStartLoading);
            wv.removeEventListener('did-navigate', handleNavigateSafe);
            wv.removeEventListener('did-navigate-in-page', handleNavigateInPage);
            wv.removeEventListener('did-fail-load', handleFailLoadLogged);
            wv.removeEventListener('render-process-gone', handleRenderProcessGone);
            wv.removeEventListener('crashed', handleRenderProcessGone);
            wv.removeEventListener('page-title-updated', handleTitleUpdate);
            wv.removeEventListener('dom-ready', onDomReady);
            wv.removeEventListener('did-stop-loading', handleDidStopLoading);
            wv.removeEventListener('enter-html-full-screen', handleEnterHtmlFullScreen);
            wv.removeEventListener('leave-html-full-screen', handleLeaveHtmlFullScreen);
            wv.removeEventListener('media-started-playing', handleMediaPlay);
            wv.removeEventListener('media-paused', handleMediaPause);
            wv.removeEventListener('audio-state-changed', handleAudioStateChanged);
            wv.removeEventListener('console-message', handleConsoleMessage);
            wv.removeEventListener('plugin-crashed', handleRenderProcessGone);
            wv.removeEventListener('ipc-message', handleIpcMessage);
            wv.removeEventListener('found-in-page', handleFoundInPage);
            wv.removeEventListener('new-window', handleNewWindow);
            wv.removeEventListener('will-navigate', handleWillNavigate);
        };
    }, [isActive, isSpaceActive, setSpaceTabs, tab.id]);

    useEffect(() => {
        if (!isActive) {
            if (wvRef.current && typeof wvRef.current.stopFindInPage === 'function') {
                try {
                    wvRef.current.stopFindInPage('clearSelection');
                } catch(e) {}
            }
            if (useUIStore.getState().isFindOpen) {
                useUIStore.getState().setIsFindOpen(false);
            }
            const ui = useUIStore.getState();
            if (ui.isReaderOpen || ui.isReaderClosing) {
                ui.closeReaderMode(true);
            }
        }
        return () => {
            if (isActive) {
                useUIStore.getState().setIsReaderAvailable(false);
                if (useUIStore.getState().isFindOpen) {
                    useUIStore.getState().setIsFindOpen(false);
                }
            }
        };
    }, [isActive]);

    useEffect(() => {
        if (tab.isClosing && isActive && useUIStore.getState().isFindOpen) {
            useUIStore.getState().setIsFindOpen(false);
        }
    }, [tab.isClosing, isActive]);

    // Re-check Reader Mode availability when this tab becomes the active tab
    useEffect(() => {
        if (!isActive || !isSpaceActive) return;

        // If tab is closing, empty, or an internal page, immediately clear reader availability
        if (tab.isClosing || !tab.url || tab.url === '' || tab.url === 'about:blank' || tab.url.startsWith('qbrowse://')) {
            useUIStore.getState().setIsReaderAvailable(false);
            return;
        }

        if (isDomReadyRef.current) {
            const wv = wvRef.current;
            let currentUrl = tab.url || '';
            try {
                if (wv && typeof wv.getURL === 'function') {
                    const u = wv.getURL();
                    if (u) currentUrl = u;
                }
            } catch (_) {}

            if (!currentUrl || currentUrl === '' || currentUrl === 'about:blank' || currentUrl.startsWith('qbrowse://')) {
                useUIStore.getState().setIsReaderAvailable(false);
                return;
            }
            try {
                if (wv && typeof wv.executeJavaScript === 'function') {
                    wv.executeJavaScript(CHECK_ARTICLE_DOM_SCRIPT).then(isArticle => {
                        if (isActive && isSpaceActive) {
                            useUIStore.getState().setIsReaderAvailable(!!isArticle);
                        }
                    }).catch(() => {
                        if (isActive && isSpaceActive) {
                            useUIStore.getState().setIsReaderAvailable(false);
                        }
                    });
                }
            } catch (_) {}
        } else {
            // DOM not ready yet on an active tab, clear reader availability until detected
            useUIStore.getState().setIsReaderAvailable(false);
        }
    }, [isActive, isSpaceActive, tab.id, tab.url, tab.isClosing]);

    // Live sync annotations when tab, space, or active state changes
    useEffect(() => {
        if (isActive && isSpaceActive && wvRef.current && isDomReadyRef.current) {
            if (!tab.url || tab.url === 'about:blank' || tab.url.startsWith('qbrowse://')) return;
            try {
                const annotations = useAnnotationStore.getState().getAnnotationsForUrl(tab.url, space);
                wvRef.current.send('qbrowse-apply-annotations', annotations);
            } catch (_) {}
        }
    }, [tab.url, space, isActive, isSpaceActive]);

    // Live sync annotations when store changes
    useEffect(() => {
        const unsub = useAnnotationStore.subscribe((state) => {
            if (pendingScrollAnnotationRef.current) {
                const pendingId = typeof pendingScrollAnnotationRef.current === 'object'
                    ? pendingScrollAnnotationRef.current.id
                    : pendingScrollAnnotationRef.current;
                if (pendingId && !state.annotations.some(a => a.id === pendingId)) {
                    pendingScrollAnnotationRef.current = null;
                }
            }

            if (activeNoteCardRef.current) {
                const currentCardId = activeNoteCardRef.current.id;
                if (currentCardId && !state.annotations.some(a => a.id === currentCardId)) {
                    setActiveNoteCard(null);
                }
            }

            if (isActive && isSpaceActive && wvRef.current && isDomReadyRef.current && tab.url && tab.url !== 'about:blank') {
                try {
                    const annotations = state.getAnnotationsForUrl(tab.url, space);
                    wvRef.current.send('qbrowse-apply-annotations', annotations);
                } catch (_) {}
            }
        });
        return unsub;
    }, [tab.url, space, isActive, isSpaceActive]);

    // Listen for Jump to Page / Scroll to Annotation requests
    useEffect(() => {
        const handleJump = (event) => {
            const { id, tabId, url, annotation } = event.detail || {};
            const matchesTab = tabId && tabId === tab.id;
            const matchesUrl = url && tab.url && (
                normalizeAnnotationUrl(url) === normalizeAnnotationUrl(tab.url) ||
                (typeof tab.url === 'string' && tab.url.includes(url)) ||
                (typeof url === 'string' && url.includes(tab.url))
            );

            if (matchesTab || (matchesUrl && (isActive || !tabId))) {
                const annPayload = annotation || useAnnotationStore.getState().annotations.find(a => a.id === id);
                pendingScrollAnnotationRef.current = { id, annotation: annPayload };

                if (wvRef.current && isDomReadyRef.current) {
                    try {
                        wvRef.current.send('qbrowse-scroll-to-annotation', { id, annotation: annPayload });
                    } catch (_) {}
                }
            }
        };
        window.addEventListener('qbrowse-jump-to-annotation', handleJump);
        return () => window.removeEventListener('qbrowse-jump-to-annotation', handleJump);
    }, [tab.id, tab.url, isActive]);


    
    // Refresh mechanism
    const isRefreshing = useUIStore(state => state.isRefreshing);
    useEffect(() => {
        if (isRefreshing && isFocusedPane && wvRef.current) {
            try {
                wvRef.current.reload();
            } catch(e) {}
        }
    }, [isRefreshing, isFocusedPane]);

    // High-Res Spatial Zoom Animation (Instant Reflow + 120ms Spring Expansion)
    const appliedFactorRef = useRef((zoomLevel || 100) / 100);
    const prevActiveRef = useRef(isActive);
    const zoomAnimTimerRef = useRef(null);

    useEffect(() => {
        const wv = wvRef.current;
        if (!wv || !isActive || typeof wv.setZoomFactor !== 'function') {
            prevActiveRef.current = isActive;
            return;
        }

        const targetFactor = (zoomLevel || 100) / 100;
        const justSwitched = !prevActiveRef.current && isActive;
        prevActiveRef.current = isActive;

        if (justSwitched || Math.abs(appliedFactorRef.current - targetFactor) < 0.001) {
            appliedFactorRef.current = targetFactor;
            try { wv.setZoomFactor(targetFactor); } catch (_) {}
            return;
        }

        const prevFactor = appliedFactorRef.current;
        appliedFactorRef.current = targetFactor;

        // Apply new zoom factor immediately (zero delay, true Chromium reflow from frame 0)
        try { wv.setZoomFactor(targetFactor); } catch (_) {}

        // Spatial scale spring animation: momentarily counter-scale to previous visual size,
        // then smoothly spring to 1.0 over 180ms (cubic-bezier(0.22, 1, 0.36, 1))
        const uiState = useUIStore.getState();
        const isReduced = Boolean(isReducedMotion || uiState.settings?.a11yReducedMotion || uiState.isSystemReducedMotion);
        if (isReduced) {
            if (zoomAnimTimerRef.current) clearTimeout(zoomAnimTimerRef.current);
            wv.style.transition = 'none';
            wv.style.transform = '';
            wv.style.willChange = '';
            return;
        }

        if (Math.abs(prevFactor - targetFactor) > 0.005) {
            if (zoomAnimTimerRef.current) clearTimeout(zoomAnimTimerRef.current);

            // Compute actual visual scale if mid-transition to ensure seamless chained zooms
            let currentVisualScale = prevFactor;
            try {
                const matrix = window.getComputedStyle(wv).transform;
                if (matrix && matrix !== 'none') {
                    const m = matrix.match(/^matrix\((.+)\)$/);
                    if (m) {
                        const vals = m[1].split(', ');
                        const a = parseFloat(vals[0]) || 1;
                        currentVisualScale = prevFactor * a;
                    }
                }
            } catch (_) {}

            const startScale = Math.min(1.4, Math.max(0.6, currentVisualScale / targetFactor));

            wv.style.willChange = 'transform';
            wv.style.transition = 'none';
            wv.style.transformOrigin = '50% 0%';
            wv.style.transform = `scale(${startScale.toFixed(4)})`;
            void wv.offsetHeight; // Force layout flush so startScale is guaranteed painted

            requestAnimationFrame(() => {
                if (wvRef.current) {
                    wvRef.current.style.transition = 'transform 180ms cubic-bezier(0.22, 1, 0.36, 1)';
                    wvRef.current.style.transform = 'scale(1)';
                }
            });

            zoomAnimTimerRef.current = setTimeout(() => {
                if (wvRef.current) {
                    wvRef.current.style.transition = '';
                    wvRef.current.style.transform = '';
                    wvRef.current.style.willChange = '';
                }
            }, 190);
        }
    }, [zoomLevel, isActive]);

    useEffect(() => {
        return () => {
            if (zoomAnimTimerRef.current) clearTimeout(zoomAnimTimerRef.current);
        };
    }, []);

    // Auto Picture-in-Picture on tab switch (when enabled and tab is playing video/audio)
    const wasVisibleForPipRef = useRef(isVisible);
    const autoPipActiveRef = useRef(false);
    useEffect(() => {
        const wv = wvRef.current;
        const wasVisible = wasVisibleForPipRef.current;
        wasVisibleForPipRef.current = isVisible;
        if (!wv || typeof wv.executeJavaScript !== 'function' || !isDomReadyRef.current) return;
        const autoPipEnabled = useUIStore.getState().settings?.autoPipOnTabSwitch !== false;
        if (wasVisible && !isVisible && autoPipEnabled && !tab.isClosing && !tab.suspended) {
            let isAudibleNow = Boolean(tab.isAudible);
            try {
                if (!isAudibleNow && typeof wv.isCurrentlyAudible === 'function') {
                    isAudibleNow = Boolean(wv.isCurrentlyAudible());
                }
            } catch { /* ignore */ }
            if (isAudibleNow) {
                wv.executeJavaScript(`(() => {
                    if (document.pictureInPictureElement) return 'already';
                    const vids = Array.from(document.querySelectorAll('video')).filter(v => {
                        if (!v || v.readyState < 2 || v.paused || v.ended || v.muted || v.disablePictureInPicture) return false;
                        const r = v.getBoundingClientRect();
                        return r.width >= 180 && r.height >= 100;
                    });
                    vids.sort((a, b) => (b.getBoundingClientRect().width * b.getBoundingClientRect().height) - (a.getBoundingClientRect().width * a.getBoundingClientRect().height));
                    if (vids[0] && typeof vids[0].requestPictureInPicture === 'function') {
                        return vids[0].requestPictureInPicture().then(() => 'entered').catch(() => 'denied');
                    }
                    return 'none';
                })()`).then((status) => {
                    if (status === 'entered') autoPipActiveRef.current = true;
                }).catch(() => {});
            }
        } else if (!wasVisible && isVisible && autoPipActiveRef.current) {
            autoPipActiveRef.current = false;
            wv.executeJavaScript('if (document.pictureInPictureElement) { document.exitPictureInPicture().catch(() => {}); }').catch(() => {});
        }
    }, [isVisible, tab.isAudible, tab.isClosing, tab.suspended]);

    // Sync Audio Muting with webview
    useEffect(() => {
        const wv = wvRef.current;
        if (wv && typeof wv.setAudioMuted === 'function') {
            try {
                wv.setAudioMuted(!!tab.isMuted);
            } catch(e) {}
        }
    }, [tab.isMuted]);

    // Smart Force Dark Mode Engine (Detects white sites and inverts, leaves native dark & whitelisted sites untouched)
    const isBrightTab = theme === 'light' && space !== 'ghost' && space !== 'tor';
    const exclusions = darkExclusions || [];
    const darkExcludeMedia = useUIStore(state => state.darkExcludeMedia);
    const textHighlightStyle = useUIStore(state => state.textHighlightStyle);
    const textHighlightColor = useUIStore(state => state.textHighlightColor);
    const textHighlightApplyToWeb = useUIStore(state => state.textHighlightApplyToWeb);
    const accentColor = useUIStore(state => state.accentColor);

    useEffect(() => {
        const wv = wvRef.current;
        if (!wv) return;
        const pushHighlight = () => {
            try {
                wv.send('apply-text-highlight', {
                    style: textHighlightStyle,
                    color: textHighlightColor,
                    accentColor,
                    applyToWeb: textHighlightApplyToWeb
                });
            } catch (_) {}
        };
        if (isDomReadyRef.current) pushHighlight();
        wv.addEventListener('dom-ready', pushHighlight);
        return () => { wv.removeEventListener('dom-ready', pushHighlight); };
    }, [textHighlightStyle, textHighlightColor, textHighlightApplyToWeb, accentColor]);

    useEffect(() => {
        const wv = wvRef.current;
        if (!wv) return;

        const applySmartDark = (overrideUrl) => {
            let liveUrl = overrideUrl || '';
            if (!liveUrl && typeof wv.getURL === 'function') {
                try { liveUrl = wv.getURL() || ''; } catch (_) {}
            }
            const effectiveUrl = liveUrl || tab.url || '';
            const isExcluded = isUrlExcludedFromDarkMode(effectiveUrl, exclusions);
            const targetColorScheme = (isForceDark && !isExcluded)
                ? 'dark'
                : (isBrightTab ? 'light' : 'dark');

            if (wv && typeof wv.send === 'function') {
                try {
                    wv.send('apply-smart-dark', { isForceDark, isExcluded, excludeMedia: darkExcludeMedia });
                } catch(e) {}
            }
            if (wv && typeof wv.getWebContentsId === 'function') {
                try {
                    const wId = wv.getWebContentsId();
                    if (wId && window.electronAPI && typeof window.electronAPI.setWebviewColorScheme === 'function') {
                        if (lastSentColorSchemeRef.current.wcId !== wId || lastSentColorSchemeRef.current.scheme !== targetColorScheme) {
                            lastSentColorSchemeRef.current = { wcId: wId, scheme: targetColorScheme };
                            window.electronAPI.setWebviewColorScheme(wId, targetColorScheme);
                        }
                    }
                } catch (_) {}
            }
        };

        if (isDomReadyRef.current) {
            applySmartDark();
        }
        
        const onNav = (e) => {
            if (e && e.isMainFrame === false) return;
            applySmartDark(e && typeof e.url === 'string' ? e.url : '');
        };
        wv.addEventListener('dom-ready', onNav);
        wv.addEventListener('did-finish-load', onNav);
        wv.addEventListener('did-navigate', onNav);
        wv.addEventListener('did-navigate-in-page', onNav);

        return () => {
            wv.removeEventListener('dom-ready', onNav);
            wv.removeEventListener('did-finish-load', onNav);
            wv.removeEventListener('did-navigate', onNav);
            wv.removeEventListener('did-navigate-in-page', onNav);
        };
    }, [isForceDark, tab.url, darkExclusions, darkExcludeMedia, theme, isBrightTab]);

    // Sync Accessibility Settings to webview (OS reduced motion is already exposed natively by Chromium;
    // never force-strip CSS transitions on websites unless the user explicitly enables a11yReducedMotion)
    const a11ySettings = useUIStore(useShallow((state) => ({
        a11yHighContrast: state.settings?.a11yHighContrast,
        a11yDyslexiaFont: state.settings?.a11yDyslexiaFont,
        a11yMinFontSize: state.settings?.a11yMinFontSize,
        a11yReducedMotion: Boolean(state.settings?.a11yReducedMotion),
        a11ySuppressAutoplay: state.settings?.a11ySuppressAutoplay,
        a11yCaretBrowsing: state.settings?.a11yCaretBrowsing,
        a11yFocusRings: state.settings?.a11yFocusRings,
        a11yVideoCaptions: state.settings?.a11yVideoCaptions,
        a11yMonoAudio: state.settings?.a11yMonoAudio
    })));
    useEffect(() => {
        const wv = wvRef.current;
        if (!wv || !isDomReadyRef.current) return;
        try {
            wv.send('apply-a11y-settings', {
                a11yHighContrast: a11ySettings?.a11yHighContrast,
                a11yDyslexiaFont: a11ySettings?.a11yDyslexiaFont,
                a11yMinFontSize: a11ySettings?.a11yMinFontSize,
                a11yReducedMotion: Boolean(a11ySettings?.a11yReducedMotion),
                a11ySuppressAutoplay: a11ySettings?.a11ySuppressAutoplay,
                a11yCaretBrowsing: a11ySettings?.a11yCaretBrowsing,
                a11yFocusRings: a11ySettings?.a11yFocusRings,
                a11yVideoCaptions: a11ySettings?.a11yVideoCaptions,
                a11yMonoAudio: a11ySettings?.a11yMonoAudio
            });
        } catch (_) {}
    }, [
        a11ySettings?.a11yHighContrast,
        a11ySettings?.a11yDyslexiaFont,
        a11ySettings?.a11yMinFontSize,
        a11ySettings?.a11yReducedMotion,
        a11ySettings?.a11ySuppressAutoplay,
        a11ySettings?.a11yCaretBrowsing,
        a11ySettings?.a11yFocusRings,
        a11ySettings?.a11yVideoCaptions,
        a11ySettings?.a11yMonoAudio
    ]);

    // Handle Read Aloud text extraction request for active tab
    useEffect(() => {
        const handleRequestTts = () => {
            if (isActive && isSpaceActive && wvRef.current) {
                try {
                    wvRef.current.send('extract-read-aloud-text');
                } catch (_) {}
            }
        };
        window.addEventListener('qbrowse-request-tts-extraction', handleRequestTts);
        return () => window.removeEventListener('qbrowse-request-tts-extraction', handleRequestTts);
    }, [isActive, isSpaceActive]);

    const isFlagsPage = tab.url && (tab.url.startsWith('qbrowse://flags') || tab.url.startsWith('chrome://flags') || tab.url.startsWith('about:flags'));
    const isGhostGamePage = Boolean(tab.url && /^qbrowse:\/\/ghost(?:[/?#].*)?$/i.test(tab.url.trim()));
    const helpLegalTab = resolveHelpLegalTabFromUrl(tab.url);
    const isLocalResource = isLocalViewerUrl(tab.url);

    const handleSaveNote = () => {
        if (!activeNoteCard) return;
        const { id, note, color } = activeNoteCard;
        const colorKey = color || 'accent';
        const noteText = (note || '').trim();
        useAnnotationStore.getState().updateAnnotation(id, { note: noteText, color: colorKey });
        if (wvRef.current) {
            wvRef.current.send('qbrowse-annotation-update', { id, note: noteText, color: colorKey });
        }
        setActiveNoteCard(null);
    };

    const handleDeleteNote = () => {
        if (!activeNoteCard) return;
        const { id } = activeNoteCard;
        if (pendingScrollAnnotationRef.current?.id === id || pendingScrollAnnotationRef.current === id) {
            pendingScrollAnnotationRef.current = null;
        }
        useAnnotationStore.getState().removeAnnotation(id);
        if (wvRef.current) {
            wvRef.current.send('qbrowse-annotation-delete', id);
        }
        setActiveNoteCard(null);
    };

    const handleNoteColorChange = (newColor) => {
        if (!activeNoteCard) return;
        const { id, note } = activeNoteCard;
        setActiveNoteCard(prev => ({ ...prev, color: newColor }));
        useAnnotationStore.getState().updateAnnotation(id, { color: newColor });
        if (wvRef.current) {
            wvRef.current.send('qbrowse-annotation-update', { id, color: newColor, note: note || '' });
        }
    };

    const handleCloseNoteCard = () => {
        const card = activeNoteCardRef.current || activeNoteCard;
        if (card) {
            const { id, note, color } = card;
            const noteText = (note || '').trim();
            const existing = useAnnotationStore.getState().annotations.find(a => a.id === id);
            if (existing && (existing.note !== noteText || existing.color !== color)) {
                useAnnotationStore.getState().updateAnnotation(id, { note: noteText, color: color || 'accent' });
                if (wvRef.current) {
                    wvRef.current.send('qbrowse-annotation-update', { id, note: noteText, color: color || 'accent' });
                }
            }
        }
        setActiveNoteCard(null);
        if (wvRef.current) {
            wvRef.current.send('qbrowse-close-note-card');
        }
    };

    const handlePillHighlight = (colorKey) => {
        if (isPillActionPendingRef.current) return;
        isPillActionPendingRef.current = true;
        setTimeout(() => {
            isPillActionPendingRef.current = false;
        }, 350);

        if (wvRef.current) {
            try {
                wvRef.current.send('qbrowse-pill-create-highlight', { color: colorKey });
            } catch (_) {}
        }
        setSelectionPill(null);
    };

    const handlePillAddNote = () => {
        if (isPillActionPendingRef.current) return;
        isPillActionPendingRef.current = true;
        setTimeout(() => {
            isPillActionPendingRef.current = false;
        }, 350);

        if (wvRef.current) {
            try {
                wvRef.current.send('qbrowse-pill-add-note');
            } catch (_) {}
        }
        setSelectionPill(null);
    };

    const handlePillCopy = (e) => {
        e.stopPropagation();
        if (selectionPill?.text) {
            try {
                navigator.clipboard.writeText(selectionPill.text);
                setPillCopied(true);
                setTimeout(() => {
                    setPillCopied(false);
                    setSelectionPill(null);
                }, 600);
            } catch (_) {
                setSelectionPill(null);
            }
        }
    };

    // Dismiss selection pill if selectionToolsMode is changed away from 'popup'
    useEffect(() => {
        if (selectionToolsMode !== 'popup' && selectionPill) {
            setSelectionPill(null);
        }
    }, [selectionToolsMode, selectionPill]);

    // Dismiss selection pill when clicking outside on the host window
    useEffect(() => {
        if (!selectionPill) return;
        const handleHostDismiss = (e) => {
            if (e.target && e.target.closest && e.target.closest('#qbrowse-highlight-pill')) return;
            setSelectionPill(null);
        };
        window.addEventListener('mousedown', handleHostDismiss, true);
        return () => window.removeEventListener('mousedown', handleHostDismiss, true);
    }, [selectionPill]);

    const [, setPortalTick] = useState(0);
    useEffect(() => {
        if (!activeNoteCard && !selectionPill) return;
        const handleResize = () => setPortalTick(t => t + 1);
        window.addEventListener('resize', handleResize);
        return () => window.removeEventListener('resize', handleResize);
    }, [activeNoteCard, selectionPill]);

    const wvRect = (activeNoteCard || selectionPill)
        ? (wvRef.current || wrapperRef.current)?.getBoundingClientRect()
        : null;
    const viewLeft = wvRect?.left ?? 0;
    const viewTop = wvRect?.top ?? 0;
    const viewW = wvRect?.width || wvRef.current?.clientWidth || 800;
    const viewH = wvRect?.height || wvRef.current?.clientHeight || 600;
    const winW = typeof window !== 'undefined' ? window.innerWidth : viewW;
    const winH = typeof window !== 'undefined' ? window.innerHeight : viewH;

    const cardMaxTop = Math.max(12, Math.min(winH - 245, viewTop + viewH - 245));
    const cardMaxLeft = Math.max(12, Math.min(winW - 332, viewLeft + viewW - 332));
    const cardTop = activeNoteCard?.rect
        ? Math.max(12, Math.min(viewTop + activeNoteCard.rect.bottom + 8, cardMaxTop))
        : Math.max(12, viewTop + 12);
    const cardLeft = activeNoteCard?.rect
        ? Math.max(12, Math.min(viewLeft + activeNoteCard.rect.left, cardMaxLeft))
        : Math.max(12, viewLeft + 12);

    const pillMaxTop = Math.max(12, Math.min(winH - 52, viewTop + viewH - 52));
    const pillMaxLeft = Math.max(12, Math.min(winW - 256, viewLeft + viewW - 256));
    const pillTop = selectionPill?.rect
        ? (selectionPill.rect.top < 52
            ? Math.max(12, Math.min(viewTop + selectionPill.rect.bottom + 8, pillMaxTop))
            : Math.max(12, Math.min(viewTop + selectionPill.rect.top - 44, pillMaxTop)))
        : Math.max(12, viewTop + 12);
    const pillLeft = selectionPill?.rect
        ? Math.max(12, Math.min(viewLeft + selectionPill.rect.left + (selectionPill.rect.width / 2) - 115, pillMaxLeft))
        : Math.max(12, viewLeft + 12);

    const shouldShow = isVisible && !tab.isClosing;
    const isHtmlFs = isThisTabHtmlFullscreen && shouldShow;

    return (
        <div 
            ref={wrapperRef}
            onMouseDown={focusThisSplitPane}
            onWheel={focusThisSplitPane}
            className={`absolute ${isBright ? 'bg-white' : 'bg-[#0c0d14]'} ${
                tab.isClosing ? 'webview-closing-anim' : ''
            } ${isHtmlFs ? 'fixed inset-0 z-[999999]! w-screen! h-screen! bg-black' : ''}`} 
            style={isHtmlFs ? {
                position: 'fixed',
                top: 0,
                left: 0,
                right: 0,
                bottom: 0,
                width: '100vw',
                height: '100vh',
                zIndex: 999999,
                backgroundColor: '#000000',
                borderRadius: 0,
                border: 'none',
                margin: 0,
                padding: 0,
                opacity: 1,
                pointerEvents: 'auto',
                willChange: 'transform'
            } : { 
                top: paneRect ? paneRect.top : '0%',
                left: paneRect ? paneRect.left : '0%',
                width: paneRect ? paneRect.width : '100%',
                height: paneRect ? paneRect.height : '100%',
                paddingTop: paneRect ? paneRect.paddingTop : '0px',
                boxSizing: 'border-box',
                zIndex: shouldShow ? (slotIndex === 0 ? 12 : 10) : -1,
                opacity: (shouldShow && !isClosingSecondary) ? 1 : 0,
                pointerEvents: (shouldShow && !isClosingSecondary) ? 'auto' : 'none',
                transition: isReducedMotion
                    ? 'none'
                    : disableRectTransition
                        ? 'opacity 220ms ease-out'
                        : 'left 340ms cubic-bezier(0.22,1,0.36,1), top 340ms cubic-bezier(0.22,1,0.36,1), width 340ms cubic-bezier(0.22,1,0.36,1), height 340ms cubic-bezier(0.22,1,0.36,1), padding-top 220ms ease-out, opacity 220ms ease-out'
            }}
        >
            {shouldShow && !tab.isClosing && !isFlagsPage && !isGhostGamePage && !isLocalResource && (
                <DrmHandOffBanner
                    url={tab.url}
                    genericDrmError={genericDrmError}
                    isDismissed={isDrmDismissed}
                    onDismiss={() => setIsDrmDismissed(true)}
                />
            )}
            {space === 'tor' && torStatus !== 'connected' && shouldShow && tab.url && tab.url !== 'about:blank' && !isFlagsPage && !isGhostGamePage && !isLocalResource && (
                <div className="absolute inset-0 z-30 bg-[#0a0a0c] flex flex-col items-center justify-center text-white select-none">
                    <div className={`w-16 h-16 rounded-2xl bg-purple-500/10 border border-purple-500/30 flex items-center justify-center mb-4 shadow-[0_0_30px_rgba(168,85,247,0.2)] ${torStatus === 'starting' || torStatus === 'downloading' ? 'animate-pulse' : ''}`}>
                        <svg viewBox="0 0 24 24" width="32" height="32" fill="none" stroke="currentColor" strokeWidth="2" className="text-purple-400">
                            <path d="M12 2C8 2 4 6 4 11c0 5 4 11 8 11s8-6 8-11c0-5-4-9-8-9z"/>
                            <path d="M12 6c-2.5 0-5 2.5-5 5.5s2.5 6.5 5 6.5 5-3.5 5-6.5S14.5 6 12 6z"/>
                            <circle cx="12" cy="12" r="1.5"/>
                        </svg>
                    </div>
                    {torStatus === 'starting' || torStatus === 'downloading' ? (
                        <>
                            <h3 className="text-sm font-bold text-white tracking-wide">
                                {torStatus === 'downloading'
                                    ? t('chrome.torDownloadingBundle', null, 'Downloading Tor Expert Bundle...')
                                    : t('chrome.torEstablishingCircuit', null, 'Establishing Tor Circuit...')}
                            </h3>
                            <p className="text-[11px] text-white/50 mt-1 font-mono">
                                {torStatus === 'downloading'
                                    ? t('chrome.torFetchingBundle', null, 'Fetching official bundle...')
                                    : t('chrome.torBootstrapping', { progress: torBootstrapProgress || 0 }, `Bootstrapping onion relays (${torBootstrapProgress || 0}%)`)}
                            </p>
                            <div className="w-48 h-1.5 bg-white/10 rounded-full mt-4 overflow-hidden">
                                <div className="h-full bg-purple-500 transition-all duration-300 rounded-full shadow-[0_0_8px_#a855f7]" style={{ width: `${Math.max(10, torBootstrapProgress || 0)}%` }} />
                            </div>
                        </>
                    ) : (
                        <>
                            <h3 className="text-sm font-bold text-white tracking-wide">
                                {t('chrome.torOfflineTitle', null, 'Tor Onion Routing Offline')}
                            </h3>
                            <p className="text-[12px] text-white/50 mt-1 max-w-sm text-center">
                                {t('chrome.torOfflineDesc', null, 'Connect to Tor to safely resolve .onion services and route ephemeral traffic.')}
                            </p>
                            <button
                                onClick={() => useTorStore.getState().startTor()}
                                className="mt-4 px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold transition flex items-center gap-2 shadow-[0_0_20px_rgba(168,85,247,0.4)] active:scale-95"
                            >
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/></svg>
                                {t('chrome.torConnectBtn', null, 'Connect to Tor Network')}
                            </button>
                        </>
                    )}
                </div>
            )}
            {isFlagsPage && shouldShow && (
                <div className="w-full h-full absolute inset-0 z-20 bg-[#0a0a0c]">
                    <FlagsPage />
                </div>
            )}
            {isGhostGamePage && shouldShow && (
                <div className="w-full h-full absolute inset-0 z-20 overflow-hidden">
                    <GhostGamePage isBright={isBright} onNavigateHome={handleNavigateHome} />
                </div>
            )}
            {helpLegalTab && shouldShow && (
                <div className={`w-full h-full absolute inset-0 z-20 overflow-hidden ${isBright ? 'bg-zinc-50' : 'bg-[#0a0a0f]'}`}>
                    <HelpLegalContent
                        activeTab={helpLegalTab}
                        onTabChange={(nextTab) => useTabStore.getState().handleNavigateTab(tab.id, `qbrowse://${nextTab}`)}
                        mode="page"
                    />
                </div>
            )}
            {isLocalResource && shouldShow && (
                <div className="w-full h-full absolute inset-0 z-20 overflow-hidden">
                    <LocalFileViewer tab={tab} />
                </div>
            )}
            {activeError && shouldShow && !isFlagsPage && !isGhostGamePage && !isLocalResource && (
                <WebviewErrorOverlay
                    error={activeError}
                    tab={tab}
                    isBright={isBright}
                    onRetry={handleRetry}
                    onSearchWeb={handleSearchWeb}
                    onNavigateHome={handleNavigateHome}
                    onProceedInsecure={handleProceedInsecure}
                />
            )}
            <webview
                ref={wvRef}
                id={`webview-${tab.id}`}
                src={initialUrl}
                partition={space === 'ghost' ? 'ghost' : (space === 'tor' ? 'tor' : `persist:profile_${activeProfileId || 'default'}`)}
                className={`w-full h-full ${isBright ? 'bg-white' : 'bg-[#0c0d14]'}`}
                style={{ display: 'flex', visibility: shouldShow && !isFlagsPage && !isGhostGamePage && !helpLegalTab && !isLocalResource && !activeError ? 'visible' : 'hidden' }}
                allowpopups="true"
                plugins="true"
                webpreferences={space === 'tor' && torSecurityLevel === 'safest' ? "javascript=no,autoplayPolicy=no-user-gesture-required,plugins=no" : "autoplayPolicy=no-user-gesture-required,plugins=yes"}
            />
            {swipeHud && shouldShow && (
                <div
                    className={`pointer-events-none absolute top-1/2 -translate-y-1/2 z-40 w-10 h-10 rounded-full flex items-center justify-center border backdrop-blur-md transition-[border-color,box-shadow,color] duration-150 ${
                        swipeHud.direction === 'back' ? 'left-3' : 'right-3'
                    } ${getLiquidGlassSurfaceClasses(isBright)} ${
                        swipeHud.ready
                            ? 'border-[color:var(--accent)] shadow-[0_0_18px_var(--accent)] text-accent'
                            : (isBright ? 'border-black/15 text-zinc-800 shadow-lg' : 'border-white/20 text-white/85 shadow-xl')
                    }`}
                    style={{
                        ...getLiquidGlassInlineStyle(isBright),
                        opacity: 0.35 + 0.65 * swipeHud.progress,
                        transform: `translateX(${(swipeHud.direction === 'back' ? 1 : -1) * swipeHud.progress * 12}px) scale(${swipeHud.ready ? 1.06 : 0.94 + 0.06 * swipeHud.progress})`
                    }}
                >
                    {swipeHud.direction === 'back' ? <ArrowLeft size={18} strokeWidth={2.25} /> : <ArrowRight size={18} strokeWidth={2.25} />}
                </div>
            )}
            {activeNoteCard && shouldShow && typeof document !== 'undefined' && createPortal(
                <>
                    <div
                        className="fixed inset-0 z-[99990] bg-transparent cursor-default select-none"
                        onClick={(e) => {
                            e.stopPropagation();
                            handleCloseNoteCard();
                        }}
                        onMouseDown={(e) => {
                            e.stopPropagation();
                            handleCloseNoteCard();
                        }}
                    />
                    <div
                        id="qbrowse-sticky-note-card"
                        className={`fixed z-[99999] w-[320px] rounded-2xl p-3.5 flex flex-col gap-2.5 animate-pop-in select-none ${getLiquidGlassSurfaceClasses(isBright)}`}
                        style={{
                            ...getLiquidGlassInlineStyle(isBright),
                            top: `${cardTop}px`,
                            left: `${cardLeft}px`
                        }}
                        onClick={e => e.stopPropagation()}
                        onMouseDown={e => e.stopPropagation()}
                    >
                        {/* Header */}
                        <div className={`flex items-center justify-between border-b pb-2 ${isBright ? 'border-black/[0.08]' : 'border-white/[0.08]'}`}>
                            <div className="flex items-center gap-2">
                                <div className="flex items-center gap-1.5">
                                    <StickyNote size={13} className="text-accent" />
                                    <span className={`text-[11px] font-bold uppercase tracking-wider font-mono ${isBright ? 'text-zinc-700' : 'text-white/75'}`}>{t('chrome.stickyNote', null, 'Sticky Note')}</span>
                                </div>
                                <div className="flex items-center gap-1.5 ml-1">
                                    {Object.keys(HIGHLIGHT_COLORS).map(key => {
                                        const col = HIGHLIGHT_COLORS[key];
                                        const isSelected = (activeNoteCard.color || 'accent') === key;
                                        return (
                                            <button
                                                key={key}
                                                onClick={() => handleNoteColorChange(key)}
                                                className={`w-3.5 h-3.5 rounded-full transition-transform cursor-pointer border ${
                                                    isSelected
                                                        ? (isBright ? 'border-zinc-900 scale-125 shadow-[0_0_8px_rgba(0,0,0,0.22)]' : 'border-white scale-125 shadow-[0_0_8px_rgba(255,255,255,0.4)]')
                                                        : (isBright ? 'border-black/25 hover:scale-110 hover:border-black/50' : 'border-white/25 hover:scale-110 hover:border-white/60')
                                                }`}
                                                style={{ backgroundColor: col.border }}
                                                title={t(`chrome.highlightColor_${key}`, null, col.label)}
                                            />
                                        );
                                    })}
                                </div>
                            </div>
                            <button
                                onClick={handleCloseNoteCard}
                                className={`p-1 rounded-lg transition cursor-pointer text-xs flex items-center justify-center ${
                                    isBright ? 'text-zinc-800 hover:text-zinc-950 hover:bg-black/[0.06]' : 'text-white/85 hover:text-white hover:bg-white/10'
                                }`}
                                title={t('chrome.closeEsc', null, 'Close (Esc)')}
                            >
                                <X size={13} />
                            </button>
                        </div>

                        {/* Textarea */}
                        <textarea
                            autoFocus
                            value={activeNoteCard.note || ''}
                            onChange={e => setActiveNoteCard(prev => ({ ...prev, note: e.target.value }))}
                            onKeyDown={e => {
                                if (e.key === 'Escape') {
                                    e.stopPropagation();
                                    handleCloseNoteCard();
                                } else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                                    e.preventDefault();
                                    handleSaveNote();
                                }
                            }}
                            placeholder={t('chrome.stickyNotePlaceholder', null, 'Type your note, thought, or takeaway...')}
                            className={`w-full h-24 rounded-xl p-2.5 text-xs resize-none outline-none transition font-sans leading-relaxed custom-scrollbar border ${
                                isBright
                                    ? 'bg-black/[0.03] focus:bg-white/85 border-black/[0.10] focus:border-accent text-zinc-900 placeholder-zinc-500 focus:shadow-[0_0_15px_rgba(0,0,0,0.06)]'
                                    : 'bg-white/[0.04] focus:bg-white/[0.07] border-white/[0.08] focus:border-accent/60 text-white/90 placeholder-white/35 focus:shadow-[0_0_15px_rgba(212,163,115,0.15)]'
                            }`}
                        />

                        {/* Action Buttons */}
                        <div className="flex items-center justify-between pt-0.5">
                            <button
                                onClick={handleDeleteNote}
                                className={`border px-2.5 py-1.5 rounded-xl text-[11px] font-semibold transition cursor-pointer active:scale-95 flex items-center gap-1.5 ${
                                    isBright
                                        ? 'bg-red-500/10 hover:bg-red-500/20 text-red-600 border-red-500/25'
                                        : 'bg-red-500/10 hover:bg-red-500/20 text-red-400 border-red-500/25'
                                }`}
                            >
                                <Trash2 size={12} />
                                <span>{t('common.delete', null, 'Delete')}</span>
                            </button>
                            <button
                                onClick={handleSaveNote}
                                className="bg-accent hover:opacity-90 text-zinc-950 px-4 py-1.5 rounded-xl text-[11px] font-bold transition cursor-pointer shadow-sm active:scale-95"
                            >
                                {t('common.save', null, 'Save')}
                            </button>
                        </div>
                    </div>
                </>,
                document.body
            )}
            {/* Floating Selection Highlight Pill */}
            {selectionToolsMode === 'popup' && selectionPill && shouldShow && typeof document !== 'undefined' && createPortal(
                <div
                    id="qbrowse-highlight-pill"
                    className={`fixed z-[99998] flex items-center gap-1.5 px-3 py-1.5 rounded-full! animate-pop-in select-none font-sans ${getLiquidGlassSurfaceClasses(isBright)}`}
                    style={{
                        ...getLiquidGlassInlineStyle(isBright),
                        top: `${pillTop}px`,
                        left: `${pillLeft}px`
                    }}
                    onClick={e => e.stopPropagation()}
                    onMouseDown={e => {
                        e.stopPropagation();
                        e.preventDefault();
                    }}
                >
                    {/* 5 Color Dots */}
                    <div className="flex items-center gap-1.5">
                        {Object.keys(HIGHLIGHT_COLORS).map(key => {
                            const col = HIGHLIGHT_COLORS[key];
                            const colorLabel = t(`chrome.highlightColor_${key}`, null, col.label);
                            return (
                                <button
                                    key={key}
                                    onClick={() => handlePillHighlight(key)}
                                    title={t('chrome.highlightWithColor', { color: colorLabel }, `Highlight with ${colorLabel}`)}
                                    className={`w-3.5 h-3.5 rounded-full border hover:scale-125 transition-all cursor-pointer shadow-sm ${
                                        isBright ? 'border-black/25 hover:border-zinc-950' : 'border-white/30 hover:border-white'
                                    }`}
                                    style={{ backgroundColor: col.border }}
                                />
                            );
                        })}
                    </div>

                    {/* Divider */}
                    <div className={`w-[1px] h-3.5 mx-0.5 ${isBright ? 'bg-black/[0.08]' : 'bg-white/10'}`} />

                    {/* Sticky Note Button */}
                    <button
                        onClick={handlePillAddNote}
                        className={`flex items-center gap-1.5 px-2.5 py-1 border rounded-full text-xs font-medium transition cursor-pointer ${
                            isBright
                                ? 'bg-black/[0.03] border-black/[0.08] text-zinc-800 hover:text-zinc-950 hover:bg-black/[0.06]'
                                : 'bg-white/[0.06] border-white/10 text-white/85 hover:text-white hover:bg-white/10'
                        }`}
                        title={t('chrome.addNoteTooltip', null, 'Add Note')}
                    >
                        <StickyNote size={12} className="text-accent" />
                        <span>{t('chrome.noteLabel', null, 'Note')}</span>
                    </button>

                    {/* Copy Selection Button */}
                    <button
                        onClick={handlePillCopy}
                        className={`flex items-center justify-center p-1 px-1.5 border rounded-full text-xs font-medium transition cursor-pointer ${
                            isBright
                                ? 'bg-black/[0.03] border-black/[0.08] text-zinc-800 hover:text-zinc-950 hover:bg-black/[0.06]'
                                : 'bg-white/[0.06] border-white/10 text-white/85 hover:text-white hover:bg-white/10'
                        }`}
                        title={t('chrome.copySelectionTooltip', null, 'Copy selection')}
                    >
                        {pillCopied ? <Check size={12} className={isBright ? 'text-emerald-600' : 'text-emerald-400'} /> : <Copy size={12} />}
                    </button>
                </div>,
                document.body
            )}
        </div>
    );
});
WebViewItem.displayName = 'WebViewItem';

const EMPTY_SPACE_TABS = [];

export default function WebViewContainer({ space }) {
  const activeSpace = useTabStore(state => state.activeSpace);
  const spaceTabs = useTabStore(state => {
    if (space === 'personal') return state.privateTabs;
    if (space === 'work') return state.workTabs;
    if (space === 'ghost') return state.ghostTabs;
    if (space === 'tor') return state.torTabs || EMPTY_SPACE_TABS;
    return (state.customSpaceTabs && state.customSpaceTabs[space]) || EMPTY_SPACE_TABS;
  });
  const setPrivateTabs = useTabStore(state => state.setPrivateTabs);
  const setWorkTabs = useTabStore(state => state.setWorkTabs);
  const setGhostTabs = useTabStore(state => state.setGhostTabs);
  const setTorTabs = useTabStore(state => state.setTorTabs);
  const setTabsForSpace = useTabStore(state => state.setTabsForSpace);

  const isSplitView = useUIStore(state => state.isSplitView);
  const splitRightTabId = useUIStore(state => state.splitRightTabId);
  const splitPaneTabIds = useUIStore(state => state.splitPaneTabIds);
  const splitOrientation = useUIStore(state => state.splitOrientation);
  const focusedPane = useUIStore(state => state.focusedPane);
  const isDraggingSplit = useUIStore(state => state.isDraggingSplit);
  const isSplitAxisAnimating = useUIStore(state => state.isSplitAxisAnimating);
  const isSplitClosing = useUIStore(state => state.isSplitClosing);
  const closingSplitSnapshot = useUIStore(state => state.closingSplitSnapshot);
  const zoomLevel = useUIStore(state => state.zoomLevel);
  const zoomByHost = useUIStore(state => state.zoomByHost);
  const isForceDark = useUIStore(state => state.isForceDark);
  const darkExclusions = useUIStore(state => state.darkExclusions);
  const activePopover = useUIStore(state => state.activePopover);
  const isPopoverClosing = useUIStore(state => state.isPopoverClosing);
  const activeModal = useUIStore(state => state.activeModal);
  const isModalClosing = useUIStore(state => state.isModalClosing);
  const isOmniboxOpen = useUIStore(state => state.isOmniboxOpen);
  const isOmniboxClosing = useUIStore(state => state.isOmniboxClosing);
  const activePinnedStack = useUIStore(state => state.activePinnedStack);
  const isPinnedStackClosing = useUIStore(state => state.isPinnedStackClosing);
  const theme = useUIStore(state => state.theme);
  const activeDialog = useUIStore(state => state.activeDialog);
  const sidebarPosition = useUIStore(state => state.settings?.sidebarPosition || 'left');
  const a11yReducedMotion = useUIStore(state => state.settings?.a11yReducedMotion);
  const isSystemReducedMotion = useUIStore(state => state.isSystemReducedMotion);
  const activeProfileId = useProfileStore(state => state.activeProfileId);
  const isSplitLeft = sidebarPosition === 'right';
  const isReducedMotion = Boolean(a11yReducedMotion || isSystemReducedMotion);

  const isSpaceActive = activeSpace === space;
  let setSpaceTabs = null;

  if (space === 'personal') {
    setSpaceTabs = setPrivateTabs;
  } else if (space === 'work') {
    setSpaceTabs = setWorkTabs;
  } else if (space === 'ghost') {
    setSpaceTabs = setGhostTabs;
  } else if (space === 'tor') {
    setSpaceTabs = setTorTabs;
  } else {
    setSpaceTabs = (updater) => setTabsForSpace ? setTabsForSpace(space, updater) : null;
  }

  const effectiveSplitActive = isSpaceActive && (isSplitView || isSplitClosing);
  const effectiveSplitOrientation = isSplitView ? splitOrientation : (closingSplitSnapshot?.orientation || splitOrientation);
  const effectivePaneTabIds = isSplitView ? splitPaneTabIds : (closingSplitSnapshot?.splitPaneTabIds || splitPaneTabIds);
  const effectiveRightTabId = isSplitView ? splitRightTabId : (closingSplitSnapshot?.splitRightTabId ?? splitRightTabId);

  const { slots, tabSlotMap } = resolveSplitSlotTabs({
    spaceTabs,
    isSplitView: effectiveSplitActive,
    splitOrientation: effectiveSplitOrientation,
    splitPaneTabIds: effectivePaneTabIds,
    splitRightTabId: effectiveRightTabId
  });
  const activeTab = slots[0];

  const containerRef = useRef(null);

  const isBright = theme === 'light' && space !== 'ghost' && space !== 'tor';
  const isOverlayOpenOrClosing = isSpaceActive && Boolean(
    activePopover || isPopoverClosing ||
    activeModal || isModalClosing ||
    isOmniboxOpen || isOmniboxClosing ||
    activePinnedStack || isPinnedStackClosing ||
    activeDialog
  );
  const isWebviewBlurred = Boolean(
    (activePopover && !isPopoverClosing) || 
    (activeModal && !isModalClosing) || 
    (isOmniboxOpen && !isOmniboxClosing) || 
    (activePinnedStack && !isPinnedStackClosing) || 
    activeDialog
  );

  return (
    <div 
      ref={containerRef} 
      className="absolute inset-0 w-full h-full"
    >
      {spaceTabs.map(tab => {
          if (tab.url === undefined || tab.suspended) return null;
          
          // Optimization: Do not spawn heavy Chromium webview renderers for blank / new tab pages.
          // Blank tabs use the lightweight React Zen Dashboard instead.
          const isBlankTab = !tab.url || tab.url === 'about:blank' || tab.url.startsWith('qbrowse://newtab') || tab.url.startsWith('qbrowse://home') || tab.url.startsWith('qbrowse://blank') || (tab.url.startsWith('qbrowse://') && !tab.url.startsWith('qbrowse://flags') && !tab.url.toLowerCase().startsWith('qbrowse://ghost') && !tab.url.startsWith('qbrowse://ai') && !resolveHelpLegalTabFromUrl(tab.url));
          if (isBlankTab) return null;

          const slotIndex = tabSlotMap.get(tab.id);
          const isVisible = isSpaceActive && slotIndex !== undefined;
          const isActive = slotIndex === 0;
          const focusedSlotIdx = isSplitView ? getFocusedSlotIndex(focusedPane) : 0;
          const isFocusedPane = isSpaceActive && (isSplitView ? slotIndex === focusedSlotIdx : isActive);
          const paneRect = slotIndex !== undefined
            ? getSlotRectCss({
                isSplitView: effectiveSplitActive,
                splitOrientation: effectiveSplitOrientation,
                isSplitLeft,
                slotIndex
              })
            : null;
          const isClosingSecondary = !isSplitView && isSplitClosing && slotIndex > 0;

          return (
              <WebViewItem 
                  key={`${activeProfileId || 'default'}-${tab.id}`} 
                  tab={tab} 
                  space={space}
                  activeProfileId={activeProfileId}
                  isVisible={isVisible}
                  isActive={isActive}
                  isFocusedPane={isFocusedPane}
                  isSpaceActive={isSpaceActive}
                  setSpaceTabs={setSpaceTabs}
                  zoomLevel={isVisible ? resolveZoomForUrl(tab.url, zoomByHost, zoomLevel) : 100}
                  isForceDark={isForceDark}
                  darkExclusions={darkExclusions}
                  theme={theme}
                  paneRect={paneRect}
                  slotIndex={slotIndex}
                  disableRectTransition={isDraggingSplit || isSplitAxisAnimating}
                  isReducedMotion={isReducedMotion}
                  isClosingSecondary={isClosingSecondary}
              />
          );
      })}

      {/* Depth Focus Scrim Overlay mounted only while an overlay is open or closing */}
      {isSpaceActive && isOverlayOpenOrClosing && (
        <div
          className={`absolute inset-0 z-20 pointer-events-none transition-opacity duration-200 ease-out will-change-[opacity] ${
            isBright ? 'bg-black/[0.04]' : 'bg-black/[0.12]'
          } backdrop-blur-[1.5px] ${
            isWebviewBlurred ? 'opacity-100' : 'opacity-0'
          }`}
        />
      )}
    </div>
  );
}
