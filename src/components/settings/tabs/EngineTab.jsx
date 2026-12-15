import React from 'react';
import {
    Activity, BatteryCharging, Cpu, Feather, Flag, GaugeCircle, History, Rocket, Sliders, Zap
} from 'lucide-react';
import {
    SectionHeader, SettingCard, SettingToggle
} from '../settingsShared';
import CustomSelect from '../../common/CustomSelect';
import SlidingPillSwitcher from '../../common/SlidingPillSwitcher';
import useTabStore from '../../../store/useTabStore';

export default function EngineTab(props) {
    const {
        activePerformanceTier,
        bfcacheEnabled,
        closeModal,
        getLocalizedPerfMode,
        getLocalizedPerfTier,
        hardwareProfile,
        isBright,
        openModal,
        performanceMode,
        reduceVisualsOnEco,
        setPerformanceMode,
        setReduceVisualsOnEco,
        setTabSleepTimeoutMinutes,
        settings,
        showToast,
        t,
        tabSleepTimeoutMinutes,
        toggleBfcache,
        toggleSetting
    } = props;

    return (
        <div className="animate-tab-fade space-y-6">
            <div>
                <h3 className="text-2xl font-bold mb-1 flex items-center gap-2">
                    <Cpu className="text-accent" size={24} /> {t('cfg.engine.title', null, 'Engine & Performance')}
                </h3>
                <p className={`text-xs ${isBright ? 'text-zinc-500' : 'text-zinc-400'}`}>
                    {t('cfg.engine.subtitle', null, 'Adaptive hardware tiering, Chromium background throttling, memory saving, and GPU rasterization.')}
                </p>
            </div>

            {/* Hardware & Scaling Section */}
            <div className="space-y-3">
                <SectionHeader
                    icon={GaugeCircle}
                    title={t('cfg.engine.profileSectionTitle', null, 'Hardware & Performance Profile')}
                    description={t('cfg.engine.profileSectionDesc', null, 'Detected system specifications and active adaptive scaling tier.')}
                />

                {/* Live Hardware Diagnostics Banner */}
                <div className={`p-4 rounded-2xl border relative overflow-hidden ${isBright ? 'bg-black/[0.02] border-black/[0.07]' : 'bg-white/[0.02] border-white/[0.06]'
                    }`}>
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div>
                            <div className="flex items-center gap-2">
                                <Activity size={13} className={isBright ? 'text-zinc-500' : 'text-zinc-400'} />
                                <span className={`text-[10px] uppercase tracking-wider font-mono ${isBright ? 'text-zinc-500' : 'text-zinc-400'}`}>{t('cfg.engine.detectedHardware', null, 'Detected System Hardware')}</span>
                            </div>
                            <h4 className={`text-xs font-semibold mt-1 font-mono ${isBright ? 'text-zinc-900' : 'text-white'}`}>
                                {hardwareProfile?.cpuModel || t('cfg.engine.detectingCpu', null, 'Detecting CPU...')}
                            </h4>
                            <div className="flex flex-wrap items-center gap-1.5 mt-2 text-xs">
                                <span className={`px-2 py-0.5 rounded border font-mono text-[11px] ${isBright ? 'bg-black/[0.04] border-black/[0.07] text-zinc-700' : 'bg-white/[0.04] border-white/[0.06] text-zinc-300'
                                    }`}>
                                    {hardwareProfile?.coreCount ? t('cfg.engine.cores', { count: hardwareProfile.coreCount }, `${hardwareProfile.coreCount} Cores`) : t('cfg.engine.multiCore', null, 'Multi-Core')}
                                </span>
                                <span className={`px-2 py-0.5 rounded border font-mono text-[11px] ${isBright ? 'bg-black/[0.04] border-black/[0.07] text-zinc-700' : 'bg-white/[0.04] border-white/[0.06] text-zinc-300'
                                    }`}>
                                    {hardwareProfile?.totalMemGB ? t('cfg.engine.ramGb', { size: hardwareProfile.totalMemGB }, `${hardwareProfile.totalMemGB} GB RAM`) : 'RAM'}
                                </span>
                                {hardwareProfile?.freeMemGB && (
                                    <span className={`px-2 py-0.5 rounded border font-mono text-[11px] ${isBright ? 'bg-black/[0.04] border-black/[0.07] text-zinc-700' : 'bg-white/[0.04] border-white/[0.06] text-zinc-300'
                                        }`}>
                                        {t('cfg.engine.freeGb', { size: hardwareProfile.freeMemGB }, `${hardwareProfile.freeMemGB} GB Free`)}
                                    </span>
                                )}
                                <span className={`px-2 py-0.5 rounded border font-mono text-[11px] flex items-center gap-1 font-bold ${isBright ? 'bg-accent/15 border-accent/30 text-zinc-900' : 'bg-accent/15 border-accent/30 text-accent'
                                    }`}>
                                    <Zap size={10} className="text-accent" /> {getLocalizedPerfTier(hardwareProfile?.detectedTier || 'balanced').toUpperCase()}
                                </span>
                                {hardwareProfile?.isOnBattery && (
                                    <span className={`px-2 py-0.5 rounded border font-mono text-[11px] flex items-center gap-1 ${isBright ? 'bg-amber-500/10 border-black/[0.07] text-amber-700' : 'bg-amber-500/10 border-white/[0.06] text-amber-300'
                                        }`}>
                                        <BatteryCharging size={10} /> {t('cfg.engine.battery', null, 'Battery')}
                                    </span>
                                )}
                            </div>
                        </div>
                        <button
                            onClick={() => openModal('resources')}
                            className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition flex items-center gap-1.5 self-start sm:self-center cursor-pointer active:scale-95 ${isBright ? 'bg-black/[0.04] hover:bg-black/[0.08] text-zinc-800 border-black/[0.07]' : 'bg-white/[0.05] hover:bg-white/[0.1] text-white border-white/[0.06]'
                                }`}
                        >
                            <Activity size={12} className={isBright ? 'text-zinc-600' : 'text-zinc-300'} />
                            <span>{t('cfg.engine.taskManager', null, 'Task Manager')}</span>
                        </button>
                    </div>
                </div>

                {/* Performance Mode Selector */}
                <div className={`p-5 rounded-2xl border transition-all duration-200 space-y-4 ${isBright ? 'bg-black/[0.02] border-black/[0.07]' : 'bg-white/[0.02] border-white/[0.06]'
                    }`}>
                    <div className="flex items-center justify-between">
                        <div>
                            <h4 className={`text-sm font-semibold tracking-tight ${isBright ? 'text-zinc-900' : 'text-white'}`}>
                                {t('cfg.engine.scalingModeTitle', null, 'Performance Scaling Mode')}
                            </h4>
                            <p className={`text-xs mt-0.5 ${isBright ? 'text-zinc-500' : 'text-zinc-400'}`}>
                                {t('cfg.engine.scalingModeDesc', null, 'Dynamic CPU scaling, background tab hibernation, and visual blur fidelity.')}
                            </p>
                        </div>
                    </div>

                    {/* Spaces-Style Sliding Pill Switcher at Top of Card */}
                    <SlidingPillSwitcher
                        options={[
                            { id: 'auto', label: t('cfg.engine.pillAuto', null, 'Auto'), icon: Cpu },
                            { id: 'eco', label: t('cfg.engine.pillEco', null, 'Eco Saver'), icon: Feather },
                            { id: 'balanced', label: t('cfg.engine.pillBalanced', null, 'Balanced'), icon: GaugeCircle },
                            { id: 'ultra', label: t('cfg.engine.pillUltra', null, 'Ultra Speed'), icon: Rocket }
                        ]}
                        value={performanceMode || 'auto'}
                        onChange={(mode) => {
                            setPerformanceMode(mode);
                            showToast(t('cfg.engine.toastMode', { mode: getLocalizedPerfMode(mode) }, `Performance Mode: ${getLocalizedPerfMode(mode)}`));
                        }}
                        isBright={isBright}
                    />

                    {/* Unified Cards */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                        {[
                            {
                                id: 'auto',
                                title: t('cfg.engine.cardAutoTitle', null, 'Auto (Adaptive)'),
                                desc: t('cfg.engine.cardAutoDesc', { tier: getLocalizedPerfTier(activePerformanceTier || 'balanced').toUpperCase() }, `Dynamically scales based on hardware specs & battery power (${String(activePerformanceTier || 'balanced').toUpperCase()} active).`),
                                icon: Cpu
                            },
                            {
                                id: 'eco',
                                title: t('cfg.engine.cardEcoTitle', null, 'Eco / Low-End'),
                                desc: t('cfg.engine.cardEcoDesc', null, 'Aggressive 5-min tab sleep & clean flat dark styling (no GPU blur lag) for maximum battery & netbooks.'),
                                icon: Feather
                            },
                            {
                                id: 'balanced',
                                title: t('cfg.engine.cardBalancedTitle', null, 'Balanced'),
                                desc: t('cfg.engine.cardBalancedDesc', null, 'Standard 15-min tab sleep with full glassmorphism and optimal responsiveness for everyday multitasking.'),
                                icon: GaugeCircle
                            },
                            {
                                id: 'ultra',
                                title: t('cfg.engine.cardUltraTitle', null, 'Ultra Performance'),
                                desc: t('cfg.engine.cardUltraDesc', null, '30-min tab sleep, maximum frame rates and GPU pipeline throughput for high-end rigs.'),
                                icon: Rocket
                            }
                        ].map(mode => {
                            const isSelected = (performanceMode || 'auto') === mode.id;
                            const Icon = mode.icon;
                            return (
                                <div
                                    key={mode.id}
                                    onClick={() => {
                                        setPerformanceMode(mode.id);
                                        showToast(t('cfg.engine.toastMode', { mode: mode.title }, `Performance Mode: ${mode.title}`));
                                    }}
                                    className={`p-3.5 rounded-xl border transition-all cursor-pointer flex flex-col justify-between ${isSelected
                                            ? (isBright
                                                ? 'bg-accent/15 border-accent/40 text-zinc-900 shadow-sm'
                                                : 'bg-accent/10 border-accent/30 text-white shadow-sm')
                                            : (isBright
                                                ? 'bg-black/[0.02] hover:bg-black/[0.04] border-black/[0.06] text-zinc-700'
                                                : 'bg-white/[0.02] hover:bg-white/[0.035] border-white/[0.04] text-zinc-400 hover:text-zinc-200')
                                        }`}
                                >
                                    <div className="flex items-center justify-between mb-1.5">
                                        <div className="flex items-center gap-2">
                                            <Icon size={14} className={isSelected ? (isBright ? 'text-zinc-950 font-bold' : 'text-accent') : 'text-zinc-500'} />
                                            <span className={`font-semibold text-xs ${isSelected ? (isBright ? 'text-zinc-950 font-bold' : 'text-white') : (isBright ? 'text-zinc-700' : 'text-zinc-300')}`}>{mode.title}</span>
                                        </div>
                                        {isSelected && (
                                            <span className="w-1.5 h-1.5 rounded-full bg-accent shadow-[0_0_6px_var(--accent)]" />
                                        )}
                                    </div>
                                    <p className={`text-[11px] leading-snug ${isBright ? 'text-zinc-600' : 'text-zinc-400'}`}>{mode.desc}</p>
                                </div>
                            );
                        })}
                    </div>
                </div>
            </div>

            {/* Memory, Rendering & Flags */}
            <div className="space-y-3">
                <SectionHeader
                    icon={Cpu}
                    title={t('cfg.engine.memorySectionTitle', null, 'Memory, Rendering & Flags')}
                    description={t('cfg.engine.memorySectionDesc', null, 'Configure background tab hibernation, bfcache freezing, GPU acceleration, and experimental flags.')}
                />

                {/* Tab Memory Saver Inactivity Timeout */}
                <SettingCard
                    icon={Zap}
                    title={t('cfg.engine.sleepTimeoutTitle', null, 'Memory Saver Inactivity Timeout')}
                    description={t('cfg.engine.sleepTimeoutDesc', null, 'Automatically hibernate inactive tabs to zero RAM consumption. Audio, pinned tabs, and downloads are always immune.')}
                >
                    <CustomSelect
                        value={tabSleepTimeoutMinutes}
                        onChange={(val) => setTabSleepTimeoutMinutes(Number(val))}
                        isBright={isBright}
                        options={[
                            { value: 1, label: t('cfg.engine.timeout1m', null, '1 Minute'), badge: t('cfg.engine.badgeInstant', null, 'Instant') },
                            { value: 2, label: t('cfg.engine.timeout2m', null, '2 Minutes'), badge: t('cfg.engine.badgeUltraFast', null, 'Ultra Fast') },
                            { value: 5, label: t('cfg.engine.timeout5m', null, '5 Minutes'), badge: t('cfg.engine.badgeAggressive', null, 'Aggressive') },
                            { value: 15, label: t('cfg.engine.timeout15m', null, '15 Minutes'), badge: t('cfg.engine.badgeBalanced', null, 'Balanced') },
                            { value: 30, label: t('cfg.engine.timeout30m', null, '30 Minutes'), badge: t('cfg.engine.badgeRecommended', null, 'Recommended') },
                            { value: 60, label: t('cfg.engine.timeout1h', null, '1 Hour'), badge: t('cfg.engine.badgeRelaxed', null, 'Relaxed') },
                            { value: 120, label: t('cfg.engine.timeout2h', null, '2 Hours'), badge: t('cfg.engine.badgeExtended', null, 'Extended') },
                            { value: 240, label: t('cfg.engine.timeout4h', null, '4 Hours'), badge: t('cfg.engine.badgeConservative', null, 'Conservative') },
                            { value: 0, label: t('cfg.engine.timeoutNever', null, 'Never Hibernate'), badge: t('cfg.engine.badgeOff', null, 'Off') }
                        ]}
                    />
                </SettingCard>

                {/* Instant Back/Forward Cache (bfcache) */}
                <SettingCard
                    icon={History}
                    title={t('cfg.engine.bfcacheTitle', null, 'Instant Back/Forward Cache (bfcache)')}
                    description={
                        <div className="flex flex-col gap-1.5 mt-0.5">
                            <span>
                                {t('cfg.engine.bfcacheDesc', null, 'Freezes recently visited pages in high-speed RAM for instant, 0ms back/forward navigation without page reloads. Automatically scales with your active performance tier.')}
                            </span>
                            <div className="flex items-center gap-2 pt-0.5">
                                <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-medium border backdrop-blur-md transition-all duration-200 ${bfcacheEnabled === false
                                        ? (isBright ? 'bg-zinc-200/60 border-zinc-300 text-zinc-500' : 'bg-white/[0.04] border-white/10 text-zinc-400')
                                        : activePerformanceTier === 'eco'
                                            ? (isBright ? 'bg-zinc-200/70 border-zinc-300 text-zinc-600' : 'bg-zinc-500/15 border-zinc-500/30 text-zinc-400')
                                            : (isBright ? 'bg-accent/15 border-accent/30 text-zinc-900 font-semibold shadow-[0_1px_4px_var(--accent-20)]' : 'bg-accent/15 border-accent/30 text-accent font-semibold shadow-[0_0_12px_var(--accent-20)]')
                                    }`}>
                                    <span className={`w-1.5 h-1.5 rounded-full ${bfcacheEnabled === false
                                            ? 'bg-zinc-400'
                                            : activePerformanceTier === 'eco'
                                                ? 'bg-zinc-400'
                                                : 'bg-accent animate-pulse shadow-[0_0_6px_var(--accent)]'
                                        }`} />
                                    <span>
                                        {bfcacheEnabled === false
                                            ? t('cfg.engine.bfcacheDisabled', null, 'Cache Disabled')
                                            : activePerformanceTier === 'ultra'
                                                ? t('cfg.engine.bfcacheUltra', null, '6 Pages in RAM (Ultra)')
                                                : activePerformanceTier === 'eco'
                                                    ? t('cfg.engine.bfcacheEco', null, 'Paused in Eco')
                                                    : t('cfg.engine.bfcacheBalanced', null, '3 Pages in RAM (Balanced)')}
                                    </span>
                                </span>
                            </div>
                        </div>
                    }
                >
                    <SettingToggle
                        isChecked={bfcacheEnabled !== false}
                        onToggle={toggleBfcache}
                    />
                </SettingCard>

                {/* Reduce Visual Blurs on Eco Mode */}
                <SettingCard
                    icon={Feather}
                    title={t('cfg.engine.ecoVisualsTitle', null, 'Optimize Visuals in Eco Mode')}
                    description={t('cfg.engine.ecoVisualsDesc', null, 'Replace heavy GPU composite blur filters with solid dark translucent panels to ensure 60fps on integrated graphics.')}
                >
                    <SettingToggle
                        isChecked={reduceVisualsOnEco}
                        onToggle={() => setReduceVisualsOnEco(!reduceVisualsOnEco)}
                    />
                </SettingCard>

                <SettingCard icon={Cpu} title={t('cfg.engine.gpuAccelTitle', null, 'Hardware Acceleration (GPU)')} description={t('cfg.engine.gpuAccelDesc', null, 'Use GPU graphics hardware to render web pages and animations.')}>
                    <SettingToggle isChecked={!!settings.hardware} onToggle={() => toggleSetting('hardware')} />
                </SettingCard>

                <SettingCard icon={Sliders} title={t('cfg.engine.smoothScrollTitle', null, 'Smooth Momentum Scroll')} description={t('cfg.engine.smoothScrollDesc', null, 'Enable physical momentum scrolling on long web pages.')}>
                    <SettingToggle isChecked={!!settings.smooth} onToggle={() => toggleSetting('smooth')} />
                </SettingCard>

                {/* Experimental Flags Shortcut */}
                <SettingCard
                    icon={Flag}
                    title={t('cfg.engine.flagsTitle', null, 'Experimental Flags & Features')}
                    description={t('cfg.engine.flagsDesc', null, 'Configure advanced Chromium & QBrowse experimental flags.')}
                >
                    <button
                        onClick={() => {
                            closeModal();
                            const activeTab = useTabStore.getState().getActiveTab();
                            if (activeTab) {
                                useTabStore.getState().handleNavigateTab(activeTab.id, 'qbrowse://flags');
                            }
                        }}
                        className={`px-3 py-1.5 border font-medium rounded-lg text-xs transition cursor-pointer flex-shrink-0 active:scale-95 ${isBright ? 'bg-black/[0.04] hover:bg-black/[0.08] text-zinc-800 border-black/[0.07]' : 'bg-white/[0.05] hover:bg-white/[0.1] border-white/[0.06] text-white'
                            }`}
                    >
                        {t('cfg.engine.openFlagsBtn', null, 'Open Flags')}
                    </button>
                </SettingCard>
            </div>
        </div>
    );
}
