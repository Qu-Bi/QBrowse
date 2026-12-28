import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { PanelLeft, PanelRight, Lock, Unlock, Search, X, RefreshCw, SplitSquareHorizontal, Moon, Sun, ShieldCheck, Download, Music, ChevronLeft, ChevronRight, BookOpen, SlidersHorizontal, Minimize2, Puzzle, Clock, Settings, Home } from 'lucide-react';
import useUIStore from '../../store/useUIStore';
import useTabStore from '../../store/useTabStore';
import useSyncStore from '../../store/useSyncStore';
import useTorStore from '../../store/useTorStore';
import useProfileStore from '../../store/useProfileStore';
import useExtensionStore from '../../store/useExtensionStore';
import { renderProfileAvatar } from '../common/profileAvatarRenderer';
import WindowControls from '../common/WindowControls';
import TopTabsBar from './TopTabsBar';
import { onGlobalNavigateBack, onGlobalNavigateForward } from '../../services/electronIPC';
import { consumeHardwareNavEvent } from '../../utils/navDedup';
import { formatCompactNumber } from '../../utils/formatters';
import TopBarMiniOmnibox from '../features/TopBarMiniOmnibox';
import { useTranslation, t as tStatic } from '../../i18n/index';
import { getFocusedSlotIndex, resolveSplitSlotTabs } from '../../utils/splitLayoutHelpers';

function formatDisplayUrl(rawUrl) {
    if (!rawUrl || rawUrl === 'about:blank') return '';
    if (rawUrl.startsWith('qbrowse://') || rawUrl.startsWith('chrome://') || rawUrl.startsWith('about:')) return rawUrl;
    if (rawUrl.startsWith('file://')) {
        try {
            const decoded = decodeURIComponent(rawUrl.replace(/^file:\/\/\/?/, ''));
            return decoded.length > 45 ? '...' + decoded.slice(-42) : decoded;
        } catch (_) {
            return rawUrl;
        }
    }
    
    try {
        let urlObj;
        if (rawUrl.includes('://')) {
            urlObj = new URL(rawUrl);
        } else {
            urlObj = new URL(`https://${rawUrl}`);
        }
        
        let hostname = urlObj.hostname.replace(/^www\./i, '');
        let pathname = urlObj.pathname;
        if (pathname === '/') pathname = '';
        
        let formatted = `${hostname}${pathname}`;
        
        if (urlObj.search && formatted.length < 30) {
            const searchParams = urlObj.searchParams;
            const q = searchParams.get('q') || searchParams.get('query');
            if (q) {
                formatted += `?q=${q}`;
            } else {
                formatted += urlObj.search;
            }
        }
        
        if (formatted.length > 40) {
            formatted = formatted.substring(0, 37) + '...';
        }
        
        return formatted;
    } catch {
        return rawUrl.length > 40 ? rawUrl.substring(0, 37) + '...' : rawUrl;
    }
}

export default function TopBar() {
    const { t, intlLocale } = useTranslation();
    const isFullscreen = useUIStore(state => state.isFullscreen);
    const isFramelessMode = useUIStore(state => state.isFramelessMode);
    const toggleFramelessMode = useUIStore(state => state.toggleFramelessMode);
    const isChromeHidden = isFullscreen || isFramelessMode;
    const isTopBarPeeking = useUIStore(state => state.isTopBarPeeking);
    const setIsTopBarPeeking = useUIStore(state => state.setIsTopBarPeeking);
    const topBarContextMenu = useUIStore(state => state.topBarContextMenu);
    const isMouseOverTopBarRef = useRef(false);
    const topBarLeaveTimeoutRef = useRef(null);

    const theme = useUIStore(state => state.theme);
    const isTopBarOmniboxActive = useUIStore(state => state.isTopBarOmniboxActive);
    const isSidebarHidden = useUIStore(state => state.isSidebarHidden);
    const currentUrl = useUIStore(state => state.currentUrl);
    const isRefreshing = useUIStore(state => state.isRefreshing);
    const zoomLevel = useUIStore(state => state.zoomLevel);
    const activePopover = useUIStore(state => state.activePopover);
    const vaultProvider = useUIStore(state => state.settings?.vaultProvider || 'qvault');

    const isTopBarPopoverOpen = Boolean(activePopover && activePopover !== 'user' && activePopover !== 'userProfile');
    const isTopBarLockedOpen = isTopBarOmniboxActive || isTopBarPopoverOpen || Boolean(topBarContextMenu);

    const handleTopBarMouseEnter = () => {
        isMouseOverTopBarRef.current = true;
        if (topBarLeaveTimeoutRef.current) {
            clearTimeout(topBarLeaveTimeoutRef.current);
            topBarLeaveTimeoutRef.current = null;
        }
    };

    const handleTopBarMouseLeave = () => {
        isMouseOverTopBarRef.current = false;
        if (isChromeHidden && isTopBarPeeking && !isTopBarLockedOpen) {
            if (topBarLeaveTimeoutRef.current) {
                clearTimeout(topBarLeaveTimeoutRef.current);
            }
            topBarLeaveTimeoutRef.current = setTimeout(() => {
                const currentUi = useUIStore.getState();
                const isCurrentPopoverOpen = Boolean(currentUi.activePopover && currentUi.activePopover !== 'user' && currentUi.activePopover !== 'userProfile');
                const isStillLocked = currentUi.isTopBarOmniboxActive || isCurrentPopoverOpen || Boolean(currentUi.topBarContextMenu);
                if (!isMouseOverTopBarRef.current && !isStillLocked) {
                    setIsTopBarPeeking(false);
                }
            }, 200);
        }
    };

    // Auto-dismiss in fullscreen / frameless mode when TopBar is no longer locked open and mouse is not hovering
    useEffect(() => {
        if (isChromeHidden && !isTopBarLockedOpen && !isMouseOverTopBarRef.current) {
            const timer = setTimeout(() => {
                const currentUi = useUIStore.getState();
                const isCurrentPopoverOpen = Boolean(currentUi.activePopover && currentUi.activePopover !== 'user' && currentUi.activePopover !== 'userProfile');
                const isStillLocked = currentUi.isTopBarOmniboxActive || isCurrentPopoverOpen || Boolean(currentUi.topBarContextMenu);
                if (!isMouseOverTopBarRef.current && !isStillLocked) {
                    setIsTopBarPeeking(false);
                }
            }, 150);
            return () => clearTimeout(timer);
        }
    }, [isChromeHidden, isTopBarLockedOpen, setIsTopBarPeeking]);

    useEffect(() => {
        return () => {
            if (topBarLeaveTimeoutRef.current) {
                clearTimeout(topBarLeaveTimeoutRef.current);
            }
        };
    }, []);
    const isSplitView = useUIStore(state => state.isSplitView);
    const splitRightTabId = useUIStore(state => state.splitRightTabId);
    const splitPaneTabIds = useUIStore(state => state.splitPaneTabIds);
    const splitOrientation = useUIStore(state => state.splitOrientation);
    const swapSplitPanes = useUIStore(state => state.swapSplitPanes);
    const focusedPane = useUIStore(state => state.focusedPane);
    const setFocusedPane = useUIStore(state => state.setFocusedPane);
    const toggleSplitView = useUIStore(state => state.toggleSplitView);
    const isAdblockActive = useUIStore(state => state.isAdblockActive);
    const adblockStats = useUIStore(state => state.adblockStats);
    const isRightPanelOpen = useUIStore(state => state.isRightPanelOpen);
    
    const setIsSidebarHidden = useUIStore(state => state.setIsSidebarHidden);
    const showToast = useUIStore(state => state.showToast);
    const openOmnibox = useUIStore(state => state.openOmnibox);
    const setZoomLevel = useUIStore(state => state.setZoomLevel);
    const refresh = useUIStore(state => state.refresh);
    const setIsSplitView = useUIStore(state => state.setIsSplitView);
    const togglePopover = useUIStore(state => state.togglePopover);
    const openModal = useUIStore(state => state.openModal);
    const syncUser = useSyncStore(state => state.user);
    
    const setIsRightPanelOpen = useUIStore(state => state.setIsRightPanelOpen);
    const setRightPanelTab = useUIStore(state => state.setRightPanelTab);

    // Reader Mode
    const isReaderAvailable = useUIStore(state => state.isReaderAvailable);
    const isReaderOpen = useUIStore(state => state.isReaderOpen);
    const isReaderLoading = useUIStore(state => state.isReaderLoading);
    const toggleReaderMode = useUIStore(state => state.toggleReaderMode);

    // Performance System
    const activePerformanceTier = useUIStore(state => state.activePerformanceTier) || 'balanced';

    const activeSpace = useTabStore(state => state.activeSpace);
    const privateTabs = useTabStore(state => state.privateTabs);
    const workTabs = useTabStore(state => state.workTabs);
    const ghostTabs = useTabStore(state => state.ghostTabs);
    const torTabs = useTabStore(state => state.torTabs) || [];
    const customSpaceTabs = useTabStore(state => state.customSpaceTabs) || {};
    const getTabsForSpace = useTabStore(state => state.getTabsForSpace);
    const torStatus = useTorStore(state => state.status);
    const torBootstrapProgress = useTorStore(state => state.bootstrapProgress);
    const torVerifiedExitIp = useTorStore(state => state.verifiedExitIp);
    const torLastError = useTorStore(state => state.lastError);
    const extensions = useExtensionStore(state => state.extensions);
    const extActionStates = useExtensionStore(state => state.actionStates);
    const activePopupExtId = useExtensionStore(state => state.activePopupExtId);
    const openExtensionPopup = useExtensionStore(state => state.openExtensionPopup);
    const closeExtensionPopup = useExtensionStore(state => state.closeExtensionPopup);

    const isIncognito = activeSpace === 'ghost';
    const isTor = activeSpace === 'tor';
    const isBright = theme === 'light' && !isIncognito && !isTor;

    const spaceTabs = getTabsForSpace
        ? getTabsForSpace(activeSpace)
        : (activeSpace === 'personal' ? privateTabs : (activeSpace === 'work' ? workTabs : (activeSpace === 'ghost' ? ghostTabs : (activeSpace === 'tor' ? torTabs : (customSpaceTabs[activeSpace] || [])))));
    const { slots: splitSlots } = resolveSplitSlotTabs({
        spaceTabs,
        isSplitView,
        splitOrientation,
        splitPaneTabIds,
        splitRightTabId
    });
    const leftTab = splitSlots[0] || spaceTabs[0];
    const rightTab = splitSlots[1] || null;
    const focusedSlotIdx = isSplitView ? getFocusedSlotIndex(focusedPane) : 0;
    const focusedTab = (isSplitView && splitSlots[focusedSlotIdx]) ? splitSlots[focusedSlotIdx] : leftTab;
    const rawUrl = focusedTab && focusedTab.url !== 'about:blank' ? focusedTab.url : '';
    const showFullUrls = useUIStore(state => state.settings?.showFullUrls);
    const uiScale = useUIStore(state => state.settings?.uiScale);
    const topBarPosition = useUIStore(state => state.settings?.topBarPosition || 'top');
    const sidebarPosition = useUIStore(state => state.settings?.sidebarPosition || 'left');
    const sidebarStyle = useUIStore(state => state.settings?.sidebarStyle || 'classic');
    const tabLayout = useUIStore(state => state.settings?.tabLayout || 'sidebar');
    const toolHubPosition = useUIStore(state => state.settings?.toolHubPosition || 'right');
    const omniboxStyle = useUIStore(state => state.settings?.omniboxStyle || 'capsule');
    const frameCurvature = useUIStore(state => state.settings?.frameCurvature || 'default');
    const windowControlsStyle = useUIStore(state => state.settings?.windowControlsStyle || 'mac');
    const windowControlsOrder = useUIStore(state => state.settings?.windowControlsOrder || 'auto');
    const activeProfileId = useProfileStore(state => state.activeProfileId);
    const profiles = useProfileStore(state => state.profiles);
    const activeProfile = profiles.find(p => p.id === activeProfileId) || profiles[0];
    const isSidebarRight = sidebarPosition === 'right';
    const isHiddenSidebarMode = tabLayout !== 'top' && sidebarStyle === 'hidden';
    const isOverlaySidebarMode = tabLayout !== 'top' && (sidebarStyle === 'floating' || sidebarStyle === 'hidden');
    const isSidebarPeeking = useUIStore(state => state.isSidebarPeeking);
    const setIsSidebarPeeking = useUIStore(state => state.setIsSidebarPeeking);
    const hiddenTopBarIcons = useUIStore(state => state.settings?.hiddenTopBarIcons) || [];
    const displayUrl = showFullUrls ? rawUrl : formatDisplayUrl(rawUrl);

    const canGoBack = focusedTab ? !!focusedTab.canGoBack : false;
    const canGoForward = focusedTab ? !!focusedTab.canGoForward : false;

    const activeTabId = focusedTab?.id;

    const handleBack = (e) => {
        if (e && e.stopPropagation) e.stopPropagation();
        if (activeTabId) {
            const wv = document.getElementById(`webview-${activeTabId}`);
            if (wv && wv.canGoBack && wv.canGoBack()) {
                wv.goBack();
            }
        }
    };

    const handleForward = (e) => {
        if (e && e.stopPropagation) e.stopPropagation();
        if (activeTabId) {
            const wv = document.getElementById(`webview-${activeTabId}`);
            if (wv && wv.canGoForward && wv.canGoForward()) {
                wv.goForward();
            }
        }
    };

    const handleHistoryNewTab = async (offset) => {
        if (!activeTabId) return;
        const wv = document.getElementById(`webview-${activeTabId}`);
        if (!wv) return;
        try {
            let wcId = null;
            if (typeof wv.getWebContentsId === 'function') {
                wcId = wv.getWebContentsId();
            }
            if (wcId && window.electronAPI?.getHistoryUrl) {
                const targetUrl = await window.electronAPI.getHistoryUrl(wcId, offset);
                if (targetUrl && targetUrl !== 'about:blank') {
                    useTabStore.getState().handleNewTab(targetUrl, false);
                    showToast(offset < 0 ? tStatic('chrome.toastPrevPageBg', null, 'Opened previous page in background tab') : tStatic('chrome.toastNextPageBg', null, 'Opened next page in background tab'));
                    return;
                }
            }
        } catch (err) {
            console.error('[TopBar] Failed to get history URL for background tab:', err);
        }
    };

    const handleSwapPanes = (e) => {
        if (e) e.stopPropagation();
        if (!isSplitView || !leftTab) return;
        swapSplitPanes();
    };

    const handleBackRef = useRef(handleBack);
    const handleForwardRef = useRef(handleForward);
    handleBackRef.current = handleBack;
    handleForwardRef.current = handleForward;

    // Global Mouse 4 / Mouse 5 & Keyboard Navigation Listeners
    useEffect(() => {
        const handleMouseUp = (e) => {
            if (e.button === 3) {
                e.preventDefault();
                if (consumeHardwareNavEvent('back')) {
                    handleBackRef.current();
                }
            } else if (e.button === 4) {
                e.preventDefault();
                if (consumeHardwareNavEvent('forward')) {
                    handleForwardRef.current();
                }
            }
        };

        const handleKeyDown = (e) => {
            if (e.altKey && e.key === 'ArrowLeft') {
                e.preventDefault();
                handleBackRef.current();
            } else if (e.altKey && e.key === 'ArrowRight') {
                e.preventDefault();
                handleForwardRef.current();
            }
        };

        window.addEventListener('mouseup', handleMouseUp);
        window.addEventListener('keydown', handleKeyDown);

        const unsubBack = onGlobalNavigateBack(() => {
            if (consumeHardwareNavEvent('back')) {
                handleBackRef.current();
            }
        });
        const unsubForward = onGlobalNavigateForward(() => {
            if (consumeHardwareNavEvent('forward')) {
                handleForwardRef.current();
            }
        });

        return () => {
            window.removeEventListener('mouseup', handleMouseUp);
            window.removeEventListener('keydown', handleKeyDown);
            if (typeof unsubBack === 'function') unsubBack();
            if (typeof unsubForward === 'function') unsubForward();
        };
    }, []);

    const isPeeking = isChromeHidden && (isTopBarPeeking || isTopBarLockedOpen);

    if (tabLayout === 'top') {
        return (
            <TopTabsBar
                isChromeHidden={isChromeHidden}
                isPeeking={isPeeking}
                handleTopBarMouseEnter={handleTopBarMouseEnter}
                handleTopBarMouseLeave={handleTopBarMouseLeave}
                canGoBack={canGoBack}
                canGoForward={canGoForward}
                handleBack={handleBack}
                handleForward={handleForward}
                handleHistoryNewTab={handleHistoryNewTab}
                focusedTab={focusedTab}
                spaceTabs={spaceTabs}
            />
        );
    }

    const topBarElement = (
                <div
                    id="qbrowse-topbar"
                    onMouseEnter={isChromeHidden ? handleTopBarMouseEnter : undefined}
                    onMouseLeave={isChromeHidden ? handleTopBarMouseLeave : undefined}
                    onContextMenu={e => { e.preventDefault(); e.stopPropagation(); }}
                    onDoubleClick={(e) => {
                        if (!e.target.closest('button, input, select, textarea, [data-no-drag]')) {
                            window.electronAPI?.maximize();
                        }
                    }}
                    className={`drag-region flex mx-0 ${
                        isChromeHidden
                            ? `fixed ${topBarPosition === 'bottom' ? 'bottom-3' : 'top-3'} left-4 right-4 z-[99990] ${uiScale === 'compact' ? 'my-0 h-[44px]' : 'my-0 h-[50px]'}`
                            : topBarPosition === 'bottom'
                            ? (uiScale === 'compact' ? 'mt-1.5 mb-0 h-[44px]' : 'mt-3 mb-0 h-[50px]')
                            : (uiScale === 'compact' ? 'mb-1.5 mt-0 h-[44px]' : 'mb-3 mt-0 h-[50px]')
                    } z-50 items-center justify-between px-3 ${
                        frameCurvature === 'square'
                            ? 'rounded-none rounded-none!'
                            : frameCurvature === 'cohesive'
                            ? 'rounded-2xl'
                            : 'rounded-full'
                    } transition-[background-color,border-color,box-shadow] duration-300 ${
                    isChromeHidden
                        ? (isBright
                            ? 'sidebar-floating-glass-bright shadow-[0_20px_50px_rgba(0,0,0,0.22)]! text-zinc-900'
                            : 'sidebar-floating-glass-dark shadow-[0_24px_65px_rgba(0,0,0,0.75)]! text-white')
                        : (isBright ? 'liquid-glass-bright text-zinc-900' : 'liquid-glass-dark text-white')
                }`}
                    style={isChromeHidden ? {
                        transform: isPeeking
                            ? 'translate3d(0, 0, 0)'
                            : (topBarPosition === 'bottom' ? 'translate3d(0, calc(100% + 24px), 0)' : 'translate3d(0, calc(-100% - 24px), 0)'),
                        transition: 'transform 300ms cubic-bezier(0.16, 1, 0.3, 1)',
                        pointerEvents: isPeeking ? 'auto' : 'none',
                        willChange: 'transform'
                    } : undefined}
                >

                    {/* LEFT BLOCK: Zen Mode, Navigation or Extensions based on sidebarPosition */}
                    {(() => {
                        const navBlock = (
                            <div style={{ WebkitAppRegion: 'no-drag' }} className={`flex-none lg:flex-1 lg:min-w-max flex items-center ${isSidebarRight ? 'justify-end' : 'justify-start'} gap-1.5 z-20`}>
                                {isHiddenSidebarMode && !isSidebarRight && (
                                    <WindowControls
                                        isBright={isBright}
                                        frameCurvature={frameCurvature}
                                        style={windowControlsStyle}
                                        order={windowControlsOrder}
                                        dockSide="left"
                                        compact
                                    />
                                )}
                                {!isSidebarRight && (
                                    <button
                                        onClick={(e) => { 
                                            e.stopPropagation(); 
                                            if (isOverlaySidebarMode) {
                                                const nextPeek = !isSidebarPeeking;
                                                setIsSidebarPeeking(nextPeek);
                                            } else {
                                                const nextState = !isSidebarHidden;
                                                setIsSidebarHidden(nextState);
                                                showToast(nextState ? t('chrome.toastZenActive', null, 'Zen Mode active') : t('chrome.toastSidebarVisible', null, 'Sidebar visible')); 
                                            }
                                        }}
                                        className={`h-9 w-9 shrink-0 flex items-center justify-center ${
                                            frameCurvature === 'square' ? 'rounded-none rounded-none!' : frameCurvature === 'cohesive' ? 'rounded-xl' : 'rounded-full'
                                        } transition-all duration-300 active:scale-95 group cursor-pointer ${
                                            isBright 
                                                ? ((isOverlaySidebarMode ? isSidebarPeeking : isSidebarHidden) ? 'bg-accent/25 border border-accent text-zinc-950 font-bold shadow-xs' : 'liquid-pill-bright') 
                                                : ((isOverlaySidebarMode ? isSidebarPeeking : isSidebarHidden) ? 'bg-accent/20 border border-accent/40 text-accent shadow-xs' : 'liquid-pill-dark')
                                        }`}
                                        title={t('chrome.zenModeTooltip', null, 'Zen Mode (CMD+B)')}
                                    >
                                        <PanelLeft size={15} strokeWidth={1.85} className={`transition-transform duration-500 ease-[cubic-bezier(0.25,1,0.4,1)] ${(isOverlaySidebarMode ? !isSidebarPeeking : isSidebarHidden) ? 'rotate-180 opacity-70 scale-95' : 'rotate-0 opacity-100 scale-100'}`} />
                                    </button>
                                )}

                                {isFramelessMode && (
                                    <button
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            toggleFramelessMode(false);
                                            showToast(t('stores.shortcuts.framelessOff', null, 'Frameless Mode: Off'));
                                        }}
                                        className={`h-8 px-2.5 shrink-0 flex items-center gap-1.5 ${
                                            frameCurvature === 'square' ? 'rounded-none rounded-none!' : frameCurvature === 'cohesive' ? 'rounded-xl' : 'rounded-full'
                                        } text-[11px] font-semibold transition-all duration-200 active:scale-95 cursor-pointer border ${
                                            isBright
                                                ? 'bg-accent/20 border-accent/40 text-zinc-900 hover:bg-accent/30'
                                                : 'bg-accent/20 border-accent/40 text-accent hover:bg-accent/30'
                                        }`}
                                        title={t('chrome.exitFramelessTooltip', null, 'Exit Frameless Mode (Ctrl+Alt+F)')}
                                    >
                                        <Minimize2 size={12} strokeWidth={2.2} />
                                        <span className="hidden sm:inline">{t('chrome.exitFrameless', null, 'Exit Frameless')}</span>
                                    </button>
                                )}

                                {/* Compact Segmented Navigation Pill */}
                                <div className={`flex items-center p-0.5 px-1 h-9 ${
                                    frameCurvature === 'square' ? 'rounded-none rounded-none!' : frameCurvature === 'cohesive' ? 'rounded-xl' : 'rounded-full'
                                } transition-all shrink-0 ${
                                    isBright ? 'liquid-pill-bright' : 'liquid-pill-dark'
                                }`}>
                                    <button 
                                        onClick={(e) => {
                                            if (e.ctrlKey || e.metaKey) {
                                                e.preventDefault();
                                                e.stopPropagation();
                                                handleHistoryNewTab(-1);
                                            } else {
                                                handleBack(e);
                                            }
                                        }} 
                                        onMouseDown={(e) => {
                                            if (e.button === 1) e.preventDefault();
                                        }}
                                        onAuxClick={(e) => {
                                            if (e.button === 1 && canGoBack) {
                                                e.preventDefault();
                                                e.stopPropagation();
                                                handleHistoryNewTab(-1);
                                            }
                                        }}
                                        disabled={!canGoBack}
                                        className={`w-7 h-7 flex items-center justify-center ${
                                            frameCurvature === 'square' ? 'rounded-none rounded-none!' : 'rounded-full'
                                        } transition-all ${
                                            canGoBack 
                                                ? (isBright ? 'text-zinc-700 hover:text-zinc-950 hover:bg-black/[0.06] active:scale-90 cursor-pointer' : 'text-white/80 hover:text-white hover:bg-white/15 active:scale-90 cursor-pointer')
                                                : (isBright ? 'text-zinc-400/50 cursor-default pointer-events-none' : 'text-white/20 cursor-default pointer-events-none')
                                        }`}
                                        title={t('chrome.backTooltip', { bfcache: activePerformanceTier === 'ultra' ? t('chrome.bfcacheSuffix', null, ' • Instant RAM Cache (bfcache)') : '' }, `Back (Alt+Left) • Middle-click background${activePerformanceTier === 'ultra' ? ' • Instant RAM Cache (bfcache)' : ''}`)}
                                    >
                                        <ChevronLeft size={15} strokeWidth={1.9} />
                                    </button>

                                    <div className={`w-px h-3.5 mx-0.5 ${isBright ? 'bg-black/10' : 'bg-white/10'}`} />

                                    <button 
                                        onClick={(e) => {
                                            if (e.ctrlKey || e.metaKey) {
                                                e.preventDefault();
                                                e.stopPropagation();
                                                handleHistoryNewTab(1);
                                            } else {
                                                handleForward(e);
                                            }
                                        }} 
                                        onMouseDown={(e) => {
                                            if (e.button === 1) e.preventDefault();
                                        }}
                                        onAuxClick={(e) => {
                                            if (e.button === 1 && canGoForward) {
                                                e.preventDefault();
                                                e.stopPropagation();
                                                handleHistoryNewTab(1);
                                            }
                                        }}
                                        disabled={!canGoForward}
                                        className={`w-7 h-7 flex items-center justify-center ${
                                            frameCurvature === 'square' ? 'rounded-none rounded-none!' : 'rounded-full'
                                        } transition-all ${
                                            canGoForward 
                                                ? (isBright ? 'text-zinc-700 hover:text-zinc-950 hover:bg-black/[0.06] active:scale-90 cursor-pointer' : 'text-white/80 hover:text-white hover:bg-white/15 active:scale-90 cursor-pointer')
                                                : (isBright ? 'text-zinc-400/50 cursor-default pointer-events-none' : 'text-white/20 cursor-default pointer-events-none')
                                        }`}
                                        title={t('chrome.forwardTooltip', { bfcache: activePerformanceTier === 'ultra' ? t('chrome.bfcacheSuffix', null, ' • Instant RAM Cache (bfcache)') : '' }, `Forward (Alt+Right) • Middle-click background${activePerformanceTier === 'ultra' ? ' • Instant RAM Cache (bfcache)' : ''}`)}
                                    >
                                        <ChevronRight size={15} strokeWidth={1.9} />
                                    </button>
                                </div>

                                {isSidebarRight && (
                                    <button
                                        onClick={(e) => { 
                                            e.stopPropagation(); 
                                            if (isOverlaySidebarMode) {
                                                setIsSidebarPeeking(!isSidebarPeeking);
                                            } else {
                                                const nextState = !isSidebarHidden;
                                                setIsSidebarHidden(nextState);
                                                showToast(nextState ? t('chrome.toastZenActive', null, 'Zen Mode active') : t('chrome.toastSidebarVisible', null, 'Sidebar visible')); 
                                            }
                                        }}
                                        className={`h-9 w-9 shrink-0 flex items-center justify-center ${
                                            frameCurvature === 'square' ? 'rounded-none rounded-none!' : frameCurvature === 'cohesive' ? 'rounded-xl' : 'rounded-full'
                                        } transition-all duration-300 active:scale-95 group cursor-pointer ${
                                            isBright 
                                                ? ((isOverlaySidebarMode ? isSidebarPeeking : isSidebarHidden) ? 'bg-accent/25 border border-accent text-zinc-950 font-bold shadow-xs' : 'liquid-pill-bright') 
                                                : ((isOverlaySidebarMode ? isSidebarPeeking : isSidebarHidden) ? 'bg-accent/20 border border-accent/40 text-accent shadow-xs' : 'liquid-pill-dark')
                                        }`}
                                        title={t('chrome.zenModeTooltip', null, 'Zen Mode (CMD+B)')}
                                    >
                                        <PanelRight size={15} strokeWidth={1.85} className={`transition-transform duration-500 ease-[cubic-bezier(0.25,1,0.4,1)] ${(isOverlaySidebarMode ? !isSidebarPeeking : isSidebarHidden) ? 'rotate-180 opacity-70 scale-95' : 'rotate-0 opacity-100 scale-100'}`} />
                                    </button>
                                )}
                                {isHiddenSidebarMode && (
                                    <div className="flex items-center gap-1 ml-1">
                                        <button
                                            type="button"
                                            onClick={() => togglePopover('user')}
                                            className={`w-7 h-7 rounded-full flex items-center justify-center border transition active:scale-90 cursor-pointer ${isBright ? 'bg-white/75 border-black/15 text-zinc-800' : 'bg-white/10 border-white/20 text-white/85'}`}
                                            style={{ borderColor: activeProfile?.color || '#d4bc94' }}
                                            title={activeProfile?.name || 'Profile'}
                                        >
                                            {activeProfile?.avatarUrl ? (
                                                <img src={activeProfile.avatarUrl} alt="" className={`w-full h-full rounded-full ${activeProfile?.avatarFit === 'contain' ? 'object-contain' : 'object-cover'}`} onError={(e) => { e.target.style.display = 'none'; }} />
                                            ) : (
                                                renderProfileAvatar(activeProfile?.avatar, 12, isBright ? 'text-zinc-900' : 'text-white', activeProfile?.name)
                                            )}
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => openModal('settings')}
                                            className={`p-1.5 rounded-full transition cursor-pointer ${isBright ? 'text-zinc-600 hover:bg-black/[0.06]' : 'text-white/70 hover:bg-white/10'}`}
                                            title={t('nav.settings', null, 'Settings')}
                                        >
                                            <Settings size={14} />
                                        </button>
                                    </div>
                                )}
                                {isHiddenSidebarMode && isSidebarRight && (
                                    <WindowControls
                                        isBright={isBright}
                                        frameCurvature={frameCurvature}
                                        style={windowControlsStyle}
                                        order={windowControlsOrder}
                                        dockSide="right"
                                        compact
                                    />
                                )}
                            </div>
                        );

                        const extensionsBlock = (() => {
                            const isVisible = (id) => !hiddenTopBarIcons.includes(id);

                            const pinnedExtensions = (extensions || []).filter((e) => e.enabled !== false && e.pinned);
                            const hasExtensions = isVisible('extensions');
                            const hasSplitView = isVisible('splitview');
                            const hasTheme = isVisible('theme');
                            const hasShield = isVisible('shield');
                            const hasMedia = isVisible('media');
                            const hasDownloads = isVisible('downloads');
                            const hasTor = isVisible('tor');
                            const hasVault = isVisible('vault');

                            const hasTools = hasTheme || hasShield || hasMedia || hasDownloads;
                            const hasSecurity = hasTor || hasVault;
                            const visibleCount = [hasExtensions, hasSplitView, hasTheme, hasShield, hasMedia, hasDownloads, hasTor, hasVault].filter(Boolean).length;

                            const handleIconContextMenu = (e, iconId, iconLabel) => {
                                e.preventDefault();
                                e.stopPropagation();
                                const x = Math.min(e.clientX, window.innerWidth - 250);
                                const y = Math.min(e.clientY, window.innerHeight - 280);
                                useUIStore.getState().setTopBarContextMenu({ x, y, iconId, iconLabel });
                            };

                            const isCollidingWithToolHub = isRightPanelOpen && ((isSidebarRight ? 'left' : 'right') === (toolHubPosition || 'right'));

                            return (
                                <div style={{ WebkitAppRegion: 'no-drag' }} className={`flex-none lg:flex-1 lg:min-w-max flex items-center ${isSidebarRight ? 'justify-start' : 'justify-end'} z-20 transition-opacity duration-200 ${isCollidingWithToolHub ? 'opacity-0 pointer-events-none' : 'opacity-100'}`}>
                                    <div 
                                        id="qbrowse-extensions-hub"
                                        onContextMenu={(e) => {
                                            e.preventDefault();
                                            e.stopPropagation();
                                            const x = Math.min(e.clientX, window.innerWidth - 250);
                                            const y = Math.min(e.clientY, window.innerHeight - 280);
                                            useUIStore.getState().setTopBarContextMenu({ x, y, isHubGeneral: true });
                                        }}
                                        className={`flex items-center gap-0.5 lg:gap-1 shrink-0 lg:min-w-max h-9 ${
                                            frameCurvature === 'square' ? 'rounded-none rounded-none!' : frameCurvature === 'cohesive' ? 'rounded-xl' : 'rounded-full'
                                        } px-1.5 lg:px-2 ${
                                            isBright ? 'liquid-pill-bright' : 'liquid-pill-dark'
                                        }`}
                                        title={t('chrome.toolbarExtensionsTooltip', null, 'Toolbar & Extensions (Right-click to customize)')}
                                    >
                                        {/* Pinned Extensions */}
                                        {pinnedExtensions.map((ext) => {
                                            const badgeText = extActionStates?.[ext.id]?.badgeText;
                                            const isExtOpen = activePopover === 'extensions' && activePopupExtId === ext.id;
                                            const extIcon = ext.iconDataUrl || ext.iconUrl;
                                            return (
                                                <button
                                                    id={`tour-pinned-ext-${ext.id}`}
                                                    key={`pinned-ext-${ext.id}`}
                                                    onClick={() => {
                                                        if (isExtOpen) {
                                                            togglePopover('extensions');
                                                        } else {
                                                            openExtensionPopup(ext.id);
                                                            if (activePopover !== 'extensions') {
                                                                togglePopover('extensions');
                                                            }
                                                        }
                                                    }}
                                                    className={`relative p-1.5 rounded-full transition group cursor-pointer ${
                                                        isExtOpen
                                                            ? 'bg-accent/20 text-accent'
                                                            : (isBright ? 'text-zinc-700 hover:bg-black/10' : 'text-white/80 hover:bg-white/10')
                                                    }`}
                                                    title={ext.name || ext.id}
                                                >
                                                    {extIcon ? (
                                                        <img src={extIcon} alt="" className="w-[15px] h-[15px] rounded-sm object-contain group-hover:scale-110 transition-transform" />
                                                    ) : (
                                                        <Puzzle size={15} strokeWidth={1.85} className="group-hover:scale-110 transition-transform" />
                                                    )}
                                                    {badgeText && (
                                                        <span className="absolute -top-0.5 -right-0.5 px-1 min-w-[13px] h-[13px] rounded-full bg-accent text-black text-[8px] font-bold leading-[13px] text-center shadow-xs">
                                                            {badgeText}
                                                        </span>
                                                    )}
                                                </button>
                                            );
                                        })}

                                        {/* 0. Extensions Hub */}
                                        {hasExtensions && (
                                            <button
                                                id="tour-extensions-trigger"
                                                onClick={() => {
                                                    if (activePopover !== 'extensions') {
                                                        closeExtensionPopup();
                                                    }
                                                    togglePopover('extensions');
                                                }}
                                                onContextMenu={(e) => handleIconContextMenu(e, 'extensions', t('chrome.extensionsLabel', null, 'Extensions'))}
                                                className={`p-1.5 rounded-full transition group cursor-pointer ${
                                                    activePopover === 'extensions' && !activePopupExtId
                                                        ? 'bg-accent/20 text-accent'
                                                        : (isBright ? 'text-zinc-700 hover:bg-black/10' : 'text-white/60 hover:text-white hover:bg-white/10')
                                                }`}
                                                title={t('chrome.extensionsTooltip', null, 'Extensions (Right-click to hide)')}
                                            >
                                                <Puzzle size={15} strokeWidth={1.85} className="group-hover:scale-110 transition-transform" />
                                            </button>
                                        )}

                                        {/* Divider after Extensions if subsequent icons visible */}
                                        {(hasExtensions || pinnedExtensions.length > 0) && (hasSplitView || hasTools || hasSecurity) && (
                                            <div className={`hidden lg:block w-px h-3.5 mx-0.5 ${isBright ? 'bg-gray-200/60' : 'bg-white/10'}`} />
                                        )}

                                        {/* 1. Split View */}
                                        {hasSplitView && (
                                            <button 
                                                id="tour-splitview-trigger"
                                                onClick={() => toggleSplitView()} 
                                                onContextMenu={(e) => handleIconContextMenu(e, 'splitview', t('nav.splitView', null, 'Split View'))}
                                                className={`hidden lg:flex p-1.5 rounded-full transition group ${
                                                    isBright 
                                                        ? (isSplitView ? 'text-accent bg-accent/10' : 'text-zinc-600 hover:bg-black/5 hover:text-zinc-900') 
                                                        : (isSplitView ? 'text-accent bg-accent/10' : 'text-white/60 hover:text-white')
                                                }`} 
                                                title={t('chrome.splitViewTooltip', null, 'Split View (Ctrl+\\ or Ctrl+Shift+D) • Right-click to hide')}
                                            >
                                                <SplitSquareHorizontal size={15} strokeWidth={1.85} className="group-hover:scale-110 transition-transform" />
                                            </button>
                                        )}

                                        {/* Divider after SplitView if subsequent icons visible */}
                                        {hasSplitView && (hasTools || hasSecurity) && (
                                            <div className={`hidden lg:block w-px h-3.5 mx-0.5 ${isBright ? 'bg-gray-200/60' : 'bg-white/10'}`} />
                                        )}

                                        {/* 2. Theme & Dark Mode */}
                                        {hasTheme && (
                                            <button 
                                                id="tour-darkmode-trigger"
                                                onClick={() => togglePopover('darkmode')} 
                                                onContextMenu={(e) => handleIconContextMenu(e, 'theme', t('chrome.themeSmartDarkLabel', null, 'Theme & Smart Dark'))}
                                                className={`p-1.5 rounded-full transition group ${
                                                    activePopover === 'darkmode' || !isBright 
                                                        ? 'bg-indigo-500/20 text-indigo-400' 
                                                        : 'text-zinc-700 hover:bg-black/10'
                                                }`}
                                                title={t('chrome.themeSmartDarkTooltip', null, 'Theme & Smart Dark (Right-click to hide)')}
                                            >
                                                {!isBright ? (
                                                    <Moon size={15} strokeWidth={1.85} className="group-hover:scale-110 transition-transform fill-current" />
                                                ) : (
                                                    <Sun size={15} strokeWidth={1.85} className="group-hover:scale-110 transition-transform text-amber-600" />
                                                )}
                                            </button>
                                        )}

                                        {/* 3. QShield */}
                                        {hasShield && (
                                            <button 
                                                id="tour-shield-trigger"
                                                onClick={() => togglePopover('adblock')} 
                                                onContextMenu={(e) => handleIconContextMenu(e, 'shield', t('chrome.qshieldLabel', null, 'QShield Tracker Blocker'))}
                                                className={`flex items-center gap-1.5 p-1.5 rounded-full transition group px-2.5 ${
                                                    activePopover === 'adblock' 
                                                        ? 'bg-emerald-500/20 text-emerald-400' 
                                                        : (isAdblockActive 
                                                            ? (isBright ? 'text-emerald-600 hover:bg-emerald-500/10' : 'text-emerald-400 hover:bg-emerald-500/10') 
                                                            : (isBright ? 'text-gray-400 hover:bg-black/5' : 'text-white/30 hover:bg-white/10'))
                                                }`}
                                                title={t('chrome.qshieldTooltip', { count: adblockStats?.count ? Number(adblockStats.count).toLocaleString(intlLocale) : 1 }, `QShield: ${adblockStats?.count ? Number(adblockStats.count).toLocaleString(intlLocale) : 1} trackers blocked • Right-click to hide`)}
                                            >
                                                <ShieldCheck size={15} strokeWidth={1.85} className="group-hover:scale-110 transition-transform" />
                                                {isAdblockActive && (
                                                    <span className="text-[10px] font-bold opacity-80">
                                                        {formatCompactNumber(adblockStats?.count > 0 ? adblockStats.count : 1)}
                                                    </span>
                                                )}
                                            </button>
                                        )}

                                        {/* 4. Media Player */}
                                        {hasMedia && (
                                            <button 
                                                id="tour-media-trigger"
                                                onClick={() => togglePopover('media')} 
                                                onContextMenu={(e) => handleIconContextMenu(e, 'media', t('chrome.mediaPlayerLabel', null, 'Media Player'))}
                                                className={`hidden lg:flex p-1.5 rounded-full transition group ${
                                                    activePopover === 'media' 
                                                        ? 'bg-purple-500/20 text-purple-400' 
                                                        : (isBright ? 'text-zinc-700 hover:bg-black/10' : 'text-white/60 hover:text-white hover:bg-white/10')
                                                }`}
                                                title={t('chrome.mediaPlayerTooltip', null, 'Media Player (Right-click to hide)')}
                                            >
                                                <Music size={15} strokeWidth={1.85} className="group-hover:scale-110 transition-transform" />
                                            </button>
                                        )}

                                        {/* 5. Downloads */}
                                        {hasDownloads && (
                                            <button 
                                                id="tour-downloads-trigger"
                                                onClick={() => { setIsRightPanelOpen(true); setRightPanelTab('downloads'); }} 
                                                onContextMenu={(e) => handleIconContextMenu(e, 'downloads', t('nav.downloads', null, 'Downloads'))}
                                                className={`hidden lg:flex p-1.5 rounded-full transition group ${
                                                    isBright ? 'text-zinc-700 hover:bg-black/10' : 'text-white/60 hover:text-white hover:bg-white/10'
                                                }`} 
                                                title={t('chrome.downloadsTooltip', null, 'Downloads (Right-click to hide)')}
                                            >
                                                <Download size={15} strokeWidth={1.85} className="group-hover:scale-110 transition-transform" />
                                            </button>
                                        )}

                                        {/* Divider before Tor/Vault if preceding tools visible */}
                                        {hasSecurity && (hasSplitView || hasTools) && (
                                            <div className={`w-px h-4 mx-1 ${isBright ? 'bg-gray-200/60' : 'bg-white/10'}`}></div>
                                        )}

                                        {/* 6. Tor Network */}
                                        {hasTor && (
                                            <button 
                                                id="tour-tor-trigger"
                                                onClick={() => togglePopover('tor')} 
                                                onContextMenu={(e) => handleIconContextMenu(e, 'tor', t('chrome.torNetworkLabel', null, 'Tor Onion Network'))}
                                                className={`hidden sm:flex p-1.5 rounded-full transition group relative ${
                                                    activePopover === 'tor' || isTor 
                                                        ? 'bg-purple-500/25 text-purple-300 shadow-[0_0_10px_rgba(168,85,247,0.3)]' 
                                                        : (isBright ? 'text-zinc-700 hover:bg-black/10' : 'text-white/60 hover:text-white hover:bg-white/10')
                                                }`} 
                                                title={t('chrome.torNetworkTooltip', null, 'Tor Circuit & Onion Network (Right-click to hide)')}
                                            >
                                                <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" className="group-hover:scale-110 transition-transform">
                                                    <path d="M12 2C8 2 4 6 4 11c0 5 4 11 8 11s8-6 8-11c0-5-4-9-8-9z"/>
                                                    <path d="M12 6c-2.5 0-5 2.5-5 5.5s2.5 6.5 5 6.5 5-3.5 5-6.5S14.5 6 12 6z"/>
                                                    <circle cx="12" cy="12" r="1.5"/>
                                                </svg>
                                                {torStatus === 'connected' && (
                                                    <span className="absolute top-0.5 right-0.5 w-1.5 h-1.5 rounded-full bg-purple-400 shadow-[0_0_5px_#a855f7]"></span>
                                                )}
                                            </button>
                                        )}

                                        {/* 7. Vault Passwords (QVault or Default Extension Provider) */}
                                        {hasVault && (() => {
                                            const activeVaultExt = vaultProvider.startsWith('ext:')
                                                ? (extensions || []).find((e) => e.id === vaultProvider.slice(4) && e.enabled !== false)
                                                : null;

                                            if (activeVaultExt) {
                                                const isExtOpen = activePopover === 'extensions' && activePopupExtId === activeVaultExt.id;
                                                const extIcon = activeVaultExt.iconDataUrl || activeVaultExt.iconUrl;
                                                const badgeText = extActionStates?.[activeVaultExt.id]?.badgeText;
                                                return (
                                                    <button
                                                        id="tour-vault-trigger"
                                                        onClick={() => {
                                                            if (isExtOpen) {
                                                                togglePopover('extensions');
                                                            } else {
                                                                openExtensionPopup(activeVaultExt.id);
                                                                if (activePopover !== 'extensions') {
                                                                    togglePopover('extensions');
                                                                }
                                                            }
                                                        }}
                                                        onContextMenu={(e) => handleIconContextMenu(e, 'vault', activeVaultExt.name || t('chrome.qvaultLabel', null, 'QVault Passwords'))}
                                                        className={`relative p-1.5 rounded-full transition group cursor-pointer ${
                                                            isExtOpen
                                                                ? 'bg-accent/20 text-accent'
                                                                : (isBright ? 'text-zinc-700 hover:bg-black/10' : 'text-white/80 hover:text-white hover:bg-white/10')
                                                        }`}
                                                        title={`${activeVaultExt.name || activeVaultExt.id} (${t('chrome.defaultVaultBadge', null, 'Default Vault')}) • Right-click to hide`}
                                                    >
                                                        {extIcon ? (
                                                            <img src={extIcon} alt="" className="w-[15px] h-[15px] rounded-sm object-contain group-hover:scale-110 transition-transform" />
                                                        ) : (
                                                            <Puzzle size={15} strokeWidth={1.85} className="group-hover:scale-110 transition-transform" />
                                                        )}
                                                        {badgeText && (
                                                            <span className="absolute -top-0.5 -right-0.5 px-1 min-w-[13px] h-[13px] rounded-full bg-accent text-black text-[8px] font-bold leading-[13px] text-center shadow-xs">
                                                                {badgeText}
                                                            </span>
                                                        )}
                                                    </button>
                                                );
                                            }

                                            return (
                                                <button 
                                                    id="tour-vault-trigger"
                                                    onClick={() => togglePopover('vault')} 
                                                    onContextMenu={(e) => handleIconContextMenu(e, 'vault', t('chrome.qvaultLabel', null, 'QVault Passwords'))}
                                                    className={`p-1.5 rounded-full transition group ${
                                                        activePopover === 'vault' 
                                                            ? 'bg-blue-500/20 text-blue-400' 
                                                            : (isBright ? 'text-zinc-700 hover:bg-black/10' : 'text-white/60 hover:text-white hover:bg-white/10')
                                                    }`} 
                                                    title={t('chrome.qvaultTooltip', null, 'QVault Passwords (Right-click to hide)')}
                                                >
                                                    <svg className="w-[15px] h-[15px] group-hover:scale-110 transition-transform" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.85} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                                                    </svg>
                                                </button>
                                            );
                                        })()}

                                        {/* Fallback button when all icons are hidden so user can easily unhide */}
                                        {visibleCount === 0 && (
                                            <button
                                                onClick={(e) => {
                                                    const rect = e.currentTarget.getBoundingClientRect();
                                                    useUIStore.getState().setTopBarContextMenu({ x: rect.left, y: rect.bottom + 6, isHubGeneral: true });
                                                }}
                                                onContextMenu={(e) => {
                                                    e.preventDefault();
                                                    e.stopPropagation();
                                                    const x = Math.min(e.clientX, window.innerWidth - 250);
                                                    const y = Math.min(e.clientY, window.innerHeight - 280);
                                                    useUIStore.getState().setTopBarContextMenu({ x, y, isHubGeneral: true });
                                                }}
                                                className={`p-1.5 rounded-full transition group cursor-pointer ${
                                                    isBright ? 'text-zinc-500 hover:text-zinc-900 hover:bg-black/10' : 'text-white/40 hover:text-white hover:bg-white/10'
                                                }`}
                                                title={t('chrome.customizeToolbarTooltip', null, 'Customize Toolbar (All icons hidden • Click to manage)')}
                                            >
                                                <SlidersHorizontal size={15} strokeWidth={1.85} className="group-hover:scale-110 transition-transform" />
                                            </button>
                                        )}
                                    </div>
                                </div>
                            );
                        })();

                        return (
                            <>
                                {isSidebarRight ? extensionsBlock : navBlock}

                                {/* CENTER BLOCK: Multi-stage Centered to Fluid URL Bar */}
                                <div style={{ WebkitAppRegion: 'no-drag' }} className={`flex-1 lg:flex-initial lg:shrink lg:grow-0 w-full min-w-[120px] lg:min-w-[140px] z-30 mx-2 flex items-center justify-center relative transition-[max-width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                                    omniboxStyle === 'wide'
                                        ? (isTopBarOmniboxActive ? 'max-w-5xl' : 'max-w-4xl')
                                        : omniboxStyle === 'minimal'
                                        ? (isTopBarOmniboxActive ? 'max-w-md' : 'max-w-sm')
                                        : (isTopBarOmniboxActive ? 'max-w-2xl' : 'max-w-xl')
                                }`}>
                                    <TopBarMiniOmnibox
                                        rawUrl={rawUrl}
                                        displayUrl={displayUrl}
                                        isTor={isTor}
                                        torStatus={torStatus}
                                        torVerifiedExitIp={torVerifiedExitIp}
                                        torBootstrapProgress={torBootstrapProgress}
                                        torLastError={torLastError}
                                        togglePopover={togglePopover}
                                        isRefreshing={isRefreshing}
                                        focusedTab={focusedTab}
                                        isReaderAvailable={isReaderAvailable}
                                        isReaderOpen={isReaderOpen}
                                        isReaderLoading={isReaderLoading}
                                        toggleReaderMode={toggleReaderMode}
                                        zoomLevel={zoomLevel}
                                        setZoomLevel={setZoomLevel}
                                        refresh={refresh}
                                        showToast={showToast}
                                        isBright={isBright}
                                    />
                                </div>

                                {isSidebarRight ? navBlock : extensionsBlock}
                            </>
                        );
                    })()}
                </div>
    );

    if (isChromeHidden) {
        return typeof document !== 'undefined' ? createPortal(topBarElement, document.body) : topBarElement;
    }

    return (
        <div
            onMouseEnter={handleTopBarMouseEnter}
            onMouseLeave={handleTopBarMouseLeave}
            className="relative z-[60] mt-0 pointer-events-auto"
        >
            {topBarElement}
        </div>
    );
}
