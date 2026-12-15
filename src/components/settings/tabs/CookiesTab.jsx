import React from 'react';
import {
    Cookie, RotateCcw, ShieldAlert, SlidersHorizontal, Trash2
} from 'lucide-react';
import {
    SectionHeader, SettingCard, SettingToggle
} from '../settingsShared';

export default function CookiesTab(props) {
    const {
        allPermissions,
        getLocalizedPermName,
        getLocalizedPermVal,
        handleRemoveDomainRules,
        isBright,
        openModal,
        settings,
        t,
        toggleSetting
    } = props;

    return (
        <div className="animate-tab-fade space-y-6">
            <div>
                <h3 className="text-2xl font-bold mb-1">{t('cfg.cookies.title', null, 'Cookies & Site Permissions')}</h3>
                <p className={`text-xs ${isBright ? 'text-zinc-500' : 'text-zinc-400'}`}>{t('cfg.cookies.subtitle', null, 'Control storage access, cross-site tracking cookies, and site rules.')}</p>
            </div>

            {/* Cookie Storage & Tracking */}
            <div className="space-y-3">
                <SectionHeader
                    icon={Cookie}
                    title={t('cfg.cookies.storageTitle', null, 'Cookie Storage & Tracking')}
                    description={t('cfg.cookies.storageDesc', null, 'Inspect stored site data and control cross-site tracking cookies.')}
                />

                <SettingCard
                    icon={Cookie}
                    title={t('cfg.cookies.explorerTitle', null, 'Interactive Cookie Explorer')}
                    description={t('cfg.cookies.explorerDesc', null, 'Inspect, search, and delete individual site cookies and local storage.')}
                >
                    <button
                        onClick={() => openModal('cookies')}
                        className={`px-3 py-1.5 border font-medium rounded-lg text-xs transition cursor-pointer flex-shrink-0 active:scale-95 ${isBright ? 'bg-black/[0.04] hover:bg-black/[0.08] text-zinc-800 border-black/[0.07]' : 'bg-white/[0.05] hover:bg-white/[0.1] border-white/[0.06] text-white'
                            }`}
                    >
                        {t('cfg.cookies.openExplorer', null, 'Open Explorer')}
                    </button>
                </SettingCard>

                <SettingCard icon={ShieldAlert} title={t('cfg.cookies.block3rdPartyTitle', null, 'Block 3rd-Party Tracking Cookies')} description={t('cfg.cookies.block3rdPartyDesc', null, 'Prevent external tracking widgets from saving cross-site cookies.')}>
                    <SettingToggle isChecked={!!settings.block3rdParty} onToggle={() => toggleSetting('block3rdParty')} />
                </SettingCard>

                <SettingCard icon={RotateCcw} title={t('cfg.cookies.clearOnExitTitle', null, 'Clear Cookies on Exit')} description={t('cfg.cookies.clearOnExitDesc', null, 'Automatically clear non-essential session cookies when QBrowse closes.')}>
                    <SettingToggle isChecked={!!settings.clearOnExit} onToggle={() => toggleSetting('clearOnExit')} />
                </SettingCard>
            </div>

            {/* Custom Domain Permission Overrides */}
            <div className="space-y-3">
                <SectionHeader
                    icon={SlidersHorizontal}
                    title={t('cfg.cookies.overridesTitle', null, 'Site Permission Overrides')}
                    description={t('cfg.cookies.overridesDesc', null, 'Sites with custom location, media, notification, or sound rules.')}
                />

                <div className={`p-4 rounded-2xl border flex flex-col gap-3 ${isBright ? 'bg-black/[0.02] border-black/[0.07]' : 'bg-white/[0.02] border-white/[0.06]'
                    }`}>
                    {Object.keys(allPermissions).length === 0 ? (
                        <div className={`p-4 rounded-xl border text-center text-xs ${isBright ? 'bg-black/[0.02] border-black/[0.07] text-zinc-500' : 'bg-black/20 border-white/[0.06] text-zinc-400'
                            }`}>
                            {t('cfg.cookies.overridesEmpty', null, 'No custom site permissions saved yet. Click the lock icon in the address bar on any site to set rules.')}
                        </div>
                    ) : (
                        <div className="flex flex-col gap-2 max-h-56 overflow-y-auto hide-scroll pr-1">
                            {Object.entries(allPermissions).map(([domain, rules]) => (
                                <div key={domain} className={`p-3 rounded-xl border flex items-center justify-between gap-3 ${isBright ? 'bg-black/[0.02] border-black/[0.07]' : 'bg-black/30 border-white/[0.06]'
                                    }`}>
                                    <div className="flex flex-col gap-1 min-w-0">
                                        <span className={`text-xs font-bold font-mono ${isBright ? 'text-zinc-900' : 'text-white'}`}>{domain}</span>
                                        <div className="flex items-center gap-1.5 flex-wrap">
                                            {Object.entries(rules).map(([perm, val]) => (
                                                <span key={perm} className={`text-[10px] font-semibold px-2 py-0.5 rounded ${val === 'allow' ? 'bg-emerald-500/20 text-emerald-400' : 'bg-red-500/20 text-red-400'
                                                    }`}>
                                                    {getLocalizedPermName(perm)}: {getLocalizedPermVal(val)}
                                                </span>
                                            ))}
                                        </div>
                                    </div>
                                    <button
                                        onClick={() => handleRemoveDomainRules(domain)}
                                        className={`p-1.5 rounded-lg hover:bg-red-500/20 hover:text-red-400 transition cursor-pointer ${isBright ? 'text-zinc-400' : 'text-white/40'
                                            }`}
                                        title={t('cfg.cookies.resetPermsTitle', null, 'Reset permissions for domain')}
                                    >
                                        <Trash2 size={14} />
                                    </button>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
