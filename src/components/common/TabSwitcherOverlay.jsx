import React, { useState, useEffect, useRef } from 'react';
import {
    Globe, Volume2, Ghost, Layers, ArrowRight, SplitSquareHorizontal, SplitSquareVertical, LayoutGrid,
    User, Briefcase, Code, Rocket, Compass, Bookmark, Sparkles, Coffee, Folder, Terminal, Shield, Heart
} from 'lucide-react';
import useUIStore, { getAnimationTimeout } from '../../store/useUIStore';
import useTabStore from '../../store/useTabStore';
import { useTranslation } from '../../i18n/index';
import { getSafeFaviconUrl } from '../../utils/networkPrivacy';
import { shouldConfirmSwitcherOnKeyUp } from '../../utils/tabSwitcherHelpers';

const SPACE_ICONS = {
    User,
    Layers,
    Briefcase,
    Code,
    Rocket,
    Compass,
    Bookmark,
    Sparkles,
    Globe,
    Coffee,
    Folder,
    Terminal,
    Shield,
    Heart
};

export default function TabSwitcherOverlay() {
    const { t } = useTranslation();
    const showSwitcher = useUIStore(state => state.showSwitcher);
    const showSwitcherUI = useUIStore(state => state.showSwitcherUI);
    const switcherIndex = useUIStore(state => state.switcherIndex);
    const switcherTabs = useUIStore(state => state.switcherTabs);
    const cycleSwitcher = useUIStore(state => state.cycleSwitcher);
    const confirmSwitcher = useUIStore(state => state.confirmSwitcher);
    const cancelSwitcher = useUIStore(state => state.cancelSwitcher);
    const setSwitcherIndex = useUIStore(state => state.setSwitcherIndex);
    const theme = useUIStore(state => state.theme);
    const settings = useUIStore(state => state.settings);
    const activeSpace = useTabStore(state => state.activeSpace);
    const isBright = theme === 'light' && activeSpace !== 'ghost' && activeSpace !== 'tor';

    const isVisual = settings?.visualTabSwitcher !== false;

    const [displayed, setDisplayed] = useState(false);
    const [isClosing, setIsClosing] = useState(false);
    const closeTimerRef = useRef(null);

    const isActuallyOpen = Boolean(isVisual && showSwitcher && showSwitcherUI && switcherTabs && switcherTabs.length > 0);

    useEffect(() => {
        if (isActuallyOpen) {
            if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
            setDisplayed(true);
            setIsClosing(false);
        } else if (displayed && !isClosing) {
            setIsClosing(true);
            const timeout = getAnimationTimeout(70);
            closeTimerRef.current = setTimeout(() => {
                setDisplayed(false);
                setIsClosing(false);
            }, timeout);
        }
        return () => {
            if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
        };
    }, [isActuallyOpen]);

    useEffect(() => {
        if (!isVisual || !showSwitcher || !showSwitcherUI) return;

        const handleKeyDown = (e) => {
            if (e.key === 'ArrowRight') {
                e.preventDefault();
                cycleSwitcher(1);
            } else if (e.key === 'ArrowLeft') {
                e.preventDefault();
                cycleSwitcher(-1);
            } else if (e.key === 'Enter') {
                e.preventDefault();
                confirmSwitcher();
            } else if (e.key === 'Escape') {
                e.preventDefault();
                cancelSwitcher();
            } else if (
                e.key !== 'Tab' &&
                e.key !== 'Control' &&
                e.key !== 'Shift' &&
                e.key !== 'Meta' &&
                e.key !== 'Alt'
            ) {
                confirmSwitcher();
            }
        };

        const handleKeyUp = (e) => {
            if (shouldConfirmSwitcherOnKeyUp(e)) {
                confirmSwitcher();
            }
        };

        const handlePointerMove = (e) => {
            if (e.ctrlKey || e.metaKey) return;
            const { switcherStartTime } = useUIStore.getState();
            if (Date.now() - (switcherStartTime || 0) > 120) {
                confirmSwitcher();
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        window.addEventListener('keyup', handleKeyUp, true);
        window.addEventListener('pointermove', handlePointerMove, { passive: true });
        return () => {
            window.removeEventListener('keydown', handleKeyDown);
            window.removeEventListener('keyup', handleKeyUp, true);
            window.removeEventListener('pointermove', handlePointerMove);
        };
    }, [showSwitcher, showSwitcherUI, cycleSwitcher, confirmSwitcher, cancelSwitcher]);

    if (!isVisual || (!displayed && !isActuallyOpen)) {
        return null;
    }

    const CARD_WIDTH = 540;
    const CARD_GAP = 32;
    const TOTAL_STEP = CARD_WIDTH + CARD_GAP;

    const customSpaces = settings?.customSpaces || [
        { id: 'personal', name: 'Personal', icon: 'User' },
        { id: 'work', name: 'Work', icon: 'Layers' }
    ];
    const currentSpaceObj = customSpaces.find(s => s.id === activeSpace);
    const SpaceIcon = activeSpace === 'ghost'
        ? Ghost
        : activeSpace === 'tor'
            ? Shield
            : (currentSpaceObj?.icon && SPACE_ICONS[currentSpaceObj.icon]) || Layers;

    const spaceLabel = activeSpace === 'ghost'
        ? t('chrome.switcherGhostSpace', null, 'Incognito / Ghost Space')
        : activeSpace === 'tor'
            ? t('chrome.torNetwork', null, 'Tor Network')
            : currentSpaceObj
                ? (currentSpaceObj.id === 'personal' && currentSpaceObj.name === 'Personal'
                    ? t('chrome.personalSpace', null, 'Personal Space')
                    : currentSpaceObj.id === 'work' && currentSpaceObj.name === 'Work'
                        ? t('chrome.workSpace', null, 'Work Space')
                        : currentSpaceObj.name)
                : t('chrome.personalSpace', null, 'Personal Space');

    return (
        <div 
            className={`fixed inset-0 z-[60000] flex flex-col items-center justify-center ${
                isBright ? 'bg-black/20 backdrop-blur-md' : 'bg-black/50 backdrop-blur-md'
            } select-none overflow-hidden ${
                isClosing ? 'pointer-events-none opacity-0' : 'animate-fade-in'
            }`}
            style={{
                transition: isClosing ? 'opacity 70ms ease-out' : undefined,
                willChange: 'opacity'
            }}
            onClick={confirmSwitcher}
        >
            {/* Top Indicator Header */}
            <div className="absolute top-12 flex flex-col items-center gap-2 pointer-events-none animate-fade-in">
                <div className={`flex items-center gap-2 px-4 py-1.5 rounded-full ${isBright ? 'bg-white/85 border-white/70 shadow-lg text-zinc-900' : 'bg-white/[0.08] border-white/10 text-white'} backdrop-blur-xl`}>
                    <SpaceIcon
                        size={15}
                        className={activeSpace === 'ghost' ? 'text-purple-400' : activeSpace === 'tor' ? 'text-purple-300' : 'text-accent'}
                    />
                    <span className={`${isBright ? 'text-zinc-900' : 'text-white/90'} text-xs font-semibold tracking-wide`}>{spaceLabel}</span>
                    <span className={`w-1 h-1 rounded-full ${isBright ? 'bg-zinc-400' : 'bg-white/30'} mx-1`}></span>
                    <span className={`${isBright ? 'text-zinc-600' : 'text-white/50'} text-xs font-mono`}>
                        {switcherIndex + 1} / {switcherTabs.length}
                    </span>
                    <span className={`w-1 h-1 rounded-full ${isBright ? 'bg-zinc-400' : 'bg-white/30'} mx-1`}></span>
                    <span className={`text-[10px] font-semibold tracking-wider uppercase px-2 py-0.5 rounded-full ${
                        isBright 
                            ? 'bg-black/[0.06] text-zinc-700' 
                            : 'bg-white/[0.08] text-white/70'
                    }`}>
                        {(settings?.tabSwitcherOrder || 'mru') === 'sidebar'
                            ? t('chrome.switcherOrderSidebar', null, 'Sidebar Order')
                            : t('chrome.switcherOrderMru', null, 'Recently Used')}
                    </span>
                </div>
            </div>

            {/* Centered Carousel Track */}
            <div className="relative w-full h-[370px] md:h-[400px] flex items-center">
                <div 
                    className="absolute flex items-center top-0 bottom-0"
                    style={{
                        transform: `translateX(calc(50vw - ${switcherIndex * TOTAL_STEP + CARD_WIDTH / 2}px))`,
                        transition: 'transform 0.14s cubic-bezier(0.16, 1, 0.3, 1)',
                        willChange: 'transform'
                    }}
                >
                    {switcherTabs.map((tab, idx) => {
                        const isSelected = idx === switcherIndex;
                        const offset = idx - switcherIndex;
                        const distance = Math.abs(offset);
                        const scale = isSelected ? 1.02 : (distance === 1 ? 0.94 : Math.max(0.88, 0.94 - (distance - 1) * 0.04));
                        const opacity = isSelected ? 1 : Math.max(0.70, 0.90 - distance * 0.10);

                        return (
                            <div
                                key={tab.id || idx}
                                onClick={(e) => {
                                    e.stopPropagation();
                                    setSwitcherIndex(idx);
                                    confirmSwitcher();
                                }}
                                className={`shrink-0 aspect-[16/10] tab-switcher-card ${
                                    isBright 
                                        ? 'bg-white/85 backdrop-blur-3xl border text-zinc-900 shadow-[0_20px_50px_rgba(0,0,0,0.14)]' 
                                        : 'bg-[#141418] border text-white shadow-2xl'
                                } rounded-2xl overflow-hidden cursor-pointer flex flex-col relative group ${
                                    isSelected 
                                        ? 'border-accent shadow-[0_0_40px_rgba(99,102,241,0.35)] ring-2 ring-accent/40' 
                                        : (isBright ? 'border-white/70 hover:border-black/20' : 'border-white/10 hover:border-white/20')
                                }`}
                                style={{
                                    width: `${CARD_WIDTH}px`,
                                    marginRight: `${CARD_GAP}px`,
                                    transform: `scale(${scale})`,
                                    opacity,
                                    zIndex: isSelected ? 50 : 40 - distance,
                                    transition: 'transform 0.14s cubic-bezier(0.16, 1, 0.3, 1), opacity 0.14s ease-out, border-color 0.12s ease-out, box-shadow 0.12s ease-out',
                                    willChange: 'transform, opacity'
                                }}
                            >
                                {/* Card Title Header */}
                                <div className={`h-10 ${isBright ? 'bg-white/90 border-b border-black/5' : 'bg-black/50 border-b border-white/10'} flex items-center px-4 justify-between shrink-0`}>
                                    <div className="flex items-center gap-2.5 min-w-0 pr-2">
                                        {tab.isSplitGroupEntry ? (
                                            <div className="flex items-center gap-1 shrink-0">
                                                {tab.splitOrientation === 'quad' ? (
                                                    <LayoutGrid size={13} className="text-accent" />
                                                ) : tab.splitOrientation === 'vertical' ? (
                                                    <SplitSquareVertical size={13} className="text-accent" />
                                                ) : (
                                                    <SplitSquareHorizontal size={13} className="text-accent" />
                                                )}
                                                <div className="flex -space-x-1">
                                                    {(tab.splitMemberTabs || []).slice(0, 4).map((m, mIdx) => {
                                                        const fav = getSafeFaviconUrl(m.url, settings, 32);
                                                        return fav ? (
                                                            <img key={m.id || mIdx} src={fav} alt="" className="w-3.5 h-3.5 rounded-full bg-zinc-900 ring-1 ring-white/20" onError={(e) => { e.target.style.display = 'none'; }} />
                                                        ) : (
                                                            <Globe key={m.id || mIdx} size={12} className="text-white/50" />
                                                        );
                                                    })}
                                                </div>
                                            </div>
                                        ) : getSafeFaviconUrl(tab.url, settings, 64) ? (
                                            <img 
                                                src={getSafeFaviconUrl(tab.url, settings, 64)} 
                                                alt="" 
                                                className="w-4 h-4 rounded-sm shrink-0" 
                                                onError={(e) => { e.target.style.display = 'none'; }} 
                                            />
                                        ) : (
                                            <Globe size={14} className={isBright ? "text-zinc-400 shrink-0" : "text-white/40 shrink-0"} />
                                        )}
                                        <span className={`${isBright ? 'text-zinc-900 font-semibold' : 'text-white font-medium'} text-xs truncate`}>
                                            {tab.title || (tab.url ? tab.url.replace(/^https?:\/\//i, '') : t('nav.newTab', null, 'New Tab'))}
                                        </span>
                                    </div>
                                    <div className="flex items-center gap-1.5 shrink-0">
                                        {tab.isSplitGroupEntry && (
                                            <span className="text-[10px] uppercase font-bold tracking-wider text-accent bg-accent/15 border border-accent/30 px-2 py-0.5 rounded-full">
                                                {tab.splitGroupName || (tab.splitOrientation === 'quad' ? '2×2' : t('chrome.splitShortLabel', null, 'Split'))}
                                            </span>
                                        )}
                                        {tab.isAudible && (
                                            <Volume2 size={13} className="text-emerald-500 animate-pulse" />
                                        )}
                                        {isSelected && (
                                            <span className="text-[10px] uppercase font-bold tracking-wider text-accent bg-accent/15 border border-accent/30 px-2 py-0.5 rounded-full">
                                                {t('common.active', null, 'Active')}
                                            </span>
                                        )}
                                    </div>
                                </div>

                                {/* Preview Canvas */}
                                <div className={`relative flex-1 w-full ${isBright ? 'bg-zinc-100/90' : 'bg-[#0d0d10]'} overflow-hidden flex items-center justify-center`}>
                                    {tab.isSplitGroupEntry ? (
                                        <div className={`w-full h-full grid gap-1 p-1.5 ${
                                            tab.splitOrientation === 'vertical'
                                                ? 'grid-rows-2'
                                                : tab.splitOrientation === 'quad'
                                                    ? 'grid-cols-2 grid-rows-2'
                                                    : 'grid-cols-2'
                                        }`}>
                                            {(tab.splitMemberTabs || []).slice(0, tab.splitOrientation === 'quad' ? 4 : 2).map((m, mIdx) => (
                                                <div
                                                    key={m.id || mIdx}
                                                    className={`relative rounded-xl overflow-hidden border flex flex-col items-center justify-center ${
                                                        isBright ? 'bg-white/75 border-black/[0.08]' : 'bg-white/[0.03] border-white/[0.08]'
                                                    }`}
                                                >
                                                    {m.thumbnail ? (
                                                        <img src={m.thumbnail} alt={m.title} className="w-full h-full object-cover object-top" />
                                                    ) : (
                                                        <div className="flex flex-col items-center justify-center p-3 text-center">
                                                            <div className={`w-9 h-9 rounded-xl border flex items-center justify-center mb-1.5 ${
                                                                isBright ? 'bg-white border-black/10' : 'bg-white/[0.06] border-white/10'
                                                            }`}>
                                                                {getSafeFaviconUrl(m.url, settings, 64) ? (
                                                                    <img src={getSafeFaviconUrl(m.url, settings, 64)} alt="" className="w-5 h-5 rounded" onError={(e) => { e.target.style.display = 'none'; }} />
                                                                ) : (
                                                                    <Globe size={16} className={isBright ? 'text-zinc-400' : 'text-white/35'} />
                                                                )}
                                                            </div>
                                                            <span className={`text-[11px] font-medium truncate max-w-[160px] ${isBright ? 'text-zinc-800' : 'text-white/80'}`}>
                                                                {m.title || t('chrome.blankPage', null, 'Blank Page')}
                                                            </span>
                                                        </div>
                                                    )}
                                                    <div className="absolute bottom-1.5 left-1.5 right-1.5 flex justify-start pointer-events-none">
                                                        <span className={`text-[9px] font-mono truncate max-w-full px-2 py-0.5 rounded-full border backdrop-blur-md ${
                                                            isBright ? 'bg-white/90 border-black/10 text-zinc-700' : 'bg-black/65 border-white/10 text-white/75'
                                                        }`}>
                                                            {m.url || 'about:blank'}
                                                        </span>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    ) : tab.thumbnail ? (
                                        <img 
                                            src={tab.thumbnail} 
                                            alt={tab.title} 
                                            className="w-full h-full object-cover object-top transition-transform duration-500 group-hover:scale-105" 
                                        />
                                    ) : (
                                        <div className={`w-full h-full flex flex-col items-center justify-center p-6 ${isBright ? 'bg-linear-to-br from-black/[0.02] via-transparent to-black/[0.05]' : 'bg-linear-to-br from-white/[0.05] via-transparent to-black/40'} text-center`}>
                                            <div className={`w-12 h-12 rounded-2xl ${isBright ? 'bg-white/80 border border-black/10 shadow-sm' : 'bg-white/[0.06] border border-white/10 shadow-inner'} flex items-center justify-center mb-3`}>
                                                {getSafeFaviconUrl(tab.url, settings, 64) ? (
                                                    <img 
                                                        src={getSafeFaviconUrl(tab.url, settings, 64)} 
                                                        alt="" 
                                                        className="w-6 h-6 rounded" 
                                                        onError={(e) => { e.target.style.display = 'none'; }} 
                                                    />
                                                ) : (
                                                    <Globe size={22} className={isBright ? "text-zinc-400" : "text-white/30"} />
                                                )}
                                            </div>
                                            <span className={`${isBright ? 'text-zinc-900 font-semibold' : 'text-white/80 font-medium'} text-xs max-w-[280px] truncate`}>
                                                {tab.title || t('chrome.blankPage', null, 'Blank Page')}
                                            </span>
                                            <span className={`${isBright ? 'text-zinc-500' : 'text-white/30'} font-mono text-[11px] mt-1 max-w-[280px] truncate`}>
                                                {tab.url || 'about:blank'}
                                            </span>
                                        </div>
                                    )}

                                    {/* Subtle Glass Gradient Overlay & Domain Pill */}
                                    <div className={`absolute inset-0 ${isBright ? 'bg-linear-to-t from-white/90 via-transparent to-transparent' : 'bg-linear-to-t from-black/85 via-transparent to-transparent'} pointer-events-none`} />
                                    <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between pointer-events-none">
                                        <span className={`${isBright ? 'text-zinc-800 bg-white/90 border-black/10 shadow-sm' : 'text-white/80 bg-black/60 border-white/10 shadow'} font-mono text-[10px] truncate max-w-[85%] backdrop-blur-md px-2.5 py-1 rounded-full border`}>
                                            {tab.url || 'about:blank'}
                                        </span>
                                    </div>
                                </div>
                            </div>
                        );
                    })}
                </div>
            </div>

            {/* Bottom Keyboard Shortcuts Hint */}
            <div className={`absolute bottom-10 flex items-center gap-3 px-5 py-2 rounded-full ${isBright ? 'bg-white/85 border border-white/70 backdrop-blur-xl text-zinc-600 shadow-xl' : 'bg-white/[0.06] border border-white/10 backdrop-blur-xl text-white/50 shadow-lg'} text-xs font-medium tracking-wide pointer-events-none animate-fade-in`}>
                <span className="flex items-center gap-1"><kbd className={`${isBright ? 'bg-black/10 text-zinc-800' : 'bg-white/10 text-white/80'} px-1.5 py-0.5 rounded text-[10px] font-mono`}>⇥</kbd> {t('chrome.switcherCycle', null, 'Cycle')}</span>
                <span className={isBright ? "text-zinc-400" : "text-white/20"}>•</span>
                <span className="flex items-center gap-1"><kbd className={`${isBright ? 'bg-black/10 text-zinc-800' : 'bg-white/10 text-white/80'} px-1.5 py-0.5 rounded text-[10px] font-mono`}>⇧⇥</kbd> {t('common.back', null, 'Back')}</span>
                <span className={isBright ? "text-zinc-400" : "text-white/20"}>•</span>
                <span className="flex items-center gap-1"><kbd className={`${isBright ? 'bg-black/10 text-zinc-800' : 'bg-white/10 text-white/80'} px-1.5 py-0.5 rounded text-[10px] font-mono`}>{t('chrome.switcherReleaseKey', null, 'Release')}</kbd> {t('chrome.switcherSwitch', null, 'Switch')}</span>
                <span className={isBright ? "text-zinc-400" : "text-white/20"}>•</span>
                <span className="flex items-center gap-1"><kbd className={`${isBright ? 'bg-black/10 text-zinc-800' : 'bg-white/10 text-white/80'} px-1.5 py-0.5 rounded text-[10px] font-mono`}>Esc</kbd> {t('common.cancel', null, 'Cancel')}</span>
            </div>
        </div>
    );
}
