import React from 'react';
import {
    Bell, Download, Laptop, Layers, Magnet, Play, RefreshCw, Server, Sliders
} from 'lucide-react';
import {
    SectionHeader, SettingCard, SettingToggle
} from '../settingsShared';
import SlidingPillSwitcher from '../../common/SlidingPillSwitcher';

export default function DownloadsTab(props) {
    const {
        isBright,
        setSettingValue,
        settings,
        showToast,
        t,
        toggleSetting
    } = props;

    return (
        <div className="animate-tab-fade space-y-6">
            <div>
                <h3 className="text-2xl font-bold mb-1">{t('cfg.downloads.title', null, 'Downloads & Media')}</h3>
                <p className={`text-xs ${isBright ? 'text-zinc-500' : 'text-zinc-400'}`}>{t('cfg.downloads.subtitle', null, 'Manage file storage paths, organization, and background media policies.')}</p>
            </div>

            <div className="space-y-3">
                <SectionHeader
                    icon={Download}
                    title={t('cfg.downloads.sectionTitle', null, 'File Storage & Organization')}
                    description={t('cfg.downloads.sectionDesc', null, 'Configure download prompts, target folder, automatic grouping, and completion alerts.')}
                />
                <SettingCard icon={Download} title={t('cfg.downloads.askSaveTitle', null, 'Ask where to save each file')} description={t('cfg.downloads.askSaveDesc', null, 'Prompt save-as file picker instead of downloading automatically.')}>
                    <SettingToggle isChecked={!!settings.askSave} onToggle={() => toggleSetting('askSave')} />
                </SettingCard>

                <SettingCard icon={Laptop} title={t('cfg.downloads.storageDirTitle', null, 'Default Storage Directory')} description={settings.downloadsPath || 'C:\\Users\\Downloads'}>
                    <button
                        onClick={async () => {
                            if (window.electronAPI && window.electronAPI.selectFolder) {
                                const folder = await window.electronAPI.selectFolder();
                                if (folder) {
                                    setSettingValue('downloadsPath', folder);
                                    showToast(t('cfg.downloads.toastDirUpdated', null, 'Downloads directory updated'));
                                }
                            } else {
                                showToast(t('cfg.downloads.toastDirConfigured', null, 'Downloads directory configured'));
                            }
                        }}
                        className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer border ${isBright ? 'bg-black/[0.04] hover:bg-black/[0.08] text-zinc-800 border-black/[0.07]' : 'bg-white/[0.05] hover:bg-white/[0.1] text-white border-white/[0.06]'
                            }`}
                    >
                        {t('cfg.downloads.changeBtn', null, 'Change...')}
                    </button>
                </SettingCard>

                <SettingCard icon={Layers} title={t('cfg.downloads.groupFilesTitle', null, 'Group Files by Category')} description={t('cfg.downloads.groupFilesDesc', null, 'Automatically organize downloads into Images, Documents, Archives, Media, and Torrents.')}>
                    <SettingToggle isChecked={!!settings.groupDownloads} onToggle={() => toggleSetting('groupDownloads')} />
                </SettingCard>

                <SettingCard icon={Bell} title={t('cfg.downloads.completionSoundTitle', null, 'Download Completion Sound')} description={t('cfg.downloads.completionSoundDesc', null, 'Play an audio chime when a file finishes downloading.')}>
                    <SettingToggle isChecked={!!settings.downloadSound} onToggle={() => toggleSetting('downloadSound')} />
                </SettingCard>
            </div>

            <div className="space-y-3 pt-2">
                <SectionHeader
                    icon={Magnet}
                    title={t('cfg.downloads.torrentSectionTitle', null, 'BitTorrent Downloader')}
                    description={t('cfg.downloads.torrentSectionDesc', null, 'Choose how QBrowse handles magnet links and .torrent files, and manage seeding behavior.')}
                />
                <SettingCard
                    icon={Magnet}
                    title={t('cfg.downloads.torrentHandlerTitle', null, 'Torrent Handler')}
                    description={t('cfg.downloads.torrentHandlerDesc', null, 'Use QBrowse’s built-in Rust torrent downloader or hand off magnet links to your system app.')}
                >
                    <SlidingPillSwitcher
                        size="sm"
                        value={settings.builtInTorrentEnabled === false ? 'system' : 'qbrowse'}
                        onChange={(v) => setSettingValue('builtInTorrentEnabled', v === 'qbrowse')}
                        options={[
                            { id: 'qbrowse', label: t('cfg.downloads.torrentHandlerOurs', null, 'QBrowse (Built-in)') },
                            { id: 'system', label: t('cfg.downloads.torrentHandlerSystem', null, 'System Client') }
                        ]}
                    />
                </SettingCard>
                <SettingCard
                    icon={Layers}
                    title={t('cfg.downloads.torrentStopSeedingTitle', null, 'Stop Seeding When Complete')}
                    description={t('cfg.downloads.torrentStopSeedingDesc', null, 'Automatically pause completed torrents once 100% downloaded (you can still resume manually to seed).')}
                >
                    <SettingToggle
                        isChecked={settings.torrentStopSeedingOnComplete !== false}
                        onToggle={() => setSettingValue('torrentStopSeedingOnComplete', settings.torrentStopSeedingOnComplete === false)}
                    />
                </SettingCard>

                <SettingCard
                    icon={Laptop}
                    title={t('cfg.downloads.torrentDirTitle', null, 'Dedicated Torrent Folder')}
                    description={settings.torrentDownloadPath?.trim()
                        ? settings.torrentDownloadPath
                        : t('cfg.downloads.torrentDirFallback', null, 'Using default Downloads/Torrents folder')}
                >
                    <div className="flex items-center gap-1.5">
                        {settings.torrentDownloadPath?.trim() && (
                            <button
                                type="button"
                                onClick={() => {
                                    setSettingValue('torrentDownloadPath', '');
                                    showToast(t('cfg.downloads.toastTorrentDirReset', null, 'Torrent folder reset to default (apply network config if engine is active)'));
                                }}
                                className={`px-2.5 py-1.5 rounded-xl text-xs font-medium transition cursor-pointer border ${isBright ? 'bg-black/[0.03] hover:bg-black/[0.07] text-zinc-600 border-black/[0.07]' : 'bg-white/[0.03] hover:bg-white/[0.08] text-white/70 border-white/[0.06]'
                                    }`}
                            >
                                {t('common.reset', null, 'Reset')}
                            </button>
                        )}
                        <button
                            type="button"
                            onClick={async () => {
                                if (window.electronAPI?.selectFolder) {
                                    const folder = await window.electronAPI.selectFolder();
                                    if (folder) {
                                        setSettingValue('torrentDownloadPath', folder);
                                        showToast(t('cfg.downloads.toastTorrentDirUpdated', null, 'Torrent folder updated'));
                                    }
                                }
                            }}
                            className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer border ${isBright ? 'bg-black/[0.04] hover:bg-black/[0.08] text-zinc-800 border-black/[0.07]' : 'bg-white/[0.05] hover:bg-white/[0.1] text-white border-white/[0.06]'
                                }`}
                        >
                            {t('cfg.downloads.changeBtn', null, 'Change...')}
                        </button>
                    </div>
                </SettingCard>

                <SettingCard
                    icon={Sliders}
                    title={t('cfg.downloads.torrentAskOptionsTitle', null, 'Prompt Options Before Adding Torrents')}
                    description={t('cfg.downloads.torrentAskOptionsDesc', null, 'Inspect files, choose destination folder, and set per-torrent limits before starting.')}
                >
                    <SettingToggle
                        isChecked={Boolean(settings.torrentAskOptionsOnAdd)}
                        onToggle={() => toggleSetting('torrentAskOptionsOnAdd')}
                    />
                </SettingCard>

                <SettingCard
                    icon={Play}
                    title={t('cfg.downloads.torrentStartPausedTitle', null, 'Start New Torrents Paused')}
                    description={t('cfg.downloads.torrentStartPausedDesc', null, 'Add incoming magnets and .torrent files in a paused state until manually started.')}
                >
                    <SettingToggle
                        isChecked={Boolean(settings.torrentStartPaused)}
                        onToggle={() => toggleSetting('torrentStartPaused')}
                    />
                </SettingCard>

                {/* Bandwidth & Queue Limits */}
                <div className={`p-4 rounded-2xl border space-y-3.5 ${isBright ? 'bg-black/[0.02] border-black/[0.06]' : 'bg-white/[0.02] border-white/[0.06]'}`}>
                    <div className="flex items-center justify-between">
                        <div>
                            <h4 className={`text-sm font-semibold ${isBright ? 'text-zinc-900' : 'text-white'}`}>
                                {t('cfg.downloads.torrentBandwidthTitle', null, 'Bandwidth & Queue Limits')}
                            </h4>
                            <p className={`text-xs mt-0.5 ${isBright ? 'text-zinc-500' : 'text-zinc-400'}`}>
                                {t('cfg.downloads.torrentBandwidthDesc', null, 'Speed limits apply immediately without restarting active torrents (0 = Unlimited).')}
                            </p>
                        </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div className="space-y-1.5">
                            <label className={`text-[11px] font-medium block ${isBright ? 'text-zinc-700' : 'text-zinc-300'}`}>
                                {t('cfg.downloads.torrentDlLimit', null, 'Download Limit (KB/s)')}
                            </label>
                            <input
                                type="number"
                                min={0}
                                step={128}
                                value={Number(settings.torrentDownloadLimitKbps) || 0}
                                onChange={(e) => setSettingValue('torrentDownloadLimitKbps', Math.max(0, parseInt(e.target.value, 10) || 0))}
                                className={`w-full h-9 px-3 rounded-xl text-xs font-mono border outline-none transition ${isBright ? 'bg-white border-black/10 text-zinc-900 focus:border-accent' : 'bg-black/30 border-white/10 text-white focus:border-accent'
                                    }`}
                            />
                            <SlidingPillSwitcher
                                size="xs"
                                allowNone
                                isBright={isBright}
                                value={Number(settings.torrentDownloadLimitKbps) || 0}
                                onChange={(val) => setSettingValue('torrentDownloadLimitKbps', val)}
                                options={[
                                    { id: 0, label: '∞' },
                                    { id: 1024, label: '1M' },
                                    { id: 5120, label: '5M' },
                                    { id: 10240, label: '10M' }
                                ]}
                            />
                        </div>

                        <div className="space-y-1.5">
                            <label className={`text-[11px] font-medium block ${isBright ? 'text-zinc-700' : 'text-zinc-300'}`}>
                                {t('cfg.downloads.torrentUlLimit', null, 'Upload Limit (KB/s)')}
                            </label>
                            <input
                                type="number"
                                min={0}
                                step={64}
                                value={Number(settings.torrentUploadLimitKbps) || 0}
                                onChange={(e) => setSettingValue('torrentUploadLimitKbps', Math.max(0, parseInt(e.target.value, 10) || 0))}
                                className={`w-full h-9 px-3 rounded-xl text-xs font-mono border outline-none transition ${isBright ? 'bg-white border-black/10 text-zinc-900 focus:border-accent' : 'bg-black/30 border-white/10 text-white focus:border-accent'
                                    }`}
                            />
                            <SlidingPillSwitcher
                                size="xs"
                                allowNone
                                isBright={isBright}
                                value={Number(settings.torrentUploadLimitKbps) || 0}
                                onChange={(val) => setSettingValue('torrentUploadLimitKbps', val)}
                                options={[
                                    { id: 0, label: '∞' },
                                    { id: 256, label: '256K' },
                                    { id: 1024, label: '1M' },
                                    { id: 5120, label: '5M' }
                                ]}
                            />
                        </div>

                        <div className="space-y-1.5">
                            <label className={`text-[11px] font-medium block ${isBright ? 'text-zinc-700' : 'text-zinc-300'}`}>
                                {t('cfg.downloads.torrentMaxQueue', null, 'Max Active Downloads')}
                            </label>
                            <input
                                type="number"
                                min={0}
                                max={20}
                                value={Number(settings.torrentMaxActiveDownloads) || 0}
                                onChange={(e) => setSettingValue('torrentMaxActiveDownloads', Math.max(0, Math.min(20, parseInt(e.target.value, 10) || 0)))}
                                className={`w-full h-9 px-3 rounded-xl text-xs font-mono border outline-none transition ${isBright ? 'bg-white border-black/10 text-zinc-900 focus:border-accent' : 'bg-black/30 border-white/10 text-white focus:border-accent'
                                    }`}
                            />
                            <SlidingPillSwitcher
                                size="xs"
                                allowNone
                                isBright={isBright}
                                value={Number(settings.torrentMaxActiveDownloads) || 0}
                                onChange={(val) => setSettingValue('torrentMaxActiveDownloads', val)}
                                options={[
                                    { id: 0, label: '∞' },
                                    { id: 1, label: '1' },
                                    { id: 3, label: '3' },
                                    { id: 5, label: '5' }
                                ]}
                            />
                        </div>
                    </div>

                    {settings.torrentStopSeedingOnComplete === false && (
                        <div className={`grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t ${isBright ? 'border-black/[0.06]' : 'border-white/[0.06]'}`}>
                            <div className="space-y-1.5">
                                <label className={`text-[11px] font-medium block ${isBright ? 'text-zinc-700' : 'text-zinc-300'}`}>
                                    {t('cfg.downloads.torrentSeedRatio', null, 'Stop Seeding at Share Ratio (0 = Off)')}
                                </label>
                                <div className="flex flex-wrap items-center gap-2">
                                    <input
                                        type="number"
                                        min={0}
                                        step={0.5}
                                        value={Number(settings.torrentSeedRatioLimit) || 0}
                                        onChange={(e) => setSettingValue('torrentSeedRatioLimit', Math.max(0, parseFloat(e.target.value) || 0))}
                                        className={`w-20 h-8 px-2.5 rounded-lg text-xs font-mono border outline-none ${isBright ? 'bg-white border-black/10 text-zinc-900' : 'bg-black/30 border-white/10 text-white'
                                            }`}
                                    />
                                    <SlidingPillSwitcher
                                        size="xs"
                                        allowNone
                                        isBright={isBright}
                                        className="flex-1 min-w-[180px]"
                                        value={Number(settings.torrentSeedRatioLimit) || 0}
                                        onChange={(val) => setSettingValue('torrentSeedRatioLimit', val)}
                                        options={[
                                            { id: 0, label: 'Off' },
                                            { id: 1, label: '1x' },
                                            { id: 1.5, label: '1.5x' },
                                            { id: 2, label: '2x' },
                                            { id: 3, label: '3x' }
                                        ]}
                                    />
                                </div>
                            </div>

                            <div className="space-y-1.5">
                                <label className={`text-[11px] font-medium block ${isBright ? 'text-zinc-700' : 'text-zinc-300'}`}>
                                    {t('cfg.downloads.torrentSeedTime', null, 'Stop Seeding After (minutes, 0 = Off)')}
                                </label>
                                <div className="flex flex-wrap items-center gap-2">
                                    <input
                                        type="number"
                                        min={0}
                                        step={15}
                                        value={Number(settings.torrentSeedTimeLimitMinutes) || 0}
                                        onChange={(e) => setSettingValue('torrentSeedTimeLimitMinutes', Math.max(0, parseInt(e.target.value, 10) || 0))}
                                        className={`w-20 h-8 px-2.5 rounded-lg text-xs font-mono border outline-none ${isBright ? 'bg-white border-black/10 text-zinc-900' : 'bg-black/30 border-white/10 text-white'
                                            }`}
                                    />
                                    <SlidingPillSwitcher
                                        size="xs"
                                        allowNone
                                        isBright={isBright}
                                        className="flex-1 min-w-[170px]"
                                        value={Number(settings.torrentSeedTimeLimitMinutes) || 0}
                                        onChange={(val) => setSettingValue('torrentSeedTimeLimitMinutes', val)}
                                        options={[
                                            { id: 0, label: 'Off' },
                                            { id: 30, label: '30m' },
                                            { id: 60, label: '60m' },
                                            { id: 180, label: '180m' }
                                        ]}
                                    />
                                </div>
                            </div>
                        </div>
                    )}
                </div>

                {/* Advanced BitTorrent Network & Engine Configuration */}
                <div className={`p-4 rounded-2xl border space-y-4 ${isBright ? 'bg-black/[0.02] border-black/[0.06]' : 'bg-white/[0.02] border-white/[0.06]'}`}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                            <h4 className={`text-sm font-semibold flex items-center gap-2 ${isBright ? 'text-zinc-900' : 'text-white'}`}>
                                <Server size={14} className="text-accent" />
                                {t('cfg.downloads.torrentAdvancedTitle', null, 'Advanced Network & Peer Engine')}
                            </h4>
                            <p className={`text-xs mt-0.5 ${isBright ? 'text-zinc-500' : 'text-zinc-400'}`}>
                                {t('cfg.downloads.torrentAdvancedDesc', null, 'Configure DHT, uTP, UPnP, listening ports, trackers, IP blocklists, and SOCKS5 proxy.')}
                            </p>
                        </div>
                        <button
                            type="button"
                            onClick={async () => {
                                const res = await window.electronAPI?.torrentApplyConfig?.();
                                if (res?.ok !== false) {
                                    showToast(t('cfg.downloads.torrentAppliedToast', null, 'Torrent engine configuration applied'));
                                } else {
                                    showToast(res?.error || 'Failed to apply torrent config', 'error');
                                }
                            }}
                            className="px-3 py-1.5 rounded-xl bg-accent text-zinc-950 text-xs font-bold hover:brightness-105 active:scale-95 transition flex items-center gap-1.5 cursor-pointer shadow-sm"
                        >
                            <RefreshCw size={12} />
                            <span>{t('cfg.downloads.torrentApplyBtn', null, 'Apply Engine Settings')}</span>
                        </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {[
                            { key: 'torrentEnableDht', label: 'DHT (Distributed Hash Table)', desc: 'Decentralized peer discovery without trackers', def: true },
                            { key: 'torrentEnableLsd', label: 'Local Service Discovery (LSD)', desc: 'Discover peers on your local LAN', def: true },
                            { key: 'torrentEnableUtp', label: 'uTP Transport', desc: 'Enable Micro Transport Protocol alongside TCP', def: false },
                            { key: 'torrentEnableUpnp', label: 'UPnP Port Forwarding', desc: 'Automatically map incoming port on router', def: false },
                            { key: 'torrentIpv4Only', label: 'IPv4 Only', desc: 'Disable IPv6 peer sockets and listeners', def: false },
                            { key: 'torrentFastresume', label: 'Fastresume Cache', desc: 'Skip full piece re-verification on restart', def: true },
                            { key: 'torrentDisableTrackers', label: 'Disable Trackers', desc: 'Rely solely on DHT / PEX / initial peers', def: false }
                        ].map((item) => {
                            const checked = item.def ? settings[item.key] !== false : Boolean(settings[item.key]);
                            return (
                                <div
                                    key={item.key}
                                    className={`flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl border ${isBright ? 'bg-white/70 border-black/[0.06]' : 'bg-black/25 border-white/[0.06]'
                                        }`}
                                >
                                    <div className="min-w-0">
                                        <div className={`text-xs font-semibold truncate ${isBright ? 'text-zinc-900' : 'text-white'}`}>{item.label}</div>
                                        <div className={`text-[10px] truncate ${isBright ? 'text-zinc-500' : 'text-zinc-400'}`}>{item.desc}</div>
                                    </div>
                                    <SettingToggle
                                        isChecked={checked}
                                        onToggle={() => setSettingValue(item.key, !checked)}
                                    />
                                </div>
                            );
                        })}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div className="space-y-1">
                            <label className={`text-[11px] font-medium block ${isBright ? 'text-zinc-700' : 'text-zinc-300'}`}>
                                {t('cfg.downloads.torrentListenPort', null, 'Listening Port (0 = Auto)')}
                            </label>
                            <input
                                type="number"
                                min={0}
                                max={65535}
                                value={Number(settings.torrentListenPort) || 0}
                                onChange={(e) => setSettingValue('torrentListenPort', Math.max(0, Math.min(65535, parseInt(e.target.value, 10) || 0)))}
                                className={`w-full h-9 px-3 rounded-xl text-xs font-mono border outline-none ${isBright ? 'bg-white border-black/10 text-zinc-900' : 'bg-black/30 border-white/10 text-white'
                                    }`}
                            />
                        </div>
                        <div className="space-y-1">
                            <label className={`text-[11px] font-medium block ${isBright ? 'text-zinc-700' : 'text-zinc-300'}`}>
                                {t('cfg.downloads.torrentMaxPeers', null, 'Max Peers / Torrent')}
                            </label>
                            <input
                                type="number"
                                min={8}
                                max={2048}
                                value={Number(settings.torrentMaxPeers) || 128}
                                onChange={(e) => setSettingValue('torrentMaxPeers', Math.max(8, Math.min(2048, parseInt(e.target.value, 10) || 128)))}
                                className={`w-full h-9 px-3 rounded-xl text-xs font-mono border outline-none ${isBright ? 'bg-white border-black/10 text-zinc-900' : 'bg-black/30 border-white/10 text-white'
                                    }`}
                            />
                        </div>
                        <div className="space-y-1">
                            <label className={`text-[11px] font-medium block ${isBright ? 'text-zinc-700' : 'text-zinc-300'}`}>
                                {t('cfg.downloads.torrentConcInit', null, 'Concurrent Init Limit')}
                            </label>
                            <input
                                type="number"
                                min={1}
                                max={16}
                                value={Number(settings.torrentConcurrentInitLimit) || 4}
                                onChange={(e) => setSettingValue('torrentConcurrentInitLimit', Math.max(1, Math.min(16, parseInt(e.target.value, 10) || 4)))}
                                className={`w-full h-9 px-3 rounded-xl text-xs font-mono border outline-none ${isBright ? 'bg-white border-black/10 text-zinc-900' : 'bg-black/30 border-white/10 text-white'
                                    }`}
                            />
                        </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="space-y-1">
                            <label className={`text-[11px] font-medium block ${isBright ? 'text-zinc-700' : 'text-zinc-300'}`}>
                                {t('cfg.downloads.torrentProxyUrl', null, 'SOCKS5 Proxy URL (Optional)')}
                            </label>
                            <input
                                type="text"
                                placeholder="socks5://127.0.0.1:1080"
                                value={settings.torrentProxyUrl || ''}
                                onChange={(e) => setSettingValue('torrentProxyUrl', e.target.value)}
                                className={`w-full h-9 px-3 rounded-xl text-xs font-mono border outline-none ${isBright ? 'bg-white border-black/10 text-zinc-900 placeholder:text-zinc-400' : 'bg-black/30 border-white/10 text-white placeholder:text-white/30'
                                    }`}
                            />
                            <p className={`text-[10px] leading-snug ${isBright ? 'text-zinc-500' : 'text-zinc-400'}`}>
                                Routes outgoing TCP peers &amp; HTTP(S) trackers via SOCKS5. DHT, LSD, and UDP trackers do not use SOCKS5.
                            </p>
                        </div>

                        <div className="space-y-1">
                            <label className={`text-[11px] font-medium block ${isBright ? 'text-zinc-700' : 'text-zinc-300'}`}>
                                {t('cfg.downloads.torrentBlocklistUrl', null, 'IP Blocklist URL or file:// Path')}
                            </label>
                            <input
                                type="text"
                                placeholder="https://... or file:///path/to/blocklist.txt"
                                value={settings.torrentBlocklistUrl || ''}
                                onChange={(e) => setSettingValue('torrentBlocklistUrl', e.target.value)}
                                className={`w-full h-9 px-3 rounded-xl text-xs font-mono border outline-none ${isBright ? 'bg-white border-black/10 text-zinc-900 placeholder:text-zinc-400' : 'bg-black/30 border-white/10 text-white placeholder:text-white/30'
                                    }`}
                            />
                            <p className={`text-[10px] leading-snug ${isBright ? 'text-zinc-500' : 'text-zinc-400'}`}>
                                Supports plain-text or gzipped P2P IP range lists.
                            </p>
                        </div>
                    </div>

                    <div className="space-y-1">
                        <label className={`text-[11px] font-medium block ${isBright ? 'text-zinc-700' : 'text-zinc-300'}`}>
                            {t('cfg.downloads.torrentDefaultTrackers', null, 'Default Extra Trackers (one URL per line)')}
                        </label>
                        <textarea
                            rows={3}
                            placeholder={'udp://tracker.opentrackr.org:1337/announce\nhttps://tracker.tamersunion.org:443/announce'}
                            value={settings.torrentDefaultTrackers || ''}
                            onChange={(e) => setSettingValue('torrentDefaultTrackers', e.target.value)}
                            className={`w-full p-2.5 rounded-xl text-xs font-mono border outline-none resize-y ${isBright ? 'bg-white border-black/10 text-zinc-900 placeholder:text-zinc-400' : 'bg-black/30 border-white/10 text-white placeholder:text-white/30'
                                }`}
                        />
                    </div>
                </div>
            </div>

            <div className="space-y-3 pt-2">
                <SectionHeader
                    icon={Play}
                    title={t('cfg.downloads.mediaPlaybackTitle', null, 'Media Playback')}
                    description={t('cfg.downloads.mediaPlaybackDesc', null, 'Control video Picture-in-Picture behavior when multitasking across tabs.')}
                />
                <SettingCard
                    icon={Play}
                    title={t('cfg.downloads.autoPipTitle', null, 'Auto Picture-in-Picture on Tab Switch')}
                    description={t('cfg.downloads.autoPipDesc', null, 'Automatically pop out playing videos when you switch to another tab, and dock them back when you return.')}
                >
                    <SettingToggle
                        isChecked={settings.autoPipOnTabSwitch !== false}
                        onToggle={() => setSettingValue('autoPipOnTabSwitch', settings.autoPipOnTabSwitch === false)}
                    />
                </SettingCard>
            </div>
        </div>
    );
}
