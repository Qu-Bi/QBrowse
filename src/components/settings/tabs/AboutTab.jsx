import React, { useCallback, useEffect, useState } from 'react';
import {
    CheckCircle2, Compass, Copy, Cpu, Download, ExternalLink, FileText, Folder, HardDrive, HelpCircle, Info, Layers, Lock, RefreshCw, RotateCcw, Scale, ShieldCheck, Sparkles, Terminal, Trash2, UploadCloud, User, Volume2
} from 'lucide-react';
import {
    SectionHeader, SettingCard, SettingToggle
} from '../settingsShared';
import qbrowseLogo from '../../../assets/icon.png';
import useSyncStore from '../../../store/useSyncStore';
import useUIStore from '../../../store/useUIStore';

export default function AboutTab(props) {
    const {
        checkDefaultOnStartup,
        closeModal,
        currentAppVersion,
        handleOpenDefaultAppsSettings,
        handleSetDefaultBrowser,
        handleSetDefaultPdfViewer,
        handleToggleStartupCheck,
        isBright,
        isCheckingDefault,
        isCheckingDefaultPdf,
        isCheckingUpdates,
        isDefaultBrowser,
        isDefaultPdfViewer,
        isSyncing,
        lastSyncTime,
        logout,
        openModal,
        osPlatform,
        refreshDefaultBrowserStatus,
        refreshDefaultPdfStatus,
        setIsCheckingUpdates,
        setUpdateData,
        settings,
        showToast,
        switchModal,
        syncNow,
        syncedItemsCount,
        t,
        toggleSetting,
        updateData,
        user
    } = props;

    const [storageStats, setStorageStats] = useState(null);
    const [isLoadingStorage, setIsLoadingStorage] = useState(false);
    const [isCleaningStorage, setIsCleaningStorage] = useState(false);

    const formatBytesHuman = (bytes) => {
        const val = Number(bytes) || 0;
        if (val >= 1024 * 1024 * 1024) return `${(val / (1024 * 1024 * 1024)).toFixed(2)} GB`;
        if (val >= 1024 * 1024) return `${(val / (1024 * 1024)).toFixed(1)} MB`;
        if (val >= 1024) return `${(val / 1024).toFixed(0)} KB`;
        return '0 B';
    };

    const refreshStorageStats = useCallback(async () => {
        if (!window.electronAPI?.getStorageHygieneStats) return;
        setIsLoadingStorage(true);
        try {
            const stats = await window.electronAPI.getStorageHygieneStats();
            setStorageStats(stats || null);
        } catch (_) {
            // Keep prior stats on transient error
        } finally {
            setIsLoadingStorage(false);
        }
    }, []);

    useEffect(() => {
        refreshStorageStats();
    }, [refreshStorageStats]);

    const handleCleanStorage = async () => {
        if (!window.electronAPI?.runStorageHygieneCleanup || isCleaningStorage) return;
        setIsCleaningStorage(true);
        try {
            const res = await window.electronAPI.runStorageHygieneCleanup();
            const freed = res?.freedBytes || 0;
            if (freed > 0) {
                showToast(
                    t('cfg.about.storageFreedToast', { size: formatBytesHuman(freed) }, `Freed ${formatBytesHuman(freed)} of temporary files`)
                );
            } else {
                showToast(t('cfg.about.storageAlreadyCleanToast', null, 'Already clean — no temporary files to remove'));
            }
            await refreshStorageStats();
        } catch (_) {
            showToast(t('cfg.about.storageCleanErrorToast', null, 'Could not clean temporary files'));
        } finally {
            setIsCleaningStorage(false);
        }
    };

    return (
        <div className="animate-tab-fade space-y-6">
            <div>
                <h3 className="text-2xl font-bold mb-1">{t('cfg.about.title', null, 'About & System Info')}</h3>
                <p className={`text-xs ${isBright ? 'text-zinc-500' : 'text-zinc-400'}`}>{t('cfg.about.subtitle', null, 'System architecture, runtime specifications, and app updates.')}</p>
            </div>

            {/* Account & Firebase Sync Card */}
            <div className="space-y-3">
                <SectionHeader
                    icon={User}
                    title={t('cfg.about.accountSectionTitle', null, 'Account & Cloud Sync')}
                    description={t('cfg.about.accountSectionDesc', null, 'Manage your encrypted cloud profile, snapshots, and cross-device synchronization.')}
                />
                <div className={`p-5 rounded-2xl border space-y-4 ${isBright ? 'bg-black/[0.02] border-black/[0.07]' : 'bg-white/[0.02] border-white/[0.06]'
                    }`}>
                    <div className="flex items-center justify-between gap-3 flex-wrap">
                        <div className="flex items-center gap-3">
                            <div className={`w-12 h-12 rounded-2xl flex items-center justify-center font-bold text-lg border ${isBright ? 'bg-accent/15 text-accent border-black/[0.07]' : 'bg-accent/10 text-accent border-white/[0.06]'
                                }`}>
                                {user ? (user.email ? user.email.charAt(0).toUpperCase() : 'U') : <Lock size={20} />}
                            </div>
                            <div>
                                <h4 className={`font-bold text-base flex items-center gap-2 ${isBright ? 'text-zinc-900' : 'text-white'}`}>
                                    {user ? user.email : t('cfg.about.guestMode', null, 'Guest / Offline Mode')}
                                    <span className={`text-[10px] font-mono font-semibold px-2 py-0.5 rounded-full border ${user
                                            ? (isBright ? 'bg-emerald-500/10 text-emerald-700 border-black/[0.07]' : 'bg-emerald-500/15 text-emerald-300 border-white/[0.06]')
                                            : (isBright ? 'bg-black/[0.04] text-zinc-500 border-black/[0.07]' : 'bg-white/[0.04] text-zinc-400 border-white/[0.06]')
                                        }`}>
                                        {user ? t('cfg.about.aesEncrypted', null, 'AES-256 Encrypted') : t('cfg.about.localOnly', null, 'Local Only')}
                                    </span>
                                </h4>
                                <p className={`text-xs mt-0.5 ${isBright ? 'text-zinc-500' : 'text-zinc-400'}`}>
                                    {user ? t('cfg.about.syncStats', { time: lastSyncTime || t('cfg.common.justNow', null, 'Just now'), count: syncedItemsCount || 24 }, `Last synced: ${lastSyncTime || 'Just now'} • ${syncedItemsCount || 24} items synced`) : t('cfg.about.signInSyncPrompt', null, 'Sign in to sync your encrypted passwords, settings, and tabs across devices.')}
                                </p>
                            </div>
                        </div>

                        {user ? (
                            <div className="flex gap-2">
                                <button
                                    onClick={syncNow}
                                    disabled={isSyncing}
                                    className="px-4 py-2 bg-accent text-zinc-950 font-bold rounded-xl text-xs transition hover:brightness-105 cursor-pointer shadow-sm disabled:opacity-50 flex items-center gap-1.5"
                                >
                                    <RefreshCw size={13} className={isSyncing ? 'animate-spin' : ''} />
                                    {isSyncing ? t('cfg.about.syncing', null, 'Syncing...') : t('cfg.about.syncNow', null, 'Sync Now')}
                                </button>
                                <button
                                    onClick={() => {
                                        useSyncStore.getState().pushManualBackup(t('cfg.about.manualSnapshotNote', null, 'Manual Snapshot from Settings'));
                                    }}
                                    className={`px-3 py-2 border rounded-xl text-xs font-semibold transition cursor-pointer flex items-center gap-1.5 ${isBright ? 'bg-black/[0.04] hover:bg-black/[0.08] text-zinc-800 border-black/[0.07]' : 'bg-white/[0.05] hover:bg-white/[0.1] text-white border-white/[0.06]'
                                        }`}
                                    title={t('cfg.about.pushBackupTitle', null, 'Push Cloud Backup Version')}
                                >
                                    <UploadCloud size={13} className="text-accent" />
                                    {t('cfg.about.pushBackup', null, 'Push Backup')}
                                </button>
                                <button
                                    onClick={() => logout()}
                                    className="px-3 py-2 bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/20 rounded-xl text-xs font-semibold transition cursor-pointer"
                                >
                                    {t('cfg.about.signOut', null, 'Sign Out')}
                                </button>
                            </div>
                        ) : (
                            <button
                                onClick={() => openModal('auth')}
                                className="px-5 py-2.5 bg-accent text-zinc-950 font-bold rounded-xl text-xs transition hover:brightness-105 cursor-pointer shadow-sm"
                            >
                                {t('cfg.about.signInRegister', null, 'Sign In / Register')}
                            </button>
                        )}
                    </div>
                </div>
            </div>

            {/* Default Browser Management Card */}
            <div className="space-y-3">
                <SectionHeader
                    icon={Compass}
                    title={t('cfg.about.defaultBrowserSectionTitle', null, 'Default Browser & Startup')}
                    description={t('cfg.about.defaultBrowserSectionDesc', null, 'Configure system web link handling and session restoration.')}
                />
                <div className={`p-5 rounded-2xl border space-y-4 transition-all duration-300 ${isBright ? 'bg-black/[0.02] border-black/[0.07]' : 'bg-white/[0.02] border-white/[0.06]'
                    }`}>
                    <div className="flex items-center justify-between gap-3 flex-wrap">
                        <div className="flex items-center gap-3">
                            <div className={`w-12 h-12 rounded-2xl flex items-center justify-center font-bold text-lg border p-2 ${isDefaultBrowser
                                    ? (isBright ? 'bg-emerald-500/10 border-black/[0.07]' : 'bg-emerald-500/10 border-white/[0.06]')
                                    : (isBright ? 'bg-black/[0.04] border-black/[0.07]' : 'bg-white/[0.04] border-white/[0.06]')
                                }`}>
                                <img
                                    src={qbrowseLogo}
                                    alt="QBrowse"
                                    className="w-full h-full object-contain rounded-xl drop-shadow"
                                    onError={(e) => {
                                        e.currentTarget.style.display = 'none';
                                        if (e.currentTarget.nextSibling) e.currentTarget.nextSibling.style.display = 'block';
                                    }}
                                />
                                <Compass size={24} className="hidden text-accent" />
                            </div>
                            <div>
                                <h4 className={`font-bold text-base flex items-center gap-2 ${isBright ? 'text-zinc-900' : 'text-white'}`}>
                                    {t('cfg.about.defaultWebBrowser', null, 'Default Web Browser')}
                                    <span className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-full border ${isDefaultBrowser
                                            ? (isBright ? 'bg-emerald-500/10 text-emerald-700 border-black/[0.07]' : 'bg-emerald-500/15 text-emerald-300 border-white/[0.06]')
                                            : (isBright ? 'bg-amber-500/10 text-amber-700 border-black/[0.07]' : 'bg-amber-500/15 text-amber-300 border-white/[0.06]')
                                        }`}>
                                        {isDefaultBrowser ? t('cfg.about.badgeDefaultBrowser', null, 'Default Browser') : t('cfg.about.badgeNotDefault', null, 'Not Default')}
                                    </span>
                                </h4>
                                <p className={`text-xs mt-0.5 ${isBright ? 'text-zinc-500' : 'text-zinc-400'}`}>
                                    {isDefaultBrowser
                                        ? (osPlatform === 'darwin'
                                            ? t('cfg.about.defaultTrueDarwin', null, 'QBrowse is currently your primary browser on macOS for all web links, HTML documents, and protocol requests.')
                                            : osPlatform === 'linux'
                                                ? t('cfg.about.defaultTrueLinux', null, 'QBrowse is currently your Linux desktop default browser for all web links, HTML documents, and protocol requests.')
                                                : t('cfg.about.defaultTrueWin', null, 'QBrowse is currently your Windows default browser for all web links, HTML documents, and protocol requests.'))
                                        : (osPlatform === 'darwin'
                                            ? t('cfg.about.defaultFalseDarwin', null, 'Make QBrowse your default browser in macOS System Settings to open links from apps with Tor routing, sandboxed spaces, and encrypted sync.')
                                            : osPlatform === 'linux'
                                                ? t('cfg.about.defaultFalseLinux', null, 'Make QBrowse your default browser in Linux Desktop Default Applications to open links from apps with Tor routing, sandboxed spaces, and encrypted sync.')
                                                : t('cfg.about.defaultFalseWin', null, 'Make QBrowse your default browser in Windows Settings to open links from apps with Tor routing, sandboxed spaces, and encrypted sync.'))}
                                </p>
                            </div>
                        </div>

                        <div className="flex items-center gap-2">
                            {!isDefaultBrowser && (
                                <button
                                    onClick={handleSetDefaultBrowser}
                                    className="px-4 py-2 bg-accent text-zinc-950 font-bold rounded-xl text-xs transition hover:brightness-105 active:scale-95 cursor-pointer shadow-sm flex items-center gap-1.5"
                                >
                                    <CheckCircle2 size={14} />
                                    {t('cfg.about.setAsDefault', null, 'Set as Default')}
                                </button>
                            )}
                            <button
                                onClick={handleOpenDefaultAppsSettings}
                                className={`px-3 py-2 border rounded-xl text-xs font-semibold transition cursor-pointer flex items-center gap-1.5 ${isBright ? 'bg-black/[0.04] hover:bg-black/[0.08] text-zinc-800 border-black/[0.07]' : 'bg-white/[0.05] hover:bg-white/[0.1] text-white border-white/[0.06]'
                                    }`}
                                title={
                                    osPlatform === 'darwin'
                                        ? t('cfg.about.openDarwinSettingsTitle', null, 'Open macOS System Settings')
                                        : osPlatform === 'linux'
                                            ? t('cfg.about.openLinuxSettingsTitle', null, 'Open Linux Desktop Default Applications')
                                            : t('cfg.about.openWinSettingsTitle', null, 'Open Windows Default Apps Settings')
                                }
                            >
                                <ExternalLink size={13} />
                                {osPlatform === 'darwin'
                                    ? t('cfg.about.darwinSettingsBtn', null, 'macOS System Settings')
                                    : osPlatform === 'linux'
                                        ? t('cfg.about.linuxSettingsBtn', null, 'Default Applications')
                                        : t('cfg.about.winSettingsBtn', null, 'Windows Settings')}
                            </button>
                            <button
                                onClick={refreshDefaultBrowserStatus}
                                disabled={isCheckingDefault}
                                className={`p-2 border rounded-xl text-xs transition cursor-pointer ${isBright ? 'bg-black/[0.03] hover:bg-black/[0.07] text-zinc-600 hover:text-zinc-900 border-black/[0.07]' : 'bg-white/[0.04] hover:bg-white/[0.08] text-white/60 hover:text-white border-white/[0.06]'
                                    }`}
                                title={t('cfg.about.refreshStatusTitle', null, 'Refresh status')}
                            >
                                <RefreshCw size={14} className={isCheckingDefault ? 'animate-spin text-accent' : ''} />
                            </button>
                        </div>
                    </div>

                    <div className={`pt-3 border-t flex items-center justify-between ${isBright ? 'border-black/[0.07]' : 'border-white/[0.06]'}`}>
                        <div className="flex items-center gap-2">
                            <p className={`text-xs font-medium ${isBright ? 'text-zinc-800' : 'text-white/75'}`}>{t('cfg.about.checkStartupTitle', null, 'Check if QBrowse is default on startup')}</p>
                            <span className={`text-[10px] ${isBright ? 'text-zinc-500' : 'text-zinc-400'}`}>{t('cfg.about.checkStartupHint', null, '(Prompts banner if not default)')}</span>
                        </div>
                        <SettingToggle
                            isChecked={checkDefaultOnStartup}
                            onToggle={handleToggleStartupCheck}
                        />
                    </div>

                    <div className={`pt-3 border-t flex items-center justify-between ${isBright ? 'border-black/[0.07]' : 'border-white/[0.06]'}`}>
                        <div className="flex items-center gap-2">
                            <p className={`text-xs font-medium ${isBright ? 'text-zinc-800' : 'text-white/75'}`}>{t('cfg.about.rememberTabsTitle', null, 'Remember open websites on close')}</p>
                            <span className={`text-[10px] ${isBright ? 'text-zinc-500' : 'text-zinc-400'}`}>{t('cfg.about.rememberTabsHint', null, '(Reopen previous session tabs on startup)')}</span>
                        </div>
                        <SettingToggle
                            isChecked={settings.restoreTabsOnStartup !== false}
                            onToggle={() => toggleSetting('restoreTabsOnStartup')}
                        />
                    </div>
                </div>

                {/* Default PDF Viewer Card */}
                <div className={`p-5 rounded-2xl border space-y-4 transition-all duration-300 ${isBright ? 'bg-black/[0.02] border-black/[0.07]' : 'bg-white/[0.02] border-white/[0.06]'
                    }`}>
                    <div className="flex items-center justify-between gap-3 flex-wrap">
                        <div className="flex items-center gap-3">
                            <div className={`w-12 h-12 rounded-2xl flex items-center justify-center font-bold text-lg border ${isDefaultPdfViewer
                                    ? (isBright ? 'bg-emerald-500/10 border-black/[0.07] text-emerald-700' : 'bg-emerald-500/10 border-white/[0.06] text-emerald-300')
                                    : (isBright ? 'bg-black/[0.04] border-black/[0.07] text-accent' : 'bg-white/[0.04] border-white/[0.06] text-accent')
                                }`}>
                                <FileText size={22} />
                            </div>
                            <div>
                                <h4 className={`font-bold text-base flex items-center gap-2 ${isBright ? 'text-zinc-900' : 'text-white'}`}>
                                    {t('cfg.about.defaultPdfTitle', null, 'Default PDF Viewer')}
                                    <span className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-full border ${isDefaultPdfViewer
                                            ? (isBright ? 'bg-emerald-500/10 text-emerald-700 border-black/[0.07]' : 'bg-emerald-500/15 text-emerald-300 border-white/[0.06]')
                                            : (isBright ? 'bg-amber-500/10 text-amber-700 border-black/[0.07]' : 'bg-amber-500/15 text-amber-300 border-white/[0.06]')
                                        }`}>
                                        {isDefaultPdfViewer ? t('cfg.about.defaultPdfActive', null, 'Default PDF Viewer') : t('cfg.about.badgeNotDefault', null, 'Not Default')}
                                    </span>
                                </h4>
                                <p className={`text-xs mt-0.5 ${isBright ? 'text-zinc-500' : 'text-zinc-400'}`}>
                                    {isDefaultPdfViewer
                                        ? t('cfg.about.defaultPdfActiveDesc', null, 'QBrowse is currently your default PDF viewer for opening .pdf documents.')
                                        : t('cfg.about.defaultPdfDesc', null, 'Make QBrowse your default PDF viewer to open PDF documents with dark mode, outlines, search, and AI summaries.')}
                                </p>
                            </div>
                        </div>

                        <div className="flex items-center gap-2">
                            {!isDefaultPdfViewer && (
                                <button
                                    onClick={handleSetDefaultPdfViewer}
                                    className="px-4 py-2 bg-accent text-zinc-950 font-bold rounded-xl text-xs transition hover:brightness-105 active:scale-95 cursor-pointer shadow-sm flex items-center gap-1.5"
                                >
                                    <CheckCircle2 size={14} />
                                    {t('cfg.about.setDefaultPdf', null, 'Set as Default PDF Viewer')}
                                </button>
                            )}
                            <button
                                onClick={handleOpenDefaultAppsSettings}
                                className={`px-3 py-2 border rounded-xl text-xs font-semibold transition cursor-pointer flex items-center gap-1.5 ${isBright ? 'bg-black/[0.04] hover:bg-black/[0.08] text-zinc-800 border-black/[0.07]' : 'bg-white/[0.05] hover:bg-white/[0.1] text-white border-white/[0.06]'
                                    }`}
                                title={
                                    osPlatform === 'darwin'
                                        ? t('cfg.about.openDarwinSettingsTitle', null, 'Open macOS System Settings')
                                        : osPlatform === 'linux'
                                            ? t('cfg.about.openLinuxSettingsTitle', null, 'Open Linux Desktop Default Applications')
                                            : t('cfg.about.openWinSettingsTitle', null, 'Open Windows Default Apps Settings')
                                }
                            >
                                <ExternalLink size={13} />
                                {osPlatform === 'darwin'
                                    ? t('cfg.about.darwinSettingsBtn', null, 'macOS System Settings')
                                    : osPlatform === 'linux'
                                        ? t('cfg.about.linuxSettingsBtn', null, 'Default Applications')
                                        : t('cfg.about.winSettingsBtn', null, 'Windows Settings')}
                            </button>
                            <button
                                onClick={refreshDefaultPdfStatus}
                                disabled={isCheckingDefaultPdf}
                                className={`p-2 border rounded-xl text-xs transition cursor-pointer ${isBright ? 'bg-black/[0.03] hover:bg-black/[0.07] text-zinc-600 hover:text-zinc-900 border-black/[0.07]' : 'bg-white/[0.04] hover:bg-white/[0.08] text-white/60 hover:text-white border-white/[0.06]'
                                    }`}
                                title={t('cfg.about.refreshStatusTitle', null, 'Refresh status')}
                            >
                                <RefreshCw size={14} className={isCheckingDefaultPdf ? 'animate-spin text-accent' : ''} />
                            </button>
                        </div>
                    </div>
                </div>
            </div>

            {/* App Banner & GitHub Releases Auto-Updater */}
            <div className="space-y-3">
                <SectionHeader
                    icon={Info}
                    title={t('cfg.about.updatesSectionTitle', null, 'Application & Updates')}
                    description={t('cfg.about.updatesSectionDesc', null, 'Current build version, GitHub Releases sync, and automatic updates.')}
                />
                <div className={`p-4 px-5 rounded-2xl border flex flex-col gap-3 ${isBright ? 'bg-black/[0.02] border-black/[0.07]' : 'bg-white/[0.02] border-white/[0.06]'
                    }`}>
                    <div className="flex items-center justify-between gap-4 flex-wrap">
                        <div className="flex items-center gap-3.5">
                            <div className={`w-10 h-10 rounded-xl border flex items-center justify-center p-1.5 overflow-hidden ${isBright ? 'bg-black/[0.04] border-black/[0.07]' : 'bg-white/[0.04] border-white/[0.06]'
                                }`}>
                                <img
                                    src={qbrowseLogo}
                                    alt="QBrowse"
                                    className="w-full h-full object-contain rounded-lg drop-shadow"
                                    onError={(e) => {
                                        e.currentTarget.style.display = 'none';
                                        if (e.currentTarget.nextSibling) e.currentTarget.nextSibling.style.display = 'block';
                                    }}
                                />
                                <span className={`hidden font-bold text-sm ${isBright ? 'text-zinc-900' : 'text-white'}`}>QB</span>
                            </div>
                            <div>
                                <h4 className={`text-xs font-semibold flex items-center gap-2 flex-wrap ${isBright ? 'text-zinc-900' : 'text-white'}`}>
                                    QBrowse
                                    <span className={`text-[10px] font-mono font-medium px-2 py-0.5 rounded border ${isBright ? 'bg-black/[0.04] text-zinc-700 border-black/[0.07]' : 'bg-white/[0.05] text-zinc-300 border-white/[0.06]'
                                        }`}>
                                        v{String(currentAppVersion).replace(/^v/i, '')}
                                    </span>
                                    {updateData?.platform === 'linux' && updateData?.installShortLabel && (
                                        <span className={`text-[10px] font-mono font-medium px-2 py-0.5 rounded border ${isBright ? 'bg-sky-500/10 text-sky-700 border-black/[0.07]' : 'bg-sky-500/15 text-sky-300 border-white/[0.06]'
                                            }`}>
                                            {updateData.installShortLabel}{updateData.arch ? ` · ${updateData.arch}` : ''}
                                        </span>
                                    )}
                                    {updateData?.syncedWithGitHub && updateData?.latestVersion && (
                                        <span className={`text-[10px] font-mono font-medium px-2 py-0.5 rounded border flex items-center gap-1 ${updateData.status === 'available' || updateData.status === 'downloading' || updateData.status === 'downloaded'
                                                ? (isBright ? 'bg-amber-500/10 text-amber-700 border-black/[0.07]' : 'bg-amber-500/15 text-amber-300 border-white/[0.06]')
                                                : (isBright ? 'bg-emerald-500/10 text-emerald-700 border-black/[0.07]' : 'bg-emerald-500/10 text-emerald-300 border-white/[0.06]')
                                            }`}>
                                            <CheckCircle2 size={10} />
                                            {updateData.status === 'available' || updateData.status === 'downloading' || updateData.status === 'downloaded'
                                                ? t('cfg.about.githubReleaseBadge', { version: String(updateData.latestVersion).replace(/^v/i, '') }, `GitHub Release: v${String(updateData.latestVersion).replace(/^v/i, '')}`)
                                                : t('cfg.about.syncedGithubBadge', { version: String(updateData.latestVersion).replace(/^v/i, '') }, `Synced with GitHub (v${String(updateData.latestVersion).replace(/^v/i, '')})`)}
                                        </span>
                                    )}
                                </h4>
                                <p className={`text-[11px] mt-0.5 ${isBright ? 'text-zinc-500' : 'text-zinc-400'}`}>
                                    {updateData?.status === 'error' && updateData?.message
                                        ? t('cfg.about.updateNoticeMsg', { message: updateData.message }, `Update check notice: ${updateData.message}`)
                                        : updateData?.status === 'available' && updateData?.managedExternally
                                            ? t('cfg.about.updateExternalMsg', { version: String(updateData.latestVersion || updateData.version).replace(/^v/i, ''), format: updateData.installLabel || updateData.installShortLabel || 'package manager' }, `Version v${String(updateData.latestVersion || updateData.version).replace(/^v/i, '')} is available. Update using ${updateData.installLabel || updateData.installShortLabel || 'your package manager'}.`)
                                            : updateData?.status === 'available' && updateData?.platform === 'linux' && !updateData?.assetUrl
                                                ? t('cfg.about.updateNoLinuxAssetMsg', { version: String(updateData.latestVersion || updateData.version).replace(/^v/i, ''), arch: updateData.arch || 'linux' }, `Version v${String(updateData.latestVersion || updateData.version).replace(/^v/i, '')} is available on GitHub Releases. No prebuilt package matched ${updateData.arch || 'this architecture'} — open GitHub Releases to download manually.`)
                                                : updateData?.status === 'available'
                                                    ? t('cfg.about.updateAvailableMsg', { version: String(updateData.latestVersion || updateData.version).replace(/^v/i, '') }, `New version v${String(updateData.latestVersion || updateData.version).replace(/^v/i, '')} is available on GitHub Releases.`)
                                                    : updateData?.status === 'downloaded' && updateData?.platform === 'linux' && updateData?.canAutoInstall === false
                                                        ? t('cfg.about.updateDownloadedLinuxPkgMsg', { version: String(updateData.latestVersion || updateData.version).replace(/^v/i, ''), format: updateData.packageExt || 'package' }, `Package v${String(updateData.latestVersion || updateData.version).replace(/^v/i, '')} (${updateData.packageExt || 'Linux'}) downloaded. Open the package or run the terminal command below to install.`)
                                                        : updateData?.status === 'downloaded'
                                                            ? t('cfg.about.updateDownloadedMsg', { version: String(updateData.latestVersion || updateData.version).replace(/^v/i, '') }, `Update v${String(updateData.latestVersion || updateData.version).replace(/^v/i, '')} verified and ready to install.`)
                                                            : t('cfg.about.tagline', null, 'Privacy-first multi-space desktop browser')}
                                </p>
                            </div>
                        </div>

                        <div className="flex items-center gap-2 flex-wrap">
                            {updateData?.status === 'downloaded' ? (
                                <>
                                    <button
                                        onClick={async () => {
                                            if (window.electronAPI?.quitAndInstallUpdate) {
                                                const isLinuxManualPkg = updateData?.platform === 'linux' && updateData?.canAutoInstall === false;
                                                showToast(isLinuxManualPkg
                                                    ? t('cfg.about.toastOpeningPackage', null, 'Opening downloaded update package...')
                                                    : t('cfg.about.toastLaunchingInstaller', null, 'Launching update installer...'));
                                                const res = await window.electronAPI.quitAndInstallUpdate();
                                                if (res?.status === 'error') {
                                                    showToast(t('cfg.about.toastInstallFailed', { message: res.message || t('cfg.common.unknownError', null, 'Unknown error') }, 'Install failed: ' + (res.message || 'Unknown error')));
                                                } else if (res?.status === 'opened-folder') {
                                                    showToast(t('cfg.about.toastOpenedPackageFolder', null, 'Opened download folder. Run the install command to finish updating.'));
                                                }
                                            } else {
                                                showToast(t('cfg.about.toastRestartingUpdate', null, 'Restarting to install update...'));
                                            }
                                        }}
                                        className="px-3.5 py-1.5 bg-emerald-500 hover:bg-emerald-600 text-white font-medium rounded-lg text-xs transition cursor-pointer flex items-center gap-2 border border-emerald-400/30 shadow-[0_0_12px_rgba(16,185,129,0.3)] active:scale-95"
                                    >
                                        <CheckCircle2 size={13} />
                                        {updateData?.platform === 'linux' && updateData?.canAutoInstall === false
                                            ? t('cfg.about.openDownloadedPackage', null, 'Open Downloaded Package')
                                            : t('cfg.about.restartAndUpdate', { version: String(updateData.latestVersion || updateData.version || currentAppVersion).replace(/^v/i, '') }, `Restart & Update (v${String(updateData.latestVersion || updateData.version || currentAppVersion).replace(/^v/i, '')})`)}
                                    </button>
                                    {updateData?.platform === 'linux' && updateData?.canAutoInstall === false && updateData?.downloadedFilePath && window.electronAPI?.showItemInFolder && (
                                        <button
                                            onClick={() => window.electronAPI.showItemInFolder(updateData.downloadedFilePath)}
                                            className={`px-2.5 py-1.5 font-medium rounded-lg text-xs transition cursor-pointer flex items-center gap-1.5 border active:scale-95 ${isBright ? 'bg-black/[0.04] hover:bg-black/[0.08] text-zinc-800 border-black/[0.07]' : 'bg-white/[0.05] hover:bg-white/[0.1] text-white border-white/[0.06]'
                                                }`}
                                            title={t('cfg.about.showInFolder', null, 'Show downloaded package in folder')}
                                        >
                                            <Folder size={12} />
                                            {t('cfg.about.showInFolderBtn', null, 'Folder')}
                                        </button>
                                    )}
                                </>
                            ) : updateData?.status === 'downloading' ? (
                                <div className={`flex items-center gap-2.5 px-3 py-1.5 rounded-lg border ${isBright ? 'bg-black/[0.04] border-black/[0.07]' : 'bg-white/[0.06] border-white/[0.06]'
                                    }`}>
                                    <RefreshCw size={12} className="animate-spin text-accent" />
                                    <span className={`text-xs font-mono ${isBright ? 'text-zinc-800' : 'text-white/90'}`}>
                                        {t('cfg.about.downloadingVer', { version: String(updateData.latestVersion || updateData.version || currentAppVersion).replace(/^v/i, ''), percent: updateData.percent || 0 }, `Downloading v${String(updateData.latestVersion || updateData.version || currentAppVersion).replace(/^v/i, '')} (${updateData.percent || 0}%)`)}
                                    </span>
                                </div>
                            ) : updateData?.status === 'available' ? (
                                (updateData?.managedExternally || (updateData?.platform === 'linux' && !updateData?.assetUrl)) ? (
                                    <button
                                        onClick={() => {
                                            const targetUrl = updateData?.releaseUrl || 'https://github.com/Qu-Bi/QBrowse/releases';
                                            if (window.electronAPI?.openExternal) {
                                                window.electronAPI.openExternal(targetUrl);
                                            } else {
                                                window.open(targetUrl, '_blank', 'noopener,noreferrer');
                                            }
                                        }}
                                        className="px-3.5 py-1.5 bg-accent text-zinc-950 font-semibold rounded-lg text-xs transition cursor-pointer flex items-center gap-2 shadow-sm hover:brightness-105 active:scale-95"
                                    >
                                        <ExternalLink size={13} />
                                        {t('cfg.about.openReleasePage', null, 'Open Release Page')}
                                    </button>
                                ) : (
                                    <button
                                        onClick={async () => {
                                            if (window.electronAPI?.downloadUpdate) {
                                                showToast(t('cfg.about.toastDownloadingApp', { version: String(updateData.latestVersion || updateData.version).replace(/^v/i, '') }, `Downloading QBrowse v${String(updateData.latestVersion || updateData.version).replace(/^v/i, '')}...`));
                                                await window.electronAPI.downloadUpdate();
                                            }
                                        }}
                                        className="px-3.5 py-1.5 bg-accent text-zinc-950 font-semibold rounded-lg text-xs transition cursor-pointer flex items-center gap-2 shadow-sm hover:brightness-105 active:scale-95"
                                    >
                                        <Download size={13} />
                                        {updateData?.platform === 'linux' && updateData?.installType === 'appimage'
                                            ? t('cfg.about.downloadAppImage', { version: String(updateData.latestVersion || updateData.version).replace(/^v/i, '') }, `Download AppImage (v${String(updateData.latestVersion || updateData.version).replace(/^v/i, '')})`)
                                            : updateData?.platform === 'linux' && updateData?.packageExt
                                                ? t('cfg.about.downloadLinuxPkg', { format: updateData.packageExt, version: String(updateData.latestVersion || updateData.version).replace(/^v/i, '') }, `Download ${updateData.packageExt} Update (v${String(updateData.latestVersion || updateData.version).replace(/^v/i, '')})`)
                                                : t('cfg.about.downloadVer', { version: String(updateData.latestVersion || updateData.version).replace(/^v/i, '') }, `Download v${String(updateData.latestVersion || updateData.version).replace(/^v/i, '')}`)}
                                    </button>
                                )
                            ) : null}

                            {updateData?.status !== 'downloading' && (
                                <button
                                    onClick={async () => {
                                        setIsCheckingUpdates(true);
                                        if (window.electronAPI?.checkForUpdates) {
                                            try {
                                                const res = await window.electronAPI.checkForUpdates();
                                                if (res) {
                                                    setUpdateData(prev => ({ ...(prev || {}), ...res }));
                                                }
                                                setIsCheckingUpdates(false);
                                            } catch (e) {
                                                setIsCheckingUpdates(false);
                                                showToast(t('cfg.about.toastUpdateCheckFailed', { message: e?.message || e }, 'Update check failed: ' + (e?.message || e)));
                                            }
                                        } else {
                                            setTimeout(() => {
                                                setIsCheckingUpdates(false);
                                                showToast(t('cfg.about.toastUpToDate', { version: String(currentAppVersion).replace(/^v/i, '') }, `QBrowse is up to date! (v${String(currentAppVersion).replace(/^v/i, '')})`));
                                            }, 1200);
                                        }
                                    }}
                                    disabled={isCheckingUpdates}
                                    className={`px-3 py-1.5 font-medium rounded-lg text-xs transition cursor-pointer flex items-center gap-2 border active:scale-95 disabled:opacity-50 ${isBright ? 'bg-black/[0.04] hover:bg-black/[0.08] text-zinc-800 border-black/[0.07]' : 'bg-white/[0.05] hover:bg-white/[0.1] text-white border-white/[0.06]'
                                        }`}
                                >
                                    <RefreshCw size={12} className={isCheckingUpdates ? 'animate-spin' : ''} />
                                    {isCheckingUpdates ? t('cfg.about.checking', null, 'Checking...') : t('cfg.about.checkUpdates', null, 'Check Updates')}
                                </button>
                            )}

                            <button
                                onClick={() => {
                                    const targetUrl = updateData?.releaseUrl || 'https://github.com/Qu-Bi/QBrowse/releases';
                                    if (window.electronAPI?.openExternal) {
                                        window.electronAPI.openExternal(targetUrl);
                                    } else {
                                        window.open(targetUrl, '_blank', 'noopener,noreferrer');
                                    }
                                }}
                                className={`p-1.5 px-2.5 rounded-lg text-xs transition cursor-pointer flex items-center gap-1.5 border ${isBright ? 'bg-black/[0.03] hover:bg-black/[0.07] text-zinc-700 border-black/[0.07]' : 'bg-white/[0.04] hover:bg-white/[0.08] text-white/75 hover:text-white border-white/[0.06]'
                                    }`}
                                title={t('cfg.about.viewReleasesTitle', null, 'View QBrowse Releases on GitHub')}
                            >
                                <ExternalLink size={12} />
                                GitHub
                            </button>
                        </div>
                    </div>

                    {updateData?.status === 'downloading' && (
                        <div className={`w-full rounded-full h-1.5 overflow-hidden ${isBright ? 'bg-black/[0.07]' : 'bg-white/[0.06]'}`}>
                            <div
                                className="bg-accent h-full transition-all duration-200 rounded-full"
                                style={{ width: `${Math.max(2, Math.min(100, updateData.percent || 0))}%` }}
                            />
                        </div>
                    )}

                    {updateData?.platform === 'linux' && updateData?.installCommand && (
                        (updateData.status === 'downloaded' && updateData.canAutoInstall === false) ||
                        (updateData.status === 'available' && updateData.managedExternally)
                    ) && (
                            <div className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-[11px] ${isBright ? 'bg-black/[0.03] border-black/[0.08] text-zinc-800' : 'bg-black/30 border-white/[0.08] text-zinc-200'
                                }`}>
                                <div className="flex items-center gap-2 min-w-0">
                                    <Terminal size={13} className="shrink-0 opacity-70" />
                                    <code className="font-mono truncate select-all" title={updateData.installCommand}>
                                        {updateData.installCommand}
                                    </code>
                                </div>
                                <button
                                    onClick={async () => {
                                        try {
                                            if (window.electronAPI?.writeClipboardText) {
                                                await window.electronAPI.writeClipboardText(updateData.installCommand);
                                            } else if (navigator.clipboard?.writeText) {
                                                await navigator.clipboard.writeText(updateData.installCommand);
                                            }
                                            showToast(t('cfg.about.toastCommandCopied', null, 'Install command copied to clipboard'));
                                        } catch (_) { }
                                    }}
                                    className={`shrink-0 px-2 py-1 rounded-md text-[11px] font-medium flex items-center gap-1 border transition cursor-pointer active:scale-95 ${isBright ? 'bg-black/[0.05] hover:bg-black/[0.1] text-zinc-800 border-black/[0.08]' : 'bg-white/[0.06] hover:bg-white/[0.12] text-white border-white/[0.08]'
                                        }`}
                                    title={t('cfg.about.copyInstallCmdTitle', null, 'Copy terminal install command')}
                                >
                                    <Copy size={11} />
                                    {t('cfg.about.copyBtn', null, 'Copy')}
                                </button>
                            </div>
                        )}
                </div>
            </div>

            {/* Engine Specifications Table */}
            <div className="space-y-3">
                <SectionHeader
                    icon={Cpu}
                    title={t('cfg.about.specsSectionTitle', null, 'System Specifications')}
                    description={t('cfg.about.specsSectionDesc', null, 'Embedded Chromium engine, Electron runtime, and local storage subsystems.')}
                />
                <div className={`p-5 rounded-2xl border flex flex-col gap-3 ${isBright ? 'bg-black/[0.02] border-black/[0.07]' : 'bg-white/[0.02] border-white/[0.06]'
                    }`}>
                    <div className="grid grid-cols-2 gap-3 text-xs">
                        <div className={`p-3 rounded-xl border flex items-center justify-between ${isBright ? 'bg-black/[0.02] border-black/[0.07]' : 'bg-black/30 border-white/[0.06]'
                            }`}>
                            <span className={isBright ? 'text-zinc-500' : 'text-zinc-400'}>{t('cfg.about.specChromium', null, 'Chromium Engine')}</span>
                            <span className={`font-mono font-semibold ${isBright ? 'text-zinc-900' : 'text-white'}`}>
                                {updateData?.runtimeVersions?.chrome || '130.0.6723.117'}
                            </span>
                        </div>
                        <div className={`p-3 rounded-xl border flex items-center justify-between ${isBright ? 'bg-black/[0.02] border-black/[0.07]' : 'bg-black/30 border-white/[0.06]'
                            }`}>
                            <span className={isBright ? 'text-zinc-500' : 'text-zinc-400'}>{t('cfg.about.specElectron', null, 'Electron Platform')}</span>
                            <span className={`font-mono font-semibold ${isBright ? 'text-zinc-900' : 'text-white'}`}>
                                {updateData?.runtimeVersions?.electron || '43.1.1'}
                            </span>
                        </div>
                        <div className={`p-3 rounded-xl border flex items-center justify-between ${isBright ? 'bg-black/[0.02] border-black/[0.07]' : 'bg-black/30 border-white/[0.06]'
                            }`}>
                            <span className={isBright ? 'text-zinc-500' : 'text-zinc-400'}>{t('cfg.about.specNode', null, 'Node.js Runtime')}</span>
                            <span className={`font-mono font-semibold ${isBright ? 'text-zinc-900' : 'text-white'}`}>
                                {updateData?.runtimeVersions?.node || '20.18.0'}
                            </span>
                        </div>
                        <div className={`p-3 rounded-xl border flex items-center justify-between ${isBright ? 'bg-black/[0.02] border-black/[0.07]' : 'bg-black/30 border-white/[0.06]'
                            }`}>
                            <span className={isBright ? 'text-zinc-500' : 'text-zinc-400'}>{t('cfg.about.specArch', null, 'Architecture')}</span>
                            <span className={`font-mono font-semibold ${isBright ? 'text-emerald-600' : 'text-emerald-400'}`}>
                                {window.electronAPI?.platform === 'linux' || navigator.userAgent.includes('Linux') ? 'Linux x64 (x86_64)' : window.electronAPI?.platform === 'darwin' || navigator.userAgent.includes('Mac') ? 'macOS (ARM/x64)' : 'Windows x64 (x86_64)'}
                            </span>
                        </div>
                    </div>
                </div>

                {/* System Cards */}
                <div className="grid grid-cols-2 gap-4">
                    <div className={`p-4 border rounded-2xl flex items-center gap-3 ${isBright ? 'bg-black/[0.02] border-black/[0.07]' : 'bg-white/[0.02] border-white/[0.06]'
                        }`}>
                        <CheckCircle2 size={20} className="text-emerald-400 shrink-0" />
                        <div>
                            <p className={`font-semibold text-xs ${isBright ? 'text-zinc-900' : 'text-white'}`}>{t('cfg.about.sqliteSyncTitle', null, 'SQLite History Sync')}</p>
                            <p className={`text-[11px] mt-0.5 ${isBright ? 'text-zinc-500' : 'text-zinc-400'}`}>{t('cfg.about.sqliteSyncDesc', null, 'Encrypted local database active')}</p>
                        </div>
                    </div>
                    <div className={`p-4 border rounded-2xl flex items-center gap-3 ${isBright ? 'bg-black/[0.02] border-black/[0.07]' : 'bg-white/[0.02] border-white/[0.06]'
                        }`}>
                        <Layers size={20} className="text-accent shrink-0" />
                        <div>
                            <p className={`font-semibold text-xs ${isBright ? 'text-zinc-900' : 'text-white'}`}>{t('cfg.about.zenEngineTitle', null, 'Zen Workspace Engine')}</p>
                            <p className={`text-[11px] mt-0.5 ${isBright ? 'text-zinc-500' : 'text-zinc-400'}`}>{t('cfg.about.zenEngineDesc', null, 'Personal, Work & Incognito spaces')}</p>
                        </div>
                    </div>
                </div>
            </div>

            {/* Local Storage & Auto-Cleanup */}
            <div className="space-y-3">
                <SectionHeader
                    icon={HardDrive}
                    title={t('cfg.about.storageSectionTitle', null, 'Local Storage & Auto-Cleanup')}
                    description={t('cfg.about.storageSectionDesc', null, 'Monitor disk usage and safely clear leftover update installers, temp downloads, and old crash dumps.')}
                />
                <div className={`p-5 rounded-2xl border flex flex-col gap-4 ${isBright ? 'bg-black/[0.02] border-black/[0.07]' : 'bg-white/[0.02] border-white/[0.06]'}`}>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                        <div className={`p-3 rounded-xl border flex flex-col gap-1 ${isBright ? 'bg-black/[0.02] border-black/[0.07]' : 'bg-black/30 border-white/[0.06]'}`}>
                            <span className={isBright ? 'text-zinc-500' : 'text-zinc-400'}>{t('cfg.about.storageAiModelsLabel', null, 'AI Models')}</span>
                            <span className={`font-mono text-sm font-semibold ${isBright ? 'text-zinc-900' : 'text-white'}`}>
                                {storageStats ? formatBytesHuman(storageStats.modelsBytes) : '—'}
                            </span>
                        </div>
                        <div className={`p-3 rounded-xl border flex flex-col gap-1 ${isBright ? 'bg-black/[0.02] border-black/[0.07]' : 'bg-black/30 border-white/[0.06]'}`}>
                            <span className={isBright ? 'text-zinc-500' : 'text-zinc-400'}>{t('cfg.about.storageBrowserCacheLabel', null, 'Browser Cache')}</span>
                            <span className={`font-mono text-sm font-semibold ${isBright ? 'text-zinc-900' : 'text-white'}`}>
                                {storageStats ? formatBytesHuman(storageStats.browserCacheBytes) : '—'}
                            </span>
                        </div>
                        <div className={`p-3 rounded-xl border flex flex-col gap-1 ${
                            (storageStats?.reclaimableBytes || 0) > 0
                                ? 'bg-accent/10 border-accent/30'
                                : (isBright ? 'bg-black/[0.02] border-black/[0.07]' : 'bg-black/30 border-white/[0.06]')
                        }`}>
                            <span className={(storageStats?.reclaimableBytes || 0) > 0 ? 'text-accent font-medium' : (isBright ? 'text-zinc-500' : 'text-zinc-400')}>
                                {t('cfg.about.storageReclaimableLabel', null, 'Reclaimable Temp & Updates')}
                            </span>
                            <span className={`font-mono text-sm font-semibold ${
                                (storageStats?.reclaimableBytes || 0) > 0
                                    ? 'text-accent'
                                    : (isBright ? 'text-zinc-900' : 'text-white')
                            }`}>
                                {storageStats ? formatBytesHuman(storageStats.reclaimableBytes) : '—'}
                            </span>
                        </div>
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <p className={`text-[11px] leading-relaxed ${isBright ? 'text-zinc-500' : 'text-zinc-400'}`}>
                            {t('cfg.about.storageAutoCleanNote', null, 'QBrowse automatically removes old update installers, leftover models_temp duplicates, stale partial downloads, and old crash dumps on startup without touching saved AI models or profile data.')}
                        </p>
                        <div className="flex items-center gap-2 shrink-0">
                            <button
                                onClick={refreshStorageStats}
                                disabled={isLoadingStorage || isCleaningStorage}
                                className={`p-2 rounded-xl border transition cursor-pointer active:scale-95 disabled:opacity-50 ${
                                    isBright ? 'bg-black/[0.03] hover:bg-black/[0.07] text-zinc-700 border-black/[0.07]' : 'bg-white/[0.04] hover:bg-white/[0.08] text-zinc-300 border-white/[0.06]'
                                }`}
                                title={t('cfg.about.storageRefreshTooltip', null, 'Refresh storage usage')}
                            >
                                <RefreshCw size={13} className={isLoadingStorage ? 'animate-spin' : ''} />
                            </button>
                            <button
                                onClick={handleCleanStorage}
                                disabled={isCleaningStorage || !storageStats || storageStats.reclaimableBytes === 0}
                                className={`px-3.5 py-2 rounded-xl border text-xs font-semibold flex items-center gap-2 transition cursor-pointer active:scale-95 disabled:opacity-45 disabled:cursor-not-allowed ${
                                    (storageStats?.reclaimableBytes || 0) > 0
                                        ? 'bg-accent/15 hover:bg-accent/25 text-accent border-accent/30'
                                        : (isBright ? 'bg-black/[0.03] text-zinc-600 border-black/[0.07]' : 'bg-white/[0.04] text-zinc-400 border-white/[0.06]')
                                }`}
                            >
                                <Trash2 size={13} />
                                <span>
                                    {isCleaningStorage
                                        ? t('cfg.about.storageCleaningBtn', null, 'Cleaning...')
                                        : t('cfg.about.storageCleanBtn', null, 'Clean Temporary Files')}
                                </span>
                            </button>
                        </div>
                    </div>
                </div>
            </div>

            {/* Experience & Onboarding Controls */}
            <div className="space-y-3">
                <SectionHeader
                    icon={Sparkles}
                    title={t('cfg.about.expSectionTitle', null, 'Experience & Discovery')}
                    description={t('cfg.about.expSectionDesc', null, 'Startup audio cues, onboarding setup flow, and interactive feature tour.')}
                />
                <SettingCard
                    icon={Volume2}
                    title={t('cfg.about.startupChimeTitle', null, 'Play startup welcome chime')}
                    description={t('cfg.about.startupChimeDesc', null, 'Synthesized acoustic chord when launching the browser.')}
                >
                    <SettingToggle
                        isChecked={!!settings?.playStartupSound}
                        onToggle={() => toggleSetting('playStartupSound')}
                    />
                </SettingCard>

                <div className="grid grid-cols-2 gap-3">
                    <button
                        onClick={() => {
                            if (switchModal) {
                                switchModal('setup');
                            } else {
                                closeModal();
                                setTimeout(() => openModal('setup'), 300);
                            }
                        }}
                        className={`px-4 py-2.5 border rounded-xl text-xs font-semibold transition cursor-pointer flex items-center justify-center gap-2 active:scale-95 ${isBright ? 'bg-black/[0.03] hover:bg-black/[0.07] text-zinc-900 border-black/[0.07]' : 'bg-white/[0.03] hover:bg-white/[0.07] text-white border-white/[0.06]'
                            }`}
                    >
                        <RotateCcw size={13} className="text-accent" />
                        <span>{t('cfg.about.relaunchSetup', null, 'Relaunch Setup Journey')}</span>
                    </button>
                    <button
                        onClick={() => {
                            if (switchModal) {
                                switchModal('tour');
                            } else {
                                closeModal();
                                setTimeout(() => openModal('tour'), 300);
                            }
                        }}
                        className="px-4 py-2.5 bg-accent/15 hover:bg-accent/25 text-accent border border-accent/30 rounded-xl text-xs font-semibold transition cursor-pointer flex items-center justify-center gap-2 active:scale-95"
                    >
                        <Compass size={13} />
                        <span>{t('cfg.about.interactiveTour', null, 'Interactive Living Tour')}</span>
                    </button>
                </div>
            </div>

            {/* Help & Legal Documents */}
            <div className="space-y-3">
                <SectionHeader
                    icon={Scale}
                    title={t('cfg.about.helpLegalTitle', null, 'Help & Legal')}
                    description={t('cfg.about.helpLegalDesc', null, 'User guide (F1), keyboard shortcuts, Terms of Service, Privacy Policy, and MIT license.')}
                />
                <div className="grid grid-cols-2 gap-3">
                    <button
                        onClick={() => useUIStore.getState().openHelpModal('help')}
                        className={`px-4 py-2.5 border rounded-xl text-xs font-semibold transition cursor-pointer flex items-center justify-center gap-2 active:scale-95 ${isBright ? 'bg-black/[0.03] hover:bg-black/[0.07] text-zinc-900 border-black/[0.07]' : 'bg-white/[0.03] hover:bg-white/[0.07] text-white border-white/[0.06]'
                            }`}
                    >
                        <HelpCircle size={13} className="text-accent" />
                        <span>{t('cfg.about.helpCenterBtn', null, 'Help Center (F1)')}</span>
                    </button>
                    <button
                        onClick={() => useUIStore.getState().openHelpModal('terms')}
                        className={`px-4 py-2.5 border rounded-xl text-xs font-semibold transition cursor-pointer flex items-center justify-center gap-2 active:scale-95 ${isBright ? 'bg-black/[0.03] hover:bg-black/[0.07] text-zinc-900 border-black/[0.07]' : 'bg-white/[0.03] hover:bg-white/[0.07] text-white border-white/[0.06]'
                            }`}
                    >
                        <FileText size={13} className="text-accent" />
                        <span>{t('cfg.about.termsBtn', null, 'Terms of Service')}</span>
                    </button>
                    <button
                        onClick={() => useUIStore.getState().openHelpModal('privacy')}
                        className={`px-4 py-2.5 border rounded-xl text-xs font-semibold transition cursor-pointer flex items-center justify-center gap-2 active:scale-95 ${isBright ? 'bg-black/[0.03] hover:bg-black/[0.07] text-zinc-900 border-black/[0.07]' : 'bg-white/[0.03] hover:bg-white/[0.07] text-white border-white/[0.06]'
                            }`}
                    >
                        <ShieldCheck size={13} className="text-emerald-400" />
                        <span>{t('cfg.about.privacyBtn', null, 'Privacy Policy')}</span>
                    </button>
                    <button
                        onClick={() => useUIStore.getState().openHelpModal('licenses')}
                        className={`px-4 py-2.5 border rounded-xl text-xs font-semibold transition cursor-pointer flex items-center justify-center gap-2 active:scale-95 ${isBright ? 'bg-black/[0.03] hover:bg-black/[0.07] text-zinc-900 border-black/[0.07]' : 'bg-white/[0.03] hover:bg-white/[0.07] text-white border-white/[0.06]'
                            }`}
                    >
                        <Scale size={13} className="text-accent" />
                        <span>{t('cfg.about.licensesBtn', null, 'Open-Source Licenses')}</span>
                    </button>
                </div>
            </div>
        </div>
    );
}
