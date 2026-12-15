import React from 'react';
import {
    AlertCircle, AlertTriangle, Bell, CheckCircle2, Eye, EyeOff, Filter, GitBranch, GitPullRequest, Info, Key, RefreshCw, SlidersHorizontal, User
} from 'lucide-react';
import {
    SectionHeader, SettingCard, SettingToggle, renderTemplateParts
} from '../settingsShared';
import CustomSelect from '../../common/CustomSelect';
import { useGitHubStore } from '../../../store/useGitHubStore';

export default function WorkModeTab(props) {
    const {
        ghAssignedIssues,
        ghAuthMode,
        ghAuthenticated,
        ghError,
        ghIsLoading,
        ghMyPrs,
        ghReviewRequests,
        ghTestStatus,
        ghUsername,
        ghWarning,
        handleTestAndSyncGitHub,
        isBright,
        isTestingGitHub,
        setGhTestStatus,
        setSettingValue,
        setShowGitHubToken,
        settings,
        showGitHubToken,
        t,
        toggleSetting
    } = props;

    return (
        <div className="animate-tab-fade space-y-6">
            <div>
                <h3 className="text-2xl font-bold mb-1 flex items-center gap-2">
                    <GitPullRequest className="text-emerald-400" size={24} /> {t('cfg.workmode.title', null, 'Work Mode & GitHub')}
                </h3>
                <p className={`text-xs ${isBright ? 'text-zinc-500' : 'text-zinc-400'}`}>
                    {t('cfg.workmode.subtitle', null, 'Dynamic Pull Requests and Issues integration inspired by Arc Browser. Built with a strict zero-resource architecture when turned off.')}
                </p>
            </div>

            {/* Master Toggle */}
            <div className="space-y-3">
                <SectionHeader
                    icon={GitPullRequest}
                    title={t('cfg.workmode.syncSectionTitle', null, 'GitHub Live Sync')}
                    description={t('cfg.workmode.syncSectionDesc', null, 'Enable sidebar live folder tracking and background refresh frequency.')}
                />
                <SettingCard
                    icon={GitPullRequest}
                    title={t('cfg.workmode.enableTitle', null, 'Enable GitHub Live Integration')}
                    description={t('cfg.workmode.enableDesc', null, 'Auto-updates pull requests and assigned issues directly in your Work Space sidebar. When turned off, all background timers and network calls are completely shut down.')}
                >
                    <SettingToggle
                        isChecked={!!settings.githubIntegrationEnabled}
                        onToggle={() => {
                            toggleSetting('githubIntegrationEnabled');
                            setGhTestStatus(null);
                            useGitHubStore.getState().syncWithConfig(true);
                        }}
                    />
                </SettingCard>

                {settings.githubIntegrationEnabled && (
                    <SettingCard
                        icon={RefreshCw}
                        title={t('cfg.workmode.refreshIntervalTitle', null, 'Background Refresh Interval')}
                        description={t('cfg.workmode.refreshIntervalDesc', null, "How frequently QBrowse checks GitHub for updates. Choose 'Manual Only' to eliminate all background polling.")}
                    >
                        <CustomSelect
                            value={settings.githubSyncInterval ?? 10}
                            onChange={(val) => {
                                const numVal = Number(val);
                                setSettingValue('githubSyncInterval', numVal);
                                useGitHubStore.getState().syncWithConfig();
                            }}
                            isBright={isBright}
                            options={[
                                { value: 0, label: t('cfg.workmode.intervalManual', null, 'Manual Only'), badge: t('cfg.workmode.badgeZeroPolling', null, 'Zero Polling') },
                                { value: 2, label: t('cfg.workmode.interval2m', null, 'Every 2 minutes') },
                                { value: 5, label: t('cfg.workmode.interval5m', null, 'Every 5 minutes') },
                                { value: 10, label: t('cfg.workmode.interval10m', null, 'Every 10 minutes'), badge: t('cfg.workmode.badgeBalanced', null, 'Balanced') },
                                { value: 15, label: t('cfg.workmode.interval15m', null, 'Every 15 minutes') },
                                { value: 30, label: t('cfg.workmode.interval30m', null, 'Every 30 minutes'), badge: t('cfg.workmode.badgeEco', null, 'Eco') }
                            ]}
                        />
                    </SettingCard>
                )}
            </div>

            {settings.githubIntegrationEnabled ? (
                <>
                    {/* Display Sections */}
                    <div className="space-y-3">
                        <SectionHeader
                            icon={GitBranch}
                            title={t('cfg.workmode.trackedTitle', null, 'Tracked Categories')}
                            description={t('cfg.workmode.trackedDesc', null, 'Select which pull request and issue queues appear in your Work Space.')}
                        />

                        <SettingCard
                            icon={CheckCircle2}
                            title={t('cfg.workmode.reviewsTitle', null, 'Review Requests')}
                            description={t('cfg.workmode.reviewsDesc', null, 'Track pull requests where someone has requested your review.')}
                        >
                            <SettingToggle
                                isChecked={settings.githubShowReviews ?? true}
                                onToggle={() => {
                                    toggleSetting('githubShowReviews');
                                    useGitHubStore.getState().syncWithConfig();
                                }}
                            />
                        </SettingCard>

                        <SettingCard
                            icon={GitBranch}
                            title={t('cfg.workmode.myPrsTitle', null, 'My Pull Requests')}
                            description={t('cfg.workmode.myPrsDesc', null, 'Track open pull requests authored by you across your repositories.')}
                        >
                            <SettingToggle
                                isChecked={settings.githubShowMyPrs ?? true}
                                onToggle={() => {
                                    toggleSetting('githubShowMyPrs');
                                    useGitHubStore.getState().syncWithConfig();
                                }}
                            />
                        </SettingCard>

                        <SettingCard
                            icon={AlertCircle}
                            title={t('cfg.workmode.assignedIssuesTitle', null, 'Assigned Issues')}
                            description={t('cfg.workmode.assignedIssuesDesc', null, 'Track open issues directly assigned to you.')}
                        >
                            <SettingToggle
                                isChecked={settings.githubShowAssignedIssues ?? true}
                                onToggle={() => {
                                    toggleSetting('githubShowAssignedIssues');
                                    useGitHubStore.getState().syncWithConfig();
                                }}
                            />
                        </SettingCard>

                        <SettingCard
                            icon={SlidersHorizontal}
                            title={t('cfg.workmode.draftPrsTitle', null, 'Include Draft PRs')}
                            description={t('cfg.workmode.draftPrsDesc', null, 'Include work-in-progress draft pull requests in the lists.')}
                        >
                            <SettingToggle
                                isChecked={!!settings.githubIncludeDrafts}
                                onToggle={() => {
                                    toggleSetting('githubIncludeDrafts');
                                    useGitHubStore.getState().syncWithConfig(true);
                                }}
                            />
                        </SettingCard>
                    </div>

                    {/* UI & Glances */}
                    <div className="space-y-3">
                        <SectionHeader
                            icon={Eye}
                            title={t('cfg.workmode.sidebarPreviewTitle', null, 'Sidebar & Preview')}
                            description={t('cfg.workmode.sidebarPreviewDesc', null, 'Control hover peeks and counter badges on the pinned Live Folder.')}
                        />

                        <SettingCard
                            icon={Eye}
                            title={t('cfg.workmode.hoverGlanceTitle', null, 'Hover Peek Glance (Arc-Style)')}
                            description={t('cfg.workmode.hoverGlanceDesc', null, 'Hovering over the pinned GitHub icon displays a lightweight preview card with active reviews and notifications.')}
                        >
                            <SettingToggle
                                isChecked={settings.githubHoverGlanceEnabled ?? true}
                                onToggle={() => toggleSetting('githubHoverGlanceEnabled')}
                            />
                        </SettingCard>

                        <SettingCard
                            icon={Bell}
                            title={t('cfg.workmode.badgeCountTitle', null, 'Review Request Counter Badge')}
                            description={t('cfg.workmode.badgeCountDesc', null, 'Show an indicator badge on the Live Folder when PRs are awaiting your review.')}
                        >
                            <SettingToggle
                                isChecked={settings.githubBadgeCountEnabled ?? true}
                                onToggle={() => toggleSetting('githubBadgeCountEnabled')}
                            />
                        </SettingCard>
                    </div>

                    {/* Repository Filter & Credentials */}
                    <div className="space-y-3">
                        <SectionHeader
                            icon={Key}
                            title={t('cfg.workmode.scopeSectionTitle', null, 'Scope & Credentials')}
                            description={t('cfg.workmode.scopeSectionDesc', null, 'Filter monitored repositories or provide a Personal Access Token for SSO organizations.')}
                        />

                        <div className={`p-4 rounded-2xl border transition-all ${isBright ? 'bg-black/[0.02] border-black/[0.07]' : 'bg-white/[0.02] border-white/[0.06]'
                            }`}>
                            <div className="flex items-center gap-3 mb-2">
                                <div className={`w-8 h-8 rounded-lg flex items-center justify-center border ${isBright ? 'bg-black/[0.04] text-accent border-black/[0.07]' : 'bg-white/[0.03] text-accent border-white/[0.06]'
                                    }`}>
                                    <Filter size={15} />
                                </div>
                                <div>
                                    <p className={`font-medium text-xs ${isBright ? 'text-zinc-900' : 'text-white'}`}>{t('cfg.workmode.repoScopeTitle', null, 'Repository Scope (Optional)')}</p>
                                    <p className={`text-[11px] ${isBright ? 'text-zinc-500' : 'text-zinc-400'}`}>
                                        {renderTemplateParts(
                                            t('cfg.workmode.repoScopeDesc', null, 'Leave blank to watch all repositories, or enter comma-separated repos (e.g. {repos}):'),
                                            { repos: <code>facebook/react, vercel/next.js</code> }
                                        )}
                                    </p>
                                </div>
                            </div>
                            <input
                                type="text"
                                placeholder={t('cfg.workmode.repoScopePlaceholder', null, 'e.g. vercel/next.js, facebook/react')}
                                value={settings.githubRepoFilter || ''}
                                onChange={(e) => setSettingValue('githubRepoFilter', e.target.value)}
                                onKeyDown={(e) => { if (e.key === 'Enter') handleTestAndSyncGitHub(); }}
                                onBlur={() => useGitHubStore.getState().syncWithConfig(true)}
                                className={`w-full text-xs p-2 rounded-lg border outline-none font-mono ${isBright
                                        ? 'bg-white border-black/[0.12] text-zinc-800'
                                        : 'bg-black/40 border-white/[0.08] text-zinc-200'
                                    }`}
                            />
                        </div>

                        {/* Personal Access Token & Public Username + Test & Sync */}
                        <div className={`p-4 rounded-2xl border transition-all space-y-3 ${isBright ? 'bg-black/[0.02] border-black/[0.07]' : 'bg-white/[0.02] border-white/[0.06]'
                            }`}>
                            <div className="flex items-center justify-between gap-3">
                                <div className="flex items-center gap-3">
                                    <div className={`w-8 h-8 rounded-lg flex items-center justify-center border flex-shrink-0 ${isBright ? 'bg-black/[0.04] text-accent border-black/[0.07]' : 'bg-white/[0.03] text-accent border-white/[0.06]'
                                        }`}>
                                        <Key size={15} />
                                    </div>
                                    <div>
                                        <p className={`font-medium text-xs ${isBright ? 'text-zinc-900' : 'text-white'}`}>{t('cfg.workmode.patTitle', null, 'Personal Access Token (Optional)')}</p>
                                        <p className={`text-[11px] ${isBright ? 'text-zinc-500' : 'text-zinc-400'}`}>{t('cfg.workmode.patDesc', null, 'QBrowse auto-detects your active GitHub browser session. Provide a classic (ghp_) or fine-grained (github_pat_) PAT for private repos or SSO/SAML:')}</p>
                                    </div>
                                </div>
                                <button
                                    type="button"
                                    disabled={isTestingGitHub || ghIsLoading}
                                    onClick={handleTestAndSyncGitHub}
                                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5 flex-shrink-0 ${(isTestingGitHub || ghIsLoading)
                                            ? 'bg-emerald-500/15 text-emerald-400/70 cursor-wait'
                                            : isBright
                                                ? 'bg-emerald-500/15 text-emerald-700 hover:bg-emerald-500/25 cursor-pointer active:scale-95'
                                                : 'bg-emerald-500/20 text-emerald-400 hover:bg-emerald-500/30 cursor-pointer active:scale-95'
                                        }`}
                                >
                                    <RefreshCw size={12} className={(isTestingGitHub || ghIsLoading) ? 'animate-spin' : ''} />
                                    <span>{(isTestingGitHub || ghIsLoading) ? t('cfg.workmode.testingSyncBtn', null, 'Syncing...') : t('cfg.workmode.testSyncBtn', null, 'Test & Sync')}</span>
                                </button>
                            </div>
                            <div className="relative">
                                <input
                                    type={showGitHubToken ? 'text' : 'password'}
                                    placeholder="ghp_... or github_pat_..."
                                    value={settings.githubPersonalAccessToken || ''}
                                    onChange={(e) => {
                                        const val = e.target.value;
                                        setSettingValue('githubPersonalAccessToken', val);
                                        setSettingValue('githubAuthMode', val.trim() ? 'token' : 'auto');
                                        if (ghTestStatus) setGhTestStatus(null);
                                    }}
                                    onKeyDown={(e) => { if (e.key === 'Enter') handleTestAndSyncGitHub(); }}
                                    onBlur={() => {
                                        const trimmed = (settings.githubPersonalAccessToken || '').trim();
                                        if (trimmed !== (settings.githubPersonalAccessToken || '')) {
                                            setSettingValue('githubPersonalAccessToken', trimmed);
                                        }
                                        useGitHubStore.getState().syncWithConfig(true);
                                    }}
                                    className={`w-full text-xs p-2 pr-9 rounded-lg border outline-none font-mono ${isBright
                                            ? 'bg-white border-black/[0.12] text-zinc-800'
                                            : 'bg-black/40 border-white/[0.08] text-zinc-200'
                                        }`}
                                />
                                <button
                                    type="button"
                                    onClick={() => setShowGitHubToken(prev => !prev)}
                                    className={`absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded cursor-pointer transition-colors ${isBright ? 'text-zinc-500 hover:text-zinc-800' : 'text-zinc-400 hover:text-white'
                                        }`}
                                    title={showGitHubToken ? 'Hide token' : 'Show token'}
                                >
                                    {showGitHubToken ? <EyeOff size={13} /> : <Eye size={13} />}
                                </button>
                            </div>

                            {/* Optional Public GitHub Username */}
                            <div className={`pt-3 border-t space-y-2 ${isBright ? 'border-black/[0.06]' : 'border-white/[0.06]'}`}>
                                <div className="flex items-center gap-2">
                                    <User size={13} className="text-accent flex-shrink-0" />
                                    <div>
                                        <p className={`font-medium text-xs ${isBright ? 'text-zinc-900' : 'text-white'}`}>{t('cfg.workmode.usernameTitle', null, 'GitHub Username (Optional — Public Repos)')}</p>
                                        <p className={`text-[11px] ${isBright ? 'text-zinc-500' : 'text-zinc-400'}`}>{t('cfg.workmode.usernameDesc', null, 'Track public PRs and issues by username without signing in or adding a token:')}</p>
                                    </div>
                                </div>
                                <input
                                    type="text"
                                    placeholder={t('cfg.workmode.usernamePlaceholder', null, 'e.g. octocat')}
                                    value={settings.githubUsername || ''}
                                    onChange={(e) => {
                                        setSettingValue('githubUsername', e.target.value);
                                        if (ghTestStatus) setGhTestStatus(null);
                                    }}
                                    onKeyDown={(e) => { if (e.key === 'Enter') handleTestAndSyncGitHub(); }}
                                    onBlur={() => {
                                        const clean = (settings.githubUsername || '').trim().replace(/^@+/, '');
                                        if (clean !== (settings.githubUsername || '')) {
                                            setSettingValue('githubUsername', clean);
                                        }
                                        useGitHubStore.getState().syncWithConfig(true);
                                    }}
                                    className={`w-full text-xs p-2 rounded-lg border outline-none font-mono ${isBright
                                            ? 'bg-white border-black/[0.12] text-zinc-800'
                                            : 'bg-black/40 border-white/[0.08] text-zinc-200'
                                        }`}
                                />
                            </div>

                            {/* Live Connection & Test Feedback Banner */}
                            {(() => {
                                const activeStatus = ghTestStatus || (
                                    ghAuthenticated
                                        ? {
                                            type: ghWarning ? 'warning' : 'success',
                                            message: `${t('cfg.workmode.statusConnected', { username: ghUsername || 'GitHub' }, `Connected as @${ghUsername || 'GitHub'}`)} (${ghAuthMode === 'token'
                                                    ? t('cfg.workmode.statusViaPat', null, 'via PAT')
                                                    : ghAuthMode === 'session'
                                                        ? t('cfg.workmode.statusViaSession', null, 'via Browser Session')
                                                        : t('cfg.workmode.statusViaPublic', null, 'via Public API')
                                                }) — ${t(
                                                    'cfg.workmode.statusCounts',
                                                    { reviews: (ghReviewRequests || []).length, prs: (ghMyPrs || []).length, issues: (ghAssignedIssues || []).length },
                                                    `${(ghReviewRequests || []).length} reviews · ${(ghMyPrs || []).length} PRs · ${(ghAssignedIssues || []).length} issues`
                                                )}${ghWarning ? `. ${ghWarning}` : ''}`
                                        }
                                        : ghError
                                            ? { type: 'error', message: ghError }
                                            : { type: 'idle', message: t('cfg.workmode.statusNotConnected', null, 'Not connected yet. Click Test & Sync to check your session, PAT, or username.') }
                                );

                                const bannerClasses = activeStatus.type === 'success'
                                    ? (isBright ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-800' : 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300')
                                    : activeStatus.type === 'warning'
                                        ? (isBright ? 'bg-amber-500/10 border-amber-500/25 text-amber-800' : 'bg-amber-500/10 border-amber-500/25 text-amber-300')
                                        : activeStatus.type === 'error'
                                            ? (isBright ? 'bg-rose-500/10 border-rose-500/25 text-rose-700' : 'bg-rose-500/10 border-rose-500/25 text-rose-300')
                                            : (isBright ? 'bg-black/[0.03] border-black/[0.08] text-zinc-600' : 'bg-white/[0.03] border-white/[0.08] text-zinc-400');

                                return (
                                    <div className={`flex items-start gap-2 px-3 py-2 rounded-xl border text-[11px] leading-snug ${bannerClasses}`}>
                                        {activeStatus.type === 'success' ? (
                                            <CheckCircle2 size={14} className="flex-shrink-0 mt-0.5" />
                                        ) : activeStatus.type === 'warning' ? (
                                            <AlertTriangle size={14} className="flex-shrink-0 mt-0.5" />
                                        ) : activeStatus.type === 'error' ? (
                                            <AlertCircle size={14} className="flex-shrink-0 mt-0.5" />
                                        ) : (
                                            <Info size={14} className="flex-shrink-0 mt-0.5" />
                                        )}
                                        <span className="break-words">{activeStatus.message}</span>
                                    </div>
                                );
                            })()}
                        </div>
                    </div>
                </>
            ) : (
                <div className={`p-6 text-center rounded-2xl border space-y-2 ${isBright ? 'bg-black/[0.02] border-black/[0.07]' : 'bg-white/[0.02] border-white/[0.06]'
                    }`}>
                    <p className={`text-xs ${isBright ? 'text-zinc-500' : 'text-zinc-400'}`}>
                        {t('cfg.workmode.dormantText', null, 'GitHub Live Integration is currently dormant. Turn it on above to start tracking Pull Requests and Issues in Work Mode.')}
                    </p>
                </div>
            )}
        </div>
    );
}
