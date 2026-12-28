import React from 'react';
import {
    Activity, Check, Cpu, Download, Eye, Ghost, Globe, Image as ImageIcon, Key, KeyRound, Lock, RefreshCw, Search, Server, Shield, ShieldCheck, UploadCloud, Usb, WifiOff, X
} from 'lucide-react';
import {
    SectionHeader, SettingCard, SettingToggle
} from '../settingsShared';
import { DOH_PROVIDERS, formatCustomDohUrl, isValidDohUrl } from '../../../utils/dnsProviders';
import SlidingPillSwitcher from '../../common/SlidingPillSwitcher';
import { countActiveBackgroundServices } from '../../../utils/networkPrivacy';
import useHistoryStore from '../../../store/useHistoryStore';

export default function PrivacyTab(props) {
    const {
        activeVaultExt,
        activeVaultName,
        allowVaultInGhostTor,
        applyVaultName,
        autoSyncEnabled,
        customDnsUrl,
        dnsTestStatus,
        getLocalizedDnsMode,
        getLocalizedDnsProvider,
        handleTestDns,
        installedExtensions,
        isBright,
        isTestingDns,
        isTorEnabled,
        lastSyncTime,
        neverSaveDomains,
        openModal,
        privacySubTab,
        removeNeverSaveDomain,
        setAllowVaultInGhostTor,
        setCustomDnsUrl,
        setDnsConfiguration,
        setPrivacySubTab,
        setSettingValue,
        settings,
        showToast,
        t,
        toggleAutoSync,
        toggleSetting,
        toggleTorEnabled,
        user
    } = props;

    return (
        <div className="animate-tab-fade space-y-6">
            <div>
                <h3 className="text-2xl font-bold mb-1">{t('cfg.privacy.title', null, 'Privacy & Security')}</h3>
                <p className={`text-xs ${isBright ? 'text-zinc-500' : 'text-zinc-400'}`}>{t('cfg.privacy.subtitle', null, 'Manage encrypted DNS routing, network protection, process sandboxing, and private spaces.')}</p>
            </div>

            <SlidingPillSwitcher
                options={[
                    { id: 'protection', label: t('cfg.privacy.subTabs.protection', null, 'Protection'), icon: Shield },
                    { id: 'dns', label: t('cfg.privacy.subTabs.dns', null, 'Encrypted DNS'), icon: Server },
                    { id: 'network', label: t('cfg.privacy.subTabs.network', null, 'Network'), icon: WifiOff },
                    { id: 'vault', label: t('cfg.privacy.subTabs.vault', null, 'Vault & Passkeys'), icon: KeyRound },
                    { id: 'data', label: t('cfg.privacy.subTabs.data', null, 'Spaces & Data'), icon: Ghost }
                ]}
                value={privacySubTab}
                onChange={setPrivacySubTab}
                isBright={isBright}
                size="sm"
            />

            {/* 1. ENCRYPTED DNS & CUSTOM RESOLVER COMMAND CARD */}
            {privacySubTab === 'dns' && (
                <div className="space-y-3 animate-tab-fade">
                    <SectionHeader
                        icon={Lock}
                        title={t('cfg.privacy.dnsSectionTitle', null, 'Encrypted DNS')}
                        description={t('cfg.privacy.dnsSectionDesc', null, 'Route domain lookups through an encrypted HTTPS resolver to prevent ISP profiling.')}
                    />
                    <div className={`p-5 rounded-2xl border transition-all duration-200 flex flex-col gap-4 ${isBright
                            ? 'bg-black/[0.02] border-black/[0.07]'
                            : 'bg-white/[0.02] border-white/[0.06]'
                        }`}>
                        {/* Header Row */}
                        <div className="flex items-center justify-between gap-3 flex-wrap">
                            <div className="flex items-center gap-3">
                                <div className={`w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 border ${isBright
                                        ? 'bg-black/[0.04] text-accent border-black/[0.07]'
                                        : 'bg-white/[0.03] text-accent/80 border-white/[0.06]'
                                    }`}>
                                    <Server size={15} />
                                </div>
                                <div>
                                    <h4 className={`text-sm font-semibold tracking-tight ${isBright ? 'text-zinc-900' : 'text-white'}`}>
                                        {t('cfg.privacy.dnsCardTitle', null, 'Encrypted DNS (DNS over HTTPS)')}
                                    </h4>
                                    <p className={`text-xs mt-0.5 leading-snug ${isBright ? 'text-zinc-500' : 'text-zinc-400'}`}>
                                        {t('cfg.privacy.dnsCardDesc', null, 'Select a trusted resolver or configure your own RFC 8484 DoH endpoint.')}
                                    </p>
                                </div>
                            </div>

                            {/* Inline Test Connection Pill */}
                            <button
                                type="button"
                                onClick={() => handleTestDns()}
                                disabled={isTestingDns || settings.dohMode === 'off'}
                                className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${dnsTestStatus?.ok
                                        ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                                        : dnsTestStatus && !dnsTestStatus.ok
                                            ? 'bg-rose-500/10 border-rose-500/30 text-rose-400'
                                            : isBright
                                                ? 'bg-black/5 hover:bg-black/10 border-black/10 text-zinc-700'
                                                : 'bg-white/5 hover:bg-white/10 border-white/10 text-white/80 hover:text-white'
                                    }`}
                            >
                                <Activity size={12} className={isTestingDns ? 'animate-spin text-accent' : ''} />
                                <span>
                                    {isTestingDns
                                        ? t('cfg.privacy.dnsTesting', null, 'Testing...')
                                        : dnsTestStatus?.ok && dnsTestStatus.latency !== undefined
                                            ? t('cfg.privacy.dnsOnlineStatus', { latency: dnsTestStatus.latency }, `${dnsTestStatus.latency}ms • Online`)
                                            : dnsTestStatus && !dnsTestStatus.ok
                                                ? t('cfg.privacy.dnsOfflineRetry', null, 'Offline • Retry')
                                                : t('cfg.privacy.dnsTestConnection', null, 'Test Connection')}
                                </span>
                            </button>
                        </div>

                        {/* Enforcement Mode Sliding Pill Switcher */}
                        <div className="space-y-1.5">
                            <label className={`text-[10px] font-mono font-bold uppercase tracking-wider block ${isBright ? 'text-zinc-500' : 'text-zinc-400'
                                }`}>
                                {t('cfg.privacy.dnsEnforcementMode', null, 'Enforcement Mode')}
                            </label>
                            <SlidingPillSwitcher
                                options={[
                                    { id: 'automatic', label: getLocalizedDnsMode('automatic') },
                                    { id: 'secure', label: getLocalizedDnsMode('secure') },
                                    { id: 'off', label: getLocalizedDnsMode('off') }
                                ]}
                                value={settings.dohMode || 'automatic'}
                                onChange={async (mode) => {
                                    await setDnsConfiguration({ mode });
                                    showToast(t('cfg.privacy.toastDnsMode', { mode: getLocalizedDnsMode(mode) }, `DNS Mode: ${getLocalizedDnsMode(mode)}`));
                                }}
                                isBright={isBright}
                                size="sm"
                            />
                        </div>

                        {/* Resolver Provider Selector (with Custom DNS on Top!) */}
                        {settings.dohMode !== 'off' && (
                            <div className="space-y-2.5 pt-1">
                                <div className="flex items-center justify-between">
                                    <label className={`text-[10px] font-mono font-bold uppercase tracking-wider ${isBright ? 'text-zinc-500' : 'text-zinc-400'
                                        }`}>
                                        {t('cfg.privacy.dnsResolverProvider', null, 'Resolver Provider')}
                                    </label>
                                    <span className={`text-[10px] font-mono ${isBright ? 'text-zinc-400' : 'text-white/30'}`}>
                                        {t('cfg.privacy.dnsStandard', null, 'RFC 8484 Standard')}
                                    </span>
                                </div>

                                {/* Top Sliding Pill Switcher for Resolvers - Custom DNS is FIRST! */}
                                <SlidingPillSwitcher
                                    options={[
                                        { id: 'custom', label: getLocalizedDnsProvider('custom') },
                                        { id: 'cloudflare', label: getLocalizedDnsProvider('cloudflare') },
                                        { id: 'quad9', label: getLocalizedDnsProvider('quad9') },
                                        { id: 'adguard', label: getLocalizedDnsProvider('adguard') },
                                        { id: 'google', label: getLocalizedDnsProvider('google') }
                                    ]}
                                    value={settings.doh || 'cloudflare'}
                                    onChange={async (providerId) => {
                                        await setDnsConfiguration({ provider: providerId });
                                        showToast(t('cfg.privacy.toastDnsProvider', { provider: getLocalizedDnsProvider(providerId) }, `DNS Provider: ${getLocalizedDnsProvider(providerId)}`));
                                    }}
                                    isBright={isBright}
                                />

                                {/* When Custom DNS is selected, expand Custom DoH Endpoint Input below the pill switcher */}
                                {(settings.doh === 'custom' || settings.doh === 'nextdns') && (
                                    <div className={`p-3.5 rounded-xl border flex flex-col gap-2.5 ${isBright ? 'bg-black/[0.02] border-black/10' : 'bg-black/30 border-white/[0.08]'
                                        }`}>
                                        <div className="flex items-center justify-between">
                                            <label className="text-[10px] font-mono font-bold uppercase tracking-wider text-accent flex items-center gap-1.5">
                                                <Server size={12} />
                                                <span>{t('cfg.privacy.dnsCustomEndpointLabel', null, 'Custom DoH Endpoint URL or IPv4')}</span>
                                            </label>
                                            <span className={`text-[10px] font-mono ${isBright ? 'text-zinc-400' : 'text-white/30'}`}>DoH / IPv4</span>
                                        </div>

                                        {/* Quick-fill preset chips */}
                                        <div className="flex items-center gap-1.5 flex-wrap">
                                            <span className={`text-[10px] font-mono ${isBright ? 'text-zinc-500' : 'text-zinc-400'}`}>{t('cfg.privacy.dnsPresetsLabel', null, 'Presets:')}</span>
                                            {[
                                                { name: 'NextDNS', url: 'https://dns.nextdns.io' },
                                                { name: 'Mullvad', url: 'https://dns.mullvad.net/dns-query' },
                                                { name: 'Control D', url: 'https://freedns.controld.com/p2' },
                                                { name: 'Cloudflare', url: 'https://cloudflare-dns.com/dns-query' },
                                                { name: 'Quad9', url: 'https://dns.quad9.net/dns-query' }
                                            ].map(preset => (
                                                <button
                                                    key={preset.name}
                                                    type="button"
                                                    onClick={() => setCustomDnsUrl(preset.url)}
                                                    className={`text-[10px] font-mono px-2 py-0.5 rounded-lg border transition cursor-pointer ${customDnsUrl === preset.url
                                                            ? 'bg-accent/20 border-accent/40 text-accent font-bold'
                                                            : isBright
                                                                ? 'bg-white/80 hover:bg-white border-black/10 text-zinc-700'
                                                                : 'bg-white/5 hover:bg-white/10 border-white/10 text-white/70 hover:text-white'
                                                        }`}
                                                >
                                                    {preset.name}
                                                </button>
                                            ))}
                                        </div>

                                        <div className="flex gap-2">
                                            <div className={`flex-1 flex items-center gap-2 px-3 py-1.5 rounded-xl border transition ${isBright
                                                    ? 'bg-white border-black/15 text-zinc-900 focus-within:border-accent'
                                                    : 'bg-black/40 border-white/[0.08] text-white focus-within:border-accent'
                                                }`}>
                                                <Globe size={13} className={isBright ? 'text-zinc-400' : 'text-white/40'} />
                                                <input
                                                    type="text"
                                                    placeholder={t('cfg.privacy.dnsUrlPlaceholder', null, 'https://dns.example.com/dns-query or 9.9.9.9')}
                                                    value={customDnsUrl}
                                                    onChange={(e) => setCustomDnsUrl(e.target.value)}
                                                    className="w-full bg-transparent text-xs font-mono outline-none"
                                                />
                                            </div>
                                            <button
                                                type="button"
                                                onClick={async () => {
                                                    const formatted = formatCustomDohUrl(customDnsUrl);
                                                    if (!formatted || !isValidDohUrl(formatted)) {
                                                        showToast(t('cfg.privacy.toastDnsInvalid', null, 'Please enter a valid DNS URL or IPv4 address'));
                                                        return;
                                                    }
                                                    await setDnsConfiguration({
                                                        provider: 'custom',
                                                        customUrl: formatted
                                                    });
                                                    setCustomDnsUrl(formatted);
                                                    showToast(t('cfg.privacy.toastDnsSaved', null, 'Custom DNS server saved & applied'));
                                                    handleTestDns(formatted);
                                                }}
                                                className="px-3.5 py-1.5 rounded-xl bg-accent hover:bg-accent-hover text-zinc-950 font-bold text-xs transition cursor-pointer active:scale-95 shadow-sm flex items-center gap-1.5 flex-shrink-0"
                                            >
                                                <Check size={12} strokeWidth={2.5} />
                                                <span>{t('cfg.common.apply', null, 'Apply')}</span>
                                            </button>
                                        </div>
                                    </div>
                                )}

                                {/* Active Resolver Summary Row */}
                                <div className={`flex items-center justify-between p-2.5 px-3 rounded-xl border text-[11px] font-mono ${isBright ? 'bg-black/[0.02] border-black/[0.07] text-zinc-600' : 'bg-white/[0.02] border-white/[0.06] text-zinc-400'
                                    }`}>
                                    <div className="flex items-center gap-2 min-w-0">
                                        <span className="w-1.5 h-1.5 rounded-full bg-accent flex-shrink-0" />
                                        <span className="truncate">
                                            {t('cfg.privacy.dnsActivePrefix', null, 'Active:')} {settings.doh === 'custom'
                                                ? (customDnsUrl || t('cfg.privacy.dnsCustomFallback', null, 'Custom DoH Endpoint'))
                                                : DOH_PROVIDERS.find(p => p.id === (settings.doh || 'cloudflare'))?.url || 'https://cloudflare-dns.com/dns-query'}
                                        </span>
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            )}

            {/* 2. PROTECTION & NETWORK ISOLATION */}
            {privacySubTab === 'protection' && (
                <div className="space-y-3 animate-tab-fade">
                    <SectionHeader
                        icon={Lock}
                        title={t('cfg.privacy.isolationSectionTitle', null, 'Protection & Network Isolation')}
                        description={t('cfg.privacy.isolationSectionDesc', null, 'Baseline privacy profile, HTTPS enforcement, process sandboxing, and leak defense.')}
                    />
                    <div className={`rounded-2xl border p-5 transition-all duration-200 space-y-3 ${isBright ? 'bg-black/[0.02] border-black/[0.07]' : 'bg-white/[0.02] border-white/[0.06]'
                        }`}>
                        <div className="flex items-center justify-between">
                            <div>
                                <h4 className={`text-sm font-semibold tracking-tight ${isBright ? 'text-zinc-900' : 'text-white'}`}>
                                    {t('cfg.privacy.shieldLevelTitle', null, 'Privacy Shield Level')}
                                </h4>
                                <p className={`text-xs mt-0.5 ${isBright ? 'text-zinc-500' : 'text-zinc-400'}`}>
                                    {t('cfg.privacy.shieldLevelDesc', null, 'Select a baseline security preset or fine-tune individual protection layers below.')}
                                </p>
                            </div>
                        </div>
                        <SlidingPillSwitcher
                            options={[
                                { id: 'standard', label: t('cfg.privacy.levelStandard', null, 'Standard') },
                                { id: 'strict', label: t('cfg.privacy.levelStrict', null, 'Strict') },
                                { id: 'custom', label: t('cfg.privacy.levelCustom', null, 'Custom') }
                            ]}
                            value={
                                settings.privacyLevel || (
                                    (settings.httpsOnly && settings.isolation && settings.webrtc && settings.gpc !== false && settings.dnt)
                                        ? 'strict'
                                        : (settings.httpsOnly && !settings.isolation && settings.webrtc && settings.gpc !== false && settings.dnt)
                                            ? 'standard'
                                            : 'custom'
                                )
                            }
                            onChange={(level) => {
                                if (level === 'standard') {
                                    setSettingValue('privacyLevel', 'standard');
                                    setSettingValue('httpsOnly', true);
                                    setSettingValue('isolation', false);
                                    setSettingValue('webrtc', true);
                                    setSettingValue('gpc', true);
                                    setSettingValue('dnt', true);
                                    showToast(t('cfg.privacy.toastShieldStandard', null, 'Privacy Shield: Standard profile applied'));
                                } else if (level === 'strict') {
                                    setSettingValue('privacyLevel', 'strict');
                                    setSettingValue('httpsOnly', true);
                                    setSettingValue('isolation', true);
                                    setSettingValue('webrtc', true);
                                    setSettingValue('gpc', true);
                                    setSettingValue('dnt', true);
                                    showToast(t('cfg.privacy.toastShieldStrict', null, 'Privacy Shield: Strict profile applied'));
                                } else {
                                    setSettingValue('privacyLevel', 'custom');
                                }
                            }}
                            isBright={isBright}
                        />
                    </div>

                    <SettingCard icon={Lock} title={t('cfg.privacy.httpsOnlyTitle', null, 'HTTPS-Only Mode')} description={t('cfg.privacy.httpsOnlyDesc', null, 'Automatically upgrade all connections to secure HTTPS.')}>
                        <SettingToggle
                            isChecked={!!settings.httpsOnly}
                            onToggle={() => {
                                setSettingValue('privacyLevel', 'custom');
                                toggleSetting('httpsOnly');
                            }}
                        />
                    </SettingCard>

                    <SettingCard icon={Cpu} title={t('cfg.privacy.isolationTitle', null, 'Strict Process Isolation')} description={t('cfg.privacy.isolationDesc', null, 'Run each site in its own isolated Electron process sandbox.')}>
                        <SettingToggle
                            isChecked={!!settings.isolation}
                            onToggle={() => {
                                setSettingValue('privacyLevel', 'custom');
                                toggleSetting('isolation');
                            }}
                        />
                    </SettingCard>

                    <SettingCard icon={Globe} title={t('cfg.privacy.webrtcTitle', null, 'WebRTC Leak Protection')} description={t('cfg.privacy.webrtcDesc', null, 'Prevent sites from discovering your true local IP address via WebRTC calls.')}>
                        <SettingToggle
                            isChecked={!!settings.webrtc}
                            onToggle={() => {
                                setSettingValue('privacyLevel', 'custom');
                                const nextVal = !settings.webrtc;
                                toggleSetting('webrtc');
                                if (window.electronAPI && window.electronAPI.setWebRTC) {
                                    window.electronAPI.setWebRTC(nextVal);
                                }
                            }}
                        />
                    </SettingCard>

                    <div className={`rounded-2xl border p-5 transition-all duration-200 space-y-3 ${isBright ? 'bg-black/[0.02] border-black/[0.07]' : 'bg-white/[0.02] border-white/[0.06]'
                        }`}>
                        <div>
                            <h4 className={`text-sm font-semibold tracking-tight ${isBright ? 'text-zinc-900' : 'text-white'}`}>
                                {t('cfg.privacy.privacySignalsTitle', null, 'Privacy Signals')}
                            </h4>
                            <p className={`text-xs mt-0.5 leading-snug ${isBright ? 'text-zinc-500' : 'text-zinc-400'}`}>
                                {t('cfg.privacy.privacySignalsNote', null, 'Privacy signals communicate your preferences, but do not determine how websites act. Global Privacy Control is more likely to be respected than Do Not Track.')}
                            </p>
                        </div>

                        <SettingCard icon={ShieldCheck} title={t('cfg.privacy.gpcTitle', null, 'Global Privacy Control (GPC)')} description={t('cfg.privacy.gpcDesc', null, 'Tell websites not to sell or share your personal data (Sec-GPC: 1 & navigator.globalPrivacyControl).')}>
                            <SettingToggle
                                isChecked={settings.gpc !== false}
                                onToggle={() => {
                                    setSettingValue('privacyLevel', 'custom');
                                    setSettingValue('gpc', settings.gpc === false);
                                }}
                            />
                        </SettingCard>

                        <SettingCard icon={Eye} title={t('cfg.privacy.dntTitle', null, "Send 'Do Not Track' (DNT) Header")} description={t('cfg.privacy.dntDesc', null, 'Request that web networks and advertisers omit cross-site tracking.')}>
                            <SettingToggle
                                isChecked={!!settings.dnt}
                                onToggle={() => {
                                    setSettingValue('privacyLevel', 'custom');
                                    toggleSetting('dnt');
                                }}
                            />
                        </SettingCard>
                    </div>
                </div>
            )}

            {/* NETWORK & BACKGROUND SERVICES */}
            {privacySubTab === 'network' && (() => {
                const { active, total } = countActiveBackgroundServices(settings);
                const isStrictOffline = settings.strictOfflineMode === true;
                return (
                    <div className="space-y-3 animate-tab-fade">
                        <div className="flex items-start justify-between gap-3 flex-wrap">
                            <SectionHeader
                                icon={WifiOff}
                                title={t('cfg.cookies.networkSectionTitle', null, 'Network & Background Services')}
                                description={t('cfg.cookies.networkSectionDesc', null, 'Control optional background network requests. Enable Strict Offline Mode to guarantee zero background traffic.')}
                            />
                            <span className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border shrink-0 ${isStrictOffline
                                    ? (isBright ? 'bg-emerald-500/10 text-emerald-700 border-emerald-500/25' : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30')
                                    : (isBright ? 'bg-black/[0.04] text-zinc-700 border-black/10' : 'bg-white/[0.06] text-white/80 border-white/10')
                                }`}>
                                {t('cfg.cookies.networkActiveCount', { active, total }, `${active} of ${total} active`)}
                            </span>
                        </div>

                        <SettingCard
                            icon={WifiOff}
                            title={t('cfg.cookies.strictOfflineTitle', null, 'Strict Offline / Zero-Background-Requests')}
                            description={t('cfg.cookies.strictOfflineDesc', null, 'Master kill switch that blocks all optional background network requests (updates, filter refreshes, live search suggestions, remote favicons, and cloud sync).')}
                        >
                            <SettingToggle
                                isChecked={isStrictOffline}
                                onToggle={() => toggleSetting('strictOfflineMode')}
                            />
                        </SettingCard>

                        <div className={`space-y-3 transition-opacity duration-200 ${isStrictOffline ? 'opacity-50 pointer-events-none' : ''}`}>
                            <SettingCard
                                icon={Download}
                                title={t('cfg.cookies.bgAutoUpdatesTitle', null, 'Automatic App Update Checks')}
                                description={t('cfg.cookies.bgAutoUpdatesDesc', null, 'Periodically check GitHub Releases for new QBrowse versions.')}
                            >
                                <SettingToggle
                                    isChecked={!isStrictOffline && settings.bgAllowAutoUpdates !== false}
                                    disabled={isStrictOffline}
                                    onToggle={() => toggleSetting('bgAllowAutoUpdates')}
                                />
                            </SettingCard>

                            <SettingCard
                                icon={ShieldCheck}
                                title={t('cfg.cookies.bgFilterUpdatesTitle', null, 'Adblock Filter List Refreshes')}
                                description={t('cfg.cookies.bgFilterUpdatesDesc', null, 'Download updated EasyList, EasyPrivacy, and uBlock filter lists in the background.')}
                            >
                                <SettingToggle
                                    isChecked={!isStrictOffline && settings.bgAllowFilterUpdates !== false}
                                    disabled={isStrictOffline}
                                    onToggle={() => toggleSetting('bgAllowFilterUpdates')}
                                />
                            </SettingCard>

                            <SettingCard
                                icon={Search}
                                title={t('cfg.cookies.bgLiveSuggestionsTitle', null, 'Live Search Suggestions')}
                                description={t('cfg.cookies.bgLiveSuggestionsDesc', null, 'Fetch real-time autocomplete suggestions while typing in the omnibox.')}
                            >
                                <SettingToggle
                                    isChecked={!isStrictOffline && settings.bgAllowLiveSuggestions !== false}
                                    disabled={isStrictOffline}
                                    onToggle={() => toggleSetting('bgAllowLiveSuggestions')}
                                />
                            </SettingCard>

                            <SettingCard
                                icon={ImageIcon}
                                title={t('cfg.cookies.bgRemoteFaviconsTitle', null, 'Remote Website Favicons')}
                                description={t('cfg.cookies.bgRemoteFaviconsDesc', null, "Fetch site icons via Google's favicon service for tabs, pins, and history.")}
                            >
                                <SettingToggle
                                    isChecked={!isStrictOffline && settings.bgAllowRemoteFavicons !== false}
                                    disabled={isStrictOffline}
                                    onToggle={() => toggleSetting('bgAllowRemoteFavicons')}
                                />
                            </SettingCard>

                            <SettingCard
                                icon={UploadCloud}
                                title={t('cfg.cookies.bgCloudSyncTitle', null, 'Background Cloud Sync')}
                                description={t('cfg.cookies.bgCloudSyncDesc', null, 'Automatically sync encrypted tabs, settings, and vault changes to the cloud.')}
                            >
                                <SettingToggle
                                    isChecked={!isStrictOffline && settings.bgAllowCloudSync !== false}
                                    disabled={isStrictOffline}
                                    onToggle={() => toggleSetting('bgAllowCloudSync')}
                                />
                            </SettingCard>
                        </div>
                    </div>
                );
            })()}

            {/* 4. VAULT & PASSKEYS */}
            {privacySubTab === 'vault' && (
                <div className="space-y-3 animate-tab-fade">
                    <SectionHeader
                        icon={KeyRound}
                        title={applyVaultName(t('cfg.privacy.subTabs.vault', null, 'Vault & Passkeys'))}
                        description={applyVaultName(t('cfg.privacy.vaultSectionDesc', null, 'Tor routing, encrypted cloud auto-sync, QVault privacy rules, and browsing data cleanup.'))}
                    />

                    {/* Default Password & Passkey Manager (QVault vs Extension) */}
                    {(() => {
                        const PASSWORD_EXT_RE = /bitwarden|proton\s*pass|1password|keepass|dashlane|lastpass|nordpass|keeper|roboform|enpass|vault/i;
                        const enabledExts = [...installedExtensions]
                            .filter((e) => e && e.enabled !== false)
                            .sort((a, b) => {
                                const aMatch = PASSWORD_EXT_RE.test(a.name || '') ? 0 : 1;
                                const bMatch = PASSWORD_EXT_RE.test(b.name || '') ? 0 : 1;
                                if (aMatch !== bMatch) return aMatch - bMatch;
                                return String(a.name || '').localeCompare(String(b.name || ''));
                            });
                        const currentVaultProvider = settings.vaultProvider || 'qvault';
                        const activeExt = currentVaultProvider.startsWith('ext:')
                            ? enabledExts.find((e) => e.id === currentVaultProvider.slice(4))
                            : null;

                        return (
                            <div className={`p-3.5 rounded-2xl border space-y-3 transition-all duration-200 ${isBright ? 'bg-black/[0.02] border-black/[0.07]' : 'bg-white/[0.02] border-white/[0.06]'
                                }`}>
                                <div className="flex items-center gap-3">
                                    <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border ${isBright ? 'bg-black/[0.04] text-accent border-black/[0.07]' : 'bg-white/[0.03] text-accent/80 border-white/[0.06]'
                                        }`}>
                                        <ShieldCheck size={15} />
                                    </div>
                                    <div className="min-w-0">
                                        <p className={`font-medium text-xs ${isBright ? 'text-zinc-800 font-semibold' : 'text-zinc-200'}`}>
                                            {t('cfg.privacy.vaultProviderTitle', null, 'Default Password & Passkey Manager')}
                                        </p>
                                        <p className={`text-[11px] mt-0.5 leading-snug ${isBright ? 'text-zinc-500' : 'text-zinc-400'}`}>
                                            {t('cfg.privacy.vaultProviderDesc', null, 'Choose between QVault (built-in) or an installed password manager extension such as Bitwarden or Proton Pass. Selecting an extension pauses QVault autofill, save prompts, and passkey interception.')}
                                        </p>
                                    </div>
                                </div>

                                <div className="space-y-1.5">
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setSettingValue('vaultProvider', 'qvault');
                                            showToast(t('cfg.privacy.toastVaultProviderQvault', null, 'Default Vault: QVault (Built-in)'));
                                        }}
                                        className={`w-full p-2.5 rounded-xl border flex items-center justify-between gap-3 text-left transition cursor-pointer ${currentVaultProvider === 'qvault'
                                                ? (isBright ? 'bg-accent/12 border-accent/45 text-zinc-900' : 'bg-accent/15 border-accent/45 text-white')
                                                : (isBright ? 'bg-white/60 border-black/[0.06] hover:bg-black/[0.03] text-zinc-800' : 'bg-white/[0.03] border-white/[0.06] hover:bg-white/[0.06] text-white/85')
                                            }`}
                                    >
                                        <div className="flex items-center gap-2.5 min-w-0">
                                            <div className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${isBright ? 'bg-blue-500/15 text-blue-600' : 'bg-blue-500/20 text-blue-400'}`}>
                                                <ShieldCheck size={14} />
                                            </div>
                                            <div className="min-w-0">
                                                <div className="text-xs font-semibold truncate">
                                                    {t('cfg.privacy.vaultProviderQvault', null, 'QVault (Built-in)')}
                                                </div>
                                                <div className={`text-[10px] truncate ${isBright ? 'text-zinc-500' : 'text-white/50'}`}>
                                                    {t('cfg.privacy.vaultProviderQvaultDesc', null, 'Zero-knowledge local vault with inline autofill, biometrics, and passkeys')}
                                                </div>
                                            </div>
                                        </div>
                                        {currentVaultProvider === 'qvault' && (
                                            <span className="w-5 h-5 rounded-full bg-accent text-black flex items-center justify-center shrink-0">
                                                <Check size={12} />
                                            </span>
                                        )}
                                    </button>

                                    {enabledExts.length === 0 ? (
                                        <div className={`px-3 py-2 rounded-xl text-[11px] border ${isBright ? 'bg-black/[0.02] border-black/[0.06] text-zinc-500' : 'bg-white/[0.02] border-white/[0.05] text-white/45'
                                            }`}>
                                            {t('cfg.privacy.vaultProviderNoExt', null, 'Install Bitwarden, Proton Pass, or another password manager from Extensions to use it as your default vault.')}
                                        </div>
                                    ) : (
                                        enabledExts.map((ext) => {
                                            const extVal = `ext:${ext.id}`;
                                            const isSelected = currentVaultProvider === extVal;
                                            const extIcon = ext.iconDataUrl || ext.iconUrl;
                                            return (
                                                <button
                                                    key={`vp-${ext.id}`}
                                                    type="button"
                                                    onClick={() => {
                                                        setSettingValue('vaultProvider', extVal);
                                                        showToast(t('cfg.privacy.toastVaultProviderExt', { name: ext.name || ext.id }, `Default Vault switched to ${ext.name || ext.id}`));
                                                    }}
                                                    className={`w-full p-2.5 rounded-xl border flex items-center justify-between gap-3 text-left transition cursor-pointer ${isSelected
                                                            ? (isBright ? 'bg-accent/12 border-accent/45 text-zinc-900' : 'bg-accent/15 border-accent/45 text-white')
                                                            : (isBright ? 'bg-white/60 border-black/[0.06] hover:bg-black/[0.03] text-zinc-800' : 'bg-white/[0.03] border-white/[0.06] hover:bg-white/[0.06] text-white/85')
                                                        }`}
                                                >
                                                    <div className="flex items-center gap-2.5 min-w-0">
                                                        <div className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 overflow-hidden ${isBright ? 'bg-black/[0.05]' : 'bg-white/[0.08]'}`}>
                                                            {extIcon ? (
                                                                <img src={extIcon} alt="" className="w-4 h-4 object-contain rounded" />
                                                            ) : (
                                                                <KeyRound size={13} className="text-accent" />
                                                            )}
                                                        </div>
                                                        <div className="min-w-0">
                                                            <div className="text-xs font-semibold truncate">{ext.name || ext.id}</div>
                                                            <div className={`text-[10px] truncate ${isBright ? 'text-zinc-500' : 'text-white/50'}`}>
                                                                {t('cfg.privacy.vaultProviderExtDesc', { version: ext.version || '1.0' }, `Extension v${ext.version || '1.0'} • Handles autofill, save prompts & passkeys`)}
                                                            </div>
                                                        </div>
                                                    </div>
                                                    {isSelected && (
                                                        <span className="w-5 h-5 rounded-full bg-accent text-black flex items-center justify-center shrink-0">
                                                            <Check size={12} />
                                                        </span>
                                                    )}
                                                </button>
                                            );
                                        })
                                    )}
                                </div>

                                {activeExt && (
                                    <div className={`px-3 py-2 rounded-xl text-[11px] border ${isBright ? 'bg-accent/10 border-accent/30 text-zinc-800' : 'bg-accent/10 border-accent/30 text-accent/90'
                                        }`}>
                                        {t('cfg.privacy.vaultProviderExtActiveNote', { name: activeExt.name || activeExt.id }, `QVault autofill, save-password prompts, and passkey interception are paused while ${activeExt.name || activeExt.id} is active.`)}
                                    </div>
                                )}
                            </div>
                        );
                    })()}

                    {/* QVault in Ghost & Tor Spaces */}
                    <SettingCard
                        icon={Key}
                        title={applyVaultName(t('cfg.privacy.qvaultPrivateTitle', null, 'QVault in Ghost & Tor Spaces'))}
                        description={applyVaultName(t('cfg.privacy.qvaultPrivateDesc', null, 'Allow inline autofill of saved passwords while in private spaces. Password save prompts are always suppressed for privacy.'))}
                    >
                        <SettingToggle
                            isChecked={allowVaultInGhostTor}
                            onToggle={() => {
                                const next = !allowVaultInGhostTor;
                                setAllowVaultInGhostTor(next);
                                showToast(applyVaultName(next ? t('cfg.privacy.toastQvaultEnabled', null, 'QVault autofill enabled in private spaces') : t('cfg.privacy.toastQvaultDisabled', null, 'QVault autofill disabled in private spaces')));
                            }}
                        />
                    </SettingCard>

                    {/* Passkey Provider Routing (QVault vs Hardware / System Key) */}
                    <div className={`p-3.5 rounded-2xl border space-y-3 transition-all duration-200 ${isBright ? 'bg-black/[0.02] border-black/[0.07]' : 'bg-white/[0.02] border-white/[0.06]'
                        }`}>
                        <div className="flex items-center gap-3">
                            <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border ${isBright ? 'bg-black/[0.04] text-accent border-black/[0.07]' : 'bg-white/[0.03] text-accent/80 border-white/[0.06]'
                                }`}>
                                <KeyRound size={15} />
                            </div>
                            <div className="min-w-0">
                                <p className={`font-medium text-xs ${isBright ? 'text-zinc-800 font-semibold' : 'text-zinc-200'}`}>
                                    {t('cfg.privacy.passkeyProviderTitle', null, 'Passkey Provider')}
                                </p>
                                <p className={`text-[11px] mt-0.5 leading-snug ${isBright ? 'text-zinc-500' : 'text-zinc-400'}`}>
                                    {applyVaultName(t('cfg.privacy.passkeyProviderDesc', null, 'Choose whether websites use QVault passkeys first or always route directly to your Hardware / System Security Key (YubiKey, FIDO2, Windows Hello, Touch ID, Phone QR).'))}
                                </p>
                            </div>
                        </div>
                        <SlidingPillSwitcher
                            options={[
                                { id: 'qvault', label: activeVaultExt ? activeVaultName : t('cfg.privacy.passkeyModeQvault', null, 'QVault'), icon: ShieldCheck },
                                { id: 'hardware', label: t('cfg.privacy.passkeyModeHardware', null, 'Hardware / System Key'), icon: Usb }
                            ]}
                            value={settings.passkeyProviderMode === 'hardware' ? 'hardware' : 'qvault'}
                            onChange={(mode) => {
                                setSettingValue('passkeyProviderMode', mode);
                                showToast(
                                    mode === 'hardware'
                                        ? t('cfg.privacy.toastPasskeyModeHardware', null, 'Passkey Provider: Always use Hardware / System Security Key')
                                        : applyVaultName(t('cfg.privacy.toastPasskeyModeQvault', null, 'Passkey Provider: QVault (with Hardware Key fallback)'))
                                );
                            }}
                            isBright={isBright}
                        />
                    </div>

                    {/* Automatic Hardware Key Fallback */}
                    <SettingCard
                        icon={Usb}
                        title={t('cfg.privacy.passkeyFallbackTitle', null, 'Automatic Hardware Key Fallback')}
                        description={applyVaultName(t('cfg.privacy.passkeyFallbackDesc', null, 'Automatically fall back to YubiKey, FIDO2, OS biometrics, or Phone QR when QVault has no matching passkey, is locked/unavailable in Ghost or Tor, or a site requests unsupported algorithms.'))}
                        badge={settings.passkeyProviderMode === 'hardware' ? t('cfg.privacy.passkeyFallbackAlwaysActive', null, 'Always Active') : null}
                    >
                        <SettingToggle
                            isChecked={settings.passkeyHardwareFallback !== false}
                            onToggle={() => {
                                const next = settings.passkeyHardwareFallback === false;
                                setSettingValue('passkeyHardwareFallback', next);
                                showToast(
                                    next
                                        ? t('cfg.privacy.toastPasskeyFallbackEnabled', null, 'Automatic Hardware Key fallback enabled')
                                        : t('cfg.privacy.toastPasskeyFallbackDisabled', null, 'Automatic Hardware Key fallback disabled')
                                );
                            }}
                        />
                    </SettingCard>

                    {/* Excluded Sites (Never Save Passwords) */}
                    <div className={`p-4 rounded-2xl border transition-all duration-300 ${isBright ? 'bg-black/[0.02] border-black/[0.07]' : 'bg-white/[0.02] border-white/[0.06]'
                        }`}>
                        <div className="flex items-center gap-3 mb-2.5">
                            <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border ${isBright ? 'bg-black/[0.04] text-accent border-black/[0.07]' : 'bg-white/[0.03] text-accent/80 border-white/[0.06]'
                                }`}>
                                <Lock size={15} />
                            </div>
                            <div>
                                <p className={`font-semibold text-sm ${isBright ? 'text-zinc-900' : 'text-white'}`}>{t('cfg.privacy.neverSavedTitle', null, 'Never Saved Sites')}</p>
                                <p className={`text-xs mt-0.5 ${isBright ? 'text-zinc-500' : 'text-zinc-400'}`}>{t('cfg.privacy.neverSavedDesc', null, 'Websites where you dismissed credential saving with "Never for this site".')}</p>
                            </div>
                        </div>
                        {neverSaveDomains.length === 0 ? (
                            <div className={`text-center text-xs italic py-3 rounded-xl border ${isBright ? 'text-zinc-500 bg-black/[0.02] border-black/[0.07]' : 'text-zinc-400 bg-white/[0.02] border-white/[0.06]'}`}>
                                {applyVaultName(t('cfg.privacy.neverSavedEmpty', null, 'No sites excluded. QVault will offer to save logins across all websites.'))}
                            </div>
                        ) : (
                            <div className="flex flex-wrap gap-2 mt-2">
                                {neverSaveDomains.map(d => (
                                    <div key={d} className={`flex items-center gap-2 pl-3 pr-2 py-1 rounded-lg text-xs border ${isBright ? 'bg-black/[0.02] border-black/[0.07] text-zinc-900' : 'bg-white/[0.04] border-white/[0.06] text-white/90'}`}>
                                        <span className="font-mono text-[11px]">{d}</span>
                                        <button
                                            onClick={() => {
                                                removeNeverSaveDomain(d);
                                                showToast(t('cfg.privacy.toastRemovedExclusion', { domain: d }, `Removed ${d} from excluded sites`));
                                            }}
                                            className={`w-4 h-4 rounded flex items-center justify-center transition cursor-pointer ${isBright ? 'hover:bg-black/5 text-zinc-400 hover:text-black' : 'hover:bg-white/10 text-white/40 hover:text-white'}`}
                                            title={t('cfg.privacy.removeExclusionTitle', null, 'Remove exclusion')}
                                        >
                                            <X size={11} />
                                        </button>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                </div>
            )}

            {/* 5. SPACES, SYNC & DATA */}
            {privacySubTab === 'data' && (
                <div className="space-y-3 animate-tab-fade">
                    <SectionHeader
                        icon={Ghost}
                        title={t('cfg.privacy.subTabs.data', null, 'Spaces & Data')}
                        description={applyVaultName(t('cfg.privacy.vaultSectionDesc', null, 'Tor routing, encrypted cloud auto-sync, QVault privacy rules, and browsing data cleanup.'))}
                    />

                    {/* Tor Onion Network Routing */}
                    <SettingCard
                        icon={Globe}
                        title={t('cfg.privacy.torTitle', null, 'Tor Onion Network Routing')}
                        description={t('cfg.privacy.torDesc', null, 'Route Private space through the Tor network. Onion icon dynamically replaces Ghost in the bottom spaces bar.')}
                    >
                        <SettingToggle
                            isChecked={isTorEnabled}
                            onToggle={() => toggleTorEnabled(undefined, { switchSpace: false, fallbackSpace: 'ghost' })}
                        />
                    </SettingCard>

                    {/* Encrypted Cloud Auto-Sync */}
                    <SettingCard
                        icon={RefreshCw}
                        title={t('cfg.privacy.autoSyncTitle', null, 'Encrypted Cloud Auto-Sync')}
                        description={user
                            ? t('cfg.privacy.autoSyncDescSignedIn', { time: lastSyncTime || t('cfg.common.pending', null, 'Pending') }, `Automatically encrypts (AES-256) and syncs tabs, vault, and settings every 5 minutes and on local changes. (Last sync: ${lastSyncTime || 'Pending'})`)
                            : t('cfg.privacy.autoSyncDescSignedOut', null, 'Sign in to your account from the user profile popover to enable automatic encrypted cloud sync across devices.')
                        }
                    >
                        <SettingToggle
                            isChecked={!!user && autoSyncEnabled}
                            onToggle={() => {
                                if (!user) {
                                    openModal('auth');
                                } else {
                                    toggleAutoSync();
                                }
                            }}
                        />
                    </SettingCard>

                    {/* Clear Data Card */}
                    <div className={`p-4 rounded-2xl flex items-center justify-between border ${isBright ? 'bg-red-500/[0.08] border-red-500/20' : 'bg-red-500/10 border-red-500/20'}`}>
                        <div>
                            <p className={`font-semibold text-sm ${isBright ? 'text-red-600' : 'text-red-400'}`}>{t('cfg.privacy.clearDataTitle', null, 'Clear Browsing Data')}</p>
                            <p className={`text-xs mt-0.5 ${isBright ? 'text-red-600/70' : 'text-red-400/60'}`}>{t('cfg.privacy.clearDataDesc', null, 'Clear history, cookies, and cache from local storage & SQLite.')}</p>
                        </div>
                        <button
                            onClick={async () => {
                                if (window.electronAPI && window.electronAPI.clearAllData) {
                                    await window.electronAPI.clearAllData({ cookies: true, cache: true, storage: true }).catch(() => { });
                                }
                                useHistoryStore.getState().clearHistory();
                                showToast(t('cfg.privacy.toastDataCleared', null, 'All browsing data cleared!'));
                            }}
                            className="px-4 py-2 bg-red-500 hover:bg-red-600 text-white rounded-xl text-xs font-semibold shadow-sm transition cursor-pointer"
                        >
                            {t('cfg.privacy.clearDataBtn', null, 'Clear Data...')}
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}
