import React from 'react';
import {
    ArrowLeftRight, Calendar, Clock, Compass, History, Home, Laptop, Layers, Layout, Link2, ListOrdered, Maximize2, Minimize2, Monitor, RotateCcw, Search, Sidebar, Sliders, SlidersHorizontal, Sparkles, Square, XSquare
} from 'lucide-react';
import {
    SectionHeader, SettingCard, SettingToggle
} from '../settingsShared';
import SlidingPillSwitcher from '../../common/SlidingPillSwitcher';
import useUIStore from '../../../store/useUIStore';

export default function LayoutTab(props) {
    const {
        activeVaultExt,
        activeVaultName,
        applyVaultName,
        handleSetSidebarPosition,
        handleSetToolHubPosition,
        handleSetTopBarPosition,
        isBright,
        isFramelessMode,
        layoutSubTab,
        openStudio,
        osPlatform,
        setLayoutSubTab,
        setSettingValue,
        settings,
        showToast,
        sidebarPosition,
        t,
        toggleFramelessMode,
        toggleSetting,
        toolHubPosition,
        topBarPosition
    } = props;

    return (
        <div className="animate-tab-fade space-y-6">
            <div>
                <h3 className="text-2xl font-bold mb-1">{t('cfg.layout.title', null, 'Layout & Interface')}</h3>
                <p className={`text-xs ${isBright ? 'text-zinc-500' : 'text-zinc-400'}`}>
                    {t('cfg.layout.subtitle', null, 'Configure spatial dockings, window geometry, omnibox architecture, and toolbar controls.')}
                </p>
            </div>

            <SlidingPillSwitcher
                options={[
                    { id: 'panels', label: t('cfg.layout.subTabs.panels', null, 'Panels & Bars'), icon: Layout },
                    { id: 'window', label: t('cfg.layout.subTabs.window', null, 'Window & Style'), icon: Monitor },
                    { id: 'behavior', label: t('cfg.layout.subTabs.behavior', null, 'Behavior'), icon: Sliders }
                ]}
                value={layoutSubTab}
                onChange={setLayoutSubTab}
                isBright={isBright}
                size="sm"
            />

            {/* Spatial Positioning */}
            {layoutSubTab === 'panels' && (
                <>
                    <div className="space-y-3">
                        <SectionHeader
                            icon={Home}
                            title={t('home.customize.title', null, 'Home Screen')}
                            description={t('home.customize.settingsDesc', null, 'Customize the minimalistic Zen Home Screen clock, greeting, and quick links.')}
                        />
                        <SettingCard
                            icon={Clock}
                            title={t('home.customize.showClock', null, 'Show Clock')}
                            description={t('home.customize.clockDesc', null, 'Display the hero clock on empty space tabs.')}
                        >
                            <SettingToggle isChecked={settings.homeShowClock !== false} onToggle={() => setSettingValue('homeShowClock', settings.homeShowClock === false)} />
                        </SettingCard>
                        <SettingCard
                            icon={Calendar}
                            title={t('home.customize.showDate', null, 'Show Date')}
                            description={t('home.customize.dateDesc', null, 'Display the current date above the clock.')}
                        >
                            <SettingToggle isChecked={settings.homeShowDate !== false} onToggle={() => setSettingValue('homeShowDate', settings.homeShowDate === false)} />
                        </SettingCard>
                        <SettingCard
                            icon={Sparkles}
                            title={t('home.customize.greeting', null, 'Greeting / Motto')}
                            description={t('home.customize.greetingDesc', null, 'Show a subtle time-of-day greeting or custom note.')}
                        >
                            <SettingToggle isChecked={!!settings.homeShowGreeting} onToggle={() => toggleSetting('homeShowGreeting')} />
                        </SettingCard>
                        <SettingCard
                            icon={Link2}
                            title={t('home.customize.quickLinks', null, 'Quick Links')}
                            description={t('home.customize.quickLinksDesc', null, 'Show a minimalistic row of pinned sites below the search bar.')}
                        >
                            <SettingToggle isChecked={!!settings.homeShowQuickLinks} onToggle={() => toggleSetting('homeShowQuickLinks')} />
                        </SettingCard>
                    </div>

                    <div className="space-y-3">
                        <SectionHeader
                            icon={Compass}
                            title={t('cfg.layout.spatialTitle', null, 'Spatial Positioning')}
                            description={t('cfg.layout.spatialDesc', null, 'Dock primary bars, drawers, and vertical tabs across screen coordinates.')}
                        />

                        {/* Tab Layout (Sidebar vs Top */}
                        <SettingCard
                            icon={Layout}
                            title={t('cfg.layout.tabLayoutTitle', null, 'Tab Layout')}
                            description={t('cfg.layout.tabLayoutDesc', null, 'Keep tabs in the vertical sidebar or move them to a single-row top bar.')}
                        >
                            <div className={`relative flex items-center p-1 border rounded-full backdrop-blur-2xl transition-all shadow-xs ${isBright
                                    ? "bg-black/[0.04] border-black/10 shadow-[inset_0_1px_2px_rgba(0,0,0,0.04)]"
                                    : "bg-black/40 border-white/[0.08] shadow-[inset_0_1px_3px_rgba(0,0,0,0.4)]"
                                }`}>
                                <div
                                    className="absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-full bg-accent transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] shadow-[0_2px_10px_rgba(212,188,148,0.25)] pointer-events-none"
                                    style={{
                                        transform: (settings.tabLayout || 'sidebar') === 'top' ? 'translateX(100%)' : 'translateX(0)'
                                    }}
                                />
                                {[
                                    { id: 'sidebar', label: t('cfg.layout.tabLayouts.sidebar', null, 'Sidebar') },
                                    { id: 'top', label: t('cfg.layout.tabLayouts.top', null, 'Top') }
                                ].map(s => {
                                    const isSelected = (settings.tabLayout || 'sidebar') === s.id;
                                    return (
                                        <button
                                            key={s.id}
                                            type="button"
                                            onClick={() => {
                                                setSettingValue?.('tabLayout', s.id);
                                                showToast?.(s.id === 'top'
                                                    ? t('cfg.layout.toastTabLayoutTop', null, 'Switched to Top Tabs layout')
                                                    : t('cfg.layout.toastTabLayoutSidebar', null, 'Switched to Sidebar Tabs layout'));
                                            }}
                                            className={`relative z-10 flex-1 min-w-[92px] py-1.5 px-3 rounded-full text-xs font-semibold transition-all duration-200 cursor-pointer text-center select-none active:scale-95 flex items-center justify-center gap-1.5 ${isSelected
                                                    ? (isBright ? "text-zinc-950 font-bold" : "text-black font-bold")
                                                    : (isBright ? "text-zinc-600 hover:text-zinc-950" : "text-white/60 hover:text-white")
                                                }`}
                                        >
                                            <span>{s.label}</span>
                                        </button>
                                    );
                                })}
                            </div>
                        </SettingCard>

                        {/* Sidebar Mode */}
                        <SettingCard
                            icon={Sidebar}
                            title={t('cfg.layout.sidebarModeTitle', null, 'Sidebar Mode')}
                            description={(settings.tabLayout || 'sidebar') === 'top'
                                ? t('cfg.layout.sidebarModeTopHint', null, 'Sidebar is hidden while Top tab layout is active.')
                                : t('cfg.layout.sidebarModeDesc', null, 'Choose between Classic docked, Floating hover overlay, or Hidden.')}
                        >
                            <div className={`relative grid grid-cols-3 items-center p-1 border rounded-full backdrop-blur-2xl transition-all shadow-xs ${(settings.tabLayout || 'sidebar') === 'top' ? 'opacity-45 pointer-events-none' : ''
                                } ${isBright
                                    ? "bg-black/[0.04] border-black/10 shadow-[inset_0_1px_2px_rgba(0,0,0,0.04)]"
                                    : "bg-black/40 border-white/[0.08] shadow-[inset_0_1px_3px_rgba(0,0,0,0.4)]"
                                }`}>
                                {(() => {
                                    const modes = ['classic', 'floating', 'hidden'];
                                    const currentMode = settings.sidebarStyle || 'classic';
                                    const activeIdx = Math.max(0, modes.indexOf(currentMode));
                                    return (
                                        <div
                                            className="absolute top-1 bottom-1 left-1 w-[calc(33.3333%-2.67px)] rounded-full bg-accent transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] shadow-[0_2px_10px_rgba(212,188,148,0.25)] pointer-events-none"
                                            style={{ transform: `translateX(${activeIdx * 100}%)` }}
                                        />
                                    );
                                })()}
                                {[
                                    { id: 'classic', label: t('tools.studio.sidebarModes.classic', null, 'Classic') },
                                    { id: 'floating', label: t('tools.studio.sidebarModes.floating', null, 'Floating') },
                                    { id: 'hidden', label: t('tools.studio.sidebarModes.hidden', null, 'Hidden') }
                                ].map(m => {
                                    const isSelected = (settings.sidebarStyle || 'classic') === m.id;
                                    return (
                                        <button
                                            key={m.id}
                                            type="button"
                                            onClick={() => {
                                                setSettingValue?.('sidebarStyle', m.id);
                                                showToast?.(t('cfg.layout.toastSidebarMode', { mode: m.label }, `Sidebar mode: ${m.label}`));
                                            }}
                                            className={`relative z-10 py-1.5 px-2 rounded-full text-[11px] font-semibold transition-all duration-200 cursor-pointer text-center select-none active:scale-95 truncate ${isSelected
                                                    ? (isBright ? "text-zinc-950 font-bold" : "text-black font-bold")
                                                    : (isBright ? "text-zinc-600 hover:text-zinc-950" : "text-white/60 hover:text-white")
                                                }`}
                                        >
                                            <span>{m.label}</span>
                                        </button>
                                    );
                                })}
                            </div>
                        </SettingCard>

                        {/* Sidebar Position */}
                        <SettingCard
                            icon={Sidebar}
                            title={t('cfg.layout.sidebarPosTitle', null, 'Sidebar Position')}
                            description={t('cfg.layout.sidebarPosDesc', null, 'Dock workspace navigation and vertical tabs on the left or right edge.')}
                        >
                            <div className={`relative flex items-center p-1 border rounded-full backdrop-blur-2xl transition-all shadow-xs ${isBright
                                    ? "bg-black/[0.04] border-black/10 shadow-[inset_0_1px_2px_rgba(0,0,0,0.04)]"
                                    : "bg-black/40 border-white/[0.08] shadow-[inset_0_1px_3px_rgba(0,0,0,0.4)]"
                                }`}>
                                <div
                                    className="absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-full bg-accent transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] shadow-[0_2px_10px_rgba(212,188,148,0.25)] pointer-events-none"
                                    style={{
                                        transform: sidebarPosition === 'right' ? 'translateX(100%)' : 'translateX(0)'
                                    }}
                                />
                                {[
                                    { id: 'left', label: t('cfg.layout.pos.left', null, 'Left') },
                                    { id: 'right', label: t('cfg.layout.pos.right', null, 'Right') }
                                ].map(s => {
                                    const isSelected = sidebarPosition === s.id;
                                    return (
                                        <button
                                            key={s.id}
                                            type="button"
                                            onClick={() => handleSetSidebarPosition(s.id)}
                                            className={`relative z-10 flex-1 min-w-[78px] py-1.5 px-3 rounded-full text-xs font-semibold transition-all duration-200 cursor-pointer text-center select-none active:scale-95 flex items-center justify-center gap-1.5 ${isSelected
                                                    ? (isBright ? "text-zinc-950 font-bold" : "text-black font-bold")
                                                    : (isBright ? "text-zinc-600 hover:text-zinc-950" : "text-white/60 hover:text-white")
                                                }`}
                                        >
                                            <span>{s.label}</span>
                                        </button>
                                    );
                                })}
                            </div>
                        </SettingCard>

                        {/* Top Bar Position */}
                        <SettingCard
                            icon={Layout}
                            title={t('cfg.layout.topBarPosTitle', null, 'Top Bar Position')}
                            description={t('cfg.layout.topBarPosDesc', null, 'Position the omnibox address bar, navigation buttons, and tab controls.')}
                        >
                            <div className={`relative flex items-center p-1 border rounded-full backdrop-blur-2xl transition-all shadow-xs ${isBright
                                    ? "bg-black/[0.04] border-black/10 shadow-[inset_0_1px_2px_rgba(0,0,0,0.04)]"
                                    : "bg-black/40 border-white/[0.08] shadow-[inset_0_1px_3px_rgba(0,0,0,0.4)]"
                                }`}>
                                <div
                                    className="absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-full bg-accent transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] shadow-[0_2px_10px_rgba(212,188,148,0.25)] pointer-events-none"
                                    style={{
                                        transform: topBarPosition === 'bottom' ? 'translateX(100%)' : 'translateX(0)'
                                    }}
                                />
                                {[
                                    { id: 'top', label: t('cfg.layout.pos.top', null, 'Top') },
                                    { id: 'bottom', label: t('cfg.layout.pos.bottom', null, 'Bottom') }
                                ].map(s => {
                                    const isSelected = topBarPosition === s.id;
                                    return (
                                        <button
                                            key={s.id}
                                            type="button"
                                            onClick={() => handleSetTopBarPosition(s.id)}
                                            className={`relative z-10 flex-1 min-w-[78px] py-1.5 px-3 rounded-full text-xs font-semibold transition-all duration-200 cursor-pointer text-center select-none active:scale-95 flex items-center justify-center gap-1.5 ${isSelected
                                                    ? (isBright ? "text-zinc-950 font-bold" : "text-black font-bold")
                                                    : (isBright ? "text-zinc-600 hover:text-zinc-950" : "text-white/60 hover:text-white")
                                                }`}
                                        >
                                            <span>{s.label}</span>
                                        </button>
                                    );
                                })}
                            </div>
                        </SettingCard>

                        {/* Tool Hub Drawer */}
                        <SettingCard
                            icon={SlidersHorizontal}
                            title={t('cfg.layout.toolHubPosTitle', null, 'Tool Hub Drawer Position')}
                            description={applyVaultName(t('cfg.layout.toolHubPosDesc', null, 'Side panel dock for extensions, downloads, QVault, and AI assistant.'))}
                        >
                            <div className={`relative flex items-center p-1 border rounded-full backdrop-blur-2xl transition-all shadow-xs ${isBright
                                    ? "bg-black/[0.04] border-black/10 shadow-[inset_0_1px_2px_rgba(0,0,0,0.04)]"
                                    : "bg-black/40 border-white/[0.08] shadow-[inset_0_1px_3px_rgba(0,0,0,0.4)]"
                                }`}>
                                <div
                                    className="absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-full bg-accent transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] shadow-[0_2px_10px_rgba(212,188,148,0.25)] pointer-events-none"
                                    style={{
                                        transform: toolHubPosition === 'right' ? 'translateX(100%)' : 'translateX(0)'
                                    }}
                                />
                                {[
                                    { id: 'left', label: t('cfg.layout.pos.left', null, 'Left') },
                                    { id: 'right', label: t('cfg.layout.pos.right', null, 'Right') }
                                ].map(s => {
                                    const isSelected = toolHubPosition === s.id;
                                    return (
                                        <button
                                            key={s.id}
                                            type="button"
                                            onClick={() => handleSetToolHubPosition(s.id)}
                                            className={`relative z-10 flex-1 min-w-[78px] py-1.5 px-3 rounded-full text-xs font-semibold transition-all duration-200 cursor-pointer text-center select-none active:scale-95 flex items-center justify-center gap-1.5 ${isSelected
                                                    ? (isBright ? "text-zinc-950 font-bold" : "text-black font-bold")
                                                    : (isBright ? "text-zinc-600 hover:text-zinc-950" : "text-white/60 hover:text-white")
                                                }`}
                                        >
                                            <span>{s.label}</span>
                                        </button>
                                    );
                                })}
                            </div>
                        </SettingCard>
                        <p className={`text-[11px] px-1 -mt-1 font-mono ${isBright ? 'text-zinc-500' : 'text-zinc-400'}`}>
                            {t('cfg.layout.collisionNote', null, 'Note: If docked on the same side as the Sidebar, the Sidebar will automatically adjust to the opposite side to prevent interface collision.')}
                        </p>
                    </div>

                    {/* Preset Studio Launch Banner */}
                    <div className={`p-5 rounded-2xl border transition-all duration-300 relative overflow-hidden ${isBright
                            ? 'bg-black/[0.02] border-black/[0.07]'
                            : 'bg-white/[0.02] border-white/[0.06]'
                        }`}>
                        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 relative z-10">
                            <div className="flex items-center gap-3.5">
                                <div className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 border ${isBright
                                        ? 'bg-black/[0.04] text-zinc-900 border-black/[0.07]'
                                        : 'bg-accent/10 text-accent border-white/[0.06]'
                                    }`}>
                                    <Sliders size={20} strokeWidth={2.2} />
                                </div>
                                <div>
                                    <h4 className="text-sm font-bold tracking-tight">{t('cfg.layout.presetStudioBannerTitle', null, 'Preset Studio')}</h4>
                                    <p className={`text-xs mt-0.5 max-w-xl ${isBright ? 'text-zinc-600' : 'text-zinc-400'}`}>
                                        {t('cfg.layout.presetStudioBannerDesc', null, 'Craft, preview, and arrange custom spatial architectures with drag-and-drop live preview, custom docking slots, and preset duplication.')}
                                    </p>
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={() => openStudio()}
                                className="px-4 py-2 rounded-xl bg-accent text-zinc-950 font-bold text-xs flex items-center gap-2 transition cursor-pointer hover:brightness-105 active:scale-95 shadow-md shrink-0"
                            >
                                <Sliders size={14} strokeWidth={2.4} />
                                <span>{t('cfg.layout.launchPresetStudio', null, 'Launch Preset Studio')}</span>
                            </button>
                        </div>
                    </div>
                </>
            )}

            {/* Window & Bar Geometry */}
            {layoutSubTab === 'window' && (
                <div className="space-y-3">
                    <SectionHeader
                        icon={Laptop}
                        title={t('cfg.layout.geometryTitle', null, 'Window & Bar Geometry')}
                        description={t('cfg.layout.geometryDesc', null, 'Window frame geometry, omnibox presentation, and system window controls.')}
                    />

                    {/* 1. Window Frame Curvature */}
                    <SettingCard
                        icon={Square}
                        title={t('cfg.layout.curvatureTitle', null, 'Window Frame Curvature')}
                        description={t('cfg.layout.curvatureDesc', null, 'Adjust curvature across the main webview frame, sidebar, topbar, and elements (Default 20px, Cohesive 12px, Sharp 0px).')}
                    >
                        <div className={`relative flex items-center p-1 border rounded-full backdrop-blur-2xl transition-all shadow-xs ${isBright
                                ? "bg-black/[0.04] border-black/10 shadow-[inset_0_1px_2px_rgba(0,0,0,0.04)]"
                                : "bg-black/40 border-white/[0.08] shadow-[inset_0_1px_3px_rgba(0,0,0,0.4)]"
                            }`}>
                            <div
                                className="absolute top-1 bottom-1 left-1 w-[calc(33.333%-2.67px)] rounded-full bg-accent transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] shadow-[0_2px_10px_rgba(212,188,148,0.25)] pointer-events-none"
                                style={{
                                    transform: (settings.frameCurvature || "default") === "cohesive"
                                        ? "translateX(100%)"
                                        : (settings.frameCurvature || "default") === "square"
                                            ? "translateX(200%)"
                                            : "translateX(0%)"
                                }}
                            />
                            {[
                                { id: "default", label: t('cfg.layout.curvatureDefault', null, 'Default') },
                                { id: "cohesive", label: t('cfg.layout.curvatureCohesive', null, 'Cohesive') },
                                { id: "square", label: t('cfg.layout.curvatureSharp', null, 'Sharp') }
                            ].map(s => {
                                const isSelected = (settings.frameCurvature || "default") === s.id;
                                return (
                                    <button
                                        key={s.id}
                                        type="button"
                                        onClick={() => {
                                            setSettingValue("frameCurvature", s.id);
                                            setTimeout(() => window.dispatchEvent(new Event("resize")), 50);
                                        }}
                                        className={`relative z-10 flex-1 min-w-[78px] py-1.5 px-3 rounded-full text-xs font-semibold transition-all duration-200 cursor-pointer text-center select-none active:scale-95 flex items-center justify-center gap-1.5 ${isSelected
                                                ? (isBright ? "text-zinc-950 font-bold" : "text-black font-bold")
                                                : (isBright ? "text-zinc-600 hover:text-zinc-950" : "text-white/60 hover:text-white")
                                            }`}
                                    >
                                        <span>{s.label}</span>
                                    </button>
                                );
                            })}
                        </div>
                    </SettingCard>

                    {/* 2. Omnibox Display Profiles */}
                    <SettingCard
                        icon={Search}
                        title={t('cfg.layout.omniboxTitle', null, 'Omnibox Architecture')}
                        description={t('cfg.layout.omniboxDesc', null, 'Select the centered horizontal span and fluid focus expansion of the address bar.')}
                    >
                        <div className={`relative flex items-center p-1 border rounded-full backdrop-blur-2xl transition-all shadow-xs ${isBright
                                ? "bg-black/[0.04] border-black/10 shadow-[inset_0_1px_2px_rgba(0,0,0,0.04)]"
                                : "bg-black/40 border-white/[0.08] shadow-[inset_0_1px_3px_rgba(0,0,0,0.4)]"
                            }`}>
                            <div
                                className="absolute top-1 bottom-1 left-1 w-[calc(33.333%-2.67px)] rounded-full bg-accent transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] shadow-[0_2px_10px_rgba(212,188,148,0.25)] pointer-events-none"
                                style={{
                                    transform: (settings.omniboxStyle || "capsule") === "wide"
                                        ? "translateX(100%)"
                                        : (settings.omniboxStyle || "capsule") === "minimal"
                                            ? "translateX(200%)"
                                            : "translateX(0%)"
                                }}
                            />
                            {[
                                { id: "capsule", label: t('cfg.layout.omniboxCapsule', null, 'Capsule') },
                                { id: "wide", label: t('cfg.layout.omniboxWide', null, 'Wide') },
                                { id: "minimal", label: t('cfg.layout.omniboxMinimal', null, 'Minimal') }
                            ].map(s => {
                                const isSelected = (settings.omniboxStyle || "capsule") === s.id;
                                return (
                                    <button
                                        key={s.id}
                                        type="button"
                                        onClick={() => setSettingValue("omniboxStyle", s.id)}
                                        className={`relative z-10 flex-1 min-w-[78px] py-1.5 px-3 rounded-full text-xs font-semibold transition-all duration-200 cursor-pointer text-center select-none active:scale-95 flex items-center justify-center gap-1.5 ${isSelected
                                                ? (isBright ? "text-zinc-950 font-bold" : "text-black font-bold")
                                                : (isBright ? "text-zinc-600 hover:text-zinc-950" : "text-white/60 hover:text-white")
                                            }`}
                                    >
                                        <span>{s.label}</span>
                                    </button>
                                );
                            })}
                        </div>
                    </SettingCard>

                    {/* 3. Sidebar Tab Presentation Modes */}
                    <SettingCard
                        icon={Layers}
                        title={t('cfg.layout.tabPresentationTitle', null, 'Tab Presentation')}
                        description={t('cfg.layout.tabPresentationDesc', null, 'Switch between liquid glass pills, high-density minimal rows, or rich card tiles.')}
                    >
                        <div className={`relative flex items-center p-1 border rounded-full backdrop-blur-2xl transition-all shadow-xs ${isBright
                                ? "bg-black/[0.04] border-black/10 shadow-[inset_0_1px_2px_rgba(0,0,0,0.04)]"
                                : "bg-black/40 border-white/[0.08] shadow-[inset_0_1px_3px_rgba(0,0,0,0.4)]"
                            }`}>
                            <div
                                className="absolute top-1 bottom-1 left-1 w-[calc(33.333%-2.67px)] rounded-full bg-accent transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] shadow-[0_2px_10px_rgba(212,188,148,0.25)] pointer-events-none"
                                style={{
                                    transform: (settings.tabPresentation || "pills") === "compact"
                                        ? "translateX(100%)"
                                        : (settings.tabPresentation || "pills") === "cards"
                                            ? "translateX(200%)"
                                            : "translateX(0%)"
                                }}
                            />
                            {[
                                { id: "pills", label: t('cfg.layout.tabPills', null, 'Pills') },
                                { id: "compact", label: t('cfg.layout.tabCompact', null, 'Compact') },
                                { id: "cards", label: t('cfg.layout.tabCards', null, 'Cards') }
                            ].map(s => {
                                const isSelected = (settings.tabPresentation || "pills") === s.id;
                                return (
                                    <button
                                        key={s.id}
                                        type="button"
                                        onClick={() => setSettingValue("tabPresentation", s.id)}
                                        className={`relative z-10 flex-1 min-w-[78px] py-1.5 px-3 rounded-full text-xs font-semibold transition-all duration-200 cursor-pointer text-center select-none active:scale-95 flex items-center justify-center gap-1.5 ${isSelected
                                                ? (isBright ? "text-zinc-950 font-bold" : "text-black font-bold")
                                                : (isBright ? "text-zinc-600 hover:text-zinc-950" : "text-white/60 hover:text-white")
                                            }`}
                                    >
                                        <span>{s.label}</span>
                                    </button>
                                );
                            })}
                        </div>
                    </SettingCard>

                    {/* 4. Traffic Light & Window Button Styles */}
                    <SettingCard
                        icon={Laptop}
                        title={t('cfg.layout.windowControlsStyleTitle', null, 'Window Controls Style')}
                        description={t('cfg.layout.windowControlsStyleDesc', null, 'Choose macOS traffic dots, clean native Windows icons, or stealth minimal glyphs.')}
                    >
                        <div className={`relative flex items-center p-1 border rounded-full backdrop-blur-2xl transition-all shadow-xs ${isBright
                                ? "bg-black/[0.04] border-black/10 shadow-[inset_0_1px_2px_rgba(0,0,0,0.04)]"
                                : "bg-black/40 border-white/[0.08] shadow-[inset_0_1px_3px_rgba(0,0,0,0.4)]"
                            }`}>
                            <div
                                className="absolute top-1 bottom-1 left-1 w-[calc(33.333%-2.67px)] rounded-full bg-accent transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] shadow-[0_2px_10px_rgba(212,188,148,0.25)] pointer-events-none"
                                style={{
                                    transform: (settings.windowControlsStyle || "mac") === "windows"
                                        ? "translateX(100%)"
                                        : (settings.windowControlsStyle || "mac") === "minimal"
                                            ? "translateX(200%)"
                                            : "translateX(0%)"
                                }}
                            />
                            {[
                                { id: "mac", label: "macOS" },
                                { id: "windows", label: "Windows" },
                                { id: "minimal", label: t('cfg.layout.windowControlsMinimal', null, 'Minimal') }
                            ].map(s => {
                                const isSelected = (settings.windowControlsStyle || "mac") === s.id;
                                return (
                                    <button
                                        key={s.id}
                                        type="button"
                                        onClick={() => setSettingValue("windowControlsStyle", s.id)}
                                        className={`relative z-10 flex-1 min-w-[78px] py-1.5 px-3 rounded-full text-xs font-semibold transition-all duration-200 cursor-pointer text-center select-none active:scale-95 flex items-center justify-center gap-1.5 ${isSelected
                                                ? (isBright ? "text-zinc-950 font-bold" : "text-black font-bold")
                                                : (isBright ? "text-zinc-600 hover:text-zinc-950" : "text-white/60 hover:text-white")
                                            }`}
                                    >
                                        <span>{s.label}</span>
                                    </button>
                                );
                            })}
                        </div>
                    </SettingCard>

                    {/* 5. Window Controls Button Order */}
                    <SettingCard
                        icon={SlidersHorizontal}
                        title={t('cfg.layout.windowControlsLayoutTitle', null, 'Window Controls Layout')}
                        description={t('cfg.layout.windowControlsLayoutDesc', null, 'Smart Corner keeps Close at the outer screen edge. Or lock Close first (macOS) vs Minimize first (Windows).')}
                    >
                        <div className={`relative flex items-center p-1 border rounded-full backdrop-blur-2xl transition-all shadow-xs ${isBright
                                ? "bg-black/[0.04] border-black/10 shadow-[inset_0_1px_2px_rgba(0,0,0,0.04)]"
                                : "bg-black/40 border-white/[0.08] shadow-[inset_0_1px_3px_rgba(0,0,0,0.4)]"
                            }`}>
                            <div
                                className="absolute top-1 bottom-1 left-1 w-[calc(33.333%-2.67px)] rounded-full bg-accent transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] shadow-[0_2px_10px_rgba(212,188,148,0.25)] pointer-events-none"
                                style={{
                                    transform: (settings.windowControlsOrder || "auto") === "close-first"
                                        ? "translateX(100%)"
                                        : (settings.windowControlsOrder || "auto") === "minimize-first"
                                            ? "translateX(200%)"
                                            : "translateX(0%)"
                                }}
                            />
                            {[
                                { id: "auto", label: t('cfg.layout.orderAuto', null, 'Smart Corner') },
                                { id: "close-first", label: t('cfg.layout.orderCloseFirst', null, 'Close First') },
                                { id: "minimize-first", label: t('cfg.layout.orderMinimizeFirst', null, 'Minimize First') }
                            ].map(s => {
                                const isSelected = (settings.windowControlsOrder || "auto") === s.id;
                                return (
                                    <button
                                        key={s.id}
                                        type="button"
                                        onClick={() => setSettingValue("windowControlsOrder", s.id)}
                                        className={`relative z-10 flex-1 min-w-[78px] py-1.5 px-3 rounded-full text-xs font-semibold transition-all duration-200 cursor-pointer text-center select-none active:scale-95 flex items-center justify-center gap-1.5 ${isSelected
                                                ? (isBright ? "text-zinc-950 font-bold" : "text-black font-bold")
                                                : (isBright ? "text-zinc-600 hover:text-zinc-950" : "text-white/60 hover:text-white")
                                            }`}
                                    >
                                        <span>{s.label}</span>
                                    </button>
                                );
                            })}
                        </div>
                    </SettingCard>
                </div>
            )}

            {/* Toolbar & Extension Hub Icons (Panels & Bars) */}
            {layoutSubTab === 'panels' && (
                <div className="space-y-3">
                    <SectionHeader
                        icon={Sliders}
                        title={t('cfg.layout.toolbarSectionTitle', null, 'Toolbar & Controls')}
                        description={t('cfg.layout.toolbarSectionDesc', null, 'Toolbar quick access icons and interaction behaviors.')}
                    />

                    {/* Toolbar & Extensions Hub Quick Icons Card */}
                    <div className={`p-5 rounded-2xl border space-y-3 transition-all duration-200 ${isBright ? 'bg-black/[0.02] border-black/[0.07]' : 'bg-white/[0.02] border-white/[0.06]'
                        }`}>
                        <div className="flex items-center justify-between">
                            <div className="flex items-center gap-3">
                                <div className={`w-9 h-9 rounded-xl flex items-center justify-center border ${isBright ? 'bg-black/[0.04] text-accent border-black/[0.07]' : 'bg-accent/10 text-accent border-white/[0.06]'
                                    }`}>
                                    <SlidersHorizontal size={17} />
                                </div>
                                <div>
                                    <p className="font-semibold text-sm">{t('cfg.layout.hubIconsTitle', null, 'Toolbar & Extension Hub Icons')}</p>
                                    <p className={`text-xs mt-0.5 ${isBright ? 'text-zinc-500' : 'text-zinc-400'}`}>{t('cfg.layout.hubIconsDesc', null, 'Toggle quick-access buttons in the top bar. You can also right-click any icon in the toolbar to hide it.')}</p>
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={() => useUIStore.getState().resetTopBarIcons()}
                                className="text-xs text-accent hover:underline cursor-pointer"
                            >
                                {t('cfg.layout.restoreAll', null, 'Restore All')}
                            </button>
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2 pt-2">
                            {[
                                { id: 'splitview', label: t('cfg.layout.iconLabels.splitview', null, 'Split View') },
                                { id: 'theme', label: t('cfg.layout.iconLabels.theme', null, 'Theme Toggle') },
                                { id: 'shield', label: t('cfg.layout.iconLabels.shield', null, 'QShield Tracker') },
                                { id: 'media', label: t('cfg.layout.iconLabels.media', null, 'Media Player') },
                                { id: 'downloads', label: t('cfg.layout.iconLabels.downloads', null, 'Downloads') },
                                { id: 'tor', label: t('cfg.layout.iconLabels.tor', null, 'Tor Network') },
                                { id: 'vault', label: activeVaultExt ? activeVaultName : t('cfg.layout.iconLabels.vault', null, 'QVault Passwords') }
                            ].map(item => {
                                const isItemVisible = !(settings.hiddenTopBarIcons || []).includes(item.id);
                                return (
                                    <button
                                        key={item.id}
                                        type="button"
                                        onClick={() => useUIStore.getState().toggleTopBarIcon(item.id)}
                                        className={`flex items-center justify-between px-3 py-2 rounded-xl border text-xs font-medium transition-all cursor-pointer ${isItemVisible
                                                ? (isBright
                                                    ? 'bg-accent/15 border-accent/40 text-zinc-900 font-semibold shadow-xs'
                                                    : 'bg-accent/15 border-accent/35 text-white font-semibold shadow-xs')
                                                : (isBright
                                                    ? 'bg-black/[0.02] border-black/[0.06] text-zinc-400 hover:text-zinc-700'
                                                    : 'bg-white/[0.02] border-white/[0.04] text-white/40 hover:text-white/70')
                                            }`}
                                    >
                                        <span>{item.label}</span>
                                        <span className={`w-2 h-2 rounded-full transition-colors ${isItemVisible ? 'bg-accent shadow-[0_0_6px_var(--accent)]' : (isBright ? 'bg-black/20' : 'bg-white/20')}`} />
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                </div>
            )}

            {layoutSubTab === 'window' && (
                <div className="space-y-3">
                    <SettingCard icon={Monitor} title={t('cfg.layout.densityTitle', null, 'UI Density & Scale')} description={t('cfg.layout.densityDesc', null, 'Adjust spacing, padding, and tab density across navigation controls and sidebars.')}>
                        <div className={`relative flex items-center p-1 border rounded-full backdrop-blur-2xl transition-all shadow-xs ${isBright
                                ? 'bg-black/[0.04] border-black/10 shadow-[inset_0_1px_2px_rgba(0,0,0,0.04)]'
                                : 'bg-black/40 border-white/[0.08] shadow-[inset_0_1px_3px_rgba(0,0,0,0.4)]'
                            }`}>
                            <div
                                className="absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-full bg-accent transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] shadow-[0_2px_10px_rgba(212,188,148,0.25)] pointer-events-none"
                                style={{
                                    transform: (settings.uiScale || 'comfortable') === 'compact' ? 'translateX(0)' : 'translateX(100%)'
                                }}
                            />
                            {[
                                { id: 'compact', label: t('cfg.layout.densityCompact', null, 'Compact'), icon: Minimize2 },
                                { id: 'comfortable', label: t('cfg.layout.densityComfortable', null, 'Comfortable'), icon: Maximize2 }
                            ].map(s => {
                                const IconComp = s.icon;
                                const isSelected = (settings.uiScale || 'comfortable') === s.id;
                                return (
                                    <button
                                        key={s.id}
                                        type="button"
                                        onClick={() => {
                                            setSettingValue('uiScale', s.id);
                                            setTimeout(() => window.dispatchEvent(new Event('resize')), 50);
                                        }}
                                        className={`relative z-10 flex-1 min-w-[108px] py-1.5 px-3.5 rounded-full text-xs font-semibold transition-all duration-200 cursor-pointer text-center select-none active:scale-95 flex items-center justify-center gap-1.5 ${isSelected
                                                ? (isBright ? 'text-zinc-950 font-bold' : 'text-black font-bold')
                                                : (isBright ? 'text-zinc-600 hover:text-zinc-950' : 'text-white/60 hover:text-white')
                                            }`}
                                    >
                                        <IconComp size={12} strokeWidth={2.4} className={`transition-transform duration-200 ${isSelected ? 'scale-110' : 'opacity-65'}`} />
                                        <span>{s.label}</span>
                                    </button>
                                );
                            })}
                        </div>
                    </SettingCard>
                </div>
            )}

            {layoutSubTab === 'behavior' && (
                <div className="space-y-3">
                    <SettingCard
                        icon={ArrowLeftRight}
                        title={t('cfg.layout.touchpadSwipeTitle', null, 'Touchpad Swipe Navigation (Back / Forward)')}
                        description={t('cfg.layout.touchpadSwipeDesc', null, 'Swipe left or right with two fingers on your touchpad to navigate back and forward in page history.')}
                    >
                        <SettingToggle
                            isChecked={settings.touchpadSwipeNavigation !== false}
                            onToggle={() => toggleSetting('touchpadSwipeNavigation')}
                        />
                    </SettingCard>

                    {settings.touchpadSwipeNavigation !== false && (
                        <SettingCard
                            icon={ArrowLeftRight}
                            title={t('cfg.layout.invertTouchpadSwipeTitle', null, 'Invert Touchpad Swipe Direction')}
                            description={t('cfg.layout.invertTouchpadSwipeDesc', null, 'Flip two-finger Back/Forward direction if your touchpad uses non-natural horizontal scrolling.')}
                        >
                            <SettingToggle
                                isChecked={Boolean(settings.invertTouchpadSwipe)}
                                onToggle={() => toggleSetting('invertTouchpadSwipe')}
                            />
                        </SettingCard>
                    )}

                    <SettingCard
                        icon={Layers}
                        title={t('cfg.appearance.visualTabSwitcherTitle', null, 'Visual Tab Switcher (Ctrl+Tab)')}
                        description={
                            osPlatform === 'win32'
                                ? t('cfg.appearance.visualTabSwitcherDescWin', null, 'Show Windows-style card carousel overlay when pressing Ctrl+Tab. Disable for instant tab switching with zero overlay.')
                                : t('cfg.appearance.visualTabSwitcherDescOther', null, 'Show desktop card carousel overlay when pressing Ctrl+Tab. Disable for instant tab switching with zero overlay.')
                        }
                    >
                        <SettingToggle isChecked={settings.visualTabSwitcher !== false} onToggle={() => toggleSetting('visualTabSwitcher')} />
                    </SettingCard>

                    <SettingCard icon={ArrowLeftRight} title={t('cfg.layout.tabOrderTitle', null, 'Tab Switching Order (Ctrl+Tab)')} description={t('cfg.layout.tabOrderDesc', null, 'Choose whether Ctrl+Tab navigates by most recently used tabs or in sequential sidebar order.')}>
                        <div className={`relative flex items-center p-1 border rounded-full backdrop-blur-2xl transition-all shadow-xs ${isBright
                                ? 'bg-black/[0.04] border-black/10 shadow-[inset_0_1px_2px_rgba(0,0,0,0.04)]'
                                : 'bg-black/40 border-white/[0.08] shadow-[inset_0_1px_3px_rgba(0,0,0,0.4)]'
                            }`}>
                            <div
                                className="absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-full bg-accent transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] shadow-[0_2px_10px_rgba(212,188,148,0.25)] pointer-events-none"
                                style={{
                                    transform: (settings.tabSwitcherOrder || 'mru') === 'sidebar' ? 'translateX(100%)' : 'translateX(0)'
                                }}
                            />
                            {[
                                { id: 'mru', label: t('cfg.layout.tabOrderMru', null, 'Recently Used'), icon: History },
                                { id: 'sidebar', label: t('cfg.layout.tabOrderSidebar', null, 'Sidebar Order'), icon: ListOrdered }
                            ].map(s => {
                                const IconComp = s.icon;
                                const isSelected = (settings.tabSwitcherOrder || 'mru') === s.id;
                                return (
                                    <button
                                        key={s.id}
                                        type="button"
                                        onClick={() => setSettingValue('tabSwitcherOrder', s.id)}
                                        className={`relative z-10 flex-1 min-w-[115px] py-1.5 px-3.5 rounded-full text-xs font-semibold transition-all duration-200 cursor-pointer text-center select-none active:scale-95 flex items-center justify-center gap-1.5 ${isSelected
                                                ? (isBright ? 'text-zinc-950 font-bold' : 'text-black font-bold')
                                                : (isBright ? 'text-zinc-600 hover:text-zinc-950' : 'text-white/60 hover:text-white')
                                            }`}
                                    >
                                        <IconComp size={12} strokeWidth={2.4} className={`transition-transform duration-200 ${isSelected ? 'scale-110' : 'opacity-65'}`} />
                                        <span>{s.label}</span>
                                    </button>
                                );
                            })}
                        </div>
                    </SettingCard>

                    <SettingCard icon={RotateCcw} title={t('cfg.layout.restoreTabsTitle', null, 'Remember Open Websites on Close')} description={t('cfg.layout.restoreTabsDesc', null, 'Restore your previous open tabs and active workspace when reopening QBrowse. When off, QBrowse starts fresh with a New Tab.')}>
                        <SettingToggle isChecked={settings.restoreTabsOnStartup !== false} onToggle={() => toggleSetting('restoreTabsOnStartup')} />
                    </SettingCard>

                    <SettingCard icon={XSquare} title={t('cfg.layout.closeLastTabTitle', null, 'Close Window on Last Tab (Ctrl+W)')} description={t('cfg.layout.closeLastTabDesc', null, 'Close the browser window when pressing Ctrl+W with no open tabs or pinned tabs.')}>
                        <SettingToggle isChecked={settings.closeWindowOnLastTab !== false} onToggle={() => toggleSetting('closeWindowOnLastTab')} />
                    </SettingCard>

                    <SettingCard icon={Maximize2} title={t('cfg.layout.framelessModeTitle', null, 'Frameless / Zen Mode (Ctrl+Alt+F)')} description={t('cfg.layout.framelessModeDesc', null, 'Hide sidebar and top bar into edge-hover drawers without entering OS fullscreen.')}>
                        <SettingToggle
                            isChecked={isFramelessMode}
                            onToggle={() => {
                                const next = toggleFramelessMode();
                                showToast?.(
                                    next
                                        ? t('stores.shortcuts.framelessOn', null, 'Frameless Mode: On (Hover edges for bars)')
                                        : t('stores.shortcuts.framelessOff', null, 'Frameless Mode: Off')
                                );
                            }}
                        />
                    </SettingCard>
                </div>
            )}
        </div>
    );
}
