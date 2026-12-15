import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Archive, Search, X, ExternalLink, Copy, Check, Trash2, Globe, ChevronDown } from 'lucide-react';
import useUIStore from '../../store/useUIStore';
import useHistoryStore from '../../store/useHistoryStore';
import useTabStore from '../../store/useTabStore';
import { cleanAndDeduplicateHistory, formatDisplayDomain } from '../../utils/historyExtractors';
import { useTranslation } from '../../i18n/index';
import { getSafeFaviconUrl } from '../../utils/networkPrivacy';

export default function HistoryModal() {
    const { t, intlLocale } = useTranslation();
    const isHistoryOpen = useUIStore(state => state.activeModal === 'history');
    const isModalClosing = useUIStore(state => state.isModalClosing);
    const isClosingThis = useUIStore(state => state.isModalClosing && state.closingModal === 'history');
    const closeModal = useUIStore(state => state.closeModal);
    const historySearchQuery = useUIStore(state => state.historySearchQuery);
    const setHistorySearchQuery = useUIStore(state => state.setHistorySearchQuery);
    const theme = useUIStore(state => state.theme);
    const settings = useUIStore(state => state.settings);

    const history = useHistoryStore(state => state.history);
    const clearHistory = useHistoryStore(state => state.clearHistory);
    const deleteEntry = useHistoryStore(state => state.deleteEntry);
    const activeSpace = useTabStore(state => state.activeSpace);

    const [copiedUrl, setCopiedUrl] = useState(null);
    const [selectedSegment, setSelectedSegment] = useState('all');
    const [collapsedGroups, setCollapsedGroups] = useState({});
    const [closingGroups, setClosingGroups] = useState({});
    const [openingGroups, setOpeningGroups] = useState({});
    const groupAnimTimersRef = useRef({});
    const [visibleLimit, setVisibleLimit] = useState(60);
    const scrollContainerRef = useRef(null);
    const sentinelRef = useRef(null);

    useEffect(() => {
        return () => {
            Object.values(groupAnimTimersRef.current).forEach((tId) => clearTimeout(tId));
            groupAnimTimersRef.current = {};
        };
    }, []);

    const toggleGroupCollapsed = (groupId) => {
        const currentlyCollapsed = Boolean(collapsedGroups[groupId]);
        if (groupAnimTimersRef.current[groupId]) {
            clearTimeout(groupAnimTimersRef.current[groupId]);
            delete groupAnimTimersRef.current[groupId];
        }
        if (currentlyCollapsed) {
            setClosingGroups(prev => ({ ...prev, [groupId]: false }));
            setCollapsedGroups(prev => ({ ...prev, [groupId]: false }));
            if (!isReducedMotion) {
                setOpeningGroups(prev => ({ ...prev, [groupId]: true }));
                requestAnimationFrame(() => {
                    requestAnimationFrame(() => {
                        setOpeningGroups(prev => ({ ...prev, [groupId]: false }));
                    });
                });
            }
        } else {
            if (!isReducedMotion) {
                setClosingGroups(prev => ({ ...prev, [groupId]: true }));
                setCollapsedGroups(prev => ({ ...prev, [groupId]: true }));
                groupAnimTimersRef.current[groupId] = setTimeout(() => {
                    setClosingGroups(prev => ({ ...prev, [groupId]: false }));
                    delete groupAnimTimersRef.current[groupId];
                }, 300);
            } else {
                setCollapsedGroups(prev => ({ ...prev, [groupId]: true }));
            }
        }
    };

    const shouldRender = isHistoryOpen || isClosingThis;
    const isBright = theme === 'light' && activeSpace !== 'ghost' && activeSpace !== 'tor';
    const isReducedMotion = useUIStore(state => Boolean(state.settings?.a11yReducedMotion || state.isSystemReducedMotion));

    const timeFormatter = useMemo(() => {
        try {
            return new Intl.DateTimeFormat(intlLocale || undefined, { hour: '2-digit', minute: '2-digit' });
        } catch {
            return null;
        }
    }, [intlLocale]);

    const formatTime = (timestamp) => {
        if (!timestamp) return '';
        try {
            const d = new Date(timestamp);
            return timeFormatter ? timeFormatter.format(d) : d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        } catch {
            return '';
        }
    };

    useEffect(() => {
        if (!isHistoryOpen) return;
        const handleKeyDown = (e) => {
            if (e.key === 'Escape') {
                closeModal();
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [isHistoryOpen, closeModal]);

    // Cleaned, intelligently enriched, and deduplicated history items (computed only when open)
    const cleanedHistory = useMemo(() => {
        if (!shouldRender) return [];
        return cleanAndDeduplicateHistory(history);
    }, [shouldRender, history]);

    const handleClearHistory = () => {
        clearHistory();
        setHistorySearchQuery('');
        useUIStore.getState().showToast(t('tools.history.toastCleared', null, 'Archive cleared'));
    };

    const handleDeleteItem = (e, url) => {
        e.stopPropagation();
        deleteEntry(url);
    };

    const handleCopyUrl = (e, url) => {
        e.stopPropagation();
        if (!url) return;
        navigator.clipboard?.writeText(url);
        setCopiedUrl(url);
        useUIStore.getState().showToast(t('tools.history.toastCopied', null, 'Copied link'));
        setTimeout(() => setCopiedUrl(null), 1500);
    };

    const handleOpenUrl = (url, inBackground = false) => {
        if (!url) return;
        if (inBackground) {
            useTabStore.getState().handleNewTab(url, false);
            useUIStore.getState().showToast(t('tools.history.toastOpenedBg', null, 'Opened in background tab'));
        } else {
            const activeTab = useTabStore.getState().getActiveTab();
            if (activeTab) {
                useTabStore.getState().handleNavigateTab(activeTab.id, url);
            } else {
                useTabStore.getState().handleAddTab('personal', url);
            }
            closeModal();
        }
    };

    // Filter by search query
    const query = (historySearchQuery || '').trim().toLowerCase();
    const searchedHistory = useMemo(() => {
        if (!shouldRender) return [];
        if (!query) return cleanedHistory;
        return cleanedHistory.filter(item => 
            (item.displayTitle && item.displayTitle.toLowerCase().includes(query)) ||
            (item.title && item.title.toLowerCase().includes(query)) ||
            (item.url && item.url.toLowerCase().includes(query)) ||
            (item.domain && item.domain.toLowerCase().includes(query))
        );
    }, [shouldRender, cleanedHistory, query]);

    useEffect(() => {
        setVisibleLimit(60);
    }, [shouldRender, query, selectedSegment]);

    useEffect(() => {
        if (!shouldRender) return;
        const sentinel = sentinelRef.current;
        const root = scrollContainerRef.current;
        if (!sentinel || !root || typeof IntersectionObserver === 'undefined') return;
        const obs = new IntersectionObserver((entries) => {
            if (entries[0]?.isIntersecting) {
                setVisibleLimit(prev => (prev < searchedHistory.length ? prev + 80 : prev));
            }
        }, { root, rootMargin: '220px' });
        obs.observe(sentinel);
        return () => obs.disconnect();
    }, [shouldRender, searchedHistory.length, selectedSegment, query]);

    // Grouping by time
    const groups = useMemo(() => {
        const res = { Today: [], Yesterday: [], 'Last 7 Days': [], Older: [] };
        if (!shouldRender) return res;
        const now = new Date();
        const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
        const yesterday = today - 86400000;
        const lastWeek = today - 86400000 * 7;

        for (let i = 0; i < searchedHistory.length; i++) {
            const item = searchedHistory[i];
            const time = item.lastVisit || 0;
            if (time >= today) {
                res.Today.push(item);
            } else if (time >= yesterday) {
                res.Yesterday.push(item);
            } else if (time >= lastWeek) {
                res['Last 7 Days'].push(item);
            } else {
                res.Older.push(item);
            }
        }
        return res;
    }, [shouldRender, searchedHistory]);

    // Segments with accurate live counts
    const availableSegments = useMemo(() => [
        { id: 'all', label: t('tools.history.segments.all', null, 'All'), count: searchedHistory.length },
        { id: 'today', label: t('tools.history.segments.today', null, 'Today'), count: groups.Today.length },
        { id: 'yesterday', label: t('tools.history.segments.yesterday', null, 'Yesterday'), count: groups.Yesterday.length },
        { id: 'week', label: t('tools.history.segments.week', null, 'Last 7 Days'), count: groups['Last 7 Days'].length },
        { id: 'older', label: t('tools.history.segments.older', null, 'Older'), count: groups.Older.length }
    ].filter(s => s.count > 0 || s.id === 'all'), [searchedHistory.length, groups, t]);

    // Active displayed groups based on selectedSegment
    const displayedGroups = useMemo(() => {
        const allGroups = [
            { id: 'today', name: t('tools.history.segments.today', null, 'Today'), items: groups.Today },
            { id: 'yesterday', name: t('tools.history.segments.yesterday', null, 'Yesterday'), items: groups.Yesterday },
            { id: 'week', name: t('tools.history.segments.week', null, 'Last 7 Days'), items: groups['Last 7 Days'] },
            { id: 'older', name: t('tools.history.segments.older', null, 'Older'), items: groups.Older }
        ];
        return allGroups.filter(g => {
            if (g.items.length === 0) return false;
            if (selectedSegment === 'all') return true;
            return g.id === selectedSegment;
        });
    }, [groups, selectedSegment, t]);

    if (!shouldRender) return null;

    let remainingBudget = visibleLimit;
    let totalShown = 0;
    const pagedGroups = [];
    for (const group of displayedGroups) {
        const isCollapsed = Boolean(collapsedGroups[group.id]);
        const isClosing = Boolean(closingGroups[group.id]);
        const isOpening = Boolean(openingGroups[group.id]);
        if (isCollapsed && !isClosing) {
            pagedGroups.push({
                ...group,
                visibleItems: [],
                totalCount: group.items.length,
                isCollapsed: true,
                isVisualCollapsed: true,
                shouldRenderBody: false
            });
            continue;
        }
        if (remainingBudget <= 0 && !isClosing) break;
        const slice = group.items.slice(0, Math.max(remainingBudget, isClosing ? 12 : 0));
        if (!isCollapsed) {
            remainingBudget -= slice.length;
            totalShown += slice.length;
        }
        pagedGroups.push({
            ...group,
            visibleItems: slice,
            totalCount: group.items.length,
            isCollapsed,
            isVisualCollapsed: isCollapsed || isOpening,
            shouldRenderBody: true
        });
    }
    const totalFilteredInView = displayedGroups.reduce(
        (acc, g) => acc + (collapsedGroups[g.id] ? 0 : g.items.length),
        0
    );
    const hasMoreItems = totalShown < totalFilteredInView;
    const areAllDisplayedCollapsed = displayedGroups.length > 0 && displayedGroups.every(g => Boolean(collapsedGroups[g.id]));
    const toggleAllDisplayedGroups = () => {
        const shouldExpand = areAllDisplayedCollapsed;
        displayedGroups.forEach(g => {
            if (Boolean(collapsedGroups[g.id]) === shouldExpand) {
                toggleGroupCollapsed(g.id);
            }
        });
    };

    const renderHistoryRow = (item, animIndex) => {
        const faviconUrl = getSafeFaviconUrl(item.url, settings, 32);
        return (
        <div 
            key={`${item.url}-${item.lastVisit || animIndex}`}
            onClick={(e) => {
                if (e.ctrlKey || e.metaKey) {
                    e.preventDefault();
                    handleOpenUrl(item.url, true);
                } else {
                    handleOpenUrl(item.url, false);
                }
            }}
            style={{ contentVisibility: 'auto', containIntrinsicSize: '52px' }}
            className={`group flex items-center justify-between p-2.5 px-3 rounded-xl cursor-pointer transition-colors border border-transparent select-none ${
                isBright 
                    ? 'hover:bg-black/[0.04] hover:border-black/[0.06] active:bg-black/[0.06]' 
                    : 'hover:bg-white/[0.05] hover:border-white/[0.08] active:bg-white/[0.08]'
            }`}
        >
            {/* Left Side: Favicon + Clean Human Title + Subtitle Domain */}
            <div className="flex items-center gap-3 min-w-0 flex-1 pr-3">
                {/* Favicon */}
                <div className={`w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0 overflow-hidden border ${
                    isBright ? 'bg-black/[0.03] border-black/[0.06]' : 'bg-white/[0.04] border-white/[0.08]'
                }`}>
                    {faviconUrl ? (
                        <img 
                            src={faviconUrl} 
                            alt="" 
                            loading="lazy"
                            decoding="async"
                            className="w-4 h-4 object-contain"
                            onError={(e) => { 
                                e.currentTarget.style.display = 'none';
                                if (e.currentTarget.nextSibling) {
                                    e.currentTarget.nextSibling.style.display = 'block';
                                }
                            }} 
                        />
                    ) : null}
                    <Globe size={13} className={`${faviconUrl ? 'hidden' : ''} ${isBright ? 'text-zinc-400' : 'text-zinc-500'}`} />
                </div>

                {/* Clean Title & Domain */}
                <div className="flex flex-col min-w-0 flex-1">
                    <span className={`text-xs font-semibold truncate leading-snug ${
                        isBright ? 'text-zinc-900 group-hover:text-accent' : 'text-zinc-100 group-hover:text-white'
                    }`}>
                        {item.displayTitle || item.title || item.url}
                    </span>
                    <span className={`text-[11px] truncate mt-0.5 ${
                        isBright ? 'text-zinc-400' : 'text-zinc-500'
                    }`}>
                        {item.domain || formatDisplayDomain(item.url)}
                    </span>
                </div>
            </div>

            {/* Right Side: Quick Action Buttons & Clean Timestamp */}
            <div className="flex items-center gap-2.5 flex-shrink-0">
                <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                    <button
                        type="button"
                        onClick={(e) => handleCopyUrl(e, item.url)}
                        className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                            isBright 
                                ? 'hover:bg-black/[0.06] text-zinc-500 hover:text-zinc-800' 
                                : 'hover:bg-white/[0.08] text-zinc-400 hover:text-white'
                        }`}
                        title={t('tools.history.copyLinkTitle', null, 'Copy link')}
                    >
                        {copiedUrl === item.url ? <Check size={13} className="text-emerald-500" /> : <Copy size={13} />}
                    </button>
                    <button
                        type="button"
                        onClick={(e) => {
                            e.stopPropagation();
                            handleOpenUrl(item.url, true);
                        }}
                        className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                            isBright 
                                ? 'hover:bg-black/[0.06] text-zinc-500 hover:text-zinc-800' 
                                : 'hover:bg-white/[0.08] text-zinc-400 hover:text-white'
                        }`}
                        title={t('tools.history.openNewTabTitle', null, 'Open in new tab')}
                    >
                        <ExternalLink size={13} />
                    </button>
                    <button
                        type="button"
                        onClick={(e) => handleDeleteItem(e, item.url)}
                        className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                            isBright 
                                ? 'hover:bg-red-50 text-zinc-400 hover:text-red-600' 
                                : 'hover:bg-red-500/10 text-zinc-500 hover:text-red-400'
                        }`}
                        title={t('tools.history.removeTitle', null, 'Remove from archive')}
                    >
                        <Trash2 size={13} />
                    </button>
                </div>

                <span className={`text-[11px] tabular-nums font-mono text-right min-w-12 ${
                    isBright ? 'text-zinc-400' : 'text-zinc-500'
                }`}>
                    {formatTime(item.lastVisit)}
                </span>
            </div>
        </div>
        );
    };

    return (
        <div 
            className={`absolute inset-0 z-[200] flex items-center justify-center p-6 ${
                isBright ? 'bg-black/30 backdrop-blur-md text-zinc-900' : 'bg-black/50 backdrop-blur-md text-white'
            } font-sans ${isModalClosing ? 'animate-modal-out' : 'animate-modal'}`} 
            onClick={closeModal}
            onContextMenu={e => { e.preventDefault(); e.stopPropagation(); }}
        >
            <div 
                id="history-modal"
                className={`w-[1020px] max-w-[95vw] h-[88vh] max-h-[920px] rounded-3xl overflow-hidden flex flex-col ${
                    isModalClosing ? 'animate-modal-dialog-out' : 'animate-modal-dialog'
                } ${
                    isBright 
                        ? 'bg-white/92 border border-black/[0.08] shadow-[0_30px_90px_rgba(0,0,0,0.12),inset_0_1px_1px_rgba(255,255,255,0.9)] ring-1 ring-black/[0.04] text-zinc-900' 
                        : 'bg-[#0c0d14]/92 border border-white/12 shadow-[0_35px_90px_rgba(0,0,0,0.85),inset_0_1px_1px_rgba(255,255,255,0.18)] ring-1 ring-white/[0.06] text-white'
                }`} 
                onClick={e => e.stopPropagation()}
                onContextMenu={e => { e.preventDefault(); e.stopPropagation(); }}
            >
                {/* Header */}
                <div className={`p-4 px-6 border-b flex justify-between items-center ${
                    isBright ? 'border-black/[0.06] bg-black/[0.015]' : 'border-white/[0.06] bg-white/[0.02]'
                }`}>
                    <div className="flex items-center gap-3">
                        <div className={`w-9 h-9 rounded-xl flex items-center justify-center border shadow-xs ${
                            isBright ? 'bg-accent/15 border-accent/30 text-zinc-900' : 'bg-accent/10 border-accent/25 text-accent'
                        }`}>
                            <Archive size={18} strokeWidth={2} />
                        </div>
                        <div>
                            <h2 className="text-base font-bold tracking-tight">{t('tools.history.title', null, 'Archive')}</h2>
                            <span className={`text-[11px] font-medium ${isBright ? 'text-zinc-500' : 'text-white/45'}`}>
                                {cleanedHistory.length === 1
                                    ? t('tools.history.entrySingular', { count: cleanedHistory.length }, `${cleanedHistory.length} entry saved`)
                                    : t('tools.history.entryPlural', { count: cleanedHistory.length }, `${cleanedHistory.length} entries saved`)}
                            </span>
                        </div>
                    </div>

                    <div className="flex items-center gap-2.5">
                        {/* Rounded-full Search Bar */}
                        <div className="relative">
                            <Search size={13} className={`absolute left-3.5 top-1/2 -translate-y-1/2 ${
                                isBright ? 'text-zinc-400' : 'text-white/35'
                            }`} />
                            <input
                                type="text"
                                value={historySearchQuery}
                                onChange={(e) => setHistorySearchQuery(e.target.value)}
                                placeholder={t('tools.history.searchPlaceholder', null, 'Search archive...')}
                                className={`border rounded-full py-1.5 pl-9 pr-7 text-xs focus:outline-none transition-all w-64 sm:w-80 ${
                                    isBright 
                                        ? 'bg-black/[0.03] border-black/10 text-zinc-900 placeholder-zinc-400 focus:border-accent focus:bg-white' 
                                        : 'bg-white/[0.04] border-white/10 text-white placeholder-white/30 focus:border-accent/50 focus:bg-white/[0.07]'
                                }`}
                                autoFocus
                            />
                            {historySearchQuery && (
                                <button 
                                    onClick={() => setHistorySearchQuery('')} 
                                    className={`absolute right-2.5 top-1/2 -translate-y-1/2 text-xs ${
                                        isBright ? 'text-zinc-400 hover:text-zinc-700' : 'text-white/40 hover:text-white'
                                    }`}
                                >
                                    <X size={12} />
                                </button>
                            )}
                        </div>

                        {/* Rounded-full Clear All */}
                        {cleanedHistory.length > 0 && (
                            <button 
                                onClick={handleClearHistory} 
                                className={`px-3.5 py-1.5 text-xs font-semibold rounded-full transition-colors cursor-pointer border ${
                                    isBright 
                                        ? 'bg-red-50 hover:bg-red-100 text-red-600 border-red-200' 
                                        : 'bg-red-500/10 hover:bg-red-500/20 text-red-400 border-red-500/20'
                                }`}
                                title={t('tools.history.clearAllTitle', null, 'Clear all browsing history')}
                            >
                                {t('tools.history.clear', null, 'Clear')}
                            </button>
                        )}

                        {/* Rounded-full Close Modal */}
                        <button 
                            onClick={closeModal} 
                            className={`w-8 h-8 flex items-center justify-center rounded-full transition cursor-pointer border ${
                                isBright 
                                    ? 'bg-black/[0.04] hover:bg-black/[0.08] border-black/10 text-zinc-600' 
                                    : 'bg-white/[0.05] hover:bg-white/10 border-white/10 text-white/70 hover:text-white'
                            }`}
                            title={t('tools.history.closeTitle', null, 'Close (Esc)')}
                        >
                            <X size={15} />
                        </button>
                    </div>
                </div>

                {/* Top Segmented Pill Filter Bar */}
                {availableSegments.length > 1 && (
                    <div className={`px-6 py-2.5 border-b flex items-center justify-between gap-2 ${
                        isBright ? 'border-black/[0.05] bg-black/[0.01]' : 'border-white/[0.05] bg-white/[0.01]'
                    }`}>
                        <div className="flex items-center gap-1.5 overflow-x-auto hide-scroll">
                        {availableSegments.map(seg => (
                            <button
                                key={seg.id}
                                onClick={() => setSelectedSegment(seg.id)}
                                className={`px-3.5 py-1 rounded-full text-xs transition-all cursor-pointer flex items-center gap-1.5 flex-shrink-0 ${
                                    selectedSegment === seg.id
                                        ? (isBright 
                                            ? 'bg-zinc-900 text-white shadow-xs font-semibold' 
                                            : 'bg-white text-zinc-950 shadow-xs font-semibold')
                                        : (isBright 
                                            ? 'text-zinc-600 hover:text-zinc-900 hover:bg-black/[0.04] font-medium' 
                                            : 'text-zinc-400 hover:text-white hover:bg-white/[0.05] font-medium')
                                }`}
                            >
                                <span>{seg.label}</span>
                                <span className={`text-[10px] font-mono px-1.5 py-0.2 rounded-full ${
                                    selectedSegment === seg.id
                                        ? (isBright ? 'bg-white/20 text-white' : 'bg-black/20 text-zinc-950')
                                        : (isBright ? 'bg-black/5 text-zinc-500' : 'bg-white/10 text-zinc-400')
                                }`}>
                                    {seg.count}
                                </span>
                            </button>
                        ))}
                        </div>
                        {displayedGroups.length > 1 && (
                            <button
                                type="button"
                                onClick={toggleAllDisplayedGroups}
                                className={`px-3 py-1 rounded-full text-[11px] font-medium border transition-colors cursor-pointer flex-shrink-0 ${
                                    isBright
                                        ? 'bg-black/[0.03] hover:bg-black/[0.06] border-black/10 text-zinc-600 hover:text-zinc-900'
                                        : 'bg-white/[0.04] hover:bg-white/[0.08] border-white/10 text-white/60 hover:text-white'
                                }`}
                            >
                                {areAllDisplayedCollapsed
                                    ? t('tools.history.expandAll', null, 'Expand All')
                                    : t('tools.history.collapseAll', null, 'Collapse All')}
                            </button>
                        )}
                    </div>
                )}

                {/* Segmented Content Cards */}
                <div ref={scrollContainerRef} className="flex-1 overflow-y-auto hide-scroll p-6 space-y-5">
                    {pagedGroups.length === 0 ? (
                        <div className="h-full flex flex-col items-center justify-center text-center py-28">
                            <div className={`w-12 h-12 rounded-2xl flex items-center justify-center mb-3 border shadow-xs ${
                                isBright ? 'bg-black/[0.03] border-black/[0.06] text-zinc-400' : 'bg-white/[0.03] border-white/[0.06] text-zinc-500'
                            }`}>
                                <Archive size={22} strokeWidth={1.75} />
                            </div>
                            <p className={`text-xs font-semibold mb-1 ${isBright ? 'text-zinc-800' : 'text-zinc-200'}`}>
                                {query
                                    ? t('tools.history.emptySearch', { query: historySearchQuery }, `No results matching "${historySearchQuery}"`)
                                    : t('tools.history.emptyTitle', null, 'Archive is empty')}
                            </p>
                            <p className={`text-[11px] max-w-xs ${isBright ? 'text-zinc-400' : 'text-zinc-500'}`}>
                                {query
                                    ? t('tools.history.emptySearchDesc', null, 'Try checking your spelling or selecting another filter.')
                                    : t('tools.history.emptyDesc', null, 'Pages you visit will be saved here for quick reference.')}
                            </p>
                        </div>
                    ) : (
                        <>
                        {pagedGroups.map(group => (
                            <div 
                                key={group.id}
                                className={`rounded-2xl border overflow-hidden transition-colors ${
                                    isBright 
                                        ? 'bg-black/[0.02] border-black/[0.08] shadow-xs' 
                                        : 'bg-white/[0.03] border-white/10 shadow-sm'
                                }`}
                            >
                                {/* Collapsible Segment Card Header */}
                                <button
                                    type="button"
                                    aria-expanded={!group.isCollapsed}
                                    onClick={() => toggleGroupCollapsed(group.id)}
                                    title={group.isCollapsed
                                        ? t('tools.history.expandPeriod', null, 'Expand period')
                                        : t('tools.history.collapsePeriod', null, 'Minimize period')}
                                    className={`w-full px-4 py-2.5 flex items-center justify-between cursor-pointer transition-colors ${
                                        !group.isCollapsed
                                            ? (isBright ? 'border-b border-black/[0.06] bg-black/[0.02] hover:bg-black/[0.04]' : 'border-b border-white/[0.08] bg-white/[0.025] hover:bg-white/[0.05]')
                                            : (isBright ? 'bg-black/[0.015] hover:bg-black/[0.04]' : 'bg-white/[0.02] hover:bg-white/[0.04]')
                                    }`}
                                >
                                    <div className="flex items-center gap-2">
                                        <ChevronDown
                                            size={14}
                                            className={`${isReducedMotion ? '' : 'transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]'} ${
                                                group.isCollapsed ? '-rotate-90' : 'rotate-0'
                                            } ${isBright ? 'text-zinc-500' : 'text-white/55'}`}
                                        />
                                        <span className={`text-xs font-bold ${isBright ? 'text-zinc-800' : 'text-zinc-200'}`}>
                                            {group.name}
                                        </span>
                                    </div>
                                    <span className={`text-[11px] font-mono ${isBright ? 'text-zinc-400' : 'text-zinc-500'}`}>
                                        {group.totalCount === 1
                                            ? t('tools.history.itemSingular', { count: group.totalCount }, `${group.totalCount} item`)
                                            : t('tools.history.itemPlural', { count: group.totalCount }, `${group.totalCount} items`)}
                                    </span>
                                </button>

                                {/* Smooth Animated Segment Card Items */}
                                {group.shouldRenderBody && (
                                    <div
                                        className={`grid ${isReducedMotion ? '' : 'transition-[grid-template-rows,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]'} ${
                                            group.isVisualCollapsed ? 'grid-rows-[0fr] opacity-0 pointer-events-none' : 'grid-rows-[1fr] opacity-100'
                                        }`}
                                    >
                                        <div className="overflow-hidden min-h-0">
                                            <div className={`p-1.5 flex flex-col gap-0.5 ${isReducedMotion ? '' : 'transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]'} ${group.isVisualCollapsed ? '-translate-y-1.5' : 'translate-y-0'}`}>
                                                {group.visibleItems.map((item, idx) => renderHistoryRow(item, idx))}
                                            </div>
                                        </div>
                                    </div>
                                )}
                            </div>
                        ))}
                        {hasMoreItems && (
                            <div ref={sentinelRef} className="flex justify-center pt-1 pb-2">
                                <button
                                    type="button"
                                    onClick={() => setVisibleLimit(prev => prev + 80)}
                                    className={`px-4 py-1.5 rounded-full text-xs font-medium border transition cursor-pointer ${
                                        isBright
                                            ? 'bg-black/[0.03] hover:bg-black/[0.06] border-black/10 text-zinc-600'
                                            : 'bg-white/[0.04] hover:bg-white/[0.08] border-white/10 text-white/60'
                                    }`}
                                >
                                    {t('tools.history.loadMore', null, `Load more (${totalFilteredInView - totalShown} remaining)`)}
                                </button>
                            </div>
                        )}
                        </>
                    )}
                </div>
            </div>
        </div>
    );
}
