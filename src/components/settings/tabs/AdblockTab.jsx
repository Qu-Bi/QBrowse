import React from 'react';
import {
    Activity, Cookie, Copy, Download, Eye, Globe, Layers, Lock, RefreshCw, Search, Server, Shield, ShieldAlert, SlidersHorizontal, Trash2, X, Zap
} from 'lucide-react';
import {
    SectionHeader, SettingCard, SettingToggle, renderTemplateParts
} from '../settingsShared';
import SlidingPillSwitcher from '../../common/SlidingPillSwitcher';
import { isPotentialRemoteListUrl, normalizeRemoteListUrl, parseBlocklistInput } from '../../../utils/adblockUrlParser';

export default function AdblockTab(props) {
    const {
        adblockAllowlistInput,
        adblockBlocklistInput,
        blockedTrackersCount,
        blocklistSearchQuery,
        filterUpdateStatus,
        handleAddAllowlist,
        handleAddBlocklist,
        handleClearBlocklist,
        handleExportBlocklist,
        handleRemoveAllowlist,
        handleRemoveBlocklist,
        intlLocale,
        isAdblockActive,
        isBright,
        isUpdatingFilters,
        setAdblockAllowlistInput,
        setAdblockBlocklistInput,
        setAdblockImportInitialUrl,
        setBlocklistSearchQuery,
        setFilterUpdateStatus,
        setIsAdblockImportOpen,
        setIsUpdatingFilters,
        setSettingValue,
        settings,
        showToast,
        t,
        toggleAdblock,
        toggleSetting
    } = props;

    const activeFilterLists = settings?.adblockFilterLists || {
            easylist: true,
            easyprivacy: true,
            annoyances: true,
            malware: true,
            peterlowe: true
        };

        const filterDefinitions = [
            { id: 'easylist', name: t('cfg.adblock.filters.easylist.name', null, 'EasyList'), desc: t('cfg.adblock.filters.easylist.desc', null, 'Core advertisement blocking rules') },
            { id: 'easyprivacy', name: t('cfg.adblock.filters.easyprivacy.name', null, 'EasyPrivacy'), desc: t('cfg.adblock.filters.easyprivacy.desc', null, 'Tracking scripts, beacons, and telemetry') },
            { id: 'annoyances', name: t('cfg.adblock.filters.annoyances.name', null, 'Cookie & Annoyance Filters'), desc: t('cfg.adblock.filters.annoyances.desc', null, 'Cookie consent dialogs and newsletter popups') },
            { id: 'malware', name: t('cfg.adblock.filters.malware.name', null, 'Malware & Mining Protection'), desc: t('cfg.adblock.filters.malware.desc', null, 'Known malicious domains and in-browser miners') },
            { id: 'peterlowe', name: t('cfg.adblock.filters.peterlowe.name', null, "Peter Lowe's Ad Server List"), desc: t('cfg.adblock.filters.peterlowe.desc', null, 'Curated ad server and tracking domains') }
        ];

        const currentAdblockLevel = settings?.adblockLevel || (
            (settings?.cosmetic !== false && settings?.adblockAnnoyances !== false && settings?.adblockBrowserNags !== false && settings?.social !== false && settings?.adblockMalware !== false && settings?.adblockYoutubeAds !== false)
                ? (settings?.adblockTelemetry ? 'strict' : 'standard')
                : 'custom'
        );

        const handleSetAdblockMode = (mode) => {
            if (mode === 'standard') {
                setSettingValue('adblockLevel', 'standard');
                setSettingValue('cosmetic', true);
                setSettingValue('adblockAnnoyances', true);
                setSettingValue('adblockBrowserNags', true);
                setSettingValue('social', true);
                setSettingValue('adblockTelemetry', false);
                setSettingValue('adblockMalware', true);
                setSettingValue('adblockYoutubeAds', true);
                showToast(t('cfg.adblock.toastStandardApplied', null, 'Standard blocking applied'));
            } else if (mode === 'strict') {
                setSettingValue('adblockLevel', 'strict');
                setSettingValue('cosmetic', true);
                setSettingValue('adblockAnnoyances', true);
                setSettingValue('adblockBrowserNags', true);
                setSettingValue('social', true);
                setSettingValue('adblockTelemetry', true);
                setSettingValue('adblockMalware', true);
                setSettingValue('adblockYoutubeAds', true);
                showToast(t('cfg.adblock.toastStrictApplied', null, 'Strict mode applied'));
            } else {
                setSettingValue('adblockLevel', 'custom');
            }
        };

        return (
            <div className="animate-tab-fade space-y-6">
                <div>
                    <h3 className="text-2xl font-bold mb-1">{t('cfg.adblock.title', null, 'Shields & AdBlock')}</h3>
                    <p className={`text-xs ${isBright ? 'text-zinc-500' : 'text-zinc-400'}`}>
                        {t('cfg.adblock.subtitle', null, 'Manage ad blocking, privacy protection, and site exceptions.')}
                    </p>
                </div>

                {/* 1. MAIN TOGGLE & PROTECTION LEVEL */}
                <div className="space-y-3">
                    <SectionHeader
                        icon={Shield}
                        title={t('cfg.adblock.protectionSectionTitle', null, 'Shields Protection')}
                        description={t('cfg.adblock.protectionSectionDesc', null, 'Global ad & tracker blocker switch, filter updates, and baseline profile.')}
                    />

                    <div className={`p-5 rounded-2xl border transition-all duration-200 flex flex-col gap-4 ${isBright ? 'bg-black/[0.02] border-black/[0.07]' : 'bg-white/[0.02] border-white/[0.06]'
                        }`}>
                        <div className="flex items-center justify-between gap-4 flex-wrap">
                            <div className="flex items-center gap-3.5">
                                <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-colors border ${isAdblockActive
                                        ? (isBright ? 'bg-accent/15 text-accent border-accent/30' : 'bg-accent/15 text-accent border-accent/30')
                                        : (isBright ? 'bg-black/[0.04] text-zinc-400 border-black/[0.07]' : 'bg-white/[0.04] text-zinc-400 border-white/[0.06]')
                                    }`}>
                                    <Shield size={20} />
                                </div>
                                <div>
                                    <h4 className={`font-semibold text-sm ${isBright ? 'text-zinc-900' : 'text-white'}`}>
                                        {t('cfg.adblock.adTrackerTitle', null, 'Ad & Tracker Protection')}
                                    </h4>
                                    <p className={`text-xs mt-0.5 ${isBright ? 'text-zinc-500' : 'text-zinc-400'}`}>
                                        {t('cfg.adblock.adTrackerDesc', null, 'Blocks advertising banners, tracking pixels, and analytical telemetry.')}
                                    </p>
                                </div>
                            </div>

                            <div className="flex items-center gap-4">
                                {blockedTrackersCount > 0 && (
                                    <div className={`text-right pr-3 border-r ${isBright ? 'border-black/[0.07]' : 'border-white/[0.06]'}`}>
                                        <span className={`text-sm font-semibold font-mono ${isBright ? 'text-zinc-900' : 'text-white'}`}>
                                            {blockedTrackersCount.toLocaleString(intlLocale)}
                                        </span>
                                        <p className={`text-[10px] ${isBright ? 'text-zinc-500' : 'text-zinc-400'}`}>{t('cfg.adblock.blockedLabel', null, 'Blocked')}</p>
                                    </div>
                                )}
                                <SettingToggle isChecked={isAdblockActive} onToggle={toggleAdblock} />
                            </div>
                        </div>

                        {/* Update status row */}
                        <div className={`flex items-center justify-between pt-3 border-t text-xs ${isBright ? 'border-black/[0.07]' : 'border-white/[0.06]'
                            }`}>
                            <span className={`text-xs ${isBright ? 'text-zinc-500' : 'text-zinc-400'}`}>
                                {filterUpdateStatus || t('cfg.adblock.filtersReady', null, 'Filters updated and ready')}
                            </span>

                            <button
                                type="button"
                                onClick={async () => {
                                    setIsUpdatingFilters(true);
                                    try {
                                        if (window.electronAPI?.updateAdblockFilters) {
                                            await window.electronAPI.updateAdblockFilters();
                                        }
                                        setFilterUpdateStatus(t('cfg.adblock.updatedJustNow', null, 'Updated just now'));
                                        showToast(t('cfg.adblock.toastFiltersUpdated', null, 'Filter lists updated'));
                                    } catch (err) {
                                        setFilterUpdateStatus(t('cfg.adblock.updatedJustNow', null, 'Updated just now'));
                                        showToast(t('cfg.adblock.toastFiltersUpToDate', null, 'Filter lists up to date'));
                                    } finally {
                                        setIsUpdatingFilters(false);
                                    }
                                }}
                                disabled={isUpdatingFilters}
                                className={`px-3 py-1.5 rounded-xl text-xs font-medium border transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${isBright
                                        ? 'bg-black/[0.04] hover:bg-black/[0.08] text-zinc-800 border-black/[0.07]'
                                        : 'bg-white/[0.05] hover:bg-white/[0.1] text-white border-white/[0.06]'
                                    }`}
                            >
                                <RefreshCw size={12} className={isUpdatingFilters ? 'animate-spin text-accent' : ''} />
                                <span>{isUpdatingFilters ? t('cfg.adblock.updating', null, 'Updating...') : t('cfg.adblock.checkUpdates', null, 'Check for Updates')}</span>
                            </button>
                        </div>
                    </div>

                    {/* 2. BLOCKING PROFILE SWITCHER */}
                    <div className={`p-5 rounded-2xl border transition-all duration-200 space-y-3 ${isBright ? 'bg-black/[0.02] border-black/[0.07]' : 'bg-white/[0.02] border-white/[0.06]'
                        }`}>
                        <div>
                            <h4 className={`text-sm font-semibold tracking-tight ${isBright ? 'text-zinc-900' : 'text-white'}`}>
                                {t('cfg.adblock.protectionLevelTitle', null, 'Protection Level')}
                            </h4>
                            <p className={`text-xs mt-0.5 ${isBright ? 'text-zinc-500' : 'text-zinc-400'}`}>
                                {t('cfg.adblock.protectionLevelDesc', null, 'Select a balanced standard profile or strict privacy shielding.')}
                            </p>
                        </div>

                        <SlidingPillSwitcher
                            options={[
                                { id: 'standard', label: t('cfg.adblock.levelStandard', null, 'Standard') },
                                { id: 'strict', label: t('cfg.adblock.levelStrict', null, 'Strict') },
                                { id: 'custom', label: t('cfg.adblock.levelCustom', null, 'Custom') }
                            ]}
                            value={currentAdblockLevel}
                            onChange={handleSetAdblockMode}
                            isBright={isBright}
                        />
                    </div>
                </div>

                {/* 3. TOGGLE CARDS */}
                <SectionHeader
                    icon={SlidersHorizontal}
                    title={t('cfg.adblock.contentFiltersTitle', null, 'Content Filters')}
                    description={t('cfg.adblock.contentFiltersDesc', null, 'Toggle specific categories of blocked content.')}
                />

                <div className="space-y-2 pt-1">
                    <SettingCard
                        icon={Eye}
                        title={t('cfg.adblock.cosmeticTitle', null, 'Cosmetic Element Hiding')}
                        description={t('cfg.adblock.cosmeticDesc', null, 'Collapse blank containers and empty spaces left by blocked ads.')}
                    >
                        <SettingToggle
                            isChecked={settings.cosmetic !== false}
                            onToggle={() => {
                                setSettingValue('adblockLevel', 'custom');
                                toggleSetting('cosmetic');
                            }}
                        />
                    </SettingCard>

                    <SettingCard
                        icon={Cookie}
                        title={t('cfg.adblock.annoyancesTitle', null, 'Cookie Consent Popups')}
                        description={t('cfg.adblock.annoyancesDesc', null, 'Automatically dismiss GDPR notices and cookie consent walls.')}
                    >
                        <SettingToggle
                            isChecked={settings.adblockAnnoyances !== false}
                            onToggle={() => {
                                setSettingValue('adblockLevel', 'custom');
                                const cur = settings.adblockAnnoyances !== false;
                                setSettingValue('adblockAnnoyances', !cur);
                            }}
                        />
                    </SettingCard>

                    <SettingCard
                        icon={Globe}
                        title={t('cfg.adblock.browserNagsTitle', null, 'Browser & Sign-In Nags')}
                        description={t('cfg.adblock.browserNagsDesc', null, 'Hide "Try DuckDuckGo Browser", "Switch to Chrome", "Use Edge", and app-install popups.')}
                    >
                        <SettingToggle
                            isChecked={settings.adblockBrowserNags !== false}
                            onToggle={() => {
                                setSettingValue('adblockLevel', 'custom');
                                const cur = settings.adblockBrowserNags !== false;
                                setSettingValue('adblockBrowserNags', !cur);
                            }}
                        />
                    </SettingCard>

                    <SettingCard
                        icon={ShieldAlert}
                        title={t('cfg.adblock.socialTitle', null, 'Social Trackers')}
                        description={t('cfg.adblock.socialDesc', null, 'Block embedded social media tracking widgets and pixel beacons.')}
                    >
                        <SettingToggle
                            isChecked={settings.social !== false}
                            onToggle={() => {
                                setSettingValue('adblockLevel', 'custom');
                                toggleSetting('social');
                            }}
                        />
                    </SettingCard>

                    <SettingCard
                        icon={Activity}
                        title={t('cfg.adblock.telemetryTitle', null, 'Analytics & Telemetry')}
                        description={t('cfg.adblock.telemetryDesc', null, 'Block third-party user recording and telemetry scripts.')}
                    >
                        <SettingToggle
                            isChecked={!!settings.adblockTelemetry}
                            onToggle={() => {
                                setSettingValue('adblockLevel', 'custom');
                                setSettingValue('adblockTelemetry', !settings.adblockTelemetry);
                            }}
                        />
                    </SettingCard>

                    <SettingCard
                        icon={Lock}
                        title={t('cfg.adblock.malwareTitle', null, 'Malware & Phishing')}
                        description={t('cfg.adblock.malwareDesc', null, 'Block connections to known malware and cryptomining domains.')}
                    >
                        <SettingToggle
                            isChecked={settings.adblockMalware !== false}
                            onToggle={() => {
                                setSettingValue('adblockLevel', 'custom');
                                const cur = settings.adblockMalware !== false;
                                setSettingValue('adblockMalware', !cur);
                            }}
                        />
                    </SettingCard>

                    <SettingCard
                        icon={Zap}
                        title={t('cfg.adblock.youtubeAdsTitle', null, 'Video Ad Stripping')}
                        description={t('cfg.adblock.youtubeAdsDesc', null, 'Hide video sponsor banners and promoted content cards.')}
                    >
                        <SettingToggle
                            isChecked={settings.adblockYoutubeAds !== false}
                            onToggle={() => {
                                setSettingValue('adblockLevel', 'custom');
                                const cur = settings.adblockYoutubeAds !== false;
                                setSettingValue('adblockYoutubeAds', !cur);
                            }}
                        />
                    </SettingCard>

                    <SettingCard
                        icon={Server}
                        title={t('cfg.adblock.cnameUncloakingTitle', null, 'Enable DNS CNAME Uncloaking')}
                        description={t('cfg.adblock.cnameUncloakingDesc', null, 'Resolve first-party tracking subdomains via DNS CNAME records in the background to block disguised third-party trackers.')}
                    >
                        <SettingToggle
                            isChecked={settings.adblockCnameUncloaking === true}
                            onToggle={() => {
                                const cur = settings.adblockCnameUncloaking === true;
                                setSettingValue('adblockCnameUncloaking', !cur);
                            }}
                        />
                    </SettingCard>
                </div>

                {/* 4. FILTER LISTS */}
                <SectionHeader
                    icon={Layers}
                    title={t('cfg.adblock.subscriptionsTitle', null, 'Filter Subscriptions')}
                    description={t('cfg.adblock.subscriptionsDesc', null, 'Active community filter lists.')}
                />

                <div className="space-y-2 pt-1">
                    {filterDefinitions.map(filter => {
                        const isEnabled = activeFilterLists[filter.id] !== false;
                        return (
                            <div
                                key={filter.id}
                                className={`flex items-center justify-between p-3.5 px-4 rounded-xl border transition-all duration-200 ${isBright
                                        ? 'bg-black/[0.02] hover:bg-black/[0.04] border-black/[0.07]'
                                        : 'bg-white/[0.02] hover:bg-white/[0.04] border-white/[0.06]'
                                    }`}
                            >
                                <div className="min-w-0 pr-4">
                                    <span className={`text-xs font-semibold block ${isBright ? 'text-zinc-800' : 'text-zinc-200'}`}>
                                        {filter.name}
                                    </span>
                                    <p className={`text-[11px] mt-0.5 leading-snug ${isBright ? 'text-zinc-500' : 'text-zinc-400'}`}>
                                        {filter.desc}
                                    </p>
                                </div>
                                <SettingToggle
                                    isChecked={isEnabled}
                                    onToggle={() => {
                                        const updated = {
                                            ...activeFilterLists,
                                            [filter.id]: !isEnabled
                                        };
                                        setSettingValue('adblockFilterLists', updated);
                                        showToast(t('cfg.adblock.toastFilterToggle', { name: filter.name, state: !isEnabled ? t('cfg.common.enabled', null, 'enabled') : t('cfg.common.disabled', null, 'disabled') }, `${filter.name} ${!isEnabled ? 'enabled' : 'disabled'}`));
                                    }}
                                />
                            </div>
                        );
                    })}
                </div>

                {/* 5. EXCEPTIONS */}
                <SectionHeader
                    icon={Globe}
                    title={t('cfg.adblock.exceptionsTitle', null, 'Exceptions & Rules')}
                    description={t('cfg.adblock.exceptionsDesc', null, 'Allow ads on specific websites, or block additional domains.')}
                />

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
                    {/* Allowlist */}
                    <div className={`rounded-2xl border p-4 flex flex-col gap-3 ${isBright ? 'bg-black/[0.02] border-black/[0.07]' : 'bg-white/[0.02] border-white/[0.06]'
                        }`}>
                        <div className="flex items-center justify-between">
                            <span className={`text-xs font-semibold ${isBright ? 'text-zinc-800' : 'text-zinc-200'}`}>
                                {t('cfg.adblock.allowlistTitle', null, 'Allowlist')}
                            </span>
                            <span className={`text-[11px] font-mono ${isBright ? 'text-zinc-500' : 'text-zinc-400'}`}>
                                {(settings.adblockAllowlist || []).length}
                            </span>
                        </div>
                        <p className={`text-[11px] leading-snug ${isBright ? 'text-zinc-500' : 'text-zinc-400'}`}>
                            {t('cfg.adblock.allowlistDesc', null, 'Websites where protection is disabled.')}
                        </p>

                        <form onSubmit={handleAddAllowlist} className="flex gap-2">
                            <input
                                type="text"
                                placeholder="example.com"
                                value={adblockAllowlistInput}
                                onChange={(e) => setAdblockAllowlistInput(e.target.value)}
                                className={`flex-1 min-w-0 px-3 py-1.5 rounded-xl text-xs font-mono outline-none border transition ${isBright
                                        ? 'bg-white border-black/15 text-zinc-900 focus:border-accent'
                                        : 'bg-black/40 border-white/[0.08] text-white focus:border-accent'
                                    }`}
                            />
                            <button
                                type="submit"
                                className="px-3.5 py-1.5 rounded-xl bg-accent hover:bg-accent-hover text-zinc-950 font-semibold text-xs transition cursor-pointer active:scale-95 shadow-xs"
                            >
                                {t('cfg.common.add', null, 'Add')}
                            </button>
                        </form>

                        <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto hide-scroll pt-1">
                            {(settings.adblockAllowlist || []).length === 0 ? (
                                <span className={`text-[11px] italic py-1 ${isBright ? 'text-zinc-400' : 'text-white/30'}`}>
                                    {t('cfg.adblock.allowlistEmpty', null, 'No websites allowlisted.')}
                                </span>
                            ) : (
                                (settings.adblockAllowlist || []).map((domain) => (
                                    <span
                                        key={domain}
                                        className={`inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-lg text-xs font-mono border ${isBright
                                                ? 'bg-white border-black/10 text-zinc-800 shadow-xs'
                                                : 'bg-white/[0.04] border-white/10 text-zinc-200'
                                            }`}
                                    >
                                        <span>{domain}</span>
                                        <button
                                            type="button"
                                            onClick={() => handleRemoveAllowlist(domain)}
                                            className="p-0.5 rounded hover:bg-rose-500/20 hover:text-rose-400 text-zinc-400 transition cursor-pointer"
                                            title={t('cfg.common.remove', null, 'Remove')}
                                        >
                                            <X size={11} />
                                        </button>
                                    </span>
                                ))
                            )}
                        </div>
                    </div>

                    {/* Custom Blocked Domains */}
                    <div className={`rounded-2xl border p-4 flex flex-col gap-3 ${isBright ? 'bg-black/[0.02] border-black/[0.07]' : 'bg-white/[0.02] border-white/[0.06]'
                        }`}>
                        <div className="flex items-center justify-between flex-wrap gap-2">
                            <div className="flex items-center gap-2">
                                <span className={`text-xs font-semibold ${isBright ? 'text-zinc-800' : 'text-zinc-200'}`}>
                                    {t('cfg.adblock.customBlocklistTitle', null, 'Custom Blocklist')}
                                </span>
                                <span className={`text-[11px] font-mono ${isBright ? 'text-zinc-500' : 'text-zinc-400'}`}>
                                    {(settings.adblockCustomBlockedDomains || []).length.toLocaleString(intlLocale)}
                                </span>
                            </div>

                            {/* Action tools */}
                            <div className="flex items-center gap-1.5">
                                <button
                                    type="button"
                                    onClick={(e) => {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        setAdblockImportInitialUrl('');
                                        setIsAdblockImportOpen(true);
                                    }}
                                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition flex items-center gap-1.5 cursor-pointer active:scale-95 shadow-xs ${isBright
                                            ? 'bg-black/5 hover:bg-black/10 text-zinc-800 border-black/10'
                                            : 'bg-white/10 hover:bg-white/15 text-white border-white/10'
                                        }`}
                                    title={t('cfg.adblock.importFromUrlTitle', null, 'Import domain lists from GitHub, hosts files, or ABP rules')}
                                >
                                    <Download size={12} className="text-accent" />
                                    <span>{t('cfg.adblock.importFromUrlBtn', null, 'Import from GitHub / URL')}</span>
                                </button>
                                {(settings.adblockCustomBlockedDomains || []).length > 0 && (
                                    <>
                                        <button
                                            type="button"
                                            onClick={handleExportBlocklist}
                                            className={`p-1.5 rounded-lg border transition cursor-pointer ${isBright
                                                    ? 'bg-white hover:bg-black/5 text-zinc-600 border-black/10'
                                                    : 'bg-white/5 hover:bg-white/10 text-zinc-300 border-white/10'
                                                }`}
                                            title={t('cfg.adblock.copyBlocklistTitle', null, 'Copy all custom blocked domains to clipboard')}
                                        >
                                            <Copy size={12} />
                                        </button>
                                        <button
                                            type="button"
                                            onClick={handleClearBlocklist}
                                            className="p-1.5 rounded-lg border border-rose-500/20 text-rose-400 hover:bg-rose-500/10 transition cursor-pointer"
                                            title={t('cfg.adblock.clearBlocklistTitle', null, 'Clear all custom blocked domains')}
                                        >
                                            <Trash2 size={12} />
                                        </button>
                                    </>
                                )}
                            </div>
                        </div>

                        <p className={`text-[11px] leading-snug ${isBright ? 'text-zinc-500' : 'text-zinc-400'}`}>
                            {renderTemplateParts(
                                t('cfg.adblock.customBlocklistDesc', null, 'Specific domains to always block. Paste full URLs, hosts syntax ({syntax}), ABP filter rules, or import community lists from GitHub.'),
                                { syntax: <code className="font-mono text-[10px]">0.0.0.0 domain</code> }
                            )}
                        </p>

                        {/* Auto-detected Remote List URL Smart Banner */}
                        {isPotentialRemoteListUrl(adblockBlocklistInput) && (
                            <div className="p-2.5 px-3 rounded-xl bg-accent/10 border border-accent/30 flex items-center justify-between gap-2 text-xs animate-fade-in">
                                <div className="flex items-center gap-2 min-w-0">
                                    <Globe size={14} className="text-accent shrink-0" />
                                    <span className="truncate text-xs font-semibold">
                                        {t('cfg.adblock.remoteLinkDetected', null, 'Detected GitHub / remote blocklist link')}
                                    </span>
                                </div>
                                <button
                                    type="button"
                                    onClick={(e) => {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        setAdblockImportInitialUrl(normalizeRemoteListUrl(adblockBlocklistInput));
                                        setIsAdblockImportOpen(true);
                                        setAdblockBlocklistInput('');
                                    }}
                                    className="px-3 py-1 rounded-lg bg-accent text-zinc-950 font-bold text-xs shrink-0 hover:bg-accent-hover transition cursor-pointer shadow-xs active:scale-95"
                                >
                                    {t('cfg.adblock.fetchImportBtn', null, 'Fetch & Import List')}
                                </button>
                            </div>
                        )}

                        {/* Input form */}
                        <form onSubmit={handleAddBlocklist} className="flex flex-col gap-1.5">
                            <div className="flex gap-2">
                                <input
                                    type="text"
                                    placeholder={t('cfg.adblock.blocklistPlaceholder', null, 'ads.example.com, https://..., or GitHub link')}
                                    value={adblockBlocklistInput}
                                    onChange={(e) => setAdblockBlocklistInput(e.target.value)}
                                    className={`flex-1 min-w-0 px-3 py-1.5 rounded-xl text-xs font-mono outline-none border transition ${isBright
                                            ? 'bg-white border-black/15 text-zinc-900 focus:border-accent'
                                            : 'bg-black/40 border-white/[0.08] text-white focus:border-accent'
                                        }`}
                                />
                                <button
                                    type="submit"
                                    className="px-3.5 py-1.5 rounded-xl bg-accent hover:bg-accent-hover text-zinc-950 font-semibold text-xs transition cursor-pointer active:scale-95 shadow-xs"
                                >
                                    {t('cfg.common.add', null, 'Add')}
                                </button>
                            </div>

                            {/* Live Auto-Parser Helper Feedback */}
                            {(() => {
                                const raw = adblockBlocklistInput.trim();
                                if (!raw || isPotentialRemoteListUrl(raw)) return null;
                                const parsed = parseBlocklistInput(raw);
                                if (parsed.domains.length === 1 && parsed.domains[0] !== raw.toLowerCase()) {
                                    return (
                                        <div className="text-[10px] font-mono opacity-70 px-1 flex items-center gap-1">
                                            <span>{t('cfg.adblock.autoParsedDomain', null, 'Auto-parsed domain:')}</span>
                                            <span className="text-accent font-semibold">{parsed.domains[0]}</span>
                                        </div>
                                    );
                                }
                                if (parsed.domains.length > 1) {
                                    return (
                                        <div className="text-[10px] font-mono opacity-70 px-1 flex items-center gap-1">
                                            <span>{t('cfg.adblock.bulkDetected', null, 'Bulk input detected:')}</span>
                                            <span className="text-accent font-semibold">{t('cfg.adblock.bulkDomainsCount', { count: parsed.domains.length }, `${parsed.domains.length} domains`)}</span>
                                        </div>
                                    );
                                }
                                return null;
                            })()}
                        </form>

                        {/* In-Card Search Filter (visible when list has multiple items) */}
                        {(settings.adblockCustomBlockedDomains || []).length >= 8 && (
                            <div className="relative">
                                <Search size={12} className="absolute left-2.5 top-2.5 opacity-40" />
                                <input
                                    type="text"
                                    placeholder={t('cfg.adblock.filterDomainsPlaceholder', null, 'Filter custom domains...')}
                                    value={blocklistSearchQuery}
                                    onChange={(e) => setBlocklistSearchQuery(e.target.value)}
                                    className={`w-full pl-7 pr-3 py-1.5 rounded-lg text-[11px] font-mono outline-none border transition ${isBright
                                            ? 'bg-white border-black/10 text-zinc-800 focus:border-accent'
                                            : 'bg-black/30 border-white/10 text-zinc-200 focus:border-accent'
                                        }`}
                                />
                            </div>
                        )}

                        {/* Domains List */}
                        {(() => {
                            const allDomains = settings.adblockCustomBlockedDomains || [];
                            const filtered = allDomains.filter(d => {
                                if (!blocklistSearchQuery.trim()) return true;
                                return d.toLowerCase().includes(blocklistSearchQuery.toLowerCase().trim());
                            });

                            if (allDomains.length === 0) {
                                return (
                                    <span className={`text-[11px] italic py-1 ${isBright ? 'text-zinc-400' : 'text-white/30'}`}>
                                        {t('cfg.adblock.customBlocklistEmpty', null, 'No custom domains added yet. Click "Import from GitHub / URL" or enter a domain above.')}
                                    </span>
                                );
                            }

                            if (filtered.length === 0) {
                                return (
                                    <span className={`text-[11px] italic py-1 ${isBright ? 'text-zinc-400' : 'text-white/30'}`}>
                                        {t('cfg.adblock.noMatchingDomains', { query: blocklistSearchQuery }, `No domains matching "${blocklistSearchQuery}"`)}
                                    </span>
                                );
                            }

                            const visibleSlice = filtered.slice(0, 120);

                            return (
                                <div className="space-y-1.5">
                                    <div className="flex flex-wrap gap-1.5 max-h-44 overflow-y-auto hide-scroll pt-1">
                                        {visibleSlice.map((domain) => (
                                            <span
                                                key={domain}
                                                className={`inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-lg text-xs font-mono border ${isBright
                                                        ? 'bg-white border-black/10 text-zinc-800 shadow-xs'
                                                        : 'bg-white/[0.04] border-white/10 text-zinc-200'
                                                    }`}
                                            >
                                                <span>{domain}</span>
                                                <button
                                                    type="button"
                                                    onClick={() => handleRemoveBlocklist(domain)}
                                                    className="p-0.5 rounded hover:bg-rose-500/20 hover:text-rose-400 text-zinc-400 transition cursor-pointer"
                                                    title={t('cfg.common.remove', null, 'Remove')}
                                                >
                                                    <X size={11} />
                                                </button>
                                            </span>
                                        ))}
                                    </div>
                                    {filtered.length > 120 && (
                                        <p className={`text-[10px] font-mono italic ${isBright ? 'text-zinc-400' : 'text-zinc-500'}`}>
                                            {t('cfg.adblock.showingSlice', { count: filtered.length.toLocaleString(intlLocale) }, `Showing 120 of ${filtered.length.toLocaleString(intlLocale)} matching domains. Use search above to narrow down.`)}
                                        </p>
                                    )}
                                </div>
                            );
                        })()}
                    </div>
                </div>
            </div>
        );
}
