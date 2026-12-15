import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { 
    GitPullRequest, GitBranch, AlertCircle, RefreshCw, ChevronDown, 
    Settings, MessageSquare, ExternalLink, EyeOff, CheckCircle2
} from 'lucide-react';
import { useGitHubStore } from '../../store/useGitHubStore';
import useUIStore from '../../store/useUIStore';
import useTabStore from '../../store/useTabStore';
import { getLiquidGlassInlineStyle, getLiquidGlassMenuClasses } from '../common/ContextMenuProvider';
import { isUrlAllowedInPin } from '../../utils/pinnedAppHelpers';
import { useTranslation } from '../../i18n/index';

export default function GitHubLiveFolder({ spaceId = 'work' }) {
    const { t } = useTranslation();
    const settings = useUIStore(state => state.settings);
    const setSettingValue = useUIStore(state => state.setSettingValue);
    const openSettings = useUIStore(state => state.openSettings);
    const showToast = useUIStore(state => state.showToast);
    const theme = useUIStore(state => state.theme);
    const activeSpace = useTabStore(state => state.activeSpace);
    const isBright = theme === 'light' && activeSpace !== 'ghost' && activeSpace !== 'tor';

    const addTab = useTabStore(state => state.addTab);
    const spaceTabs = useTabStore(state => state.getTabsForSpace ? state.getTabsForSpace(spaceId) : (spaceId === 'work' ? state.workTabs : state.privateTabs));
    const setSpaceTabs = (updater) => {
        if (useTabStore.getState().setTabsForSpace) {
            useTabStore.getState().setTabsForSpace(spaceId, updater);
        } else {
            useTabStore.getState().setWorkTabs(updater);
        }
    };
    const setCurrentUrl = useUIStore(state => state.setCurrentUrl);

    const [contextMenuPos, setContextMenuPos] = useState(null);
    const [hoveredSubFilter, setHoveredSubFilter] = useState(null);

    const {
        authenticated,
        username,
        reviewRequests,
        myPrs,
        assignedIssues,
        error,
        warning,
        isLoading,
        activeSubFilter,
        setSubFilter,
        isLiveFolderOpen,
        toggleLiveFolder,
        fetchData
    } = useGitHubStore();

    // Close context menu on Escape
    useEffect(() => {
        if (!contextMenuPos) return;
        const handleKeyDown = (e) => {
            if (e.key === 'Escape') setContextMenuPos(null);
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [contextMenuPos]);

    // STRICT ZERO-RESOURCE: If feature is disabled, render absolutely nothing
    if (!settings?.githubIntegrationEnabled) {
        return null;
    }

    const handleOpenItem = (e, url) => {
        if (e) {
            e.preventDefault();
            e.stopPropagation();
        }
        if (!url) return;

        const existingTab = (spaceTabs || []).find(t => t.url && t.url.toLowerCase() === url.toLowerCase());
        if (existingTab) {
            setSpaceTabs((spaceTabs || []).map(t => ({
                ...t,
                active: t.id === existingTab.id
            })));
            setCurrentUrl(url);
            return;
        }

        const spacePins = useTabStore.getState().getPinnedTabsForSpace?.(spaceId) || [];
        const matchedPin = spacePins.find(p => isUrlAllowedInPin(url, p));

        addTab({
            url,
            active: true,
            title: 'GitHub',
            pinnedId: matchedPin?.id || null
        }, spaceId);
    };

    const handleAuxClick = (e, url) => {
        if (e.button === 1) {
            e.preventDefault();
            e.stopPropagation();
            const spacePins = useTabStore.getState().getPinnedTabsForSpace?.(spaceId) || [];
            const matchedPin = spacePins.find(p => isUrlAllowedInPin(url, p));
            addTab({
                url,
                active: false,
                title: 'GitHub',
                pinnedId: matchedPin?.id || null
            }, spaceId);
        }
    };

    const handleContextMenu = (e) => {
        e.preventDefault();
        e.stopPropagation();
        setContextMenuPos({ x: e.clientX, y: e.clientY });
    };

    const handleInstaHide = () => {
        setContextMenuPos(null);
        setSettingValue('githubIntegrationEnabled', false);
        useGitHubStore.getState().syncWithConfig();
        showToast(t('chrome.toastGithubHidden', null, 'GitHub Live hidden. You can re-enable it in Settings.'));
    };

    // Tabs configuration
    const showReviewsTab = settings.githubShowReviews ?? true;
    const showMyPrsTab = settings.githubShowMyPrs ?? true;
    const showIssuesTab = settings.githubShowAssignedIssues ?? true;

    const visibleTabs = [];
    if (showReviewsTab) visibleTabs.push({ 
        id: 'reviews', 
        label: t('chrome.githubReviews', null, 'Reviews'), 
        title: t('chrome.githubReviewsTooltip', null, 'Pull Requests awaiting your review'),
        count: (reviewRequests || []).length 
    });
    if (showMyPrsTab) visibleTabs.push({ 
        id: 'prs', 
        label: t('chrome.githubPrsShort', null, 'PRs'), 
        title: t('chrome.githubPrsTooltip', null, 'Pull Requests authored by you'),
        count: (myPrs || []).length 
    });
    if (showIssuesTab) visibleTabs.push({ 
        id: 'issues', 
        label: t('chrome.githubIssues', null, 'Issues'), 
        title: t('chrome.githubIssuesTooltip', null, 'Issues assigned to you'),
        count: (assignedIssues || []).length 
    });

    let activeIndex = visibleTabs.findIndex(t => t.id === activeSubFilter);
    if (activeIndex === -1) activeIndex = 0;
    const effectiveSubFilter = visibleTabs[activeIndex]?.id || activeSubFilter;
    const hoveredIndex = visibleTabs.findIndex(t => t.id === hoveredSubFilter);

    let currentItems = [];
    if (effectiveSubFilter === 'reviews') {
        currentItems = reviewRequests || [];
    } else if (effectiveSubFilter === 'prs') {
        currentItems = myPrs || [];
    } else if (effectiveSubFilter === 'issues') {
        currentItems = assignedIssues || [];
    }

    const handleManualRefresh = async () => {
        const res = await fetchData(true);
        if (res?.error) {
            showToast(res.error);
        } else if (res && !res.authenticated) {
            showToast(t('chrome.githubLiveConnectDesc', null, 'Connect your GitHub session in Work Mode or enter a Personal Access Token in settings.'));
        }
    };

    return (
        <>
            <div 
                onContextMenu={handleContextMenu}
                className={`mb-2.5 rounded-2xl border transition-[border-color,box-shadow,background-color] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] select-none shadow-sm ${
                    isBright 
                        ? (isLiveFolderOpen ? 'bg-black/[0.025] border-black/[0.08]' : 'bg-black/[0.02] hover:bg-black/[0.035] border-black/[0.06]') 
                        : (isLiveFolderOpen ? 'bg-white/[0.03] border-white/[0.08]' : 'bg-white/[0.025] hover:bg-white/[0.04] border-white/[0.06]')
                } p-2`}
            >
                {/* Seamless Header */}
                <div 
                    className="flex items-center justify-between cursor-pointer group px-0.5"
                    onClick={toggleLiveFolder}
                >
                    <div className="flex items-center gap-2 min-w-0">
                        <div className="w-5 h-5 rounded-lg bg-emerald-500/15 border border-emerald-500/25 flex items-center justify-center flex-shrink-0 shadow-xs">
                            <GitPullRequest size={12} className="text-emerald-400" />
                        </div>
                        <span className="text-xs font-semibold text-[color:var(--sidebar-text-muted)] group-hover:text-[color:var(--sidebar-text-hover)] truncate tracking-tight">
                            {t('chrome.githubLive', null, 'GitHub Live')}
                        </span>
                        {username && (
                            <span className="text-[10px] text-zinc-500 font-mono truncate hidden lg:inline">
                                @{username}
                            </span>
                        )}
                        {settings.githubBadgeCountEnabled && (reviewRequests || []).length > 0 && (
                            <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30 flex-shrink-0 animate-pulse">
                                {reviewRequests.length}
                            </span>
                        )}
                    </div>

                    <div className="flex items-center gap-1 flex-shrink-0" onClick={(e) => e.stopPropagation()}>
                        <button 
                            onClick={handleManualRefresh}
                            disabled={isLoading}
                            className={`p-1 rounded-md transition-all cursor-pointer disabled:opacity-60 ${
                                isBright ? 'text-zinc-500 hover:text-zinc-950 hover:bg-black/[0.06]' : 'text-white/55 hover:text-white hover:bg-white/10'
                            } ${isLoading ? 'animate-spin text-accent' : ''}`}
                            title={t('chrome.refreshGithubLive', null, 'Refresh GitHub Live')}
                        >
                            <RefreshCw size={11} />
                        </button>
                        <button 
                            onClick={() => openSettings('workmode')}
                            className={`p-1 rounded-md transition-all cursor-pointer ${
                                isBright ? 'text-zinc-500 hover:text-zinc-950 hover:bg-black/[0.06]' : 'text-white/55 hover:text-white hover:bg-white/10'
                            }`}
                            title={t('chrome.customizeGithubWorkMode', null, 'Customize GitHub Work Mode')}
                        >
                            <Settings size={11} />
                        </button>
                        <button
                            onClick={toggleLiveFolder}
                            className={`p-0.5 transition-all cursor-pointer ${
                                isBright ? 'text-zinc-500 hover:text-zinc-950' : 'text-white/55 hover:text-white'
                            }`}
                            title={isLiveFolderOpen ? t('chrome.collapse', null, 'Collapse') : t('chrome.expand', null, 'Expand')}
                        >
                            <ChevronDown size={12} className={`transition-transform duration-300 ${isLiveFolderOpen ? 'rotate-180' : ''}`} />
                        </button>
                    </div>
                </div>

                {/* Folder Body */}
                <div 
                    className={`overflow-hidden transition-[max-height,opacity,margin] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                        isLiveFolderOpen 
                            ? 'max-h-[600px] opacity-100 mt-2 pointer-events-auto' 
                            : 'max-h-0 opacity-0 mt-0 pointer-events-none'
                    }`}
                >
                    <div className="space-y-2">
                        {!authenticated ? (
                            <div className={`p-3 text-center rounded-xl border space-y-2 ${
                                isBright ? 'bg-black/[0.03] border-black/[0.08]' : 'bg-black/20 border-[color:var(--sidebar-border)]'
                            }`}>
                                <p className={`text-[11px] ${error ? (isBright ? 'text-rose-600' : 'text-rose-400') : 'text-[color:var(--sidebar-text-muted)]'}`}>
                                    {error || t('chrome.githubLiveConnectDesc', null, 'Connect your GitHub session in Work Mode or enter a Personal Access Token in settings.')}
                                </p>
                                <div className="flex items-center justify-center gap-2">
                                    <button 
                                        onClick={(e) => handleOpenItem(e, 'https://github.com/login')}
                                        className={`px-2.5 py-1 text-xs font-medium rounded-lg transition-all cursor-pointer ${
                                            isBright ? 'bg-emerald-500/15 text-emerald-700 hover:bg-emerald-500/25' : 'bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30'
                                        }`}
                                    >
                                        {t('chrome.logIn', null, 'Log In')}
                                    </button>
                                    <button 
                                        onClick={() => openSettings('workmode')}
                                        className={`px-2.5 py-1 text-xs font-medium rounded-lg transition-all cursor-pointer ${
                                            isBright ? 'bg-black/[0.06] text-zinc-700 hover:bg-black/10' : 'bg-white/10 text-zinc-300 hover:bg-white/15'
                                        }`}
                                    >
                                        {t('chrome.configure', null, 'Configure')}
                                    </button>
                                </div>
                            </div>
                        ) : (
                            <>
                                {warning && (
                                    <div className={`px-2 py-1 rounded-lg border text-[10px] leading-snug ${
                                        isBright ? 'bg-amber-500/10 border-amber-500/25 text-amber-800' : 'bg-amber-500/10 border-amber-500/25 text-amber-300'
                                    }`}>
                                        {warning}
                                    </div>
                                )}
                                {/* Clean Liquid Glass Pill Switcher */}
                                {visibleTabs.length > 0 && (
                                    <div 
                                        onMouseLeave={() => setHoveredSubFilter(null)}
                                        style={{
                                            gridTemplateColumns: `repeat(${visibleTabs.length}, minmax(0, 1fr))`
                                        }}
                                        className={`relative grid items-center p-1 rounded-full border shadow-xs select-none transition-all ${
                                            isBright 
                                                ? 'bg-black/[0.04] border-black/10' 
                                                : 'bg-black/40 border-white/[0.08]'
                                        }`}
                                    >
                                        {/* Hover Preview Pill */}
                                        {hoveredIndex !== -1 && hoveredSubFilter !== effectiveSubFilter && (
                                            <div
                                                className={`absolute top-1 bottom-1 rounded-full transition-all duration-150 pointer-events-none ${
                                                    isBright ? 'bg-black/[0.04]' : 'bg-white/[0.04]'
                                                }`}
                                                style={{
                                                    left: '4px',
                                                    width: `calc((100% - 8px) / ${visibleTabs.length})`,
                                                    transform: `translateX(${hoveredIndex * 100}%)`,
                                                }}
                                            />
                                        )}

                                        {/* Animated Sliding Pill */}
                                        <div 
                                            className={`absolute top-1 bottom-1 rounded-full transition-transform duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] pointer-events-none ${
                                                isBright
                                                    ? 'bg-white border border-black/[0.08] shadow-[0_2px_8px_rgba(0,0,0,0.08)]'
                                                    : 'bg-white/10 border border-white/10 shadow-[0_2px_10px_rgba(0,0,0,0.3)]'
                                            }`} 
                                            style={{ 
                                                left: '4px',
                                                width: `calc((100% - 8px) / ${visibleTabs.length})`,
                                                transform: `translateX(${activeIndex * 100}%)`
                                            }}
                                        />

                                        {visibleTabs.map((tab) => {
                                            const isActive = effectiveSubFilter === tab.id;
                                            return (
                                                <button
                                                    key={tab.id}
                                                    onMouseEnter={() => setHoveredSubFilter(tab.id)}
                                                    onClick={() => setSubFilter(tab.id)}
                                                    title={tab.title}
                                                    className={`relative z-10 w-full min-w-0 flex items-center justify-center gap-1 py-1 px-1 text-[10px] tracking-tight rounded-full transition-colors duration-150 active:scale-95 cursor-pointer select-none outline-none whitespace-nowrap ${
                                                        isActive 
                                                            ? (isBright ? 'text-zinc-950 font-bold' : 'text-accent font-bold') 
                                                            : (isBright ? 'text-zinc-600 hover:text-zinc-950 font-medium' : 'text-zinc-400 hover:text-white font-medium')
                                                    }`}
                                                >
                                                    <span className="whitespace-nowrap select-none">{tab.label}</span>
                                                    <span className={`inline-flex items-center justify-center min-w-[14px] px-1 py-0.5 rounded-full text-[9px] font-mono font-bold leading-none transition-opacity ${
                                                        isActive 
                                                            ? (isBright ? 'bg-black/10 text-zinc-950' : 'bg-accent/25 text-accent') 
                                                            : (isBright ? 'bg-black/5 text-zinc-500' : 'bg-white/10 text-zinc-400')
                                                    }`}>
                                                        {tab.count}
                                                    </span>
                                                </button>
                                            );
                                        })}
                                    </div>
                                )}

                                {/* Items List */}
                                <div className="max-h-56 overflow-y-auto space-y-1 hide-scroll pr-0.5 pt-0.5">
                                    {currentItems.length === 0 ? (
                                        <div className="py-2.5 text-center">
                                            <p className="text-[11px] text-[color:var(--sidebar-text-muted)] italic">
                                                {isLoading ? t('chrome.githubChecking', null, 'Checking GitHub...') : t('chrome.githubInboxZero', null, 'Inbox zero — nothing pending')}
                                            </p>
                                        </div>
                                    ) : (
                                        currentItems.map((item) => (
                                            <div 
                                                key={item.id}
                                                onClick={(e) => handleOpenItem(e, item.url)}
                                                onAuxClick={(e) => handleAuxClick(e, item.url)}
                                                className="group flex items-start justify-between p-2 rounded-xl hover:bg-white/[0.08] cursor-pointer transition-all border border-transparent hover:border-white/5 active:scale-[0.99]"
                                                title={`${item.title}\n${item.repo} #${item.number}\n${t('chrome.githubItemTooltipHint', null, 'Click to open in Work Mode • Middle-click for background')}`}
                                            >
                                                <div className="min-w-0 pr-2">
                                                    <div className="flex items-center gap-1.5 mb-0.5">
                                                        {item.isDraft ? (
                                                            <span className="text-[9px] px-1 py-0.2 bg-zinc-700/60 text-zinc-300 rounded font-mono">
                                                                {t('chrome.githubDraft', null, 'Draft')}
                                                            </span>
                                                        ) : effectiveSubFilter === 'issues' ? (
                                                            <AlertCircle size={11} className="text-emerald-400 flex-shrink-0" />
                                                        ) : (
                                                            <GitBranch size={11} className="text-emerald-400 flex-shrink-0" />
                                                        )}
                                                        <span className="text-[10px] text-[color:var(--sidebar-text-muted)] truncate font-mono">
                                                            {item.repo} #{item.number}
                                                        </span>
                                                    </div>
                                                    <p className="text-xs font-medium text-[color:var(--sidebar-text-hover)] truncate group-hover:text-accent transition-colors">
                                                        {item.title}
                                                    </p>
                                                </div>

                                                <div className="flex items-center gap-1 flex-shrink-0 text-[10px] text-[color:var(--sidebar-text-muted)] pt-0.5">
                                                    {item.comments > 0 && (
                                                        <span className="flex items-center gap-0.5 text-zinc-400">
                                                            <MessageSquare size={9} />
                                                            {item.comments}
                                                        </span>
                                                    )}
                                                    <ExternalLink size={10} className="opacity-0 group-hover:opacity-100 transition-opacity text-accent" />
                                                </div>
                                            </div>
                                        ))
                                    )}
                                </div>
                            </>
                        )}
                    </div>
                </div>
            </div>

            {/* Right-Click Context Menu with Insta-Hide (Portaled to body for true backdrop blur) */}
            {contextMenuPos && typeof document !== 'undefined' && createPortal(
                <div 
                    className="fixed inset-0 z-[99990] select-none"
                    onClick={() => setContextMenuPos(null)}
                    onContextMenu={(e) => { e.preventDefault(); setContextMenuPos(null); }}
                >
                    <div 
                        style={{ 
                            top: `${Math.max(12, Math.min(window.innerHeight - 190, contextMenuPos.y))}px`, 
                            left: `${Math.max(12, Math.min(window.innerWidth - 220, contextMenuPos.x))}px`,
                            ...getLiquidGlassInlineStyle(isBright)
                        }}
                        onClick={(e) => e.stopPropagation()}
                        className={`fixed z-[99995] w-52 animate-pop-in ${getLiquidGlassMenuClasses(isBright)}`}
                    >
                        {/* Instant Hide */}
                        <button
                            onClick={handleInstaHide}
                            className={`w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium rounded-xl transition-all cursor-pointer group ${
                                isBright ? 'text-rose-600 hover:bg-rose-500/12' : 'text-rose-400 hover:bg-rose-500/15'
                            }`}
                        >
                            <EyeOff size={14} className="group-hover:scale-110 transition-transform" />
                            <span>{t('chrome.hideGithubLive', null, 'Hide GitHub Live')}</span>
                        </button>

                        <div className={`my-1 border-t ${isBright ? 'border-black/[0.08]' : 'border-white/[0.08]'}`} />

                        <button
                            onClick={() => {
                                handleManualRefresh();
                                setContextMenuPos(null);
                            }}
                            className={`w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium rounded-xl transition-all cursor-pointer ${
                                isBright ? 'text-zinc-800 hover:text-zinc-950 hover:bg-black/[0.06]' : 'text-white/85 hover:text-white hover:bg-white/10'
                            }`}
                        >
                            <RefreshCw size={14} />
                            <span>{t('chrome.refreshLiveData', null, 'Refresh Live Data')}</span>
                        </button>

                        <button
                            onClick={() => {
                                addTab({ url: 'https://github.com/', active: true, title: 'GitHub' }, spaceId);
                                setContextMenuPos(null);
                            }}
                            className={`w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium rounded-xl transition-all cursor-pointer ${
                                isBright ? 'text-zinc-800 hover:text-zinc-950 hover:bg-black/[0.06]' : 'text-white/85 hover:text-white hover:bg-white/10'
                            }`}
                        >
                            <ExternalLink size={14} />
                            <span>{t('chrome.openOnGithub', null, 'Open on GitHub')}</span>
                        </button>

                        <button
                            onClick={() => {
                                openSettings('workmode');
                                setContextMenuPos(null);
                            }}
                            className={`w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium rounded-xl transition-all cursor-pointer ${
                                isBright ? 'text-zinc-800 hover:text-zinc-950 hover:bg-black/[0.06]' : 'text-white/85 hover:text-white hover:bg-white/10'
                            }`}
                        >
                            <Settings size={14} />
                            <span>{t('chrome.configureSettings', null, 'Configure Settings...')}</span>
                        </button>
                    </div>
                </div>,
                document.body
            )}
        </>
    );
}
