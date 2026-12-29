import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
    ChevronLeft, ChevronRight, RefreshCw, Plus, X, Globe, Volume2, VolumeX,
    Puzzle, SplitSquareHorizontal, Moon, Sun, ShieldCheck, Download, Music,
    Lock, Clock, Settings, Ghost, Shield, Layers, User, Briefcase,
    Code, Rocket, Compass, Bookmark, Sparkles, Coffee, Folder, Terminal, Heart,
    ChevronDown, ArrowLeftRight
} from 'lucide-react';
import useUIStore from '../../store/useUIStore';
import useTabStore from '../../store/useTabStore';
import useSyncStore from '../../store/useSyncStore';
import useTorStore from '../../store/useTorStore';
import useProfileStore from '../../store/useProfileStore';
import useExtensionStore from '../../store/useExtensionStore';
import { useGitHubStore } from '../../store/useGitHubStore';
import { renderProfileAvatar } from '../common/profileAvatarRenderer';
import WindowControls from '../common/WindowControls';
import TopBarMiniOmnibox from '../features/TopBarMiniOmnibox';
import { getLiquidGlassInlineStyle, getLiquidGlassMenuClasses } from '../common/ContextMenuProvider';
import { isTabForPin } from '../../utils/pinnedAppHelpers';
import { formatCompactNumber } from '../../utils/formatters';
import { getSafeFaviconUrl } from '../../utils/networkPrivacy';
import { getFocusedSlotIndex, resolveSplitSlotTabs } from '../../utils/splitLayoutHelpers';
import { useTranslation } from '../../i18n/index';

const SPACE_ICONS = {
    User, Layers, Briefcase, Code, Rocket, Compass, Bookmark,
    Sparkles, Globe, Coffee, Folder, Terminal, Shield, Heart
};

export default function TopTabsBar({
    isChromeHidden,
    isPeeking,
    handleTopBarMouseEnter,
    handleTopBarMouseLeave,
    canGoBack,
    canGoForward,
    handleBack,
    handleForward,
    handleHistoryNewTab,
    focusedTab,
    spaceTabs
}) {
    const { t } = useTranslation();
    const theme = useUIStore(state => state.theme);
    const settings = useUIStore(state => state.settings);
    const uiScale = settings?.uiScale;
    const topBarPosition = settings?.topBarPosition || 'top';
    const frameCurvature = settings?.frameCurvature || 'default';
    const windowControlsStyle = settings?.windowControlsStyle || 'mac';
    const windowControlsOrder = settings?.windowControlsOrder || 'auto';
    const hiddenTopBarIcons = settings?.hiddenTopBarIcons || [];
    const customSpaces = settings?.customSpaces || [
        { id: 'personal', name: 'Personal', icon: 'User', showGitHub: false, isBuiltIn: true },
        { id: 'work', name: 'Work', icon: 'Layers', showGitHub: true, isBuiltIn: false }
    ];

    const isTopBarOmniboxActive = useUIStore(state => state.isTopBarOmniboxActive);
    const isRefreshing = useUIStore(state => state.isRefreshing);
    const refresh = useUIStore(state => state.refresh);
    const activePopover = useUIStore(state => state.activePopover);
    const togglePopover = useUIStore(state => state.togglePopover);
    const openModal = useUIStore(state => state.openModal);
    const openSettings = useUIStore(state => state.openSettings);
    const isSplitView = useUIStore(state => state.isSplitView);
    const toggleSplitView = useUIStore(state => state.toggleSplitView);
    const splitOrientation = useUIStore(state => state.splitOrientation);
    const splitRightTabId = useUIStore(state => state.splitRightTabId);
    const splitPaneTabIds = useUIStore(state => state.splitPaneTabIds);
    const focusedPane = useUIStore(state => state.focusedPane);
    const setFocusedPane = useUIStore(state => state.setFocusedPane);
    const swapSplitPanes = useUIStore(state => state.swapSplitPanes);
    const setSplitPaneTabId = useUIStore(state => state.setSplitPaneTabId);
    const parkedSplitGroups = useUIStore(state => state.parkedSplitGroups) || [];
    const activeSplitGroupId = useUIStore(state => state.activeSplitGroupId);
    const activeSplitGroupName = useUIStore(state => state.activeSplitGroupName) || '';
    const restoreParkedSplitGroup = useUIStore(state => state.restoreParkedSplitGroup);
    const clearParkedSplitGroup = useUIStore(state => state.clearParkedSplitGroup);
    const isAdblockActive = useUIStore(state => state.isAdblockActive);
    const adblockStats = useUIStore(state => state.adblockStats);
    const isRightPanelOpen = useUIStore(state => state.isRightPanelOpen);
    const toolHubPosition = settings?.toolHubPosition || 'right';
    const setTabContextMenu = useUIStore(state => state.setTabContextMenu);
    const setPinnedContextMenu = useUIStore(state => state.setPinnedContextMenu);
    const setHoverPreview = useUIStore(state => state.setHoverPreview);
    const vaultProvider = settings?.vaultProvider || 'qvault';
    const faviconGlow = settings?.faviconGlow;
    const switcherHighlightedTabId = useUIStore(state => (state.showSwitcher && !state.showSwitcherUI) ? state.switcherHighlightedTabId : null);

    const activeSpace = useTabStore(state => state.activeSpace);
    const setActiveSpace = useTabStore(state => state.setActiveSpace);
    const getPinnedTabsForSpace = useTabStore(state => state.getPinnedTabsForSpace);
    const activatePinnedApp = useTabStore(state => state.activatePinnedApp);
    const handleNewTab = useTabStore(state => state.handleNewTab);
    const handleCloseTab = useTabStore(state => state.handleCloseTab);
    const handleToggleMute = useTabStore(state => state.handleToggleMute);
    const setTabsForSpace = useTabStore(state => state.setTabsForSpace);
    const draggedItem = useTabStore(state => state.draggedItem);
    const handleDragStart = useTabStore(state => state.handleDragStart);
    const handleDrop = useTabStore(state => state.handleDrop);

    const activeProfileId = useProfileStore(state => state.activeProfileId);
    const profiles = useProfileStore(state => state.profiles);
    const activeProfile = profiles.find(p => p.id === activeProfileId) || profiles[0];
    const syncUser = useSyncStore(state => state.user);
    const syncStatus = useSyncStore(state => state.syncStatus);
    const isSyncing = useSyncStore(state => state.isSyncing);

    const torStatus = useTorStore(state => state.status);
    const extensions = useExtensionStore(state => state.extensions);
    const extActionStates = useExtensionStore(state => state.actionStates);
    const activePopupExtId = useExtensionStore(state => state.activePopupExtId);
    const openExtensionPopup = useExtensionStore(state => state.openExtensionPopup);
    const closeExtensionPopup = useExtensionStore(state => state.closeExtensionPopup);
    const openHoverGlance = useGitHubStore(state => state.openHoverGlance);

    const isIncognito = activeSpace === 'ghost';
    const isTor = activeSpace === 'tor';
    const isBright = theme === 'light' && !isIncognito && !isTor;

    const tabScrollerRef = useRef(null);
    const spacesBtnRef = useRef(null);
    const ghHoverTimeoutRef = useRef(null);
    const hoverPreviewTimerRef = useRef(null);

    const [spacesMenuOpen, setSpacesMenuOpen] = useState(false);
    const [spacesMenuPos, setSpacesMenuPos] = useState({ top: 56, left: 0 });
    const [draggedPinId, setDraggedPinId] = useState(null);
    const [dragOverPinId, setDragOverPinId] = useState(null);
    const [dragOverTabId, setDragOverTabId] = useState(null);

    const spacePins = getPinnedTabsForSpace ? getPinnedTabsForSpace(activeSpace) : [];
    const regularTabs = (spaceTabs || []).filter(tab => !spacePins.some(p => isTabForPin(tab, p)));

    const activeSplitSlots = isSplitView ? resolveSplitSlotTabs({
        spaceTabs: spaceTabs || [],
        isSplitView: true,
        splitOrientation,
        splitPaneTabIds,
        splitRightTabId
    }).slots : [];
    const focusedSlotIdx = isSplitView ? getFocusedSlotIndex(focusedPane) : 0;
    const focusedSlotTab = isSplitView ? (activeSplitSlots[focusedSlotIdx] || activeSplitSlots[0]) : null;
    const activeTabId = focusedSlotTab?.id || focusedTab?.id;

    // Auto-scroll active tab into view inside horizontal scroller
    useEffect(() => {
        if (!activeTabId || !tabScrollerRef.current) return;
        const activeEl = tabScrollerRef.current.querySelector(`[data-top-tab-id="${activeTabId}"]`);
        if (activeEl && typeof activeEl.scrollIntoView === 'function') {
            activeEl.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
        }
    }, [activeTabId, regularTabs.length]);

    useEffect(() => {
        if (!spacesMenuOpen) return;
        const onKey = (e) => {
            if (e.key === 'Escape') setSpacesMenuOpen(false);
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [spacesMenuOpen]);

    const handleSelectTab = (tab) => {
        if (!tab || !setTabsForSpace) return;
        const now = Date.now();
        setTabsForSpace(activeSpace, (prev) => (prev || []).map(item => ({
            ...item,
            active: item.id === tab.id,
            suspended: item.id === tab.id ? false : item.suspended,
            lastActiveAt: item.id === tab.id ? now : (item.active ? now - 1 : item.lastActiveAt)
        })));
        useUIStore.getState().setCurrentUrl(tab.url || '');
    };

    const handleOpenSpacesMenu = (e) => {
        e.stopPropagation();
        if (spacesMenuOpen) {
            setSpacesMenuOpen(false);
            return;
        }
        const rect = spacesBtnRef.current?.getBoundingClientRect();
        if (rect) {
            const top = topBarPosition === 'bottom'
                ? Math.max(12, rect.top - 260)
                : Math.min(window.innerHeight - 280, rect.bottom + 8);
            const left = Math.max(12, Math.min(window.innerWidth - 220, rect.right - 208));
            setSpacesMenuPos({ top, left });
        }
        setSpacesMenuOpen(true);
    };

    const currentSpaceObj = customSpaces.find(s => s.id === activeSpace);
    const SpaceIcon = activeSpace === 'ghost'
        ? Ghost
        : activeSpace === 'tor'
            ? Shield
            : (currentSpaceObj?.icon && SPACE_ICONS[currentSpaceObj.icon]) || Layers;

    const currentSpaceLabel = activeSpace === 'ghost'
        ? t('nav.ghost', null, 'Ghost')
        : activeSpace === 'tor'
            ? t('nav.tor', null, 'Tor')
            : (currentSpaceObj?.id === 'personal' && currentSpaceObj.name === 'Personal'
                ? t('nav.personal', null, 'Personal')
                : currentSpaceObj?.id === 'work' && currentSpaceObj.name === 'Work'
                    ? t('nav.work', null, 'Work')
                    : (currentSpaceObj?.name || t('nav.personal', null, 'Personal')));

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

    const handleIconContextMenu = (e, iconId, iconLabel) => {
        e.preventDefault();
        e.stopPropagation();
        const x = Math.min(e.clientX, window.innerWidth - 250);
        const y = Math.min(e.clientY, window.innerHeight - 280);
        useUIStore.getState().setTopBarContextMenu({ x, y, iconId, iconLabel });
    };

    const radiusClass = frameCurvature === 'square'
        ? 'rounded-none rounded-none!'
        : frameCurvature === 'cohesive'
            ? 'rounded-2xl'
            : 'rounded-full';

    const pillBtnRadius = frameCurvature === 'square' ? 'rounded-none' : 'rounded-xl';

    const renderSingleTabChip = (tab) => {
        const isActive = tab.id === activeTabId;
        const tabTitle = tab.title || (tab.url && tab.url !== 'about:blank' ? tab.url.replace(/^https?:\/\//i, '') : t('nav.newTab', null, 'New Tab'));
        const favUrl = getSafeFaviconUrl(tab.url, settings, 32);
        const isDraggingThis = draggedItem?.tab?.id === tab.id;
        const isDropTarget = dragOverTabId === tab.id && !isDraggingThis;

        return (
            <div
                key={tab.id}
                data-top-tab-id={tab.id}
                role="tab"
                aria-selected={isActive}
                draggable
                onDragStart={(e) => {
                    e.stopPropagation();
                    handleDragStart(e, tab, activeSpace);
                }}
                onDragOver={(e) => {
                    if (!draggedItem) return;
                    e.preventDefault();
                    e.stopPropagation();
                    if (dragOverTabId !== tab.id) setDragOverTabId(tab.id);
                }}
                onDragLeave={() => { if (dragOverTabId === tab.id) setDragOverTabId(null); }}
                onDrop={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setDragOverTabId(null);
                    handleDrop(e, tab, activeSpace);
                }}
                onDragEnd={() => setDragOverTabId(null)}
                onClick={() => handleSelectTab(tab)}
                onAuxClick={(e) => {
                    if (e.button === 1) {
                        e.preventDefault();
                        e.stopPropagation();
                        handleCloseTab(tab.id, e);
                    }
                }}
                onContextMenu={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setTabContextMenu({ x: e.clientX, y: e.clientY, tab, spaceId: activeSpace });
                }}
                onMouseEnter={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    if (hoverPreviewTimerRef.current) clearTimeout(hoverPreviewTimerRef.current);
                    hoverPreviewTimerRef.current = setTimeout(() => {
                        setHoverPreview({
                            tab,
                            top: topBarPosition === 'bottom' ? Math.max(12, rect.top - 180) : rect.bottom + 8,
                            left: rect.left,
                            placement: 'bottom'
                        });
                    }, 280);
                }}
                onMouseLeave={() => {
                    if (hoverPreviewTimerRef.current) clearTimeout(hoverPreviewTimerRef.current);
                    setHoverPreview(null);
                }}
                className={`group relative flex items-center gap-1.5 h-8 px-2.5 ${pillBtnRadius} border cursor-pointer select-none transition-all duration-150 ${
                    isActive
                        ? 'min-w-[120px] max-w-[210px] flex-1'
                        : 'min-w-[82px] max-w-[165px] flex-1'
                } ${isDraggingThis ? 'opacity-40 scale-95' : ''} ${
                    isDropTarget ? 'ring-1 ring-accent border-accent/60' : ''
                } ${
                    switcherHighlightedTabId && switcherHighlightedTabId === tab.id
                        ? 'ring-2 ring-accent/80 shadow-[0_0_20px_var(--accent-40)] z-20'
                        : ''
                } ${
                    isActive
                        ? (isBright
                            ? 'bg-white/95 border-black/15 text-zinc-950 font-semibold shadow-sm'
                            : 'bg-white/14 border-accent/45 text-white font-semibold shadow-[0_2px_10px_rgba(0,0,0,0.25)]')
                        : (isBright
                            ? 'bg-black/[0.03] hover:bg-black/[0.07] border-transparent text-zinc-700 hover:text-zinc-950'
                            : 'bg-white/[0.03] hover:bg-white/[0.08] border-transparent text-white/70 hover:text-white')
                }`}
                title={tabTitle}
            >
                {favUrl ? (
                    <img
                        src={favUrl}
                        alt=""
                        draggable={false}
                        className={`w-3.5 h-3.5 rounded-sm shrink-0 pointer-events-none ${faviconGlow ? 'drop-shadow-[0_0_4px_rgba(255,255,255,0.25)]' : ''}`}
                        onError={(e) => { e.target.style.display = 'none'; }}
                    />
                ) : (
                    <Globe size={12} className="shrink-0 opacity-60 pointer-events-none" />
                )}
                <span className={`text-[11px] truncate flex-1 min-w-0 pointer-events-none ${tab.suspended ? 'opacity-50 italic' : ''}`}>
                    {tabTitle}
                </span>
                {!tab.suspended && (tab.isAudioPlaying || tab.isAudible || tab.isMuted) && (
                    <button
                        type="button"
                        onClick={(e) => {
                            e.stopPropagation();
                            handleToggleMute(tab.id, e);
                        }}
                        className="p-0.5 rounded hover:bg-white/15 shrink-0 cursor-pointer"
                        title={tab.isMuted ? t('chrome.unmuteTab', null, 'Unmute') : t('chrome.muteTab', null, 'Mute')}
                    >
                        {tab.isMuted ? <VolumeX size={10} className="text-red-400" /> : <Volume2 size={10} className="text-accent animate-pulse" />}
                    </button>
                )}
                <button
                    type="button"
                    onClick={(e) => {
                        e.stopPropagation();
                        handleCloseTab(tab.id, e);
                    }}
                    className={`p-0.5 rounded-full transition-opacity shrink-0 cursor-pointer ${
                        isActive ? 'opacity-70 hover:opacity-100' : 'opacity-0 group-hover:opacity-80 hover:opacity-100!'
                    } ${isBright ? 'hover:bg-black/10 text-zinc-700' : 'hover:bg-white/15 text-white/80'}`}
                    title={t('chrome.closeTabTooltip', null, 'Close Tab')}
                >
                    <X size={10} />
                </button>
            </div>
        );
    };

    const renderSplitGroupChip = (desc) => {
        const { slots, slotCount, isParked, orientation, groupId, groupName } = desc;
        const populated = slots.slice(0, slotCount).filter(Boolean);
        const activePopulatedCount = populated.length;
        const paneKeys = ['left', 'right', 'pane3', 'pane4'];

        if (isParked) {
            const firstTab = populated[0];
            const summaryLabel = groupName || populated.map(tb => tb.title || t('nav.newTab', null, 'Tab')).slice(0, 2).join(' · ');
            return (
                <div
                    key={`top-split-parked-${groupId}`}
                    onClick={() => restoreParkedSplitGroup(groupId)}
                    className={`group relative flex items-center gap-1.5 h-8 px-2.5 ${pillBtnRadius} border cursor-pointer select-none transition-all duration-150 shrink-0 max-w-[220px] ${
                        isBright
                            ? 'bg-black/[0.03] hover:bg-black/[0.07] border-black/10 text-zinc-700'
                            : 'bg-white/[0.04] hover:bg-white/[0.09] border-white/10 text-white/75 hover:text-white'
                    }`}
                    title={t('chrome.restoreSplitGroupTooltip', null, 'Click to restore split group')}
                >
                    <div className="flex items-center -space-x-1 shrink-0">
                        {populated.slice(0, 3).map((tb) => {
                            const fUrl = getSafeFaviconUrl(tb.url, settings, 24);
                            return fUrl ? (
                                <img key={tb.id} src={fUrl} alt="" className="w-3.5 h-3.5 rounded-sm ring-1 ring-black/20 bg-black/20" onError={(e) => { e.target.style.display = 'none'; }} />
                            ) : (
                                <Globe key={tb.id} size={11} className="opacity-65" />
                            );
                        })}
                    </div>
                    <span className="text-[11px] truncate min-w-0">{summaryLabel || firstTab?.title || 'Split'}</span>
                    <button
                        type="button"
                        onClick={(e) => {
                            e.stopPropagation();
                            clearParkedSplitGroup(groupId);
                        }}
                        className={`p-0.5 rounded-full opacity-0 group-hover:opacity-80 hover:opacity-100! transition cursor-pointer shrink-0 ${
                            isBright ? 'hover:bg-black/10 text-zinc-700' : 'hover:bg-white/15 text-white/80'
                        }`}
                        title={t('chrome.closeSplitGroupTooltip', null, 'Close Split Group')}
                    >
                        <X size={10} />
                    </button>
                </div>
            );
        }

        return (
            <div
                key={`top-split-active-${groupId || 'active'}`}
                className={`group/split flex items-center gap-0.5 h-8 p-0.5 ${pillBtnRadius} border select-none shrink-0 transition-all duration-150 ${
                    isBright
                        ? 'bg-white/85 border-black/12 text-zinc-900 shadow-xs'
                        : 'bg-white/[0.08] border-white/[0.14] text-white shadow-[0_2px_10px_rgba(0,0,0,0.22)]'
                }`}
                title={groupName || t('nav.splitView', null, 'Split View')}
            >
                <SplitSquareHorizontal size={11} className="opacity-45 group-hover/split:opacity-100 group-hover/split:text-accent mx-1 shrink-0 transition-colors" />
                {Array.from({ length: slotCount }, (_, slotIdx) => {
                    const tabObj = slots[slotIdx];
                    const isSlotFocused = focusedSlotIdx === slotIdx;
                    const fUrl = tabObj ? getSafeFaviconUrl(tabObj.url, settings, 24) : null;
                    const label = tabObj
                        ? (tabObj.title || (tabObj.url && tabObj.url !== 'about:blank' ? tabObj.url.replace(/^https?:\/\//i, '') : t('nav.newTab', null, 'New Tab')))
                        : t('chrome.pickTab', null, 'Pick tab');

                    return (
                        <React.Fragment key={tabObj ? tabObj.id : `empty-slot-${slotIdx}`}>
                            {slotIdx > 0 && (
                                <span className={`w-px h-3.5 shrink-0 ${isBright ? 'bg-black/12' : 'bg-white/12'}`} />
                            )}
                            <div
                                data-top-tab-id={tabObj?.id}
                                onClick={(e) => {
                                    e.stopPropagation();
                                    setFocusedPane(paneKeys[slotIdx] || 'left');
                                    if (slotIdx === 0 && tabObj) handleSelectTab(tabObj);
                                }}
                                onAuxClick={(e) => {
                                    if (e.button === 1 && tabObj && activePopulatedCount > 1) {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        if (slotIdx === 0) toggleSplitView();
                                        else setSplitPaneTabId(slotIdx - 1, null);
                                        handleCloseTab(tabObj.id, e);
                                    }
                                }}
                                onContextMenu={(e) => {
                                    if (!tabObj) return;
                                    e.preventDefault();
                                    e.stopPropagation();
                                    setTabContextMenu({ x: e.clientX, y: e.clientY, tab: tabObj, spaceId: activeSpace });
                                }}
                                className={`group/pane relative flex items-center gap-1.5 h-full px-2 rounded-lg cursor-pointer transition-all max-w-[138px] min-w-[68px] ${
                                    isSlotFocused
                                        ? (isBright ? 'bg-black/[0.06] text-zinc-950 font-semibold' : 'bg-white/[0.13] text-white font-semibold')
                                        : (isBright ? 'hover:bg-black/[0.04] text-zinc-600 opacity-75 hover:opacity-100' : 'hover:bg-white/[0.07] text-white/70 opacity-70 hover:opacity-100')
                                }`}
                                title={label}
                            >
                                {isSlotFocused && (
                                    <span className="absolute bottom-0.5 left-2 right-2 h-[1.5px] rounded-full bg-accent/85 pointer-events-none" />
                                )}
                                {fUrl ? (
                                    <img src={fUrl} alt="" draggable={false} className="w-3.5 h-3.5 rounded-sm shrink-0 pointer-events-none" onError={(e) => { e.target.style.display = 'none'; }} />
                                ) : (
                                    <Globe size={11} className="shrink-0 opacity-60 pointer-events-none" />
                                )}
                                <span className="text-[11px] truncate min-w-0 flex-1">{label}</span>
                                {tabObj && activePopulatedCount > 1 && (
                                    <button
                                        type="button"
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            if (slotIdx === 0) {
                                                toggleSplitView();
                                            } else {
                                                setSplitPaneTabId(slotIdx - 1, null);
                                            }
                                            handleCloseTab(tabObj.id, e);
                                        }}
                                        className="opacity-0 group-hover/pane:opacity-80 hover:opacity-100! p-0.5 rounded-full hover:bg-white/15 cursor-pointer shrink-0"
                                        title={t('nav.closeTab', null, 'Close Tab')}
                                    >
                                        <X size={9} />
                                    </button>
                                )}
                            </div>
                        </React.Fragment>
                    );
                })}
                <div className="hidden group-hover/split:flex items-center gap-0.5 pl-0.5 pr-0.5 shrink-0">
                    {slotCount === 2 && (
                        <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); swapSplitPanes(); }}
                            className={`p-1 rounded-md opacity-70 hover:opacity-100 transition cursor-pointer ${
                                isBright ? 'hover:bg-black/10 text-zinc-700' : 'hover:bg-white/12 text-white/80'
                            }`}
                            title={t('chrome.swapPanesTooltip', null, 'Swap Split Panes')}
                        >
                            <ArrowLeftRight size={10} />
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); toggleSplitView(); }}
                        className={`p-1 rounded-md opacity-70 hover:opacity-100 transition cursor-pointer ${
                            isBright ? 'hover:bg-black/10 text-zinc-700' : 'hover:bg-white/12 text-white/80'
                        }`}
                        title={t('chrome.exitSplitViewTooltip', null, 'Exit Split View')}
                    >
                        <X size={10} />
                    </button>
                </div>
            </div>
        );
    };

    const renderTabStripItems = () => {
        const groupedTabIds = new Set();
        const anchorDescriptors = new Map();
        const topDescriptors = [];
        const regularIds = new Set(regularTabs.map(tb => tb.id));

        if (isSplitView) {
            const { slots, slotCount } = resolveSplitSlotTabs({
                spaceTabs: spaceTabs || [],
                isSplitView: true,
                splitOrientation,
                splitPaneTabIds,
                splitRightTabId
            });
            slots.slice(0, slotCount).filter(Boolean).forEach(tb => groupedTabIds.add(tb.id));
            const anchorTab = slots.slice(0, slotCount).find(tb => tb && regularIds.has(tb.id)) || null;
            const desc = {
                slots,
                slotCount,
                isParked: false,
                orientation: splitOrientation,
                groupId: activeSplitGroupId || 'active',
                groupName: activeSplitGroupName
            };
            if (anchorTab) {
                anchorDescriptors.set(anchorTab.id, [desc]);
            } else {
                topDescriptors.push(desc);
            }
        }

        const byId = new Map((spaceTabs || []).map(tb => [tb.id, tb]));
        for (const pg of parkedSplitGroups) {
            if (!pg || pg.space !== activeSpace) continue;
            const pOrientation = pg.orientation || 'horizontal';
            const pSlotCount = pOrientation === 'quad' ? 4 : 2;
            const pSlots = [
                byId.get(pg.primaryTabId) || null,
                ...(pg.paneTabIds || []).slice(0, 3).map(id => (id ? (byId.get(id) || null) : null))
            ];
            const populated = pSlots.slice(0, pSlotCount).filter(tb => tb && !groupedTabIds.has(tb.id));
            if (populated.length < 2 || !pSlots[0] || groupedTabIds.has(pSlots[0].id)) continue;
            populated.forEach(tb => groupedTabIds.add(tb.id));
            const anchorTab = populated.find(tb => regularIds.has(tb.id)) || null;
            const desc = {
                slots: pSlots,
                slotCount: pSlotCount,
                isParked: true,
                orientation: pOrientation,
                groupId: pg.id,
                groupName: pg.name || ''
            };
            if (anchorTab) {
                const prev = anchorDescriptors.get(anchorTab.id) || [];
                anchorDescriptors.set(anchorTab.id, [...prev, desc]);
            } else {
                topDescriptors.push(desc);
            }
        }

        if (groupedTabIds.size === 0) {
            return regularTabs.map(renderSingleTabChip);
        }

        return (
            <>
                {topDescriptors.map(renderSplitGroupChip)}
                {regularTabs.map((tab) => {
                    if (groupedTabIds.has(tab.id)) {
                        const list = anchorDescriptors.get(tab.id);
                        return list ? list.map(renderSplitGroupChip) : null;
                    }
                    return renderSingleTabChip(tab);
                })}
            </>
        );
    };

    const topBarElement = (
            <div
                id="qbrowse-topbar"
                onMouseEnter={isChromeHidden ? handleTopBarMouseEnter : undefined}
                onMouseLeave={isChromeHidden ? handleTopBarMouseLeave : undefined}
                onContextMenu={e => { e.preventDefault(); e.stopPropagation(); }}
                onDoubleClick={(e) => {
                    if (!e.target.closest('button, input, select, textarea, [data-no-drag], [data-top-tab-id]')) {
                        window.electronAPI?.maximize?.();
                    }
                }}
                className={`drag-region flex mx-0 ${
                    isChromeHidden
                        ? `fixed ${topBarPosition === 'bottom' ? 'bottom-3' : 'top-3'} left-4 right-4 z-[99990] ${uiScale === 'compact' ? 'my-0 h-[42px]' : 'my-0 h-[48px]'}`
                        : topBarPosition === 'bottom'
                            ? (uiScale === 'compact' ? 'mt-1.5 mb-0 h-[42px]' : 'mt-2.5 mb-0 h-[48px]')
                            : (uiScale === 'compact' ? 'mb-1.5 mt-0 h-[42px]' : 'mb-2.5 mt-0 h-[48px]')
                } z-50 items-center justify-between gap-2 px-2.5 ${radiusClass} transition-[background-color,border-color,box-shadow] duration-300 ${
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
                {/* LEFT CLUSTER: Window Controls + Nav + Compact Adaptive Omnibox */}
                <div style={{ WebkitAppRegion: 'no-drag' }} className="flex items-center gap-1.5 shrink-0">
                    <WindowControls
                        isBright={isBright}
                        frameCurvature={frameCurvature}
                        style={windowControlsStyle}
                        order={windowControlsOrder}
                        dockSide="left"
                        compact
                    />

                    {/* Compact Nav Pill */}
                    <div className={`flex items-center p-0.5 h-8 ${radiusClass} ${isBright ? 'liquid-pill-bright' : 'liquid-pill-dark'} shrink-0`}>
                        <button
                            type="button"
                            onClick={(e) => (e.ctrlKey || e.metaKey) ? (e.preventDefault(), e.stopPropagation(), handleHistoryNewTab(-1)) : handleBack(e)}
                            onMouseDown={(e) => { if (e.button === 1) e.preventDefault(); }}
                            onAuxClick={(e) => { if (e.button === 1 && canGoBack) { e.preventDefault(); e.stopPropagation(); handleHistoryNewTab(-1); } }}
                            disabled={!canGoBack}
                            className={`w-6 h-6 flex items-center justify-center rounded-full transition-all ${canGoBack
                                ? (isBright ? 'text-zinc-700 hover:bg-black/[0.06] cursor-pointer' : 'text-white/80 hover:bg-white/15 cursor-pointer')
                                : (isBright ? 'text-zinc-400/45 pointer-events-none' : 'text-white/20 pointer-events-none')}`}
                            title={t('chrome.backTooltip', null, 'Back (Alt+Left)')}
                        >
                            <ChevronLeft size={14} strokeWidth={2} />
                        </button>
                        <button
                            type="button"
                            onClick={(e) => (e.ctrlKey || e.metaKey) ? (e.preventDefault(), e.stopPropagation(), handleHistoryNewTab(1)) : handleForward(e)}
                            onMouseDown={(e) => { if (e.button === 1) e.preventDefault(); }}
                            onAuxClick={(e) => { if (e.button === 1 && canGoForward) { e.preventDefault(); e.stopPropagation(); handleHistoryNewTab(1); } }}
                            disabled={!canGoForward}
                            className={`w-6 h-6 flex items-center justify-center rounded-full transition-all ${canGoForward
                                ? (isBright ? 'text-zinc-700 hover:bg-black/[0.06] cursor-pointer' : 'text-white/80 hover:bg-white/15 cursor-pointer')
                                : (isBright ? 'text-zinc-400/45 pointer-events-none' : 'text-white/20 pointer-events-none')}`}
                            title={t('chrome.forwardTooltip', null, 'Forward (Alt+Right)')}
                        >
                            <ChevronRight size={14} strokeWidth={2} />
                        </button>
                        <button
                            type="button"
                            onClick={() => refresh()}
                            className={`w-6 h-6 flex items-center justify-center rounded-full transition-all cursor-pointer ${isBright ? 'text-zinc-700 hover:bg-black/[0.06]' : 'text-white/80 hover:bg-white/15'}`}
                            title={t('chrome.reloadTooltip', null, 'Reload (Ctrl+R)')}
                        >
                            <RefreshCw size={12} strokeWidth={2} className={isRefreshing ? 'animate-spin text-accent' : ''} />
                        </button>
                    </div>

                    {/* Compact Adaptive Omnibox */}
                    <div className={`transition-all duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                        isTopBarOmniboxActive ? 'w-[280px] xl:w-[380px]' : 'w-[170px] lg:w-[215px] xl:w-[250px]'
                    }`}>
                        <TopBarMiniOmnibox />
                    </div>
                </div>

                {/* CENTER STRIP: Pinned Apps + Horizontal Scrollable Tab Strip + New Tab */}
                <div style={{ WebkitAppRegion: 'no-drag' }} className="flex-1 min-w-0 flex items-center gap-1.5">
                    {/* Pinned Apps Strip */}
                    {spacePins.length > 0 && (
                        <div className="flex items-center gap-1 shrink-0">
                            {spacePins.map((pin) => {
                                const pinTabs = (spaceTabs || []).filter(tb => isTabForPin(tb, pin));
                                const hasActiveTab = isSplitView
                                    ? Boolean(focusedSlotTab && isTabForPin(focusedSlotTab, pin))
                                    : pinTabs.some(tb => tb.active);
                                const isAudible = pinTabs.some(tb => tb.isAudioPlaying || tb.isAudible);
                                const isGitHubPin = pin.domain && pin.domain.toLowerCase().includes('github.com');

                                return (
                                    <button
                                        key={pin.id}
                                        type="button"
                                        draggable
                                        onDragStart={(e) => {
                                            e.stopPropagation();
                                            if (ghHoverTimeoutRef.current) clearTimeout(ghHoverTimeoutRef.current);
                                            if (isGitHubPin) useGitHubStore.getState().closeHoverGlance();
                                            setDraggedPinId(pin.id);
                                            if (e.dataTransfer) {
                                                e.dataTransfer.setData('application/qbrowse-pinned-app', pin.id);
                                                e.dataTransfer.effectAllowed = 'move';
                                            }
                                        }}
                                        onDragOver={(e) => {
                                            if (!e.dataTransfer?.types?.includes('application/qbrowse-pinned-app') && !draggedPinId) return;
                                            e.preventDefault();
                                            e.stopPropagation();
                                            if (dragOverPinId !== pin.id) setDragOverPinId(pin.id);
                                        }}
                                        onDragLeave={() => { if (dragOverPinId === pin.id) setDragOverPinId(null); }}
                                        onDrop={(e) => {
                                            const srcId = e.dataTransfer?.getData('application/qbrowse-pinned-app') || draggedPinId;
                                            if (!srcId) return;
                                            e.preventDefault();
                                            e.stopPropagation();
                                            setDraggedPinId(null);
                                            setDragOverPinId(null);
                                            useTabStore.getState().reorderPinnedTabs?.(srcId, pin.id, activeSpace);
                                        }}
                                        onDragEnd={() => { setDraggedPinId(null); setDragOverPinId(null); }}
                                        onClick={(e) => {
                                            if (isGitHubPin) useGitHubStore.getState().closeHoverGlance();
                                            const rect = e.currentTarget.getBoundingClientRect();
                                            activatePinnedApp(pin, rect, { forceNew: e.ctrlKey || e.metaKey });
                                        }}
                                        onContextMenu={(e) => {
                                            e.preventDefault();
                                            e.stopPropagation();
                                            if (isGitHubPin) useGitHubStore.getState().closeHoverGlance();
                                            setPinnedContextMenu({ x: e.clientX, y: e.clientY, pin });
                                        }}
                                        onMouseEnter={(e) => {
                                            if (isGitHubPin) {
                                                useGitHubStore.getState().cancelCloseHoverGlance();
                                                const rect = e.currentTarget.getBoundingClientRect();
                                                if (ghHoverTimeoutRef.current) clearTimeout(ghHoverTimeoutRef.current);
                                                ghHoverTimeoutRef.current = setTimeout(() => openHoverGlance(rect), 240);
                                            }
                                        }}
                                        onMouseLeave={() => {
                                            if (ghHoverTimeoutRef.current) clearTimeout(ghHoverTimeoutRef.current);
                                            if (isGitHubPin) useGitHubStore.getState().scheduleCloseHoverGlance(180);
                                        }}
                                        className={`relative w-7 h-7 ${pillBtnRadius} border flex items-center justify-center transition-all duration-150 cursor-pointer shrink-0 ${
                                            draggedPinId === pin.id ? 'opacity-45 scale-95' : ''
                                        } ${
                                            dragOverPinId === pin.id && draggedPinId !== pin.id
                                                ? 'bg-accent/14 border-accent/45 shadow-[0_0_12px_rgba(var(--accent-rgb),0.18),inset_0_1px_0_rgba(255,255,255,0.2)] scale-[1.03]'
                                                : ''
                                        } ${hasActiveTab
                                            ? 'bg-accent/20 border-accent/60 shadow-[0_0_8px_var(--accent-20)]'
                                            : (isBright ? 'bg-black/[0.04] hover:bg-black/[0.08] border-black/10' : 'bg-white/[0.05] hover:bg-white/10 border-white/10')}`}
                                        title={pin.title}
                                    >
                                        {getSafeFaviconUrl(pin.domain, settings, 32) ? (
                                            <img
                                                src={getSafeFaviconUrl(pin.domain, settings, 32)}
                                                alt={pin.title}
                                                draggable={false}
                                                className="w-3.5 h-3.5 rounded-sm pointer-events-none"
                                                onError={(e) => { e.target.style.display = 'none'; }}
                                            />
                                        ) : (
                                            <Globe size={13} className="opacity-70 pointer-events-none" />
                                        )}
                                        {isAudible && (
                                            <span className="absolute -top-0.5 -left-0.5 w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                                        )}
                                        {pinTabs.length > 0 && (
                                            <span className={`absolute bottom-0.5 w-1 h-1 rounded-full ${hasActiveTab ? 'bg-accent' : 'bg-white/50'}`} />
                                        )}
                                    </button>
                                );
                            })}
                            <div className={`w-px h-4 mx-0.5 ${isBright ? 'bg-black/10' : 'bg-white/10'}`} />
                        </div>
                    )}

                    {/* Horizontal Scrollable Tab Strip (with Split Screen Tab Groups) */}
                    <div
                        ref={tabScrollerRef}
                        role="tablist"
                        aria-label={t('chrome.openTabsLabel', null, 'Open tabs')}
                        onWheel={(e) => {
                            if (tabScrollerRef.current && Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
                                tabScrollerRef.current.scrollLeft += e.deltaY;
                            }
                        }}
                        className="top-tab-scroller flex-1 min-w-0 flex items-center gap-1 overflow-x-auto hide-scroll py-0.5"
                    >
                        {renderTabStripItems()}
                    </div>

                    {/* New Tab "+" Button */}
                    <button
                        type="button"
                        onClick={() => handleNewTab()}
                        onMouseDown={(e) => { if (e.button === 1) e.preventDefault(); }}
                        onAuxClick={(e) => { if (e.button === 1) { e.preventDefault(); e.stopPropagation(); handleNewTab('about:blank', false); } }}
                        className={`w-7 h-7 ${pillBtnRadius} flex items-center justify-center border transition-all active:scale-90 cursor-pointer shrink-0 ${
                            isBright ? 'bg-black/[0.04] hover:bg-black/[0.08] border-black/10 text-zinc-700' : 'bg-white/[0.05] hover:bg-white/12 border-white/10 text-white/80'
                        }`}
                        title={t('chrome.newTabTooltip', null, 'New Tab (Ctrl+T)')}
                    >
                        <Plus size={13} strokeWidth={2.2} />
                    </button>
                </div>

                {/* RIGHT CLUSTER: Spaces Pill + Extensions/Tools Hub + Profile/History/Settings */}
                <div style={{ WebkitAppRegion: 'no-drag' }} className="flex items-center gap-1.5 shrink-0">
                    {/* Spaces Switcher Pill */}
                    <button
                        ref={spacesBtnRef}
                        type="button"
                        onClick={handleOpenSpacesMenu}
                        className={`h-8 px-2.5 ${radiusClass} border flex items-center gap-1.5 text-[11px] font-semibold transition-all active:scale-95 cursor-pointer shrink-0 ${
                            activeSpace === 'ghost'
                                ? 'bg-purple-500/20 border-purple-400/40 text-purple-300'
                                : activeSpace === 'tor'
                                    ? 'bg-purple-500/25 border-purple-400/50 text-purple-200'
                                    : (isBright ? 'bg-black/[0.04] hover:bg-black/[0.08] border-black/10 text-zinc-800' : 'bg-white/[0.06] hover:bg-white/12 border-white/10 text-white/90')
                        }`}
                        title={t('chrome.switchWorkspaceTooltip', null, 'Switch Workspace')}
                    >
                        <SpaceIcon size={12} className={activeSpace === 'ghost' || activeSpace === 'tor' ? 'text-purple-300' : 'text-accent'} />
                        <span className="max-w-[78px] truncate hidden md:inline">{currentSpaceLabel}</span>
                        <ChevronDown size={11} className="opacity-65" />
                    </button>

                    {/* Extensions & Tools Hub (keeps #tour-*-trigger IDs for usePopoverAnchor) */}
                    {!(isRightPanelOpen && toolHubPosition === 'right') && (
                        <div
                            id="qbrowse-extensions-hub"
                            onContextMenu={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                const x = Math.min(e.clientX, window.innerWidth - 250);
                                const y = Math.min(e.clientY, window.innerHeight - 280);
                                useUIStore.getState().setTopBarContextMenu({ x, y, isHubGeneral: true });
                            }}
                            className={`flex items-center gap-0.5 h-8 ${radiusClass} px-1.5 ${isBright ? 'liquid-pill-bright' : 'liquid-pill-dark'}`}
                        >
                            {pinnedExtensions.map((ext) => {
                                const badgeText = extActionStates?.[ext.id]?.badgeText;
                                const isExtOpen = activePopover === 'extensions' && activePopupExtId === ext.id;
                                const extIcon = ext.iconDataUrl || ext.iconUrl;
                                return (
                                    <button
                                        id={`tour-pinned-ext-${ext.id}`}
                                        key={`pinned-ext-${ext.id}`}
                                        type="button"
                                        onClick={() => {
                                            if (isExtOpen) togglePopover('extensions');
                                            else {
                                                openExtensionPopup(ext.id);
                                                if (activePopover !== 'extensions') togglePopover('extensions');
                                            }
                                        }}
                                        className={`relative p-1 rounded-full transition cursor-pointer ${isExtOpen ? 'bg-accent/20 text-accent' : (isBright ? 'text-zinc-700 hover:bg-black/10' : 'text-white/80 hover:bg-white/10')}`}
                                        title={ext.name || ext.id}
                                    >
                                        {extIcon ? <img src={extIcon} alt="" className="w-3.5 h-3.5 rounded-sm object-contain" /> : <Puzzle size={13} />}
                                        {badgeText && (
                                            <span className="absolute -top-0.5 -right-0.5 px-1 min-w-[12px] h-[12px] rounded-full bg-accent text-black text-[8px] font-bold leading-[12px] text-center">
                                                {badgeText}
                                            </span>
                                        )}
                                    </button>
                                );
                            })}
                            {hasExtensions && (
                                <button
                                    id="tour-extensions-trigger"
                                    type="button"
                                    onClick={() => { if (activePopover !== 'extensions') closeExtensionPopup(); togglePopover('extensions'); }}
                                    onContextMenu={(e) => handleIconContextMenu(e, 'extensions', t('chrome.extensionsLabel', null, 'Extensions'))}
                                    className={`p-1 rounded-full transition cursor-pointer ${activePopover === 'extensions' && !activePopupExtId ? 'bg-accent/20 text-accent' : (isBright ? 'text-zinc-700 hover:bg-black/10' : 'text-white/65 hover:text-white hover:bg-white/10')}`}
                                    title={t('chrome.extensionsTooltip', null, 'Extensions')}
                                >
                                    <Puzzle size={13} />
                                </button>
                            )}
                            {hasSplitView && (
                                <button
                                    id="tour-splitview-trigger"
                                    type="button"
                                    onClick={() => toggleSplitView()}
                                    onContextMenu={(e) => handleIconContextMenu(e, 'splitview', t('nav.splitView', null, 'Split View'))}
                                    className={`hidden xl:flex p-1 rounded-full transition cursor-pointer ${isSplitView ? 'text-accent bg-accent/15' : (isBright ? 'text-zinc-600 hover:bg-black/5' : 'text-white/60 hover:text-white')}`}
                                    title={t('chrome.splitViewTooltip', null, 'Split View')}
                                >
                                    <SplitSquareHorizontal size={13} />
                                </button>
                            )}
                            {hasTheme && (
                                <button
                                    id="tour-darkmode-trigger"
                                    type="button"
                                    onClick={() => togglePopover('darkmode')}
                                    onContextMenu={(e) => handleIconContextMenu(e, 'theme', t('chrome.themeSmartDarkLabel', null, 'Theme & Smart Dark'))}
                                    className={`p-1 rounded-full transition cursor-pointer ${activePopover === 'darkmode' || !isBright ? 'bg-indigo-500/20 text-indigo-400' : 'text-zinc-700 hover:bg-black/10'}`}
                                    title={t('chrome.themeSmartDarkTooltip', null, 'Theme & Smart Dark')}
                                >
                                    {!isBright ? <Moon size={13} className="fill-current" /> : <Sun size={13} className="text-amber-600" />}
                                </button>
                            )}
                            {hasShield && (
                                <button
                                    id="tour-shield-trigger"
                                    type="button"
                                    onClick={() => togglePopover('adblock')}
                                    onContextMenu={(e) => handleIconContextMenu(e, 'shield', t('chrome.qshieldLabel', null, 'QShield Tracker Blocker'))}
                                    className={`flex items-center gap-1 px-1.5 py-1 rounded-full transition cursor-pointer ${isAdblockActive ? 'text-emerald-400 hover:bg-emerald-500/10' : 'text-white/35 hover:bg-white/10'}`}
                                    title={t('chrome.qshieldLabel', null, 'QShield Tracker Blocker')}
                                >
                                    <ShieldCheck size={13} />
                                    {isAdblockActive && adblockStats?.blockedCount > 0 && (
                                        <span className="text-[10px] font-mono font-bold hidden xl:inline">{formatCompactNumber(adblockStats.blockedCount)}</span>
                                    )}
                                </button>
                            )}
                            {hasMedia && (
                                <button
                                    id="tour-media-trigger"
                                    type="button"
                                    onClick={() => togglePopover('media')}
                                    onContextMenu={(e) => handleIconContextMenu(e, 'media', t('chrome.mediaControlLabel', null, 'Media Controls'))}
                                    className={`hidden xl:flex p-1 rounded-full transition cursor-pointer ${activePopover === 'media' ? 'bg-accent/20 text-accent' : (isBright ? 'text-zinc-600 hover:bg-black/5' : 'text-white/60 hover:text-white')}`}
                                    title={t('chrome.mediaControlLabel', null, 'Media Controls')}
                                >
                                    <Music size={13} />
                                </button>
                            )}
                            {hasDownloads && (
                                <button
                                    id="tour-downloads-trigger"
                                    type="button"
                                    onClick={() => togglePopover('downloads')}
                                    onContextMenu={(e) => handleIconContextMenu(e, 'downloads', t('nav.downloads', null, 'Downloads'))}
                                    className={`p-1 rounded-full transition cursor-pointer ${activePopover === 'downloads' ? 'bg-accent/20 text-accent' : (isBright ? 'text-zinc-600 hover:bg-black/5' : 'text-white/60 hover:text-white')}`}
                                    title={t('nav.downloads', null, 'Downloads')}
                                >
                                    <Download size={13} />
                                </button>
                            )}
                            {hasTor && (
                                <button
                                    id="tour-tor-trigger"
                                    type="button"
                                    onClick={() => togglePopover('tor')}
                                    onContextMenu={(e) => handleIconContextMenu(e, 'tor', t('chrome.torNetwork', null, 'Tor Network'))}
                                    className={`hidden lg:flex p-1 rounded-full transition cursor-pointer ${torStatus === 'connected' ? 'text-purple-400 bg-purple-500/15' : (isBright ? 'text-zinc-600 hover:bg-black/5' : 'text-white/60 hover:text-white')}`}
                                    title={t('chrome.torNetwork', null, 'Tor Network')}
                                >
                                    <Shield size={13} />
                                </button>
                            )}
                            {hasVault && (
                                <button
                                    id="tour-vault-trigger"
                                    type="button"
                                    onClick={() => {
                                        if (vaultProvider && vaultProvider.startsWith('ext:')) {
                                            const extId = vaultProvider.slice(4);
                                            openExtensionPopup(extId);
                                            if (activePopover !== 'extensions') togglePopover('extensions');
                                        } else {
                                            togglePopover('vault');
                                        }
                                    }}
                                    onContextMenu={(e) => handleIconContextMenu(e, 'vault', 'QVault')}
                                    className={`p-1 rounded-full transition cursor-pointer ${activePopover === 'vault' ? 'bg-accent/20 text-accent' : (isBright ? 'text-zinc-600 hover:bg-black/5' : 'text-white/60 hover:text-white')}`}
                                    title="QVault"
                                >
                                    <Lock size={13} />
                                </button>
                            )}
                        </div>
                    )}

                    {/* Profile + History + Settings */}
                    <div className="flex items-center gap-1 shrink-0">
                        <button
                            type="button"
                            onClick={() => togglePopover('user')}
                            className={`w-7 h-7 rounded-full flex items-center justify-center border transition-all active:scale-90 cursor-pointer relative ${
                                activePopover === 'user' || activePopover === 'userProfile'
                                    ? 'bg-accent/20 border-accent text-accent shadow-[0_0_8px_var(--accent-30)]'
                                    : (isBright ? 'bg-white/75 border-black/15 text-zinc-800' : 'bg-white/10 border-white/20 text-white/85')
                            }`}
                            style={{ borderColor: activeProfile?.color || '#d4bc94' }}
                            title={activeProfile?.name || 'Profile'}
                        >
                            {activeProfile?.avatarUrl ? (
                                <img src={activeProfile.avatarUrl} alt="" className={`w-full h-full rounded-full ${activeProfile?.avatarFit === 'contain' ? 'object-contain' : 'object-cover'}`} onError={(e) => { e.target.style.display = 'none'; }} />
                            ) : (
                                renderProfileAvatar(activeProfile?.avatar, 12, isBright ? 'text-zinc-900' : 'text-white', activeProfile?.name)
                            )}
                            {syncUser && (
                                <span className={`absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full border border-black ${
                                    isSyncing ? 'bg-blue-400 animate-ping' : syncStatus === 'synced' ? 'bg-emerald-400' : 'bg-white/40'
                                }`} />
                            )}
                        </button>
                        <button
                            type="button"
                            onClick={() => openModal('history')}
                            className={`p-1.5 rounded-full transition cursor-pointer ${isBright ? 'text-zinc-600 hover:text-zinc-950 hover:bg-black/[0.06]' : 'text-white/70 hover:text-white hover:bg-white/10'}`}
                            title={t('nav.history', null, 'History')}
                        >
                            <Clock size={14} />
                        </button>
                        <button
                            type="button"
                            onClick={() => openModal('settings')}
                            className={`p-1.5 rounded-full transition cursor-pointer ${isBright ? 'text-zinc-600 hover:text-zinc-950 hover:bg-black/[0.06]' : 'text-white/70 hover:text-white hover:bg-white/10'}`}
                            title={t('nav.settings', null, 'Settings')}
                        >
                            <Settings size={14} />
                        </button>
                    </div>
                </div>
            </div>
    );

    return (
        <>
            {isChromeHidden
                ? (typeof document !== 'undefined' ? createPortal(topBarElement, document.body) : topBarElement)
                : (
                    <div
                        onMouseEnter={handleTopBarMouseEnter}
                        onMouseLeave={handleTopBarMouseLeave}
                        className="relative z-[60] mt-0 pointer-events-auto"
                    >
                        {topBarElement}
                    </div>
                )}

            {/* Spaces Switcher Portaled Popover */}
            {spacesMenuOpen && typeof document !== 'undefined' && createPortal(
                <div className="fixed inset-0 z-[99992] select-none" onClick={() => setSpacesMenuOpen(false)}>
                    <div
                        style={{ top: `${spacesMenuPos.top}px`, left: `${spacesMenuPos.left}px`, ...getLiquidGlassInlineStyle(isBright) }}
                        onClick={(e) => e.stopPropagation()}
                        className={`fixed w-52 animate-pop-in ${getLiquidGlassMenuClasses(isBright)}`}
                    >
                        <div className={`px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider ${isBright ? 'text-zinc-500' : 'text-white/45'}`}>
                            {t('chrome.workspacesLabel', null, 'Workspaces')}
                        </div>
                        {customSpaces.map((sp) => {
                            const Icon = (sp.icon && SPACE_ICONS[sp.icon]) || Layers;
                            const isSelected = activeSpace === sp.id;
                            const name = sp.id === 'personal' && sp.name === 'Personal'
                                ? t('nav.personal', null, 'Personal')
                                : sp.id === 'work' && sp.name === 'Work'
                                    ? t('nav.work', null, 'Work')
                                    : sp.name;
                            return (
                                <button
                                    key={sp.id}
                                    type="button"
                                    onClick={() => { setActiveSpace(sp.id); setSpacesMenuOpen(false); }}
                                    className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-medium transition cursor-pointer ${
                                        isSelected
                                            ? 'bg-accent/20 text-accent font-semibold'
                                            : (isBright ? 'text-zinc-800 hover:bg-black/[0.06]' : 'text-white/85 hover:bg-white/10')
                                    }`}
                                >
                                    <Icon size={13} className={isSelected ? 'text-accent' : 'opacity-70'} />
                                    <span className="truncate flex-1 text-left">{name}</span>
                                </button>
                            );
                        })}
                        <div className={`my-1 border-t ${isBright ? 'border-black/[0.08]' : 'border-white/[0.08]'}`} />
                        <button
                            type="button"
                            onClick={() => { setActiveSpace('ghost'); setSpacesMenuOpen(false); }}
                            className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-medium transition cursor-pointer ${
                                activeSpace === 'ghost'
                                    ? 'bg-purple-500/20 text-purple-300 font-semibold'
                                    : (isBright ? 'text-zinc-800 hover:bg-black/[0.06]' : 'text-white/85 hover:bg-white/10')
                            }`}
                        >
                            <Ghost size={13} className="text-purple-400" />
                            <span>{t('nav.ghost', null, 'Ghost')}</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => { setActiveSpace('tor'); setSpacesMenuOpen(false); }}
                            className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-medium transition cursor-pointer ${
                                activeSpace === 'tor'
                                    ? 'bg-purple-500/25 text-purple-200 font-semibold'
                                    : (isBright ? 'text-zinc-800 hover:bg-black/[0.06]' : 'text-white/85 hover:bg-white/10')
                            }`}
                        >
                            <Shield size={13} className="text-purple-300" />
                            <span>{t('nav.tor', null, 'Tor')}</span>
                        </button>
                        <div className={`my-1 border-t ${isBright ? 'border-black/[0.08]' : 'border-white/[0.08]'}`} />
                        <button
                            type="button"
                            onClick={() => { setSpacesMenuOpen(false); openSettings('spaces'); }}
                            className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl text-[11px] font-medium transition cursor-pointer ${
                                isBright ? 'text-zinc-600 hover:text-zinc-950 hover:bg-black/[0.05]' : 'text-white/60 hover:text-white hover:bg-white/10'
                            }`}
                        >
                            <Settings size={12} />
                            <span>{t('chrome.manageSpaces', null, 'Manage Spaces...')}</span>
                        </button>
                    </div>
                </div>,
                document.body
            )}
        </>
    );
}
