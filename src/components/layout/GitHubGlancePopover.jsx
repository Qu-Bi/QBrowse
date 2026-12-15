import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { 
    GitPullRequest, Bell, ExternalLink, RefreshCw
} from 'lucide-react';
import { useGitHubStore } from '../../store/useGitHubStore';
import useUIStore from '../../store/useUIStore';
import useTabStore from '../../store/useTabStore';
import { getLiquidGlassInlineStyle, getLiquidGlassSurfaceClasses, getLiquidGlassCardClasses } from '../common/ContextMenuProvider';
import { isUrlAllowedInPin } from '../../utils/pinnedAppHelpers';
import { useTranslation } from '../../i18n/index';

export default function GitHubGlancePopover() {
    const { t } = useTranslation();
    const isHoverGlanceOpen = useGitHubStore(state => state.isHoverGlanceOpen);
    const isHoverGlanceClosing = useGitHubStore(state => state.isHoverGlanceClosing);
    const hoverGlanceRect = useGitHubStore(state => state.hoverGlanceRect);
    const closeHoverGlance = useGitHubStore(state => state.closeHoverGlance);
    const cancelCloseHoverGlance = useGitHubStore(state => state.cancelCloseHoverGlance);
    const scheduleCloseHoverGlance = useGitHubStore(state => state.scheduleCloseHoverGlance);
    const settings = useUIStore(state => state.settings);
    const theme = useUIStore(state => state.theme);
    const sidebarPosition = useUIStore(state => state.sidebarPosition) || 'left';
    const addTab = useTabStore(state => state.addTab);

    const {
        authenticated,
        username,
        reviewRequests,
        myPrs,
        assignedIssues,
        error,
        warning,
        lastUpdated,
        isLoading,
        fetchData
    } = useGitHubStore();
    const openSettings = useUIStore(state => state.openSettings);

    const popoverRef = useRef(null);
    const activeSpace = useTabStore(state => state.activeSpace);
    const isLight = theme === 'light' && activeSpace !== 'ghost' && activeSpace !== 'tor';

    useEffect(() => {
        if (isHoverGlanceOpen && !lastUpdated && !isLoading) {
            fetchData(false);
        }
    }, [isHoverGlanceOpen, lastUpdated, isLoading, fetchData]);

    useEffect(() => {
        if (!isHoverGlanceOpen) return;
        const handleOutsideDown = (e) => {
            if (popoverRef.current && !popoverRef.current.contains(e.target)) {
                closeHoverGlance();
            }
        };
        const handleKeyDown = (e) => {
            if (e.key === 'Escape') {
                closeHoverGlance();
            }
        };
        document.addEventListener('mousedown', handleOutsideDown, true);
        window.addEventListener('keydown', handleKeyDown);
        return () => {
            document.removeEventListener('mousedown', handleOutsideDown, true);
            window.removeEventListener('keydown', handleKeyDown);
        };
    }, [isHoverGlanceOpen, closeHoverGlance]);

    // If disabled in settings or not open, do not render
    if (!isHoverGlanceOpen || !settings?.githubIntegrationEnabled || !settings?.githubHoverGlanceEnabled) {
        return null;
    }

    const handleOpenUrl = (url) => {
        closeHoverGlance();
        const tabState = useTabStore.getState();
        const space = tabState.activeSpace;
        const spacePins = tabState.getPinnedTabsForSpace?.(space) || [];
        const matchedPin = spacePins.find(p => isUrlAllowedInPin(url, p));
        addTab({ url, active: true, title: 'GitHub', pinnedId: matchedPin?.id || null });
    };

    const popoverWidth = 304;
    // Calculate position next to the pinned icon, respecting left/right sidebar position
    const top = hoverGlanceRect
        ? Math.max(12, Math.min(window.innerHeight - 340, hoverGlanceRect.top - 12))
        : 100;
    const left = hoverGlanceRect
        ? (sidebarPosition === 'right'
            ? Math.max(12, hoverGlanceRect.left - popoverWidth - 12)
            : Math.min(window.innerWidth - popoverWidth - 12, hoverGlanceRect.right + 12))
        : 260;

    return createPortal(
        <div
            ref={popoverRef}
            style={{
                top: `${top}px`,
                left: `${left}px`,
                width: `${popoverWidth}px`,
                ...getLiquidGlassInlineStyle(isLight),
            }}
            onMouseEnter={() => cancelCloseHoverGlance()}
            onMouseLeave={() => scheduleCloseHoverGlance(150)}
            className={`fixed z-[9999] pointer-events-auto rounded-2xl p-3.5 space-y-3 transition-all duration-200 ease-out origin-top-left ${getLiquidGlassSurfaceClasses(isLight)} ${
                isHoverGlanceClosing
                    ? 'opacity-0 scale-95 translate-y-1 pointer-events-none'
                    : 'opacity-100 scale-100 translate-y-0 animate-pop-in'
            }`}
        >
            {/* Header */}
            <div className={`flex items-center justify-between border-b pb-2.5 ${isLight ? 'border-black/[0.08]' : 'border-white/10'}`}>
                <div className="flex items-center gap-2">
                    <div className="w-6 h-6 rounded-lg bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center">
                        <GitPullRequest size={13} className={isLight ? 'text-emerald-600' : 'text-emerald-400'} />
                    </div>
                    <div>
                        <h4 className={`text-xs font-bold flex items-center gap-1.5 ${isLight ? 'text-zinc-900' : 'text-white'}`}>
                            {t('chrome.githubGlance', null, 'GitHub Glance')}
                            <span className={`text-[10px] font-mono font-normal ${isLight ? 'text-zinc-600' : 'text-zinc-400'}`}>
                                {username ? `@${username}` : ''}
                            </span>
                        </h4>
                    </div>
                </div>

                <div className="flex items-center gap-1">
                    <button 
                        onClick={() => fetchData(true)}
                        className={`p-1 rounded transition-colors cursor-pointer ${
                            isLight ? 'text-zinc-600 hover:text-zinc-950 hover:bg-black/[0.06]' : 'text-zinc-400 hover:text-white hover:bg-white/10'
                        } ${isLoading ? 'animate-spin text-accent' : ''}`}
                        title={t('chrome.refresh', null, 'Refresh')}
                    >
                        <RefreshCw size={11} />
                    </button>
                </div>
            </div>

            {!authenticated ? (
                <div className="text-center py-2 space-y-2">
                    <p className={`text-xs ${error ? (isLight ? 'text-rose-600' : 'text-rose-400') : (isLight ? 'text-zinc-600' : 'text-zinc-400')}`}>
                        {error || t('chrome.githubGlanceConnectDesc', null, 'Connect GitHub to see live PR and issue previews.')}
                    </p>
                    <div className="flex items-center justify-center gap-2">
                        <button 
                            onClick={() => handleOpenUrl('https://github.com/login')}
                            className="px-3 py-1 bg-accent/20 text-accent rounded-lg text-xs font-semibold hover:bg-accent/30 transition-all cursor-pointer"
                        >
                            {t('chrome.githubLoginBtn', null, 'Log In to GitHub')}
                        </button>
                        <button 
                            onClick={() => {
                                closeHoverGlance();
                                openSettings('workmode');
                            }}
                            className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                                isLight ? 'bg-black/[0.06] text-zinc-700 hover:bg-black/10' : 'bg-white/10 text-zinc-300 hover:bg-white/15'
                            }`}
                        >
                            {t('chrome.configure', null, 'Configure')}
                        </button>
                    </div>
                </div>
            ) : (
                <>
                    {warning && (
                        <p className={`text-[10px] px-2 py-1 rounded-lg border ${
                            isLight ? 'bg-amber-500/10 border-amber-500/25 text-amber-800' : 'bg-amber-500/10 border-amber-500/25 text-amber-300'
                        }`}>
                            {warning}
                        </p>
                    )}
                    {/* Summary Badges */}
                    <div className="grid grid-cols-3 gap-1.5 text-center">
                        <div className={`p-2 rounded-xl ${getLiquidGlassCardClasses(isLight)}`}>
                            <span className={`block text-sm font-bold ${isLight ? 'text-amber-600' : 'text-amber-400'}`}>
                                {(reviewRequests || []).length}
                            </span>
                            <span className={`text-[9px] uppercase font-semibold tracking-wider ${isLight ? 'text-zinc-600' : 'text-zinc-400'}`}>
                                {t('chrome.githubReviews', null, 'Reviews')}
                            </span>
                        </div>
                        <div className={`p-2 rounded-xl ${getLiquidGlassCardClasses(isLight)}`}>
                            <span className={`block text-sm font-bold ${isLight ? 'text-sky-600' : 'text-sky-400'}`}>
                                {(myPrs || []).length}
                            </span>
                            <span className={`text-[9px] uppercase font-semibold tracking-wider ${isLight ? 'text-zinc-600' : 'text-zinc-400'}`}>
                                {t('chrome.githubMyPrs', null, 'My PRs')}
                            </span>
                        </div>
                        <div className={`p-2 rounded-xl ${getLiquidGlassCardClasses(isLight)}`}>
                            <span className={`block text-sm font-bold ${isLight ? 'text-emerald-600' : 'text-emerald-400'}`}>
                                {(assignedIssues || []).length}
                            </span>
                            <span className={`text-[9px] uppercase font-semibold tracking-wider ${isLight ? 'text-zinc-600' : 'text-zinc-400'}`}>
                                {t('chrome.githubIssues', null, 'Issues')}
                            </span>
                        </div>
                    </div>

                    {/* Top Pull Requests or Open Issues */}
                    {(() => {
                        const hasReviews = (reviewRequests || []).length > 0;
                        const hasPrs = (myPrs || []).length > 0;
                        const hasIssues = (assignedIssues || []).length > 0;
                        const displayItems = hasReviews
                            ? reviewRequests
                            : hasPrs
                                ? myPrs
                                : (assignedIssues || []);
                        const titleLabel = hasReviews
                            ? t('chrome.githubNeedsReview', null, 'Needs Your Review')
                            : hasPrs
                                ? t('chrome.githubYourPrs', null, 'Your Pull Requests')
                                : hasIssues
                                    ? t('chrome.githubOpenIssues', null, 'Open Issues')
                                    : t('chrome.githubYourPrs', null, 'Your Pull Requests');

                        return (
                            <div className="space-y-1">
                                <p className={`text-[10px] font-semibold uppercase tracking-wider ${isLight ? 'text-zinc-500' : 'text-zinc-400'}`}>
                                    {titleLabel}
                                </p>
                                <div className="space-y-1 max-h-36 overflow-y-auto hide-scroll">
                                    {displayItems.length === 0 ? (
                                        <p className="text-[11px] text-zinc-500 italic py-1">{t('chrome.githubNoActiveItems', null, 'No active PRs or issues')}</p>
                                    ) : (
                                        displayItems.slice(0, 3).map((pr) => (
                                            <div 
                                                key={pr.id}
                                                onClick={() => handleOpenUrl(pr.url)}
                                                className={`p-1.5 rounded-lg cursor-pointer transition-all border border-transparent group ${
                                                    isLight ? 'hover:bg-black/[0.05] hover:border-black/5' : 'hover:bg-white/[0.08] hover:border-white/5'
                                                }`}
                                            >
                                                <p className={`text-xs font-medium truncate group-hover:text-accent ${isLight ? 'text-zinc-800' : 'text-zinc-200'}`}>
                                                    {pr.title}
                                                </p>
                                                <p className={`text-[10px] truncate font-mono ${isLight ? 'text-zinc-500' : 'text-zinc-400'}`}>
                                                    {pr.repo} #{pr.number}
                                                </p>
                                            </div>
                                        ))
                                    )}
                                </div>
                            </div>
                        );
                    })()}

                    {/* Quick Action Links */}
                    <div className={`pt-2 border-t flex items-center justify-between text-[11px] ${isLight ? 'border-black/10' : 'border-white/10'}`}>
                        <button 
                            onClick={() => handleOpenUrl('https://github.com/notifications')}
                            className={`flex items-center gap-1.5 transition-colors cursor-pointer ${isLight ? 'text-zinc-500 hover:text-zinc-900' : 'text-zinc-400 hover:text-white'}`}
                        >
                            <Bell size={11} />
                            {t('chrome.githubNotifications', null, 'Notifications')}
                        </button>
                        <button 
                            onClick={() => handleOpenUrl('https://github.com/pulls')}
                            className="flex items-center gap-1 text-accent hover:underline cursor-pointer"
                        >
                            {t('chrome.githubAllPrs', null, 'All PRs')} <ExternalLink size={10} />
                        </button>
                    </div>
                </>
            )}
        </div>,
        document.body
    );
}
