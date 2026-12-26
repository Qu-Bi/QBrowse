import React, { useState, useEffect, useRef, useLayoutEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { 
    ArrowLeft, ArrowRight, RefreshCw, Copy, MonitorPlay, Pin, Minus, 
    VolumeX, Volume2, Layers, X, Pencil, Trash2, Moon, Search,
    Printer, FileDown, BookOpen, Highlighter, StickyNote, ExternalLink, AppWindow,
    Download, Image as ImageIcon, Sparkles, Globe, FileText, MessageSquare,
    HelpCircle, RotateCcw, RotateCw, Scissors, Clipboard, CheckSquare,
    Code, Terminal, Briefcase, User, EyeOff, Shield, FolderOpen, Plus,
    CornerDownLeft, ChevronRight, ArrowRightLeft, Bookmark, Check, ShieldCheck,
    SlidersHorizontal, Settings, Rocket, Compass, Coffee, Folder, Heart, GitBranch, Puzzle, Palette,
    Send, Smartphone, Laptop, PictureInPicture2
} from 'lucide-react';
import useUIStore from '../../store/useUIStore';
import useTabStore from '../../store/useTabStore';
import usePwaStore from '../../store/usePwaStore';
import useSyncStore from '../../store/useSyncStore';
import useAIStore from '../../store/useAIStore';
import useExtensionStore from '../../store/useExtensionStore';
import { useAnnotationStore, HIGHLIGHT_COLORS } from '../../store/useAnnotationStore';
import { isTabForPin, getPinHomeUrl, isSamePinHomeUrl } from '../../utils/pinnedAppHelpers';
import { buildSearchEngineUrl, getSearchEngineById, isLikelyWebUrl } from '../../utils/searchEngines';
import { isLikelyDownloadUrl } from '../../utils/downloadHelpers';
import { useTranslation } from '../../i18n/index';
import { getSafeFaviconUrl } from '../../utils/networkPrivacy';

// Helper: Search URL generation based on active space and user settings
const getSearchUrl = (query) => {
    const activeSpace = useTabStore.getState().activeSpace;
    const settings = useUIStore.getState().settings || {};
    const customEngines = settings.customSearchEngines || [];
    const searchEngine = settings.searchEngine || 'google';
    return buildSearchEngineUrl(searchEngine, query, customEngines, activeSpace === 'tor');
};

const getEngineName = () => {
    const activeSpace = useTabStore.getState().activeSpace;
    if (activeSpace === 'tor') return 'DuckDuckGo Onion';
    const settings = useUIStore.getState().settings || {};
    const customEngines = settings.customSearchEngines || [];
    const searchEngine = settings.searchEngine || 'google';
    const engine = getSearchEngineById(searchEngine, customEngines);
    return engine ? engine.name : 'Google';
};

const SPACE_ICON_MAP = {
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

const getSpaceIcon = (iconName) => {
    if (!iconName) return Layers;
    if (typeof iconName === 'function' || typeof iconName === 'object') return iconName;
    return SPACE_ICON_MAP[iconName] || Layers;
};

// Context for theme support in context menus
const ContextMenuThemeContext = React.createContext({ isBright: false });

// Shared Liquid Glass surface styling for context menus, popovers & submenus
import {
    getLiquidGlassSurfaceClasses,
    getLiquidGlassMenuClasses,
    getLiquidGlassCardClasses,
    getLiquidGlassInlineStyle,
    getLiquidGlassStyle
} from '../../utils/liquidGlassStyles';

export {
    getLiquidGlassSurfaceClasses,
    getLiquidGlassMenuClasses,
    getLiquidGlassCardClasses,
    getLiquidGlassInlineStyle,
    getLiquidGlassStyle
};

// Reusable Glassmorphic Menu Container with Smart Edge Collision Detection & Keyboard Navigation
function MenuContainer({ x, y, isClosing, onClose, children, className = '' }) {
    const { isBright } = React.useContext(ContextMenuThemeContext);
    const containerRef = useRef(null);

    const getInitialPos = () => {
        const pad = 12;
        const screenW = typeof window !== 'undefined' ? window.innerWidth : 1200;
        const screenH = typeof window !== 'undefined' ? window.innerHeight : 800;
        const estW = 260;
        const estH = 340;
        const safeX = Math.max(pad, Math.min(x ?? pad, screenW - estW - pad));
        const safeY = Math.max(pad, Math.min(y ?? pad, screenH - estH - pad));
        return { x: safeX, y: safeY };
    };

    const [pos, setPos] = useState(getInitialPos);

    useLayoutEffect(() => {
        if (!containerRef.current) return;
        const el = containerRef.current;
        const pad = 12;
        const springOvershootMargin = 6; // Safety buffer for animate-pop-in spring scale(1.02)
        
        const clampPosition = () => {
            if (!containerRef.current) return;
            const currentEl = containerRef.current;
            // offsetWidth and offsetHeight provide the un-transformed layout dimensions,
            // immune to CSS animation transforms (scale(0.9) / translateY)
            const width = Math.max(currentEl.offsetWidth, currentEl.scrollWidth, 240);
            const height = Math.max(currentEl.offsetHeight, currentEl.scrollHeight, 180);

            let adjX = x ?? pad;
            let adjY = y ?? pad;

            if (adjX + width + pad + springOvershootMargin > window.innerWidth) {
                adjX = window.innerWidth - width - pad - springOvershootMargin;
            }
            if (adjY + height + pad + springOvershootMargin > window.innerHeight) {
                adjY = window.innerHeight - height - pad - springOvershootMargin;
            }
            adjX = Math.max(pad, adjX);
            adjY = Math.max(pad, adjY);

            setPos({ x: Math.round(adjX), y: Math.round(adjY) });
        };

        clampPosition();

        const ro = new ResizeObserver(() => {
            clampPosition();
        });
        ro.observe(el);

        window.addEventListener('resize', clampPosition);
        return () => {
            ro.disconnect();
            window.removeEventListener('resize', clampPosition);
        };
    }, [x, y]);

    useEffect(() => {
        const handleKeyDown = (e) => {
            if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                onClose();
            } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault();
                e.stopPropagation();
                if (!containerRef.current) return;
                const items = Array.from(
                    containerRef.current.querySelectorAll('[data-menu-item]:not([disabled])')
                );
                if (items.length === 0) return;
                const currentIndex = items.indexOf(document.activeElement);
                let nextIndex = 0;
                if (e.key === 'ArrowDown') {
                    nextIndex = currentIndex === -1 || currentIndex === items.length - 1 ? 0 : currentIndex + 1;
                } else {
                    nextIndex = currentIndex <= 0 ? items.length - 1 : currentIndex - 1;
                }
                items[nextIndex]?.focus();
            }
        };

        window.addEventListener('keydown', handleKeyDown, true);
        return () => window.removeEventListener('keydown', handleKeyDown, true);
    }, [onClose]);

    return (
        <>
            {!isClosing && (
                <div
                    className="fixed inset-0 z-[29990] bg-transparent cursor-default select-none"
                    onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        onClose();
                    }}
                    onMouseDown={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        onClose();
                    }}
                    onContextMenu={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        onClose();
                    }}
                />
            )}
            <div
                ref={containerRef}
                data-context-menu
                tabIndex={-1}
                className={`fixed z-[30000] flex flex-col max-h-[calc(100vh-24px)] max-w-[calc(100vw-24px)] overflow-y-auto overflow-x-hidden [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden ${getLiquidGlassMenuClasses(isBright)} ${isClosing ? 'animate-pop-out pointer-events-none' : 'animate-pop-in'} ${className}`}
                style={{
                    top: `${pos.y}px`,
                    left: `${pos.x}px`,
                    ...getLiquidGlassInlineStyle(isBright)
                }}
                onMouseDown={(e) => { e.preventDefault(); e.stopPropagation(); }}
                onClick={(e) => e.stopPropagation()}
                onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); }}
            >
                {children}
            </div>
        </>
    );
}

// Compact Horizontal Header Icon Buttons
function MenuHeaderPills({ items }) {
    const { isBright } = React.useContext(ContextMenuThemeContext);
    return (
        <div className={`flex items-center justify-between gap-1 p-1 border rounded-xl mb-1 ${
            isBright ? 'bg-black/[0.035] border-black/[0.06]' : 'bg-black/25 border-white/[0.08]'
        }`}>
            {items.map((it, idx) => {
                const Icon = it.icon;
                return (
                    <button
                        key={idx}
                        disabled={it.disabled}
                        onClick={(e) => {
                            if (it.disabled) return;
                            e.stopPropagation();
                            it.onClick?.(e);
                        }}
                        title={it.title}
                        className={`p-1.5 rounded-lg transition flex items-center justify-center flex-1 cursor-pointer outline-none ${
                            isBright
                                ? (it.disabled
                                    ? 'opacity-25 pointer-events-none text-zinc-400'
                                    : it.danger
                                    ? 'text-red-500 hover:text-red-600 hover:bg-red-500/10 active:scale-95 focus:bg-red-500/10'
                                    : it.accent
                                    ? 'text-accent hover:bg-accent/20 active:scale-95 focus:bg-accent/15'
                                    : 'text-zinc-600 hover:text-zinc-900 hover:bg-black/5 active:scale-95 focus:bg-black/5')
                                : (it.disabled
                                    ? 'opacity-30 pointer-events-none text-white/40'
                                    : it.danger
                                    ? 'text-red-400/90 hover:text-red-300 hover:bg-red-500/20 active:scale-95 focus:bg-white/15'
                                    : it.accent
                                    ? 'text-accent hover:bg-accent/20 active:scale-95 focus:bg-white/15'
                                    : 'text-white/80 hover:text-white hover:bg-white/10 active:scale-95 focus:bg-white/15')
                        }`}
                    >
                        <Icon size={14} />
                    </button>
                );
            })}
        </div>
    );
}

// Standard Menu Item
function MenuItem({ 
    icon: Icon, 
    label, 
    onClick, 
    shortcut, 
    danger = false, 
    accent = false, 
    disabled = false,
    className = ''
}) {
    const { isBright } = React.useContext(ContextMenuThemeContext);
    return (
        <button
            data-menu-item
            disabled={disabled}
            onClick={(e) => {
                if (disabled) return;
                e.stopPropagation();
                onClick?.(e);
            }}
            className={`flex items-center justify-between px-2.5 py-1.5 rounded-xl text-xs font-medium transition cursor-pointer text-left w-full group outline-none ${
                isBright
                    ? (disabled 
                        ? 'opacity-30 cursor-not-allowed pointer-events-none text-zinc-400' 
                        : danger 
                        ? 'text-red-600 hover:text-red-700 hover:bg-red-500/10 active:bg-red-500/20 focus:bg-red-500/10'
                        : accent
                        ? 'text-accent hover:text-accent hover:bg-accent/15 active:bg-accent/25 focus:bg-accent/15'
                        : 'text-zinc-700 hover:text-zinc-950 hover:bg-black/5 active:bg-black/10 focus:bg-black/5')
                    : (disabled 
                        ? 'opacity-30 cursor-not-allowed pointer-events-none' 
                        : danger 
                        ? 'text-red-400 hover:text-red-300 hover:bg-red-500/15 active:bg-red-500/25 focus:bg-white/10' 
                        : accent
                        ? 'text-accent hover:text-accent hover:bg-accent/15 active:bg-accent/25 focus:bg-white/10'
                        : 'text-white/90 hover:text-white hover:bg-white/10 active:bg-white/15 focus:bg-white/10')
            } ${className}`}
        >
            <div className="flex items-center gap-2.5 min-w-0">
                {Icon && (
                    <Icon 
                        size={14} 
                        className={`flex-shrink-0 transition-transform duration-150 ${
                            isBright
                                ? (danger ? 'text-red-500 group-hover:scale-110' : accent ? 'text-accent group-hover:scale-110' : 'text-zinc-400 group-hover:text-zinc-900 group-hover:scale-105')
                                : (danger ? 'text-red-400 group-hover:scale-110' : accent ? 'text-accent group-hover:scale-110' : 'text-white/65 group-hover:text-white group-hover:scale-105')
                        }`} 
                    />
                )}
                <span className="truncate">{label}</span>
            </div>
            {shortcut && (
                <span className={`text-[10px] font-mono ml-2 flex-shrink-0 ${
                    isBright ? 'text-zinc-400 group-hover:text-zinc-600' : 'text-white/50 font-mono group-hover:text-white/75'
                }`}>
                    {shortcut}
                </span>
            )}
        </button>
    );
}

// Menu Divider
function MenuDivider() {
    const { isBright } = React.useContext(ContextMenuThemeContext);
    return <div className={`h-px w-full my-1 ${isBright ? 'bg-black/[0.06]' : 'bg-white/[0.08]'}`} />;
}

// Section Header for context menus
function MenuSectionHeader({ children, label, icon: Icon, className = '' }) {
    const { isBright } = React.useContext(ContextMenuThemeContext);
    const content = label || children;
    return (
        <div className={`px-2.5 py-1 text-xs font-semibold border-b mb-1 truncate flex items-center gap-1.5 ${
            isBright ? 'text-zinc-500 border-black/[0.06]' : 'text-white/65 border-white/[0.08]'
        } ${className}`}>
            {Icon && <Icon size={12} className="opacity-70 shrink-0" />}
            <span className="truncate">{content}</span>
        </div>
    );
}

// Flyout Submenu for AI and Space Moving
function MenuItemWithSubmenu({ icon: Icon, label, children, accent = false, disabled = false }) {
    const themeCtx = React.useContext(ContextMenuThemeContext);
    const uiThemeBright = useUIStore(s => s.theme === 'light' || s.settings?.theme === 'bright');
    const isBright = themeCtx ? themeCtx.isBright : uiThemeBright;

    const [isOpen, setIsOpen] = useState(false);
    const itemRef = useRef(null);
    const closeTimeoutRef = useRef(null);
    const [coords, setCoords] = useState({ top: 0, left: 0, openLeft: false });

    const updateCoords = useCallback(() => {
        if (!itemRef.current) return;
        const rect = itemRef.current.getBoundingClientRect();
        const childrenCount = React.Children.count(children);
        const submenuHeight = Math.min(320, childrenCount * 38 + 24);
        const submenuWidth = 216;

        let openLeft = false;
        let left = rect.right + 6;
        if (rect.right + 224 > window.innerWidth) {
            left = Math.max(8, rect.left - submenuWidth - 6);
            openLeft = true;
        }

        let top = rect.top - 6;
        if (top + submenuHeight > window.innerHeight - 12) {
            top = Math.max(12, window.innerHeight - submenuHeight - 12);
        }

        setCoords({ top: Math.round(top), left: Math.round(left), openLeft });
    }, [children]);

    const handleMouseEnter = useCallback(() => {
        if (disabled) return;
        if (closeTimeoutRef.current) {
            clearTimeout(closeTimeoutRef.current);
            closeTimeoutRef.current = null;
        }
        updateCoords();
        setIsOpen(true);
    }, [disabled, updateCoords]);

    const handleMouseLeave = useCallback(() => {
        if (closeTimeoutRef.current) {
            clearTimeout(closeTimeoutRef.current);
        }
        closeTimeoutRef.current = setTimeout(() => {
            setIsOpen(false);
        }, 160);
    }, []);

    useLayoutEffect(() => {
        if (isOpen) {
            updateCoords();
        }
    }, [isOpen, updateCoords]);

    useEffect(() => {
        if (!isOpen) return;
        const handleReposition = () => updateCoords();
        window.addEventListener('resize', handleReposition);
        window.addEventListener('scroll', handleReposition, true);
        return () => {
            window.removeEventListener('resize', handleReposition);
            window.removeEventListener('scroll', handleReposition, true);
        };
    }, [isOpen, updateCoords]);

    useEffect(() => {
        return () => {
            if (closeTimeoutRef.current) {
                clearTimeout(closeTimeoutRef.current);
            }
        };
    }, []);

    return (
        <div 
            ref={itemRef} 
            className="relative"
            onMouseEnter={handleMouseEnter}
            onMouseLeave={handleMouseLeave}
        >
            <button
                data-menu-item
                disabled={disabled}
                className={`flex items-center justify-between px-2.5 py-1.5 rounded-xl text-xs font-medium transition cursor-pointer text-left w-full group outline-none ${
                    isBright
                        ? (disabled 
                            ? 'opacity-30 cursor-not-allowed pointer-events-none text-zinc-400' 
                            : isOpen 
                            ? 'bg-black/5 text-zinc-950' 
                            : accent 
                            ? 'text-accent hover:bg-accent/15' 
                            : 'text-zinc-700 hover:text-zinc-950 hover:bg-black/5')
                        : (disabled 
                            ? 'opacity-30 cursor-not-allowed pointer-events-none text-white/30' 
                            : isOpen 
                            ? 'bg-white/10 text-white' 
                            : accent 
                            ? 'text-accent hover:bg-accent/15' 
                            : 'text-white/90 hover:text-white hover:bg-white/10')
                }`}
                onClick={(e) => {
                    e.stopPropagation();
                    if (disabled) return;
                    if (closeTimeoutRef.current) {
                        clearTimeout(closeTimeoutRef.current);
                        closeTimeoutRef.current = null;
                    }
                    setIsOpen(prev => {
                        if (!prev) updateCoords();
                        return !prev;
                    });
                }}
            >
                <div className="flex items-center gap-2.5 min-w-0">
                    {Icon && (
                        <Icon 
                            size={14} 
                            className={
                                accent 
                                    ? 'text-accent group-hover:scale-105 transition-transform' 
                                    : (isBright ? 'text-zinc-400 group-hover:text-zinc-900 group-hover:scale-105 transition-transform' : 'text-white/65 group-hover:text-white group-hover:scale-105 transition-transform')
                            } 
                        />
                    )}
                    <span className="truncate">{label}</span>
                </div>
                <ChevronRight size={13} className={`transition-transform duration-150 ${
                    isBright
                        ? (isOpen ? 'translate-x-0.5 text-zinc-950' : 'text-zinc-400 group-hover:text-zinc-950')
                        : (isOpen ? 'translate-x-0.5 text-white' : 'text-white/50 group-hover:text-white')
                }`} />
            </button>

            {isOpen && !disabled && typeof document !== 'undefined' && createPortal(
                <div
                    data-context-menu="true"
                    data-context-menu-portal="true"
                    className="fixed"
                    style={{
                        position: 'fixed',
                        top: `${coords.top}px`,
                        left: `${coords.left}px`,
                        width: '224px',
                        zIndex: 30050
                    }}
                    onMouseEnter={handleMouseEnter}
                    onMouseLeave={handleMouseLeave}
                    onMouseDown={(e) => { e.preventDefault(); e.stopPropagation(); }}
                    onClick={(e) => e.stopPropagation()}
                    onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); }}
                >
                    <div 
                        className="absolute inset-y-0 -left-3 -right-3 pointer-events-auto" 
                        aria-hidden="true" 
                    />
                    <div
                        data-context-menu
                        className={`w-full flex flex-col max-h-[320px] overflow-y-auto overflow-x-hidden [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden animate-pop-in ${getLiquidGlassMenuClasses(isBright)}`}
                        style={getLiquidGlassInlineStyle(isBright)}
                    >
                        {children}
                    </div>
                </div>,
                document.getElementById('root') || document.body
            )}
        </div>
    );
}

// Highlight Color Swatches
function HighlightSwatches({ onSelectColor }) {
    const { t } = useTranslation();
    const { isBright } = React.useContext(ContextMenuThemeContext);
    const colors = [
        { id: 'accent', bg: '#d4bc94', titleKey: 'pop.ctx.colorAccent', fallback: 'Accent' },
        { id: 'yellow', bg: '#fde047', titleKey: 'pop.ctx.colorYellow', fallback: 'Yellow' },
        { id: 'green',  bg: '#86efac', titleKey: 'pop.ctx.colorGreen', fallback: 'Green' },
        { id: 'blue',   bg: '#93c5fd', titleKey: 'pop.ctx.colorBlue', fallback: 'Blue' },
        { id: 'pink',   bg: '#f472b6', titleKey: 'pop.ctx.colorPink', fallback: 'Pink' }
    ];

    return (
        <div className={`flex items-center justify-between px-2.5 py-1.5 rounded-xl transition group ${
            isBright ? 'hover:bg-black/[0.04]' : 'hover:bg-white/[0.06]'
        }`}>
            <div className={`flex items-center gap-2 text-xs font-medium ${isBright ? 'text-zinc-800' : 'text-white/90'}`}>
                <Highlighter size={13} className="text-accent" />
                <span>{t('pop.ctx.highlight', null, 'Highlight')}</span>
            </div>
            <div className="flex items-center gap-1.5">
                {colors.map(c => {
                    const colorName = t(c.titleKey, null, c.fallback);
                    return (
                    <button
                        key={c.id}
                        onClick={(e) => {
                            e.stopPropagation();
                            onSelectColor(c.id);
                        }}
                        title={t('pop.ctx.highlightWith', { color: colorName }, `Highlight with ${c.fallback}`)}
                        className={`w-3.5 h-3.5 rounded-full border hover:scale-125 transition-transform cursor-pointer ${
                            isBright ? 'border-black/20' : 'border-white/30'
                        }`}
                        style={{ backgroundColor: c.bg }}
                    />
                    );
                })}
            </div>
        </div>
    );
}

export const TOPBAR_EXTENSION_ICONS = [
    { id: 'extensions', label: 'Extensions', labelKey: 'pop.ctx.extExtensions' },
    { id: 'splitview', label: 'Split View', labelKey: 'pop.ctx.extSplitView' },
    { id: 'theme', label: 'Theme & Smart Dark', labelKey: 'pop.ctx.extTheme' },
    { id: 'shield', label: 'QShield Tracker Blocker', labelKey: 'pop.ctx.extShield' },
    { id: 'media', label: 'Media Player', labelKey: 'pop.ctx.extMedia' },
    { id: 'downloads', label: 'Downloads', labelKey: 'pop.ctx.extDownloads' },
    { id: 'tor', label: 'Tor Onion Network', labelKey: 'pop.ctx.extTor' },
    { id: 'vault', label: 'QVault Passwords', labelKey: 'pop.ctx.extVault' },
];

export default function ContextMenuProvider({ children }) {
    const { t } = useTranslation();
    const settings = useUIStore(state => state.settings);
    const contextMenu = useUIStore(state => state.contextMenu);
    const isContextMenuClosing = useUIStore(state => state.isContextMenuClosing);
    const closeContextMenu = useUIStore(state => state.closeContextMenu);
    
    const tabContextMenu = useUIStore(state => state.tabContextMenu);
    const isTabContextMenuClosing = useUIStore(state => state.isTabContextMenuClosing);
    const closeTabContextMenu = useUIStore(state => state.closeTabContextMenu);
    
    const pinnedContextMenu = useUIStore(state => state.pinnedContextMenu);
    const isPinnedContextMenuClosing = useUIStore(state => state.isPinnedContextMenuClosing);
    const closePinnedContextMenu = useUIStore(state => state.closePinnedContextMenu);

    const folderContextMenu = useUIStore(state => state.folderContextMenu);
    const isFolderContextMenuClosing = useUIStore(state => state.isFolderContextMenuClosing);
    const closeFolderContextMenu = useUIStore(state => state.closeFolderContextMenu);

    const topBarContextMenu = useUIStore(state => state.topBarContextMenu);
    const isTopBarContextMenuClosing = useUIStore(state => state.isTopBarContextMenuClosing);
    const closeTopBarContextMenu = useUIStore(state => state.closeTopBarContextMenu);

    const toolHubContextMenu = useUIStore(state => state.toolHubContextMenu);
    const isToolHubContextMenuClosing = useUIStore(state => state.isToolHubContextMenuClosing);
    const closeToolHubContextMenu = useUIStore(state => state.closeToolHubContextMenu);

    const spaceContextMenu = useUIStore(state => state.spaceContextMenu);
    const isSpaceContextMenuClosing = useUIStore(state => state.isSpaceContextMenuClosing);
    const closeSpaceContextMenu = useUIStore(state => state.closeSpaceContextMenu);

    const inputContextMenu = useUIStore(state => state.inputContextMenu);
    const isInputContextMenuClosing = useUIStore(state => state.isInputContextMenuClosing);
    const closeInputContextMenu = useUIStore(state => state.closeInputContextMenu);

    const setRenamingSpaceId = useUIStore(state => state.setRenamingSpaceId);
    const addSpace = useUIStore(state => state.addSpace);
    const updateSpace = useUIStore(state => state.updateSpace);
    const removeSpace = useUIStore(state => state.removeSpace);
    const openSettings = useUIStore(state => state.openSettings);
    
    const showToast = useUIStore(state => state.showToast);
    const theme = useUIStore(state => state.theme);
    const selectionToolsMode = useUIStore(state => state.settings?.selectionToolsMode || 'popup');
    const extContextMenus = useExtensionStore(state => state.contextMenus) || [];
    const syncUser = useSyncStore(state => state.user);
    const syncMasterPass = useSyncStore(state => state.masterPassword);
    const remoteDeviceTabs = useSyncStore(state => state.remoteDeviceTabs) || [];
    const sendTabToDevices = useSyncStore(state => state.sendTabToDevices);

    // Tab store methods
    const activeSpace = useTabStore(state => state.activeSpace);
    const setActiveSpace = useTabStore(state => state.setActiveSpace);
    const isBright = theme === 'light' && activeSpace !== 'ghost' && activeSpace !== 'tor';
    const privateTabs = useTabStore(state => state.privateTabs);
    const workTabs = useTabStore(state => state.workTabs);
    const ghostTabs = useTabStore(state => state.ghostTabs);
    const torTabs = useTabStore(state => state.torTabs) || [];
    const setPrivateTabs = useTabStore(state => state.setPrivateTabs);
    const setWorkTabs = useTabStore(state => state.setWorkTabs);
    const setGhostTabs = useTabStore(state => state.setGhostTabs);
    const setTorTabs = useTabStore(state => state.setTorTabs);
    const addTab = useTabStore(state => state.addTab);
    const handleCloseTab = useTabStore(state => state.handleCloseTab);
    const handleToggleMute = useTabStore(state => state.handleToggleMute);
    const handlePinTab = useTabStore(state => state.handlePinTab);
    const handleUnpinTab = useTabStore(state => state.handleUnpinTab);
    const handleNewTab = useTabStore(state => state.handleNewTab);
    const duplicateTab = useTabStore(state => state.duplicateTab);
    const closeOtherTabs = useTabStore(state => state.closeOtherTabs);
    const closeTabsBelow = useTabStore(state => state.closeTabsBelow);
    const moveTabToSpace = useTabStore(state => state.moveTabToSpace);
    const suspendTab = useTabStore(state => state.suspendTab);
    const reloadTab = useTabStore(state => state.reloadTab);

    const closeAll = useCallback(() => {
        useUIStore.getState().closeContextMenus();
    }, []);

    const customSpaces = useUIStore(state => state.settings?.customSpaces) || [
        { id: 'personal', name: 'Personal', icon: 'User' },
        { id: 'work', name: 'Work', icon: 'Layers' }
    ];
    const customSpaceTabs = useTabStore(state => state.customSpaceTabs) || {};

    const getLocalizedSpaceName = (sp) => {
        if (!sp) return '';
        if (sp.id === 'personal' && sp.name === 'Personal') return t('nav.personal', null, 'Personal');
        if (sp.id === 'work' && sp.name === 'Work') return t('nav.work', null, 'Work');
        return sp.name;
    };

    const formatTabCount = (count) => (
        count === 1
            ? t('pop.ctx.tabOne', { count }, '1 tab')
            : t('pop.ctx.tabsMany', { count }, `${count} tabs`)
    );

    const spaces = [
        ...customSpaces.map(sp => ({
            id: sp.id,
            name: getLocalizedSpaceName(sp),
            icon: getSpaceIcon(sp.icon),
            count: (useTabStore.getState().getTabsForSpace?.(sp.id) || []).length
        })),
        { id: 'ghost', name: t('pop.ctx.ghostSpace', null, 'Ghost Space'), icon: EyeOff, count: (ghostTabs || []).length },
        { id: 'tor', name: t('pop.ctx.torSpace', null, 'Tor Space'), icon: Shield, count: (torTabs || []).length }
    ];

    // Webview reference resolver
    const getActiveWebview = () => {
        const activeTabId = useTabStore.getState().activeTabId;
        return window.qbrowseWebviews ? window.qbrowseWebviews[activeTabId] : null;
    };

    const getTargetWebview = (tabId) => {
        if (tabId && window.qbrowseWebviews?.[tabId]) return window.qbrowseWebviews[tabId];
        return getActiveWebview();
    };

    const copyTextToClipboard = async (text) => {
        if (!text) return;
        try {
            if (window.electronAPI?.writeClipboardText) {
                await window.electronAPI.writeClipboardText(String(text));
                return;
            }
        } catch (_) {}
        try {
            await navigator.clipboard.writeText(String(text));
        } catch (_) {}
    };

    const handleCopyWebviewImage = async (cm, wv) => {
        try {
            let wcId = null;
            if (wv && typeof wv.getWebContentsId === 'function') {
                try { wcId = wv.getWebContentsId(); } catch (_) {}
            }
            if (window.electronAPI?.copyWebviewImage) {
                const res = await window.electronAPI.copyWebviewImage({
                    webContentsId: wcId,
                    x: cm.localX ?? cm.x,
                    y: cm.localY ?? cm.y,
                    rawX: cm.rawX,
                    rawY: cm.rawY,
                    srcURL: cm.srcURL
                });
                if (res?.needsCanvasDecode && res?.dataUrl && window.electronAPI?.writeClipboardImageDataUrl) {
                    const pngDataUrl = await new Promise((resolve) => {
                        const img = new Image();
                        img.crossOrigin = 'anonymous';
                        img.onload = () => {
                            try {
                                const canvas = document.createElement('canvas');
                                canvas.width = img.naturalWidth || img.width || 1;
                                canvas.height = img.naturalHeight || img.height || 1;
                                const ctx = canvas.getContext('2d');
                                ctx.drawImage(img, 0, 0);
                                resolve(canvas.toDataURL('image/png'));
                            } catch (_) {
                                resolve(null);
                            }
                        };
                        img.onerror = () => resolve(null);
                        img.src = res.dataUrl;
                    });
                    if (pngDataUrl) {
                        const writeRes = await window.electronAPI.writeClipboardImageDataUrl(pngDataUrl);
                        if (writeRes?.success) {
                            showToast(t('pop.ctx.imageCopied', null, 'Image copied to clipboard'));
                            return;
                        }
                    }
                }
                if (res?.success) {
                    showToast(t('pop.ctx.imageCopied', null, 'Image copied to clipboard'));
                    return;
                }
            }
            if (wv && typeof wv.copyImageAt === 'function') {
                wv.copyImageAt(Math.round(cm.localX ?? cm.x ?? 0), Math.round(cm.localY ?? cm.y ?? 0));
                showToast(t('pop.ctx.imageCopied', null, 'Image copied to clipboard'));
                return;
            }
            showToast(t('pop.ctx.couldNotCopyImage', null, 'Could not copy image'));
        } catch (err) {
            console.error('Failed to copy image:', err);
            showToast(t('pop.ctx.couldNotCopyImage', null, 'Could not copy image'));
        }
    };

    // Annotation handlers
    const handleContextHighlight = (color = 'accent') => {
        const activeTabId = useTabStore.getState().activeTabId;
        const wv = window.qbrowseWebviews?.[activeTabId];
        if (wv && typeof wv.send === 'function') {
            wv.send('qbrowse-context-highlight', { color });
        }
    };

    const handleContextAddNote = () => {
        const activeTabId = useTabStore.getState().activeTabId;
        const wv = window.qbrowseWebviews?.[activeTabId];
        if (wv && typeof wv.send === 'function') {
            wv.send('qbrowse-context-add-note');
        }
    };

    // AI Action Handler
    const handleAIAction = (promptPrefix, text, autoSend = true) => {
        const ui = useUIStore.getState();
        const ai = useAIStore.getState();
        ui.setIsRightPanelOpen(true);
        ui.setRightPanelTab('ai');
        
        if (autoSend) {
            const fullPrompt = `${promptPrefix}:\n\n"${text}"`;
            ai.setChatInput(fullPrompt);
            setTimeout(() => {
                ai.sendChatMessage();
            }, 100);
        } else {
            ai.setChatInput(`"${text}"\n\n`);
        }
    };

    // Paste and Go Action for Omnibox
    const handlePasteAndGo = async () => {
        try {
            let text = '';
            if (window.electronAPI && window.electronAPI.readClipboardText) {
                text = await window.electronAPI.readClipboardText();
            } else {
                text = await navigator.clipboard.readText();
            }
            text = (text || '').trim();
            if (!text) return;
            
            let targetUrl = text;
            const isUrl = isLikelyWebUrl(text);
            if (!isUrl) {
                targetUrl = getSearchUrl(text);
            } else if (!targetUrl.startsWith('http://') && !targetUrl.startsWith('https://')) {
                targetUrl = `https://${targetUrl}`;
            }
            
            const activeTabId = useTabStore.getState().activeTabId;
            if (activeTabId) {
                useTabStore.getState().handleNavigate(activeTabId, targetUrl);
            } else {
                useTabStore.getState().handleNewTab(targetUrl);
            }
            useUIStore.getState().setCurrentUrl(targetUrl);
        } catch (err) {
            console.error('Failed to paste and go:', err);
        }
    };

    // Wrapper to return focus cleanly to webview when closing a webview context menu
    const closeWebviewContextMenu = (restoreFocus = false) => {
        const targetTabId = contextMenu?.tabId;
        closeContextMenu();
        if (restoreFocus && targetTabId) {
            requestAnimationFrame(() => {
                const ui = useUIStore.getState();
                if (ui.activeModal || ui.activePopover || ui.isOmniboxOpen || ui.isTopBarOmniboxActive) return;
                const wv = getTargetWebview(targetTabId);
                if (wv) {
                    try {
                        if (typeof wv.focus === 'function') wv.focus();
                        const wcId = typeof wv.getWebContentsId === 'function' ? wv.getWebContentsId() : null;
                        if (wcId && window.electronAPI?.recoverWebviewFocus) {
                            window.electronAPI.recoverWebviewFocus(wcId);
                        }
                    } catch (_) {}
                }
            });
        }
    };

    // Global listener to close context menus when clicking outside
    useEffect(() => {
        const handleGlobalDismiss = (e) => {
            if (e && e.target && e.target.closest && (e.target.closest('[data-context-menu]') || e.target.closest('[data-context-menu-portal="true"]'))) return;
            useUIStore.getState().closeContextMenus();
        };
        window.addEventListener('mousedown', handleGlobalDismiss);
        window.addEventListener('click', handleGlobalDismiss);
        return () => {
            window.removeEventListener('mousedown', handleGlobalDismiss);
            window.removeEventListener('click', handleGlobalDismiss);
        };
    }, []);

    const engineName = getEngineName();

    return (
        <ContextMenuThemeContext.Provider value={{ isBright }}>
            {children}

            {/* ========================================================================= */}
            {/* 1. WEBVIEW CONTEXT MENU */}
            {/* ========================================================================= */}
            {(contextMenu || isContextMenuClosing) && (() => {
                const cm = contextMenu || {};
                const wv = getTargetWebview(cm.tabId);
                const hasImage = Boolean(cm.hasImage || cm.mediaType === 'image' || cm.mediaType === 'canvas');
                const hasSelection = Boolean(cm.hasSelection || (cm.selectionText && cm.selectionText.trim()));
                const selectionText = cm.selectionText || '';
                const linkURL = cm.linkURL || '';
                const srcURL = cm.srcURL || '';
                const isEditable = cm.isEditable;
                const editFlags = cm.editFlags || {};
                const pageURL = cm.pageURL || useUIStore.getState().currentUrl || '';
                const activeTab = useTabStore.getState().getActiveTab();

                const headerPillItems = [
                    {
                        icon: ArrowLeft,
                        title: t('common.back', null, 'Back'),
                        disabled: !cm.canGoBack,
                        onClick: () => {
                            if (wv && typeof wv.goBack === 'function') wv.goBack();
                            closeContextMenu();
                        }
                    },
                    {
                        icon: ArrowRight,
                        title: t('common.forward', null, 'Forward'),
                        disabled: !cm.canGoForward,
                        onClick: () => {
                            if (wv && typeof wv.goForward === 'function') wv.goForward();
                            closeContextMenu();
                        }
                    },
                    {
                        icon: RefreshCw,
                        title: t('nav.reload', null, 'Reload'),
                        onClick: () => {
                            if (wv && typeof wv.reload === 'function') wv.reload();
                            closeContextMenu();
                        }
                    },
                    {
                        icon: Pin,
                        title: t('nav.pinTab', null, 'Pin Tab'),
                        onClick: () => {
                            if (activeTab) handlePinTab(activeTab);
                            closeContextMenu();
                        }
                    },
                    {
                        icon: Copy,
                        title: t('pop.ctx.copyPageUrl', null, 'Copy Page URL'),
                        onClick: () => {
                            if (pageURL) {
                                copyTextToClipboard(pageURL);
                                showToast(t('pop.ctx.pageUrlCopied', null, 'Page URL copied to clipboard'));
                            }
                            closeContextMenu();
                        }
                    }
                ];

                return (
                    <MenuContainer
                        key={`wv-${cm.openedAt || `${cm.x}-${cm.y}`}`}
                        x={cm.x}
                        y={cm.y}
                        isClosing={isContextMenuClosing}
                        onClose={() => closeWebviewContextMenu(true)}
                        className="w-64"
                    >
                        {/* Header Pill Row */}
                        <MenuHeaderPills items={headerPillItems} />

                        {/* MEDIA / IMAGE CONTEXT (Prioritized on image right-click) */}
                        {hasImage && (
                            <>
                                <div className={`px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${isBright ? 'text-zinc-500' : 'text-white/65'}`}>
                                    {t('pop.ctx.image', null, 'Image')}
                                </div>
                                <MenuItem
                                    icon={Copy}
                                    label={t('pop.ctx.copyImage', null, 'Copy Image')}
                                    accent
                                    onClick={() => {
                                        handleCopyWebviewImage(cm, wv);
                                        closeContextMenu();
                                    }}
                                />
                                {srcURL && (
                                    <>
                                        <MenuItem
                                            icon={ImageIcon}
                                            label={t('pop.ctx.openImageNewTab', null, 'Open Image in New Tab')}
                                            onClick={() => {
                                                handleNewTab(srcURL);
                                                closeContextMenu();
                                            }}
                                        />
                                        <MenuItem
                                            icon={Copy}
                                            label={t('pop.ctx.copyImageAddress', null, 'Copy Image Address')}
                                            onClick={() => {
                                                copyTextToClipboard(srcURL);
                                                showToast(t('pop.ctx.imageAddressCopied', null, 'Image address copied'));
                                                closeContextMenu();
                                            }}
                                        />
                                        <MenuItem
                                            icon={Download}
                                            label={t('pop.ctx.saveImageAs', null, 'Save Image As...')}
                                            onClick={() => {
                                                if (wv && typeof wv.downloadURL === 'function') {
                                                    wv.downloadURL(srcURL);
                                                }
                                                showToast(t('pop.ctx.downloadingImage', null, 'Downloading image...'));
                                                closeContextMenu();
                                            }}
                                        />
                                    </>
                                )}
                                <MenuDivider />
                            </>
                        )}

                        {/* LINK CONTEXT */}
                        {linkURL && (
                            <>
                                <div className={`px-2.5 py-1 text-[10px] font-mono text-accent truncate border-b mb-1 ${isBright ? 'border-black/[0.06]' : 'border-white/[0.08]'}`}>
                                    {linkURL}
                                </div>
                                <MenuItem
                                    icon={ExternalLink}
                                    label={t('pop.ctx.openLinkNewTab', null, 'Open Link in New Tab')}
                                    onClick={() => {
                                        const isLikelyDownload = isLikelyDownloadUrl(linkURL);
                                        handleNewTab(linkURL, !isLikelyDownload, {
                                            isOpenedByNewWindow: true,
                                            openerTabId: cm.tabId || activeTab?.id || null,
                                            isDownloadTab: isLikelyDownload
                                        });
                                        closeContextMenu();
                                    }}
                                />
                                <MenuItem
                                    icon={Layers}
                                    label={t('pop.ctx.openBackgroundTab', null, 'Open in Background Tab')}
                                    onClick={() => {
                                        handleNewTab(linkURL, false, {
                                            isOpenedByNewWindow: true,
                                            openerTabId: cm.tabId || activeTab?.id || null,
                                            isDownloadTab: isLikelyDownloadUrl(linkURL)
                                        });
                                        closeContextMenu();
                                    }}
                                />
                                <MenuItem
                                    icon={MonitorPlay}
                                    label={t('pop.ctx.openLinkSplitView', null, 'Open Link in Split View')}
                                    accent
                                    onClick={() => {
                                        const newTabId = `t-${Date.now()}`;
                                        useTabStore.getState().addTab({
                                            id: newTabId,
                                            title: t('pop.ctx.linkSplit', null, 'Link Split'),
                                            url: linkURL,
                                            active: false,
                                            folderId: null
                                        });
                                        useUIStore.getState().toggleSplitView(newTabId);
                                        closeContextMenu();
                                    }}
                                />
                                <MenuItem
                                    icon={Copy}
                                    label={t('pop.ctx.copyLinkAddress', null, 'Copy Link Address')}
                                    shortcut="Ctrl+C"
                                    onClick={() => {
                                        copyTextToClipboard(linkURL);
                                        showToast(t('pop.ctx.linkAddressCopied', null, 'Link address copied'));
                                        closeContextMenu();
                                    }}
                                />
                                {/^https?:\/\//i.test(linkURL) && (
                                    <MenuItemWithSubmenu
                                        icon={Send}
                                        label={t('pop.ctx.sendLinkToDevice', null, 'Send Link to Device')}
                                    >
                                        <MenuSectionHeader label={t('pop.ctx.selectDevice', null, 'Select Device')} icon={Send} />
                                        {syncUser && syncMasterPass ? (
                                            <>
                                                <MenuItem
                                                    icon={Globe}
                                                    label={t('pop.ctx.allDevices', null, 'All QBrowse Devices')}
                                                    accent
                                                    onClick={() => {
                                                        sendTabToDevices({ id: `link_${Date.now()}`, title: linkURL, url: linkURL }, null);
                                                        closeContextMenu();
                                                    }}
                                                />
                                                {remoteDeviceTabs.map((dev) => {
                                                    const isMobile = /android|iphone|ipad|mobile|pixel|galaxy/i.test(String(dev?.deviceName || ''));
                                                    return (
                                                        <MenuItem
                                                            key={dev.deviceId}
                                                            icon={isMobile ? Smartphone : Laptop}
                                                            label={dev.deviceName || 'QBrowse Device'}
                                                            onClick={() => {
                                                                sendTabToDevices({ id: `link_${Date.now()}`, title: linkURL, url: linkURL }, dev);
                                                                closeContextMenu();
                                                            }}
                                                        />
                                                    );
                                                })}
                                            </>
                                        ) : (
                                            <MenuItem
                                                icon={User}
                                                label={t('pop.ctx.signInToSend', null, 'Sign in to QSync...')}
                                                onClick={() => {
                                                    useUIStore.getState().openPopover('userProfile');
                                                    closeContextMenu();
                                                }}
                                            />
                                        )}
                                    </MenuItemWithSubmenu>
                                )}
                                <MenuItem
                                    icon={Download}
                                    label={t('pop.ctx.downloadLinkTarget', null, 'Download Link Target')}
                                    onClick={() => {
                                        if (wv && typeof wv.downloadURL === 'function') {
                                            wv.downloadURL(linkURL);
                                        } else if (window.electronAPI?.openExternal) {
                                            window.electronAPI.openExternal(linkURL);
                                        }
                                        showToast(t('pop.ctx.downloadStarted', null, 'Download started...'));
                                        closeContextMenu();
                                    }}
                                />
                                <MenuDivider />
                            </>
                        )}

                        {/* TEXT SELECTION CONTEXT */}
                        {hasSelection && (
                            <>
                                <div className={`px-2.5 py-1 flex items-center justify-between text-[11px] font-semibold border-b mb-1 ${isBright ? 'text-zinc-600 border-black/[0.06]' : 'text-white/70 border-white/[0.08]'}`}>
                                    <span className="truncate max-w-[150px]">"{selectionText}"</span>
                                    <span className="text-[10px] text-accent font-mono">{t('pop.ctx.selected', null, 'Selected')}</span>
                                </div>

                                <MenuItem
                                    icon={Copy}
                                    label={t('common.copy', null, 'Copy')}
                                    shortcut="Ctrl+C"
                                    onClick={() => {
                                        try { wv?.focus?.(); wv?.copy?.(); } catch (_) {}
                                        copyTextToClipboard(selectionText);
                                        showToast(t('pop.ctx.selectedTextCopied', null, 'Selected text copied'));
                                        closeContextMenu();
                                    }}
                                />

                                <MenuItem
                                    icon={Search}
                                    label={t('pop.ctx.searchWith', { engine: engineName }, `Search with ${engineName}`)}
                                    onClick={() => {
                                        handleNewTab(getSearchUrl(selectionText));
                                        closeContextMenu();
                                    }}
                                />

                                {selectionToolsMode !== 'disabled' && (
                                    <>
                                        <HighlightSwatches
                                            onSelectColor={(colorId) => {
                                                handleContextHighlight(colorId);
                                                closeContextMenu();
                                            }}
                                        />

                                        <MenuItem
                                            icon={StickyNote}
                                            label={t('pop.ctx.addNote', null, 'Add Note...')}
                                            onClick={() => {
                                                handleContextAddNote();
                                                closeContextMenu();
                                            }}
                                        />
                                    </>
                                )}

                                {/* AI Actions Submenu */}
                                <MenuItemWithSubmenu
                                    icon={Sparkles}
                                    label={t('pop.ctx.aiActions', null, 'AI Actions')}
                                    accent
                                >
                                    <MenuItem
                                        icon={HelpCircle}
                                        label={t('pop.ctx.explainSelection', null, 'Explain Selection')}
                                        onClick={() => {
                                            handleAIAction('Please explain this concisely in simple terms', selectionText);
                                            closeContextMenu();
                                        }}
                                    />
                                    <MenuItem
                                        icon={FileText}
                                        label={t('pop.ctx.summarizeSelection', null, 'Summarize Selection')}
                                        onClick={() => {
                                            handleAIAction('Please provide a bulleted summary of this text', selectionText);
                                            closeContextMenu();
                                        }}
                                    />
                                    <MenuItem
                                        icon={Globe}
                                        label={t('pop.ctx.translateToEnglish', null, 'Translate to English')}
                                        onClick={() => {
                                            handleAIAction('Please translate this to English and explain key nuances', selectionText);
                                            closeContextMenu();
                                        }}
                                    />
                                    <MenuItem
                                        icon={MessageSquare}
                                        label={t('pop.ctx.sendToAiChat', null, 'Send to AI Chat')}
                                        onClick={() => {
                                            handleAIAction('', selectionText, false);
                                            closeContextMenu();
                                        }}
                                    />
                                </MenuItemWithSubmenu>

                                <MenuDivider />
                            </>
                        )}

                        {/* EDITABLE INPUT CONTEXT */}
                        {isEditable && (
                            <>
                                <MenuItem
                                    icon={RotateCcw}
                                    label={t('pop.ctx.undo', null, 'Undo')}
                                    shortcut="Ctrl+Z"
                                    disabled={editFlags.canUndo === false}
                                    onClick={() => {
                                        if (wv) {
                                            try { wv.focus?.(); } catch (_) {}
                                            if (typeof wv.undo === 'function') wv.undo();
                                        }
                                        closeContextMenu();
                                    }}
                                />
                                <MenuItem
                                    icon={RotateCw}
                                    label={t('pop.ctx.redo', null, 'Redo')}
                                    shortcut="Ctrl+Y"
                                    disabled={editFlags.canRedo === false}
                                    onClick={() => {
                                        if (wv) {
                                            try { wv.focus?.(); } catch (_) {}
                                            if (typeof wv.redo === 'function') wv.redo();
                                        }
                                        closeContextMenu();
                                    }}
                                />
                                <MenuDivider />
                                <MenuItem
                                    icon={Scissors}
                                    label={t('pop.ctx.cut', null, 'Cut')}
                                    shortcut="Ctrl+X"
                                    disabled={editFlags.canCut === false && !hasSelection}
                                    onClick={() => {
                                        if (selectionText) copyTextToClipboard(selectionText);
                                        if (wv) {
                                            try { wv.focus?.(); } catch (_) {}
                                            if (typeof wv.cut === 'function') wv.cut();
                                        }
                                        closeContextMenu();
                                    }}
                                />
                                <MenuItem
                                    icon={Copy}
                                    label={t('common.copy', null, 'Copy')}
                                    shortcut="Ctrl+C"
                                    disabled={editFlags.canCopy === false && !hasSelection}
                                    onClick={() => {
                                        if (wv) {
                                            try { wv.focus?.(); } catch (_) {}
                                            if (typeof wv.copy === 'function') wv.copy();
                                        }
                                        if (selectionText) copyTextToClipboard(selectionText);
                                        closeContextMenu();
                                    }}
                                />
                                <MenuItem
                                    icon={Clipboard}
                                    label={t('pop.ctx.paste', null, 'Paste')}
                                    shortcut="Ctrl+V"
                                    onClick={() => {
                                        if (wv) {
                                            try { wv.focus?.(); } catch (_) {}
                                            if (typeof wv.paste === 'function') wv.paste();
                                        }
                                        closeContextMenu();
                                    }}
                                />
                                <MenuItem
                                    icon={FileText}
                                    label={t('pop.ctx.pastePlainText', null, 'Paste as Plain Text')}
                                    shortcut="Ctrl+Shift+V"
                                    onClick={() => {
                                        if (wv) {
                                            try { wv.focus?.(); } catch (_) {}
                                            if (typeof wv.pasteAndMatchStyle === 'function') {
                                                wv.pasteAndMatchStyle();
                                            } else if (typeof wv.paste === 'function') {
                                                wv.paste();
                                            }
                                        }
                                        closeContextMenu();
                                    }}
                                />
                                <MenuItem
                                    icon={CheckSquare}
                                    label={t('pop.ctx.selectAll', null, 'Select All')}
                                    shortcut="Ctrl+A"
                                    onClick={() => {
                                        if (wv) {
                                            try { wv.focus?.(); } catch (_) {}
                                            if (typeof wv.selectAll === 'function') wv.selectAll();
                                        }
                                        closeContextMenu();
                                    }}
                                />
                                <MenuDivider />
                            </>
                        )}

                        {/* GENERAL PAGE ACTIONS */}
                        {!linkURL && !hasImage && !hasSelection && !isEditable && (
                            <>
                                {pageURL && /^https?:\/\//i.test(pageURL) && (() => {
                                    const pwaStore = usePwaStore.getState();
                                    const existingPwa = pwaStore.findInstalledForUrl?.(pageURL);
                                    const manifest = activeTab?.pwaManifest;
                                    return (
                                        <MenuItem
                                            icon={AppWindow}
                                            label={existingPwa
                                                ? t('pwa.openInAppMenu', { name: existingPwa.name }, `Open in ${existingPwa.name}`)
                                                : t('pwa.installMenu', null, 'Install App (PWA)...')}
                                            onClick={() => {
                                                if (existingPwa) {
                                                    pwaStore.launchPwa(existingPwa.id);
                                                } else {
                                                    let origin = '';
                                                    let fallbackName = pageURL;
                                                    try {
                                                        const u = new URL(pageURL);
                                                        origin = u.origin;
                                                        fallbackName = activeTab?.title || u.hostname.replace(/^www\./i, '');
                                                    } catch (_) {}
                                                    pwaStore.openInstallModal(manifest || {
                                                        name: fallbackName,
                                                        shortName: fallbackName,
                                                        startUrl: pageURL,
                                                        origin,
                                                        scope: origin ? `${origin}/` : pageURL,
                                                        iconUrl: origin ? `https://www.google.com/s2/favicons?domain=${encodeURIComponent(new URL(origin).hostname)}&sz=128` : ''
                                                    });
                                                }
                                                closeContextMenu();
                                            }}
                                        />
                                    );
                                })()}
                                {pageURL && /^https?:\/\//i.test(pageURL) && (
                                    <MenuItemWithSubmenu
                                        icon={Send}
                                        label={t('pop.ctx.sendPageToDevice', null, 'Send Page to Device')}
                                    >
                                        <MenuSectionHeader label={t('pop.ctx.selectDevice', null, 'Select Device')} icon={Send} />
                                        {syncUser && syncMasterPass ? (
                                            <>
                                                <MenuItem
                                                    icon={Globe}
                                                    label={t('pop.ctx.allDevices', null, 'All QBrowse Devices')}
                                                    accent
                                                    onClick={() => {
                                                        sendTabToDevices(activeTab || { id: `page_${Date.now()}`, title: pageURL, url: pageURL }, null);
                                                        closeContextMenu();
                                                    }}
                                                />
                                                {remoteDeviceTabs.map((dev) => {
                                                    const isMobile = /android|iphone|ipad|mobile|pixel|galaxy/i.test(String(dev?.deviceName || ''));
                                                    return (
                                                        <MenuItem
                                                            key={dev.deviceId}
                                                            icon={isMobile ? Smartphone : Laptop}
                                                            label={dev.deviceName || 'QBrowse Device'}
                                                            onClick={() => {
                                                                sendTabToDevices(activeTab || { id: `page_${Date.now()}`, title: pageURL, url: pageURL }, dev);
                                                                closeContextMenu();
                                                            }}
                                                        />
                                                    );
                                                })}
                                            </>
                                        ) : (
                                            <MenuItem
                                                icon={User}
                                                label={t('pop.ctx.signInToSend', null, 'Sign in to QSync...')}
                                                onClick={() => {
                                                    useUIStore.getState().openPopover('userProfile');
                                                    closeContextMenu();
                                                }}
                                            />
                                        )}
                                    </MenuItemWithSubmenu>
                                )}
                                <MenuItem
                                    icon={Clipboard}
                                    label={t('pop.ctx.paste', null, 'Paste')}
                                    shortcut="Ctrl+V"
                                    onClick={() => {
                                        if (wv) {
                                            try { wv.focus?.(); } catch (_) {}
                                            if (typeof wv.paste === 'function') wv.paste();
                                        }
                                        closeContextMenu();
                                    }}
                                />
                                <MenuItem
                                    icon={CheckSquare}
                                    label={t('pop.ctx.selectAll', null, 'Select All')}
                                    shortcut="Ctrl+A"
                                    onClick={() => {
                                        if (wv) {
                                            try { wv.focus?.(); } catch (_) {}
                                            if (typeof wv.selectAll === 'function') wv.selectAll();
                                        }
                                        closeContextMenu();
                                    }}
                                />
                                <MenuDivider />
                                <MenuItem
                                    icon={BookOpen}
                                    label={t('pop.ctx.toggleReaderMode', null, 'Toggle Reader Mode')}
                                    shortcut="Ctrl+Alt+R"
                                    onClick={() => {
                                        useUIStore.getState().toggleReaderMode();
                                        closeContextMenu();
                                    }}
                                />
                                <MenuItem
                                    icon={Sparkles}
                                    label={t('pop.ctx.hideDistractingItems', null, 'Hide Distracting Items...')}
                                    onClick={() => {
                                        useUIStore.getState().toggleElementEraser(true);
                                        closeContextMenu();
                                    }}
                                />
                                {(() => {
                                    const uiState = useUIStore.getState();
                                    const isEphemeral = activeSpace === 'ghost' || activeSpace === 'tor';
                                    let cleanHost = '';
                                    try {
                                        if (pageURL) cleanHost = new URL(pageURL).hostname.replace(/^www\./i, '').toLowerCase();
                                    } catch (_) {}
                                    const rules = isEphemeral
                                        ? (uiState.eraserSessionRules?.[activeTab?.id] || [])
                                        : (cleanHost ? (uiState.hiddenElementsByDomain?.[cleanHost] || []) : []);
                                    if (!rules.length) return null;
                                    return (
                                        <MenuItem
                                            icon={RotateCcw}
                                            label={t('pop.ctx.showHiddenItemsCount', { count: rules.length }, `Show Hidden Items (${rules.length})`)}
                                            onClick={() => {
                                                uiState.clearHiddenElementsForDomain(cleanHost, { ephemeral: isEphemeral, tabId: activeTab?.id });
                                                showToast(t('chrome.eraserRestoredAllToast', null, 'Restored all hidden items on this page'));
                                                closeContextMenu();
                                            }}
                                        />
                                    );
                                })()}
                                <MenuItem
                                    icon={Palette}
                                    label={t('pop.ctx.recolorWebsite', null, 'Recolor Website...')}
                                    shortcut="Ctrl+Shift+P"
                                    onClick={() => {
                                        useUIStore.getState().toggleSiteRecolor(true);
                                        closeContextMenu();
                                    }}
                                />
                                {(() => {
                                    const uiState = useUIStore.getState();
                                    const isEphemeral = activeSpace === 'ghost' || activeSpace === 'tor';
                                    let cleanHost = '';
                                    try {
                                        if (pageURL) cleanHost = new URL(pageURL).hostname.replace(/^www\./i, '').toLowerCase();
                                    } catch (_) {}
                                    const cfg = isEphemeral
                                        ? uiState.recolorSessionByTab?.[activeTab?.id]
                                        : (cleanHost ? uiState.siteRecolorByDomain?.[cleanHost] : null);
                                    const hasRecolor = Boolean(cfg && (cfg.autoTheme?.enabled || (cfg.elementRules && cfg.elementRules.length > 0)));
                                    if (!hasRecolor) return null;
                                    return (
                                        <MenuItem
                                            icon={RotateCcw}
                                            label={t('pop.ctx.resetSiteColors', null, 'Reset Site Colors')}
                                            onClick={() => {
                                                uiState.clearSiteRecolorForDomain(cleanHost, { ephemeral: isEphemeral, tabId: activeTab?.id });
                                                showToast(t('chrome.recolorResetToast', { domain: cleanHost }, `Reset custom colors for ${cleanHost}`));
                                                closeContextMenu();
                                            }}
                                        />
                                    );
                                })()}
                                <MenuItem
                                    icon={Search}
                                    label={t('pop.ctx.findInPage', null, 'Find in Page...')}
                                    shortcut="Ctrl+F"
                                    onClick={() => {
                                        useUIStore.getState().setIsFindOpen(true);
                                        closeContextMenu();
                                    }}
                                />
                                {activeTab && (
                                    <>
                                        <MenuItem
                                            icon={activeTab.isMuted ? Volume2 : VolumeX}
                                            label={activeTab.isMuted ? t('nav.unmuteTab', null, 'Unmute Tab') : t('nav.muteTab', null, 'Mute Tab')}
                                            onClick={() => {
                                                handleToggleMute(activeTab.id, activeSpace);
                                                closeContextMenu();
                                            }}
                                        />
                                        <MenuItem
                                            icon={Layers}
                                            label={t('pop.ctx.duplicateTab', null, 'Duplicate Tab')}
                                            onClick={() => {
                                                duplicateTab(activeTab.id, activeSpace);
                                                closeContextMenu();
                                            }}
                                        />
                                        <MenuItemWithSubmenu
                                            icon={ArrowRightLeft}
                                            label={t('pop.ctx.moveTabToSpace', null, 'Move Tab to Space')}
                                        >
                                            <MenuSectionHeader label={t('pop.ctx.destinationSpace', null, 'Destination Space')} icon={ArrowRightLeft} />
                                            {spaces.map(sp => {
                                                const isCurrent = sp.id === activeSpace;
                                                return (
                                                    <MenuItem
                                                        key={sp.id}
                                                        icon={sp.icon}
                                                        label={sp.name}
                                                        shortcut={isCurrent ? t('pop.ctx.current', null, 'Current') : formatTabCount(sp.count)}
                                                        disabled={isCurrent}
                                                        onClick={() => {
                                                            moveTabToSpace(activeTab.id, activeSpace, sp.id);
                                                            closeAll();
                                                        }}
                                                    />
                                                );
                                            })}
                                        </MenuItemWithSubmenu>
                                    </>
                                )}
                                <MenuItem
                                    icon={FileDown}
                                    label={t('pop.ctx.saveCleanPdf', null, 'Save as Clean PDF...')}
                                    onClick={() => {
                                        useUIStore.getState().saveActivePageAsPDF();
                                        closeContextMenu();
                                    }}
                                />
                                <MenuItem
                                    icon={Printer}
                                    label={t('pop.ctx.print', null, 'Print...')}
                                    shortcut="Ctrl+P"
                                    onClick={() => {
                                        useUIStore.getState().printActivePage();
                                        closeContextMenu();
                                    }}
                                />
                                <MenuItem
                                    icon={Code}
                                    label={t('pop.ctx.viewPageSource', null, 'View Page Source')}
                                    onClick={() => {
                                        if (pageURL) {
                                            handleNewTab(`view-source:${pageURL}`);
                                        }
                                        closeContextMenu();
                                    }}
                                />
                                <MenuDivider />
                            </>
                        )}

                        {/* Registered Extension Context Menus */}
                        {(() => {
                            const matchingExtItems = extContextMenus.filter((item) => {
                                if (!item || !item.title || item.visible === false) return false;
                                const ctxs = Array.isArray(item.contexts) && item.contexts.length > 0 ? item.contexts : ['page'];
                                if (ctxs.includes('all')) return true;
                                if (hasSelection && ctxs.includes('selection')) return true;
                                if (linkURL && ctxs.includes('link')) return true;
                                if (hasImage && ctxs.includes('image')) return true;
                                if (isEditable && ctxs.includes('editable')) return true;
                                if (ctxs.includes('page')) return true;
                                return false;
                            });
                            if (matchingExtItems.length === 0) return null;
                            return (
                                <>
                                    {matchingExtItems.map((item) => (
                                        <MenuItem
                                            key={`ext-ctx-${item.extId || 'ext'}-${item.id}`}
                                            icon={Puzzle}
                                            label={selectionText ? item.title.replace(/%s/g, selectionText.slice(0, 24)) : item.title}
                                            disabled={item.enabled === false}
                                            onClick={() => {
                                                window.electronAPI?.extContextMenuClick?.(item.id, {
                                                    extId: item.extId,
                                                    pageUrl: pageURL,
                                                    linkUrl: linkURL,
                                                    srcUrl: srcURL,
                                                    selectionText,
                                                    mediaType: cm.mediaType,
                                                    editable: Boolean(isEditable)
                                                });
                                                closeContextMenu();
                                            }}
                                        />
                                    ))}
                                    <MenuDivider />
                                </>
                            );
                        })()}

                        <MenuItem
                            icon={Terminal}
                            label={t('pop.ctx.inspectElement', null, 'Inspect Element')}
                            onClick={() => {
                                if (wv && typeof wv.inspectElement === 'function' && cm.x != null && cm.y != null) {
                                    wv.inspectElement(cm.x, cm.y);
                                } else if (window.electronAPI?.openDevTools) {
                                    window.electronAPI.openDevTools();
                                }
                                closeContextMenu();
                            }}
                        />
                    </MenuContainer>
                );
            })()}

            {/* ========================================================================= */}
            {/* 2. TAB CONTEXT MENU (SIDEBAR TABS) */}
            {/* ========================================================================= */}
            {(tabContextMenu || isTabContextMenuClosing) && (() => {
                const tm = tabContextMenu || {};
                const tab = tm.tab || {};
                const spaceType = tm.spaceType || 'personal';

                const tabPillItems = [
                    {
                        icon: RefreshCw,
                        title: t('pop.ctx.reloadTab', null, 'Reload Tab'),
                        onClick: () => {
                            reloadTab(tab.id);
                            closeTabContextMenu();
                        }
                    },
                    {
                        icon: tab.isMuted ? Volume2 : VolumeX,
                        title: tab.isMuted ? t('nav.unmuteTab', null, 'Unmute Tab') : t('nav.muteTab', null, 'Mute Tab'),
                        onClick: () => {
                            handleToggleMute(tab.id, spaceType);
                            closeTabContextMenu();
                        }
                    },
                    {
                        icon: spaceType === 'pinned' ? Minus : Pin,
                        title: spaceType === 'pinned' ? t('nav.unpinTab', null, 'Unpin Tab') : t('nav.pinTab', null, 'Pin Tab'),
                        onClick: () => {
                            if (spaceType === 'pinned') handleUnpinTab(tab);
                            else handlePinTab(tab);
                            closeTabContextMenu();
                        }
                    },
                    {
                        icon: MonitorPlay,
                        title: t('pop.ctx.openInSplitView', null, 'Open in Split View'),
                        accent: true,
                        onClick: () => {
                            const isBlank = !tab?.url || tab.url === '' || tab.url === 'about:blank' || tab.url === 'qbrowse://newtab';
                            useUIStore.getState().toggleSplitView(isBlank ? null : tab.id);
                            closeTabContextMenu();
                        }
                    },
                    {
                        icon: X,
                        title: t('nav.closeTab', null, 'Close Tab'),
                        danger: true,
                        onClick: () => {
                            handleCloseTab(tab.id);
                            closeTabContextMenu();
                        }
                    }
                ];

                return (
                    <MenuContainer
                        key={`tab-${tm.openedAt || `${tm.x}-${tm.y}`}`}
                        x={tm.x}
                        y={tm.y}
                        isClosing={isTabContextMenuClosing}
                        onClose={closeTabContextMenu}
                        className="w-60"
                    >
                        {/* Header Pill Row */}
                        <MenuHeaderPills items={tabPillItems} />

                        {/* Tab Title preview */}
                        <MenuSectionHeader>
                            {tab.title || t('pop.ctx.tabActions', null, 'Tab Actions')}
                        </MenuSectionHeader>

                        <MenuItem
                            icon={Layers}
                            label={t('pop.ctx.duplicateTab', null, 'Duplicate Tab')}
                            onClick={() => {
                                duplicateTab(tab.id, spaceType);
                                closeTabContextMenu();
                            }}
                        />

                        {spaceType !== 'pinned' && tab.url && tab.url !== 'about:blank' && (
                            <MenuItem
                                icon={Pin}
                                label={t('pop.ctx.pinToAppBar', null, 'Pin to App Bar')}
                                onClick={() => {
                                    handlePinTab(tab);
                                    closeTabContextMenu();
                                }}
                            />
                        )}

                        <MenuItem
                            icon={Copy}
                            label={t('pop.ctx.copyTabUrl', null, 'Copy Tab URL')}
                            onClick={() => {
                                if (tab.url) {
                                    navigator.clipboard.writeText(tab.url);
                                    showToast(t('pop.ctx.tabUrlCopied', null, 'Tab URL copied'));
                                }
                                closeTabContextMenu();
                            }}
                        />

                        <MenuItem
                            icon={MonitorPlay}
                            label={t('pop.ctx.openInSplitView', null, 'Open in Split View')}
                            accent
                            onClick={() => {
                                useUIStore.getState().toggleSplitView(tab.id);
                                closeTabContextMenu();
                            }}
                        />

                        {!tab.suspended && (
                            <MenuItem
                                icon={Moon}
                                label={t('pop.ctx.suspendTab', null, 'Suspend Tab (Save RAM)')}
                                onClick={() => {
                                    suspendTab(tab.id);
                                    closeTabContextMenu();
                                }}
                            />
                        )}

                        {!tab.suspended && tab.isAudible && (
                            <MenuItem
                                icon={PictureInPicture2}
                                label={t('pop.ctx.pictureInPicture', null, 'Picture-in-Picture')}
                                onClick={() => {
                                    const wv = document.querySelector(`webview#webview-${tab.id}`);
                                    if (wv && typeof wv.executeJavaScript === 'function') {
                                        wv.executeJavaScript(`(() => {
                                            if (document.pictureInPictureElement) { document.exitPictureInPicture().catch(()=>{}); return; }
                                            const vids = Array.from(document.querySelectorAll('video')).filter(v => v.readyState >= 2 && !v.disablePictureInPicture);
                                            vids.sort((a, b) => (b.getBoundingClientRect().width * b.getBoundingClientRect().height) - (a.getBoundingClientRect().width * a.getBoundingClientRect().height));
                                            if (vids[0] && typeof vids[0].requestPictureInPicture === 'function') vids[0].requestPictureInPicture().catch(()=>{});
                                        })()`).catch(() => {});
                                    }
                                    closeTabContextMenu();
                                }}
                            />
                        )}

                        {tab.url && /^https?:\/\//i.test(tab.url) && (
                            <MenuItemWithSubmenu
                                icon={Send}
                                label={t('pop.ctx.sendToDevice', null, 'Send to Device')}
                            >
                                <MenuSectionHeader label={t('pop.ctx.selectDevice', null, 'Select Device')} icon={Send} />
                                {syncUser && syncMasterPass ? (
                                    <>
                                        <MenuItem
                                            icon={Globe}
                                            label={t('pop.ctx.allDevices', null, 'All QBrowse Devices')}
                                            accent
                                            onClick={() => {
                                                sendTabToDevices(tab, null);
                                                closeAll();
                                            }}
                                        />
                                        {remoteDeviceTabs.map((dev) => {
                                            const isMobile = /android|iphone|ipad|mobile|pixel|galaxy/i.test(String(dev?.deviceName || ''));
                                            return (
                                                <MenuItem
                                                    key={dev.deviceId}
                                                    icon={isMobile ? Smartphone : Laptop}
                                                    label={dev.deviceName || 'QBrowse Device'}
                                                    onClick={() => {
                                                        sendTabToDevices(tab, dev);
                                                        closeAll();
                                                    }}
                                                />
                                            );
                                        })}
                                    </>
                                ) : (
                                    <MenuItem
                                        icon={User}
                                        label={t('pop.ctx.signInToSend', null, 'Sign in to QSync...')}
                                        onClick={() => {
                                            useUIStore.getState().openPopover('userProfile');
                                            closeAll();
                                        }}
                                    />
                                )}
                            </MenuItemWithSubmenu>
                        )}

                        <MenuDivider />

                        {/* Move to Space Submenu */}
                        <MenuItemWithSubmenu
                            icon={ArrowRightLeft}
                            label={t('pop.ctx.moveToSpace', null, 'Move to Space')}
                        >
                            <MenuSectionHeader label={t('pop.ctx.destinationSpace', null, 'Destination Space')} icon={ArrowRightLeft} />
                            {spaces.map(sp => {
                                const isCurrent = sp.id === spaceType;
                                return (
                                    <MenuItem
                                        key={sp.id}
                                        icon={sp.icon}
                                        label={sp.name}
                                        shortcut={isCurrent ? t('pop.ctx.current', null, 'Current') : formatTabCount(sp.count)}
                                        disabled={isCurrent}
                                        onClick={() => {
                                            moveTabToSpace(tab.id, spaceType, sp.id);
                                            closeAll();
                                        }}
                                    />
                                );
                            })}
                        </MenuItemWithSubmenu>

                        <MenuDivider />

                        <MenuItem
                            icon={Layers}
                            label={t('pop.ctx.closeOtherTabs', null, 'Close Other Tabs')}
                            danger
                            onClick={() => {
                                closeOtherTabs(tab.id, spaceType);
                                closeTabContextMenu();
                            }}
                        />
                        <MenuItem
                            icon={ArrowRight}
                            label={t('pop.ctx.closeTabsBelow', null, 'Close Tabs Below')}
                            danger
                            onClick={() => {
                                closeTabsBelow(tab.id, spaceType);
                                closeTabContextMenu();
                            }}
                        />
                        <MenuItem
                            icon={X}
                            label={t('nav.closeTab', null, 'Close Tab')}
                            shortcut="Ctrl+W"
                            danger
                            onClick={() => {
                                handleCloseTab(tab.id);
                                closeTabContextMenu();
                            }}
                        />
                    </MenuContainer>
                );
            })()}

            {/* ========================================================================= */}
            {/* 3. PINNED APPS CONTEXT MENU (MULTI-TAB STACK SUPPORT) */}
            {/* ========================================================================= */}
            {(pinnedContextMenu || isPinnedContextMenuClosing) && (() => {
                const pm = pinnedContextMenu || {};
                const pin = pm.pin || {};
                const pinUrl = getPinHomeUrl(pin);

                const tabState = useTabStore.getState();
                const currentTabs = tabState.getTabsForSpace ? (tabState.getTabsForSpace(activeSpace) || []) : (
                    activeSpace === 'personal' ? privateTabs :
                    (activeSpace === 'work' ? workTabs :
                    (activeSpace === 'ghost' ? ghostTabs : torTabs))
                );
                const setTabs = (updater) => tabState.setTabsForSpace
                    ? tabState.setTabsForSpace(activeSpace, updater)
                    : (activeSpace === 'personal' ? setPrivateTabs(updater) :
                      (activeSpace === 'work' ? setWorkTabs(updater) :
                      (activeSpace === 'ghost' ? setGhostTabs(updater) : setTorTabs(updater))));

                const pinTabs = currentTabs.filter(t => isTabForPin(t, pin));

                const handleSelectTab = (tab) => {
                    const ui = useUIStore.getState();
                    if (ui.isSplitView) {
                        ui.parkOrCloseSplitViewForTabSwitch?.({ instant: true });
                    }
                    setTabs(currentTabs.map(t => ({ 
                        ...t, 
                        active: t.id === tab.id,
                        suspended: t.id === tab.id ? false : t.suspended,
                        lastActiveAt: t.id === tab.id ? Date.now() : t.lastActiveAt
                    })));
                    ui.setCurrentUrl(tab.url || '');
                    closePinnedContextMenu();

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
                    addTab({
                        id: `t-${Date.now()}`,
                        pinnedId: pin.id,
                        title: pin.title,
                        url: pinUrl,
                        active: true,
                        folderId: null
                    });
                    closePinnedContextMenu();
                };

                const handleCloseAllInStack = () => {
                    pinTabs.forEach(t => handleCloseTab(t.id));
                    showToast(t('pop.ctx.closedStackTabs', { count: pinTabs.length, title: pin.title || t('pop.ctx.appFallback', null, 'App') }, `Closed ${pinTabs.length} tabs for ${pin.title}`));
                    closePinnedContextMenu();
                };

                return (
                    <MenuContainer
                        key={`pin-${pm.openedAt || `${pm.x}-${pm.y}`}`}
                        x={pm.x}
                        y={pm.y}
                        isClosing={isPinnedContextMenuClosing}
                        onClose={closePinnedContextMenu}
                        className="w-64"
                    >
                        {/* Pinned App Info Banner */}
                        <div className={`flex items-center justify-between p-1.5 border rounded-xl mb-1.5 ${
                            isBright ? 'bg-black/[0.035] border-black/[0.06]' : 'bg-black/25 border-white/[0.08]'
                        }`}>
                            <div className="flex items-center gap-2 min-w-0">
                                <div className={`w-6 h-6 rounded-lg border flex items-center justify-center p-1 flex-shrink-0 ${
                                    isBright ? 'bg-black/[0.04] border-black/10' : 'bg-white/5 border-white/10'
                                }`}>
                                    {getSafeFaviconUrl(pin.domain, settings, 64) ? (
                                        <img 
                                            src={getSafeFaviconUrl(pin.domain, settings, 64)} 
                                            alt="" 
                                            className="w-3.5 h-3.5 rounded-sm object-contain"
                                            onError={(e) => { e.target.style.display = 'none'; }}
                                        />
                                    ) : (
                                        <Globe size={11} className={isBright ? 'text-zinc-400' : 'text-white/40'} />
                                    )}
                                </div>
                                <div className="flex flex-col min-w-0">
                                    <span className={`text-xs font-semibold truncate max-w-[120px] ${
                                        isBright ? 'text-zinc-900' : 'text-white'
                                    }`}>
                                        {pin.title || pin.domain || t('pop.ctx.pinnedApp', null, 'Pinned App')}
                                    </span>
                                    <span className={`text-[9px] font-mono truncate max-w-[120px] ${
                                        isBright ? 'text-zinc-500' : 'text-white/40'
                                    }`}>
                                        {pin.domain}
                                    </span>
                                </div>
                            </div>
                            <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded-full border flex-shrink-0 ${
                                isBright ? 'bg-black/5 text-zinc-700 border-black/10' : 'bg-white/10 text-white/70 border-white/10'
                            }`}>
                                {formatTabCount(pinTabs.length)}
                            </span>
                        </div>

                        {/* Open Tabs in Stack List */}
                        {pinTabs.length > 0 && (
                            <div className="flex flex-col gap-1 mb-1">
                                <div className={`px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                                    isBright ? 'text-zinc-500' : 'text-white/40'
                                }`}>
                                    {t('pop.ctx.activeTabsInStack', null, 'Active Tabs in Stack')}
                                </div>
                                <div className="max-h-40 overflow-y-auto [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden flex flex-col gap-0.5">
                                    {pinTabs.map((tab) => {
                                        const isAudible = tab.isAudioPlaying || tab.isAudible;
                                        return (
                                            <div
                                                key={tab.id}
                                                data-menu-item
                                                onClick={() => handleSelectTab(tab)}
                                                className={`group flex items-center justify-between px-2 py-1.5 rounded-xl text-xs transition cursor-pointer ${tab.isClosing ? 'animate-row-collapse pointer-events-none' : ''} ${
                                                    tab.active
                                                        ? (isBright ? 'bg-accent/20 border border-accent/40 text-zinc-900 font-semibold shadow-xs' : 'bg-accent/20 border border-accent/40 text-white shadow-[0_0_12px_rgba(99,102,241,0.2)]')
                                                        : (isBright ? 'bg-black/[0.03] hover:bg-black/[0.07] text-zinc-700 hover:text-zinc-950 border border-transparent' : 'bg-white/[0.03] hover:bg-white/[0.08] text-white/80 hover:text-white border border-transparent')
                                                }`}
                                            >
                                                <div className="flex items-center gap-2 min-w-0 pr-1">
                                                    <div className="w-3.5 h-3.5 flex-shrink-0 flex items-center justify-center">
                                                        {getSafeFaviconUrl(tab.url, settings, 64) ? (
                                                            <img 
                                                                src={getSafeFaviconUrl(tab.url, settings, 64)} 
                                                                alt="" 
                                                                className="w-3 h-3 rounded-sm object-contain"
                                                                onError={(e) => { e.target.style.display = 'none'; }}
                                                            />
                                                        ) : (
                                                            <Globe size={11} className={isBright ? 'text-zinc-400' : 'text-white/40'} />
                                                        )}
                                                    </div>
                                                    <span className={`truncate max-w-[130px] text-[11px] ${
                                                        isBright ? (tab.active ? 'text-zinc-950 font-semibold' : 'text-zinc-700') : (tab.active ? 'text-white font-medium' : 'text-white/80')
                                                    }`}>
                                                        {tab.title || t('nav.newTab', null, 'New Tab')}
                                                    </span>
                                                </div>

                                                <div className="flex items-center gap-1.5 flex-shrink-0">
                                                    {isAudible && (
                                                        <Volume2 size={11} className="text-emerald-500 animate-pulse" />
                                                    )}
                                                    {tab.active && (
                                                        <span className="w-1.5 h-1.5 rounded-full bg-accent shadow-[0_0_6px_var(--accent)]" />
                                                    )}
                                                    <button
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            handleCloseTab(tab.id);
                                                        }}
                                                        className={`p-1 rounded transition opacity-0 group-hover:opacity-100 ${
                                                            isBright ? 'text-zinc-400 hover:text-red-500 hover:bg-black/5' : 'text-white/30 hover:text-red-400 hover:bg-white/10'
                                                        }`}
                                                        title={t('nav.closeTab', null, 'Close Tab')}
                                                    >
                                                        <X size={10} />
                                                    </button>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                                <MenuDivider />
                            </div>
                        )}

                        {/* Stack Actions */}
                        <MenuItem
                            icon={Plus}
                            label={t('pop.ctx.newPinnedAppTab', { title: pin.title || t('pop.ctx.appFallback', null, 'App') }, `New ${pin.title || 'App'} Tab`)}
                            accent
                            onClick={handleNewTabForPin}
                        />

                        <MenuItem
                            icon={MonitorPlay}
                            label={t('pop.ctx.openInSplitView', null, 'Open in Split View')}
                            onClick={() => {
                                useTabStore.getState().openPinInSplitView(pin);
                                closePinnedContextMenu();
                            }}
                        />

                        {pinTabs.length > 0 && !isSamePinHomeUrl(pinTabs[0].url, pin) && (
                            <MenuItem
                                icon={RotateCcw}
                                label={t('pop.ctx.resetPinHome', null, 'Reset to Home URL')}
                                onClick={() => {
                                    useTabStore.getState().handleNavigateTab(pinTabs[0].id, pinUrl, pin.title || pinTabs[0].title, { allowExternal: true });
                                    closePinnedContextMenu();
                                }}
                            />
                        )}

                        <MenuItem
                            icon={Copy}
                            label={t('pop.ctx.copyAppUrl', null, 'Copy App URL')}
                            onClick={() => {
                                if (pinUrl) {
                                    navigator.clipboard.writeText(pinUrl);
                                    showToast(t('pop.ctx.appUrlCopied', null, 'App URL copied'));
                                }
                                closePinnedContextMenu();
                            }}
                        />

                        <MenuDivider />

                        {pinTabs.length > 1 && (
                            <MenuItem
                                icon={Trash2}
                                label={t('pop.ctx.closeAllInStack', { count: pinTabs.length }, `Close All in Stack (${pinTabs.length})`)}
                                danger
                                onClick={handleCloseAllInStack}
                            />
                        )}

                        <MenuItem
                            icon={Minus}
                            label={t('pop.ctx.unpinFromBar', null, 'Unpin from Bar')}
                            danger
                            onClick={() => {
                                handleUnpinTab(pin);
                                closePinnedContextMenu();
                            }}
                        />
                    </MenuContainer>
                );
            })()}

            {/* ========================================================================= */}
            {/* 4. FOLDER CONTEXT MENU */}
            {/* ========================================================================= */}
            {(folderContextMenu || isFolderContextMenuClosing) && (() => {
                const fm = folderContextMenu || {};
                const folder = fm.folder || {};
                const spaceType = fm.spaceType || useTabStore.getState().activeSpace;

                return (
                    <MenuContainer
                        key={`folder-${fm.openedAt || `${fm.x}-${fm.y}`}`}
                        x={fm.x}
                        y={fm.y}
                        isClosing={isFolderContextMenuClosing}
                        onClose={closeFolderContextMenu}
                        className="w-56"
                    >
                        <MenuSectionHeader>
                            {folder.name || t('pop.ctx.folder', null, 'Folder')}
                        </MenuSectionHeader>

                        <MenuItem
                            icon={Plus}
                            label={t('pop.ctx.newTabInFolder', null, 'New Tab in Folder')}
                            onClick={() => {
                                useTabStore.getState().addTabToFolder(folder.id, spaceType);
                                closeFolderContextMenu();
                            }}
                        />
                        <MenuItem
                            icon={Pencil}
                            label={t('pop.ctx.renameFolder', null, 'Rename Folder')}
                            onClick={() => {
                                closeFolderContextMenu();
                                useTabStore.getState().setRenamingFolderId(folder.id);
                            }}
                        />

                        <MenuDivider />

                        <MenuItem
                            icon={Layers}
                            label={t('pop.ctx.closeAllTabsInFolder', null, 'Close All Tabs in Folder')}
                            danger
                            onClick={() => {
                                useTabStore.getState().closeAllTabsInFolder(folder.id, spaceType);
                                closeFolderContextMenu();
                            }}
                        />
                        <MenuItem
                            icon={Trash2}
                            label={t('pop.ctx.deleteFolder', null, 'Delete Folder')}
                            danger
                            onClick={() => {
                                closeFolderContextMenu();
                                useTabStore.getState().deleteFolder(folder.id);
                                showToast(t('pop.ctx.folderDeleted', null, 'Folder deleted'));
                            }}
                        />
                    </MenuContainer>
                );
            })()}

            {/* ========================================================================= */}
            {/* 5. TOP BAR / OMNIBOX & EXTENSION HUB CONTEXT MENU */}
            {/* ========================================================================= */}
            {(topBarContextMenu || isTopBarContextMenuClosing) && (() => {
                const tbm = topBarContextMenu || {};
                const url = tbm.url || useUIStore.getState().currentUrl || '';
                const wv = getTargetWebview(tbm.tabId);
                const hiddenIcons = useUIStore.getState().settings?.hiddenTopBarIcons || [];
                const iconMeta = tbm.iconId ? TOPBAR_EXTENSION_ICONS.find(i => i.id === tbm.iconId) : null;
                const localizedIconLabel = iconMeta
                    ? t(iconMeta.labelKey, null, iconMeta.label)
                    : (tbm.iconLabel || t('pop.ctx.toolbarIcon', null, 'Toolbar Icon'));
                const localizedShortIconLabel = iconMeta
                    ? t(iconMeta.labelKey, null, iconMeta.label)
                    : (tbm.iconLabel || t('pop.ctx.iconFallback', null, 'Icon'));

                const renderToolbarIconMenuItems = () => TOPBAR_EXTENSION_ICONS.map((item) => {
                    const isItemVisible = !hiddenIcons.includes(item.id);
                    const itemLabel = t(item.labelKey, null, item.label);
                    return (
                        <MenuItem
                            key={item.id}
                            icon={isItemVisible ? Check : EyeOff}
                            label={itemLabel}
                            accent={isItemVisible}
                            onClick={() => {
                                useUIStore.getState().toggleTopBarIcon(item.id);
                                showToast(
                                    isItemVisible
                                        ? t('pop.ctx.iconHidden', { label: itemLabel }, `Hidden ${item.label}`)
                                        : t('pop.ctx.iconShowing', { label: itemLabel }, `Showing ${item.label}`)
                                );
                            }}
                        />
                    );
                });

                if (tbm.iconId) {
                    return (
                        <MenuContainer
                            key={`topbar-icon-${tbm.openedAt || `${tbm.x}-${tbm.y}`}`}
                            x={tbm.x}
                            y={tbm.y}
                            isClosing={isTopBarContextMenuClosing}
                            onClose={closeTopBarContextMenu}
                            className="w-60"
                        >
                            <MenuSectionHeader>
                                {localizedIconLabel}
                            </MenuSectionHeader>

                            <MenuItem
                                icon={EyeOff}
                                label={t('pop.ctx.hideIcon', { label: localizedShortIconLabel }, `Hide "${tbm.iconLabel || 'Icon'}"`)}
                                onClick={() => {
                                    useUIStore.getState().hideTopBarIcon(tbm.iconId);
                                    showToast(t('pop.ctx.hiddenIconToast', { label: localizedShortIconLabel }, `Hidden "${tbm.iconLabel || 'Icon'}" from toolbar`));
                                    closeTopBarContextMenu();
                                }}
                            />

                            <MenuDivider />

                            <MenuItemWithSubmenu
                                icon={SlidersHorizontal}
                                label={t('pop.ctx.manageToolbarIcons', null, 'Manage Toolbar Icons')}
                            >
                                {renderToolbarIconMenuItems()}
                            </MenuItemWithSubmenu>

                            <MenuItem
                                icon={RotateCcw}
                                label={t('pop.ctx.restoreAllIcons', null, 'Restore All Icons')}
                                onClick={() => {
                                    useUIStore.getState().resetTopBarIcons();
                                    showToast(t('pop.ctx.allIconsRestored', null, 'All toolbar icons restored'));
                                    closeTopBarContextMenu();
                                }}
                            />

                            <MenuItem
                                icon={Settings}
                                label={t('pop.ctx.toolbarSettings', null, 'Toolbar Settings...')}
                                onClick={() => {
                                    useUIStore.getState().openSettings('layout');
                                    closeTopBarContextMenu();
                                }}
                            />
                        </MenuContainer>
                    );
                }

                if (tbm.isHubGeneral) {
                    return (
                        <MenuContainer
                            key={`topbar-hub-${tbm.openedAt || `${tbm.x}-${tbm.y}`}`}
                            x={tbm.x}
                            y={tbm.y}
                            isClosing={isTopBarContextMenuClosing}
                            onClose={closeTopBarContextMenu}
                            className="w-60"
                        >
                            <MenuSectionHeader>
                                {t('pop.ctx.toolbarExtensions', null, 'Toolbar & Extensions')}
                            </MenuSectionHeader>

                            <MenuItemWithSubmenu
                                icon={SlidersHorizontal}
                                label={t('pop.ctx.manageToolbarIcons', null, 'Manage Toolbar Icons')}
                            >
                                {renderToolbarIconMenuItems()}
                            </MenuItemWithSubmenu>

                            <MenuItem
                                icon={RotateCcw}
                                label={t('pop.ctx.restoreAllIcons', null, 'Restore All Icons')}
                                onClick={() => {
                                    useUIStore.getState().resetTopBarIcons();
                                    showToast(t('pop.ctx.allIconsRestored', null, 'All toolbar icons restored'));
                                    closeTopBarContextMenu();
                                }}
                            />

                            <MenuItem
                                icon={Settings}
                                label={t('pop.ctx.toolbarSettings', null, 'Toolbar Settings...')}
                                onClick={() => {
                                    useUIStore.getState().openSettings('layout');
                                    closeTopBarContextMenu();
                                }}
                            />
                        </MenuContainer>
                    );
                }

                return (
                    <MenuContainer
                        key={`topbar-${tbm.openedAt || `${tbm.x}-${tbm.y}`}`}
                        x={tbm.x}
                        y={tbm.y}
                        isClosing={isTopBarContextMenuClosing}
                        onClose={closeTopBarContextMenu}
                        className="w-60"
                    >
                        <MenuSectionHeader>
                            {t('pop.ctx.addressBar', null, 'Address Bar')}
                        </MenuSectionHeader>

                        <MenuItem
                            icon={Scissors}
                            label={t('pop.ctx.cut', null, 'Cut')}
                            shortcut="Ctrl+X"
                            onClick={() => {
                                window.dispatchEvent(new CustomEvent('qbrowse-omnibox-edit', { detail: { action: 'cut' } }));
                                closeTopBarContextMenu();
                            }}
                        />
                        <MenuItem
                            icon={Copy}
                            label={t('common.copy', null, 'Copy')}
                            shortcut="Ctrl+C"
                            onClick={() => {
                                window.dispatchEvent(new CustomEvent('qbrowse-omnibox-edit', { detail: { action: 'copy' } }));
                                closeTopBarContextMenu();
                            }}
                        />
                        <MenuItem
                            icon={Clipboard}
                            label={t('pop.ctx.paste', null, 'Paste')}
                            shortcut="Ctrl+V"
                            onClick={() => {
                                window.dispatchEvent(new CustomEvent('qbrowse-omnibox-edit', { detail: { action: 'paste' } }));
                                closeTopBarContextMenu();
                            }}
                        />
                        <MenuItem
                            icon={CornerDownLeft}
                            label={t('pop.ctx.pasteAndGo', null, 'Paste & Go')}
                            accent
                            onClick={async () => {
                                await handlePasteAndGo();
                                closeTopBarContextMenu();
                            }}
                        />
                        <MenuItem
                            icon={CheckSquare}
                            label={t('pop.ctx.selectAll', null, 'Select All')}
                            shortcut="Ctrl+A"
                            onClick={() => {
                                window.dispatchEvent(new CustomEvent('qbrowse-omnibox-edit', { detail: { action: 'selectAll' } }));
                                closeTopBarContextMenu();
                            }}
                        />

                        <MenuDivider />

                        <MenuItem
                            icon={Copy}
                            label={t('pop.ctx.copyCurrentUrl', null, 'Copy Current URL')}
                            onClick={() => {
                                if (url) {
                                    copyTextToClipboard(url);
                                    showToast(t('pop.ctx.urlCopied', null, 'URL copied to clipboard'));
                                }
                                closeTopBarContextMenu();
                            }}
                        />
                        <MenuItem
                            icon={RefreshCw}
                            label={t('pop.ctx.hardReload', null, 'Hard Reload (Bypass Cache)')}
                            shortcut="Ctrl+Shift+R"
                            onClick={() => {
                                if (wv && typeof wv.reloadIgnoringCache === 'function') {
                                    wv.reloadIgnoringCache();
                                } else if (wv && typeof wv.reload === 'function') {
                                    wv.reload();
                                }
                                showToast(t('pop.ctx.reloadingNoCache', null, 'Reloading without cache...'));
                                closeTopBarContextMenu();
                            }}
                        />
                        <MenuItem
                            icon={BookOpen}
                            label={t('pop.ctx.toggleReaderMode', null, 'Toggle Reader Mode')}
                            shortcut="Ctrl+Alt+R"
                            onClick={() => {
                                useUIStore.getState().toggleReaderMode();
                                closeTopBarContextMenu();
                            }}
                        />

                        <MenuDivider />

                        <MenuItemWithSubmenu
                            icon={SlidersHorizontal}
                            label={t('pop.ctx.toolbarIcons', null, 'Toolbar Icons')}
                        >
                            {renderToolbarIconMenuItems()}
                            <MenuDivider />
                            <MenuItem
                                icon={RotateCcw}
                                label={t('pop.ctx.restoreAllIcons', null, 'Restore All Icons')}
                                onClick={() => {
                                    useUIStore.getState().resetTopBarIcons();
                                    showToast(t('pop.ctx.allIconsRestored', null, 'All toolbar icons restored'));
                                }}
                            />
                        </MenuItemWithSubmenu>

                        <MenuItem
                            icon={Terminal}
                            label={t('pop.ctx.inspectPage', null, 'Inspect Page')}
                            onClick={() => {
                                if (window.electronAPI?.openDevTools) {
                                    window.electronAPI.openDevTools();
                                }
                                closeTopBarContextMenu();
                            }}
                        />
                    </MenuContainer>
                );
            })()}

            {/* ========================================================================= */}
            {/* 6. TOOL HUB CONTEXT MENU (DOWNLOADS, NOTES, AI CHAT) */}
            {/* ========================================================================= */}
            {(toolHubContextMenu || isToolHubContextMenuClosing) && (() => {
                const thm = toolHubContextMenu || {};
                const item = thm.item || {};
                const type = thm.type; // 'download' | 'note' | 'ai-chat'

                return (
                    <MenuContainer
                        key={`toolhub-${thm.openedAt || `${thm.x}-${thm.y}`}`}
                        x={thm.x}
                        y={thm.y}
                        isClosing={isToolHubContextMenuClosing}
                        onClose={closeToolHubContextMenu}
                        className="w-56"
                    >
                        {type === 'download' && (() => {
                            const fileName = item.fileName || item.filename || t('pop.ctx.downloadFallback', null, 'Download');
                            const ext = (fileName.split('.').pop() || '').toLowerCase();
                            const isImg = item.isScreenshot || ['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'bmp'].includes(ext);

                            return (
                                <>
                                    <MenuSectionHeader>
                                        {fileName}
                                    </MenuSectionHeader>
                                    {item.savePath && (
                                        <>
                                            <MenuItem
                                                icon={ExternalLink}
                                                label={t('pop.ctx.openFile', null, 'Open File')}
                                                onClick={() => {
                                                    if (window.electronAPI?.openFile) {
                                                        window.electronAPI.openFile(item.savePath);
                                                    }
                                                    closeToolHubContextMenu();
                                                }}
                                            />
                                            <MenuItem
                                                icon={FolderOpen}
                                                label={t('pop.ctx.showInFolder', null, 'Show in Folder')}
                                                onClick={() => {
                                                    if (window.electronAPI?.showItemInFolder) {
                                                        window.electronAPI.showItemInFolder(item.savePath);
                                                    }
                                                    closeToolHubContextMenu();
                                                }}
                                            />
                                            <MenuItem
                                                icon={ShieldCheck}
                                                label={item.checksum ? t('pop.ctx.copyChecksum', null, 'Copy SHA-256 Checksum') : t('pop.ctx.verifyCopyChecksum', null, 'Verify & Copy Checksum')}
                                                onClick={async () => {
                                                    let hash = item.checksum;
                                                    if (!hash && window.electronAPI?.verifyDownloadFile && item.savePath) {
                                                        const res = await window.electronAPI.verifyDownloadFile(item.savePath);
                                                        if (res?.verified && res.checksum) {
                                                            hash = res.checksum;
                                                            useUIStore.getState().updateDownload(item.id, { verified: true, checksum: hash });
                                                        }
                                                    }
                                                    if (hash) {
                                                        navigator.clipboard.writeText(hash);
                                                        showToast(t('pop.ctx.checksumCopied', null, 'SHA-256 checksum copied to clipboard'));
                                                    } else {
                                                        showToast(t('pop.ctx.verificationFailed', null, 'Verification failed - file not found'));
                                                    }
                                                    closeToolHubContextMenu();
                                                }}
                                            />
                                        </>
                                    )}
                                    {item.savePath && isImg && (
                                        <MenuItem
                                            icon={Copy}
                                            label={t('pop.ctx.copyImageToClipboard', null, 'Copy Image to Clipboard')}
                                            onClick={async () => {
                                                if (window.electronAPI?.copyImageToClipboard) {
                                                    await window.electronAPI.copyImageToClipboard(item.savePath);
                                                    showToast(t('pop.ctx.imageCopied', null, 'Image copied to clipboard'));
                                                } else {
                                                    showToast(t('pop.ctx.imageCopied', null, 'Image copied to clipboard'));
                                                }
                                                closeToolHubContextMenu();
                                            }}
                                        />
                                    )}
                                    {item.url && !item.url.startsWith('file://') && (
                                        <MenuItem
                                            icon={Copy}
                                            label={t('pop.ctx.copyDownloadLink', null, 'Copy Download Link')}
                                            onClick={() => {
                                                navigator.clipboard.writeText(item.url);
                                                showToast(t('pop.ctx.downloadLinkCopied', null, 'Download link copied'));
                                                closeToolHubContextMenu();
                                            }}
                                        />
                                    )}
                                    <MenuDivider />
                                    {item.savePath && (
                                        <MenuItem
                                            icon={Trash2}
                                            label={t('pop.ctx.deleteFileFromDisk', null, 'Delete File from Disk')}
                                            danger
                                            onClick={async () => {
                                                await useUIStore.getState().removeDownload?.(item.id, true);
                                                showToast(t('pop.ctx.fileDeletedFromDisk', null, 'File deleted from disk'));
                                                closeToolHubContextMenu();
                                            }}
                                        />
                                    )}
                                    <MenuItem
                                        icon={X}
                                        label={t('pop.ctx.removeFromList', null, 'Remove from List Only')}
                                        onClick={() => {
                                            useUIStore.getState().removeDownload?.(item.id, false);
                                            showToast(t('pop.ctx.removedFromHistory', null, 'Removed from history'));
                                            closeToolHubContextMenu();
                                        }}
                                    />
                                </>
                            );
                        })()}

                        {type === 'note' && (
                            <>
                                <MenuSectionHeader>
                                    {item.title || item.domain || t('pop.ctx.webNote', null, 'Web Note')}
                                </MenuSectionHeader>
                                <MenuItem
                                    icon={Copy}
                                    label={t('pop.ctx.copyNoteText', null, 'Copy Note Text')}
                                    onClick={() => {
                                        const noteText = item.note || item.text || '';
                                        if (noteText) {
                                            navigator.clipboard.writeText(noteText);
                                            showToast(t('pop.ctx.noteCopied', null, 'Note copied'));
                                        }
                                        closeToolHubContextMenu();
                                    }}
                                />
                                {item.text && item.note && (
                                    <MenuItem
                                        icon={Copy}
                                        label={t('pop.ctx.copyHighlightedPassage', null, 'Copy Highlighted Passage')}
                                        onClick={() => {
                                            navigator.clipboard.writeText(item.text);
                                            showToast(t('pop.ctx.passageCopied', null, 'Highlighted passage copied'));
                                            closeToolHubContextMenu();
                                        }}
                                    />
                                )}
                                {(() => {
                                    const noteSpaces = useUIStore.getState().settings?.customSpaces || [
                                        { id: 'personal', name: 'Personal' },
                                        { id: 'work', name: 'Work' }
                                    ];
                                    const otherSpaces = noteSpaces.filter(sp => sp.id !== (item.space || 'personal'));
                                    if (otherSpaces.length === 0) return null;
                                    return (
                                        <>
                                            <MenuDivider />
                                            <MenuSectionHeader>{t('pop.ctx.moveNoteToSpace', null, 'Move Note to Space')}</MenuSectionHeader>
                                            {otherSpaces.map(sp => {
                                                const localizedName = getLocalizedSpaceName(sp);
                                                return (
                                                <MenuItem
                                                    key={sp.id}
                                                    icon={ArrowRightLeft}
                                                    label={t('pop.ctx.moveToSpaceName', { name: localizedName }, `Move to ${sp.name}`)}
                                                    onClick={() => {
                                                        useAnnotationStore.getState().updateAnnotation(item.id, { space: sp.id });
                                                        showToast(t('pop.ctx.movedNoteToSpace', { name: localizedName }, `Moved note to ${sp.name}`));
                                                        closeToolHubContextMenu();
                                                    }}
                                                />
                                                );
                                            })}
                                        </>
                                    );
                                })()}
                                <MenuDivider />
                                <MenuItem
                                    icon={Trash2}
                                    label={t('pop.ctx.deleteNote', null, 'Delete Note')}
                                    danger
                                    onClick={() => {
                                        useAnnotationStore.getState().removeAnnotation(item.id);
                                        showToast(t('pop.ctx.noteDeleted', null, 'Note deleted'));
                                        closeToolHubContextMenu();
                                    }}
                                />
                            </>
                        )}

                        {type === 'ai-chat' && (
                            <>
                                <MenuSectionHeader>
                                    {item.role === 'ai' ? t('pop.ctx.aiResponse', null, 'AI Response') : t('pop.ctx.userMessage', null, 'User Message')}
                                </MenuSectionHeader>
                                <MenuItem
                                    icon={Copy}
                                    label={t('pop.ctx.copyMessageMarkdown', null, 'Copy Message Markdown')}
                                    onClick={() => {
                                        if (item.content) {
                                            navigator.clipboard.writeText(item.content);
                                            showToast(t('pop.ctx.messageCopied', null, 'Message copied to clipboard'));
                                        }
                                        closeToolHubContextMenu();
                                    }}
                                />
                                <MenuItem
                                    icon={Volume2}
                                    label={t('pop.ctx.speakAloud', null, 'Speak Aloud (TTS)')}
                                    onClick={() => {
                                        if (item.content && window.speechSynthesis) {
                                            window.speechSynthesis.cancel();
                                            const utter = new SpeechSynthesisUtterance(item.content);
                                            window.speechSynthesis.speak(utter);
                                        }
                                        closeToolHubContextMenu();
                                    }}
                                />
                                <MenuDivider />
                                <MenuItem
                                    icon={Trash2}
                                    label={t('pop.ctx.deleteMessage', null, 'Delete Message')}
                                    danger
                                    onClick={() => {
                                        const ai = useAIStore.getState();
                                        const filtered = ai.chatHistory.filter(m => m !== item);
                                        ai.clearChat();
                                        filtered.forEach(m => ai.addChatMessage(m));
                                        showToast(t('pop.ctx.messageDeleted', null, 'Message deleted'));
                                        closeToolHubContextMenu();
                                    }}
                                />
                            </>
                        )}
                    </MenuContainer>
                );
            })()}

            {/* ========================================================================= */}
            {/* 7. SPACE / WORKSPACE CONTEXT MENU */}
            {/* ========================================================================= */}
            {(spaceContextMenu || isSpaceContextMenuClosing) && (() => {
                const scm = spaceContextMenu || {};
                const sp = scm.space;
                if (!sp) return null;
                const SpaceIcon = getSpaceIcon(sp.icon);
                const isBuiltIn = sp.isBuiltIn || sp.id === 'personal';
                const localizedSpaceName = getLocalizedSpaceName(sp);

                return (
                    <MenuContainer
                        key={`space-${sp.id}-${scm.x}-${scm.y}`}
                        x={scm.x}
                        y={scm.y}
                        isClosing={isSpaceContextMenuClosing}
                        onClose={closeSpaceContextMenu}
                        className="w-56"
                    >
                        <div className={`px-2.5 py-1 text-xs font-semibold border-b mb-1 flex items-center justify-between ${
                            isBright ? 'text-zinc-500 border-black/[0.06]' : 'text-white/65 border-white/[0.08]'
                        }`}>
                            <div className="flex items-center gap-1.5 truncate min-w-0">
                                <SpaceIcon size={12} className="opacity-70 shrink-0" />
                                <span className="truncate uppercase">{localizedSpaceName}</span>
                            </div>
                            {sp.showGitHub && (
                                <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-blue-500/15 text-blue-400 font-semibold border border-blue-500/20 shrink-0 ml-1">
                                    GitHub
                                </span>
                            )}
                        </div>

                        <MenuItem
                            icon={Pencil}
                            label={t('pop.ctx.renameWorkspace', null, 'Rename Workspace')}
                            onClick={() => {
                                closeSpaceContextMenu();
                                setRenamingSpaceId(sp.id);
                            }}
                        />

                        <MenuItem
                            icon={GitBranch}
                            label={t('pop.ctx.toggleGithubLive', null, 'Toggle GitHub Live')}
                            shortcut={
                                <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold tracking-wide font-mono uppercase ${
                                    sp.showGitHub 
                                        ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30' 
                                        : (isBright ? 'bg-black/5 text-zinc-500' : 'bg-white/10 text-white/50')
                                }`}>
                                    {sp.showGitHub ? t('common.on', null, 'ON') : t('common.off', null, 'OFF')}
                                </span>
                            }
                            onClick={() => {
                                updateSpace(sp.id, { showGitHub: !sp.showGitHub });
                                showToast(
                                    sp.showGitHub
                                        ? t('pop.ctx.githubLiveDisabled', { name: localizedSpaceName }, `GitHub Live disabled for ${sp.name}`)
                                        : t('pop.ctx.githubLiveEnabled', { name: localizedSpaceName }, `GitHub Live enabled for ${sp.name}`)
                                );
                                closeSpaceContextMenu();
                            }}
                        />

                        <MenuItem
                            icon={Plus}
                            label={customSpaces.length >= 8 ? t('pop.ctx.addWorkspaceMax', null, 'Add Workspace (Max 8 Reached)') : t('pop.ctx.addWorkspace', null, 'Add New Workspace...')}
                            disabled={customSpaces.length >= 8}
                            onClick={() => {
                                closeSpaceContextMenu();
                                if (customSpaces.length >= 8) {
                                    showToast(t('pop.ctx.maxWorkspacesReached', null, 'Maximum of 8 workspaces reached'));
                                    return;
                                }
                                const nextIdx = customSpaces.length + 1;
                                const newName = t('pop.ctx.workspaceDefaultName', { index: nextIdx }, `Workspace ${nextIdx}`);
                                const newSp = addSpace(newName, 'Layers', false);
                                if (newSp?.id) {
                                    setActiveSpace(newSp.id);
                                    setRenamingSpaceId(newSp.id);
                                }
                            }}
                        />

                        {!isBuiltIn && (
                            <MenuItem
                                icon={Trash2}
                                label={t('pop.ctx.deleteWorkspace', null, 'Delete Workspace')}
                                danger
                                onClick={() => {
                                    closeSpaceContextMenu();
                                    removeSpace(sp.id);
                                    showToast(t('pop.ctx.deletedWorkspace', { name: localizedSpaceName }, `Deleted workspace "${sp.name}"`));
                                }}
                            />
                        )}

                        <MenuDivider />

                        <MenuItem
                            icon={Settings}
                            label={t('pop.ctx.manageWorkspaces', null, 'Manage Workspaces...')}
                            onClick={() => {
                                closeSpaceContextMenu();
                                openSettings('spaces');
                            }}
                        />
                    </MenuContainer>
                );
            })()}

            {/* ========================================================================= */}
            {/* 8. UI INPUT / TEXTAREA CONTEXT MENU */}
            {/* ========================================================================= */}
            {(inputContextMenu || isInputContextMenuClosing) && (() => {
                const icm = inputContextMenu || {};
                const updateNativeInputValue = (el, nextValue, cursorStart, cursorEnd = cursorStart) => {
                    if (!el) return;
                    try {
                        const proto = el.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
                        const nativeSetter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
                        if (nativeSetter) {
                            nativeSetter.call(el, nextValue);
                        } else {
                            el.value = nextValue;
                        }
                        el.dispatchEvent(new Event('input', { bubbles: true }));
                        el.dispatchEvent(new Event('change', { bubbles: true }));
                        el.focus();
                        if (typeof cursorStart === 'number' && typeof el.setSelectionRange === 'function') {
                            el.setSelectionRange(cursorStart, cursorEnd);
                        }
                    } catch (_) {}
                };

                return (
                    <MenuContainer
                        key={`input-${icm.openedAt || `${icm.x}-${icm.y}`}`}
                        x={icm.x}
                        y={icm.y}
                        isClosing={isInputContextMenuClosing}
                        onClose={closeInputContextMenu}
                        className="w-52"
                    >
                        <MenuItem
                            icon={Scissors}
                            label={t('pop.ctx.cut', null, 'Cut')}
                            shortcut="Ctrl+X"
                            disabled={icm.readOnly || icm.isPassword}
                            onClick={async () => {
                                const el = window.__qbrowseContextInput;
                                if (el && !icm.readOnly && !icm.isPassword) {
                                    if (typeof el.value === 'string') {
                                        const start = el.selectionStart ?? 0;
                                        const end = el.selectionEnd ?? el.value.length;
                                        const selected = start !== end ? el.value.slice(start, end) : el.value;
                                        if (selected) await copyTextToClipboard(selected);
                                        const nextVal = start !== end ? (el.value.slice(0, start) + el.value.slice(end)) : '';
                                        updateNativeInputValue(el, nextVal, start !== end ? start : 0);
                                    } else {
                                        const sel = window.getSelection?.()?.toString();
                                        if (sel) await copyTextToClipboard(sel);
                                        try { document.execCommand('cut'); } catch (_) {}
                                    }
                                }
                                closeInputContextMenu();
                            }}
                        />
                        <MenuItem
                            icon={Copy}
                            label={t('common.copy', null, 'Copy')}
                            shortcut="Ctrl+C"
                            disabled={icm.isPassword}
                            onClick={async () => {
                                const el = window.__qbrowseContextInput;
                                if (el && !icm.isPassword) {
                                    if (typeof el.value === 'string') {
                                        const start = el.selectionStart ?? 0;
                                        const end = el.selectionEnd ?? el.value.length;
                                        const selected = start !== end ? el.value.slice(start, end) : el.value;
                                        if (selected) {
                                            await copyTextToClipboard(selected);
                                            showToast(t('pop.ctx.copiedToClipboard', null, 'Copied to clipboard'));
                                        }
                                    } else {
                                        const sel = window.getSelection?.()?.toString() || el.innerText || '';
                                        if (sel) {
                                            await copyTextToClipboard(sel);
                                            showToast(t('pop.ctx.copiedToClipboard', null, 'Copied to clipboard'));
                                        }
                                    }
                                }
                                closeInputContextMenu();
                            }}
                        />
                        <MenuItem
                            icon={Clipboard}
                            label={t('pop.ctx.paste', null, 'Paste')}
                            shortcut="Ctrl+V"
                            disabled={icm.readOnly}
                            onClick={async () => {
                                const el = window.__qbrowseContextInput;
                                if (el && !icm.readOnly) {
                                    let clip = '';
                                    try {
                                        if (window.electronAPI?.readClipboardText) {
                                            clip = await window.electronAPI.readClipboardText();
                                        } else {
                                            clip = await navigator.clipboard.readText();
                                        }
                                    } catch (_) {}
                                    if (clip) {
                                        if (typeof el.value === 'string') {
                                            const clean = el.tagName === 'TEXTAREA' ? clip : clip.replace(/[\r\n]+/g, ' ');
                                            const start = el.selectionStart ?? el.value.length;
                                            const end = el.selectionEnd ?? el.value.length;
                                            const nextVal = el.value.slice(0, start) + clean + el.value.slice(end);
                                            updateNativeInputValue(el, nextVal, start + clean.length);
                                        } else {
                                            el.focus();
                                            try { document.execCommand('insertText', false, clip); } catch (_) {}
                                        }
                                    }
                                }
                                closeInputContextMenu();
                            }}
                        />
                        <MenuDivider />
                        <MenuItem
                            icon={CheckSquare}
                            label={t('pop.ctx.selectAll', null, 'Select All')}
                            shortcut="Ctrl+A"
                            onClick={() => {
                                const el = window.__qbrowseContextInput;
                                if (el) {
                                    el.focus();
                                    if (typeof el.select === 'function') {
                                        el.select();
                                    } else if (window.getSelection && document.createRange) {
                                        const range = document.createRange();
                                        range.selectNodeContents(el);
                                        const sel = window.getSelection();
                                        sel.removeAllRanges();
                                        sel.addRange(range);
                                    }
                                }
                                closeInputContextMenu();
                            }}
                        />
                    </MenuContainer>
                );
            })()}
        </ContextMenuThemeContext.Provider>
    );
}
