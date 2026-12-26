import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X, Plus, Volume2, Globe, Trash2, PinOff, SplitSquareHorizontal } from 'lucide-react';
import useUIStore, { getAnimationTimeout } from '../../store/useUIStore';
import useTabStore from '../../store/useTabStore';
import { getLiquidGlassInlineStyle, getLiquidGlassSurfaceClasses, getLiquidGlassCardClasses } from '../common/ContextMenuProvider';
import { useTranslation } from '../../i18n/index';
import { formatTabCount } from '../../i18n/helpers.js';
import { getSafeFaviconUrl } from '../../utils/networkPrivacy';
import { getPinDomain as _getPinDomain, isTabForPin as _isTabForPin, getPinHomeUrl } from '../../utils/pinnedAppHelpers';

export const getPinDomain = _getPinDomain;
export const isTabForPin = _isTabForPin;

export default function PinnedStackPopup() {
    const { t, resolvedLanguage } = useTranslation();
    const activePinnedStack = useUIStore(state => state.activePinnedStack);
    const closePinnedStack = useUIStore(state => state.closePinnedStack);
    const setCurrentUrl = useUIStore(state => state.setCurrentUrl);
    const showToast = useUIStore(state => state.showToast);
    const theme = useUIStore(state => state.theme);
    const settings = useUIStore(state => state.settings);
    const sidebarPosition = useUIStore(state => state.settings?.sidebarPosition || 'left');

    const activeSpace = useTabStore(state => state.activeSpace);
    const isBright = theme === 'light' && activeSpace !== 'ghost' && activeSpace !== 'tor';
    const privateTabs = useTabStore(state => state.privateTabs);
    const workTabs = useTabStore(state => state.workTabs);
    const ghostTabs = useTabStore(state => state.ghostTabs);
    const torTabs = useTabStore(state => state.torTabs) || [];

    const setPrivateTabs = useTabStore(state => state.setPrivateTabs);
    const setWorkTabs = useTabStore(state => state.setWorkTabs);
    const setGhostTabs = useTabStore(state => state.setGhostTabs);
    const setTorTabs = useTabStore(state => state.setTorTabs);

    const handleCloseTab = useTabStore(state => state.handleCloseTab);
    const handleUnpinTab = useTabStore(state => state.handleUnpinTab);
    const addTab = useTabStore(state => state.addTab);
    const getTabsForSpace = useTabStore(state => state.getTabsForSpace);
    const setTabsForSpace = useTabStore(state => state.setTabsForSpace);
    const openPinInSplitView = useTabStore(state => state.openPinInSplitView);

    const popupRef = useRef(null);

    // Escape listener
    useEffect(() => {
        if (!activePinnedStack) return;

        const handleKeyDown = (e) => {
            if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                closePinnedStack();
            }
        };

        window.addEventListener('keydown', handleKeyDown, true);
        return () => window.removeEventListener('keydown', handleKeyDown, true);
    }, [activePinnedStack, closePinnedStack]);

    const [closingTabIds, setClosingTabIds] = useState(new Set());

    const handleAnimateCloseTab = (e, tabId) => {
        e?.stopPropagation?.();
        setClosingTabIds(prev => new Set([...prev, tabId]));
        const timeout = getAnimationTimeout(180);
        setTimeout(() => {
            handleCloseTab(tabId);
            setClosingTabIds(prev => {
                const next = new Set(prev);
                next.delete(tabId);
                return next;
            });
        }, timeout);
    };

    const [displayedStack, setDisplayedStack] = useState(null);
    const [isClosing, setIsClosing] = useState(false);
    const closeTimerRef = useRef(null);

    useEffect(() => {
        if (activePinnedStack?.pin) {
            if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
            setDisplayedStack(activePinnedStack);
            setIsClosing(false);
        } else if (displayedStack && !isClosing) {
            setIsClosing(true);
            closeTimerRef.current = setTimeout(() => {
                setDisplayedStack(null);
                setIsClosing(false);
            }, 200);
        }
        return () => {
            if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
        };
    }, [activePinnedStack]);

    if (!displayedStack || !displayedStack.pin || typeof document === 'undefined') {
        return null;
    }

    const { pin, rect } = displayedStack;

    // Get current space tabs (including custom spaces)
    const currentTabs = getTabsForSpace ? (getTabsForSpace(activeSpace) || []) : (
        activeSpace === 'personal' ? privateTabs :
        (activeSpace === 'work' ? workTabs :
        (activeSpace === 'ghost' ? ghostTabs : torTabs))
    );

    const setTabs = (updater) => setTabsForSpace
        ? setTabsForSpace(activeSpace, updater)
        : (activeSpace === 'personal' ? setPrivateTabs(updater) :
          (activeSpace === 'work' ? setWorkTabs(updater) :
          (activeSpace === 'ghost' ? setGhostTabs(updater) : setTorTabs(updater))));

    const pinTabs = currentTabs.filter(t => isTabForPin(t, pin));

    // Calculate position anchored to the pin button in sidebar
    let top = 100;
    let left = 270;
    if (rect) {
        const estH = Math.min(pinTabs.length * 48 + 140, 420);
        top = Math.max(16, Math.min(rect.top - 8, window.innerHeight - estH - 16));
        if (sidebarPosition === 'right') {
            left = Math.max(16, rect.left - 320 - 12);
        } else {
            left = Math.max(16, Math.min(rect.right + 12, window.innerWidth - 340));
        }
    }

    const handleSelectTab = (tab) => {
        const ui = useUIStore.getState();
        if (ui.isSplitView) {
            ui.parkOrCloseSplitViewForTabSwitch?.({ instant: true });
        }
        const now = Date.now();
        setTabs(currentTabs.map(t => ({ 
            ...t, 
            active: t.id === tab.id,
            suspended: t.id === tab.id ? false : t.suspended,
            lastActiveAt: t.id === tab.id ? now : (t.active ? now - 1 : t.lastActiveAt)
        })));
        setCurrentUrl(tab.url || '');
        closePinnedStack();

        // Focus webview
        setTimeout(() => {
            const wv = window.qbrowseWebviews ? window.qbrowseWebviews[tab.id] : null;
            if (wv && typeof wv.focus === 'function') {
                try { wv.focus(); } catch (_) {}
            }
        }, 30);
    };

    const handleNewTabForPin = () => {
        const ui = useUIStore.getState();
        if (ui.isSplitView) {
            ui.parkOrCloseSplitViewForTabSwitch?.({ instant: true });
        }
        const targetUrl = getPinHomeUrl(pin);
        addTab({
            id: `t-${Date.now()}`,
            pinnedId: pin.id,
            title: pin.title,
            url: targetUrl,
            active: true,
            folderId: null
        });
        closePinnedStack();
    };

    const handleCloseAllInStack = () => {
        pinTabs.forEach(t => handleCloseTab(t.id));
        showToast(t('chrome.toastClosedPinStack', {
            countLabel: formatTabCount(pinTabs.length, resolvedLanguage, t),
            title: pin.title
        }, `Closed ${pinTabs.length} tabs for ${pin.title}`));
        closePinnedStack();
    };

    const handleUnpin = () => {
        handleUnpinTab(pin);
        closePinnedStack();
    };

    return createPortal(
        <>
            {/* Backdrop click-catcher */}
            <div 
                className={`fixed inset-0 z-[64990] bg-black/20 backdrop-blur-[2px] transition-opacity duration-200 ${
                    isClosing ? 'opacity-0' : 'opacity-100'
                }`}
                onClick={closePinnedStack}
            />

            {/* Floating Stack Popup Picker */}
            <div 
                ref={popupRef}
                id="pinned-stack-popup"
                className={`fixed z-[65000] w-[320px] max-h-[calc(100vh-32px)] overflow-hidden rounded-2xl flex flex-col p-3 gap-2.5 ${getLiquidGlassSurfaceClasses(isBright)} ${
                    isClosing ? 'animate-pop-out' : 'animate-pop-in'
                } select-none transition-all duration-300`}
                style={{ top: `${top}px`, left: `${left}px`, ...getLiquidGlassInlineStyle(isBright) }}
                onClick={(e) => e.stopPropagation()}
            >
                {/* Header: Service Info & Actions */}
                <div className={`flex items-center justify-between pb-2 border-b ${isBright ? 'border-black/[0.08]' : 'border-white/10'}`}>
                    <div className="flex items-center gap-2.5 min-w-0">
                        <div className={`w-7 h-7 rounded-lg flex items-center justify-center p-1 flex-shrink-0 shadow-inner ${
                            isBright ? 'bg-black/5 border border-black/10' : 'bg-white/5 border border-white/10'
                        }`}>
                            {getSafeFaviconUrl(pin.domain, settings, 64) ? (
                                <img 
                                    src={getSafeFaviconUrl(pin.domain, settings, 64)} 
                                    alt="" 
                                    className="w-4 h-4 rounded-sm object-contain"
                                    onError={(e) => { e.target.style.display = 'none'; }}
                                />
                            ) : (
                                <Globe size={13} className={isBright ? 'text-zinc-500' : 'text-white/45'} />
                            )}
                        </div>
                        <div className="flex flex-col min-w-0">
                            <div className="flex items-center gap-2">
                                <h3 className={`font-semibold text-xs truncate max-w-[130px] ${isBright ? 'text-zinc-900' : 'text-white'}`}>{pin.title}</h3>
                                <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded-full border ${
                                    isBright ? 'bg-black/5 text-zinc-600 border-black/10' : 'bg-white/10 text-white/70 border-white/10'
                                }`}>
                                    {formatTabCount(pinTabs.length, resolvedLanguage, t)}
                                </span>
                            </div>
                            <span className={`text-[10px] font-mono truncate ${isBright ? 'text-zinc-600' : 'text-white/50'}`}>{pin.domain}</span>
                        </div>
                    </div>

                    {/* Header Action Buttons */}
                    <div className="flex items-center gap-1">
                        <button
                            onClick={() => openPinInSplitView(pin)}
                            className={`p-1.5 rounded-lg transition cursor-pointer ${
                                isBright ? 'text-zinc-500 hover:text-zinc-950 hover:bg-black/[0.06]' : 'text-white/50 hover:text-white hover:bg-white/10'
                            }`}
                            title={t('pop.ctx.openInSplitView', null, 'Open in Split View')}
                        >
                            <SplitSquareHorizontal size={13} />
                        </button>
                        {pinTabs.length > 1 && (
                            <button
                                onClick={handleCloseAllInStack}
                                className={`p-1.5 rounded-lg transition cursor-pointer ${
                                    isBright ? 'text-zinc-500 hover:text-red-600 hover:bg-black/[0.06]' : 'text-white/50 hover:text-red-400 hover:bg-white/10'
                                }`}
                                title={t('chrome.closeAllTabsTooltip', { count: pinTabs.length }, `Close all ${pinTabs.length} tabs`)}
                            >
                                <Trash2 size={13} />
                            </button>
                        )}
                        <button
                            onClick={handleUnpin}
                            className={`p-1.5 rounded-lg transition cursor-pointer ${
                                isBright ? 'text-zinc-500 hover:text-zinc-950 hover:bg-black/[0.06]' : 'text-white/50 hover:text-white hover:bg-white/10'
                            }`}
                            title={t('chrome.unpinServiceTooltip', null, 'Unpin service')}
                        >
                            <PinOff size={13} />
                        </button>
                        <button
                            onClick={closePinnedStack}
                            className={`p-1.5 rounded-lg transition cursor-pointer ${
                                isBright ? 'text-zinc-500 hover:text-zinc-950 hover:bg-black/[0.06]' : 'text-white/50 hover:text-white hover:bg-white/10'
                            }`}
                            title={t('chrome.closePickerTooltip', null, 'Close picker (Esc)')}
                        >
                            <X size={14} />
                        </button>
                    </div>
                </div>

                {/* Tabs List */}
                <div className="max-h-60 overflow-y-auto hide-scroll flex flex-col gap-1 pr-0.5">
                    {pinTabs.length === 0 ? (
                        <div className={`py-6 flex flex-col items-center justify-center text-center gap-1.5 ${isBright ? 'text-zinc-600' : 'text-white/45'}`}>
                            <Globe size={22} className="opacity-40 mb-1" />
                            <span className={`text-xs font-semibold ${isBright ? 'text-zinc-800' : 'text-white/75'}`}>{t('chrome.noOpenTabs', null, 'No open tabs')}</span>
                            <span className={`text-[10px] max-w-[200px] ${isBright ? 'text-zinc-500' : 'text-white/45'}`}>{t('chrome.launchPinHint', { title: pin.title }, `Click below to launch an instance of ${pin.title}`)}</span>
                        </div>
                    ) : (
                        pinTabs.map((tab) => {
                            const isAudible = tab.isAudioPlaying || tab.isAudible;
                            return (
                                <div
                                    key={tab.id}
                                    onClick={() => handleSelectTab(tab)}
                                    onMouseDown={(e) => { if (e.button === 1) e.preventDefault(); }}
                                    onAuxClick={(e) => {
                                        if (e.button === 1) {
                                            e.preventDefault();
                                            e.stopPropagation();
                                            handleAnimateCloseTab(e, tab.id);
                                        }
                                    }}
                                    className={`group relative flex items-center justify-between p-2 rounded-xl border transition-all cursor-pointer ${closingTabIds.has(tab.id) ? 'animate-row-collapse pointer-events-none' : ''} ${
                                        tab.active 
                                            ? (isBright ? 'bg-accent/20 border-accent/40 text-zinc-950 font-semibold shadow-sm' : 'bg-accent/20 border-accent/40 text-white shadow-[0_0_15px_rgba(99,102,241,0.2)]')
                                            : `${getLiquidGlassCardClasses(isBright)} ${isBright ? 'text-zinc-800 hover:text-zinc-950' : 'text-white/85 hover:text-white'}`
                                    }`}
                                >
                                    <div className="flex items-center gap-2.5 min-w-0 pr-2">
                                        <div className="w-4 h-4 flex-shrink-0 flex items-center justify-center">
                                            {getSafeFaviconUrl(tab.url, settings, 64) ? (
                                                <img 
                                                    src={getSafeFaviconUrl(tab.url, settings, 64)} 
                                                    alt="" 
                                                    className="w-3.5 h-3.5 rounded-sm object-contain"
                                                    onError={(e) => { e.target.style.display = 'none'; }}
                                                />
                                            ) : (
                                                <Globe size={13} className={isBright ? 'text-zinc-500' : 'text-white/45'} />
                                            )}
                                        </div>
                                        <div className="flex flex-col min-w-0">
                                            <span className="text-xs font-medium truncate max-w-[190px]">
                                                {tab.title || t('nav.newTab', null, 'New Tab')}
                                            </span>
                                            {tab.url && (
                                                <span className={`text-[9px] font-mono truncate max-w-[190px] ${isBright ? 'text-zinc-600' : 'text-white/45'}`}>
                                                    {tab.url.replace(/^https?:\/\//i, '')}
                                                </span>
                                            )}
                                        </div>
                                    </div>

                                    {/* Right Status / Actions */}
                                    <div className="flex items-center gap-1.5 flex-shrink-0">
                                        {isAudible && (
                                            <Volume2 size={12} className="text-emerald-500 animate-pulse flex-shrink-0" />
                                        )}
                                        {tab.active && (
                                            <span className="w-1.5 h-1.5 rounded-full bg-accent shadow-[0_0_6px_var(--accent)] flex-shrink-0" />
                                        )}
                                        <button
                                            onClick={(e) => handleAnimateCloseTab(e, tab.id)}
                                            className={`p-1 rounded transition opacity-60 group-hover:opacity-100 cursor-pointer ${
                                                isBright ? 'text-zinc-500 hover:text-red-600 hover:bg-black/[0.06]' : 'text-white/40 hover:text-red-400 hover:bg-white/10'
                                            }`}
                                            title={t('nav.closeTab', null, 'Close tab')}
                                        >
                                            <X size={11} />
                                        </button>
                                    </div>
                                </div>
                            );
                        })
                    )}
                </div>

                {/* Footer: Open New Tab Action */}
                <div className={`pt-1.5 border-t ${isBright ? 'border-black/[0.08]' : 'border-white/10'}`}>
                    <button
                        onClick={handleNewTabForPin}
                        className={`w-full flex items-center justify-center gap-2 py-2 px-3 rounded-xl border text-xs font-medium transition shadow-sm cursor-pointer ${
                            isBright
                                ? 'bg-black/[0.04] hover:bg-accent/20 hover:text-zinc-950 border-black/10 text-zinc-800 font-semibold'
                                : 'bg-white/[0.06] hover:bg-accent/20 hover:text-accent hover:border-accent/40 border-white/[0.08] text-white/85'
                        }`}
                    >
                        <Plus size={13} />
                        <span>{t('chrome.newPinTabBtn', { title: pin.title }, `New ${pin.title} Tab`)}</span>
                    </button>
                </div>
            </div>
        </>,
        document.body
    );
}
