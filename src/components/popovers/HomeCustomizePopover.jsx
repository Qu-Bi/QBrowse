import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
    SlidersHorizontal, RotateCcw, X, Clock, Calendar, Search,
    Sparkles, Link2, Check, Type, LayoutTemplate, AlignVerticalJustifyStart,
    AlignVerticalJustifyCenter, AlignVerticalJustifyEnd
} from 'lucide-react';
import useUIStore from '../../store/useUIStore';
import { getLiquidGlassInlineStyle, getLiquidGlassSurfaceClasses, getLiquidGlassCardClasses } from '../common/ContextMenuProvider';
import { SlidingPillSwitcher } from '../common/SlidingPillSwitcher';
import { useTranslation } from '../../i18n/index';

const HOME_PRESETS = [
    {
        id: 'zen',
        label: 'Zen Minimal',
        desc: 'Clock & search',
        wireframe: { top: false, clock: true, bar: true, links: false, center: false },
        values: {
            homeShowClock: true,
            homeShowDate: true,
            homeShowSearchBar: true,
            homeClockFormat: '24h',
            homeClockShowSeconds: false,
            homeClockStyle: 'bold',
            homeVerticalAlign: 'upper',
            homeShowGreeting: false,
            homeShowQuickLinks: false
        }
    },
    {
        id: 'focus',
        label: 'Clean Focus',
        desc: 'Type to URL bar',
        wireframe: { top: false, clock: true, bar: false, links: false, center: true },
        values: {
            homeShowClock: true,
            homeShowDate: false,
            homeShowSearchBar: false,
            homeClockStyle: 'thin',
            homeVerticalAlign: 'center',
            homeShowGreeting: true,
            homeGreetingMode: 'auto',
            homeShowQuickLinks: false
        }
    },
    {
        id: 'dashboard',
        label: 'Dashboard',
        desc: 'Quick links & all',
        wireframe: { top: true, clock: true, bar: true, links: true, center: false },
        values: {
            homeShowClock: true,
            homeShowDate: true,
            homeShowSearchBar: true,
            homeClockStyle: 'compact',
            homeVerticalAlign: 'upper',
            homeShowGreeting: true,
            homeGreetingMode: 'auto',
            homeShowQuickLinks: true
        }
    },
    {
        id: 'canvas',
        label: 'Pure Canvas',
        desc: 'Wallpaper only',
        wireframe: { top: false, clock: false, bar: false, links: false, center: true },
        values: {
            homeShowClock: false,
            homeShowDate: false,
            homeShowSearchBar: false,
            homeShowGreeting: false,
            homeShowQuickLinks: false
        }
    }
];

const CLOCK_STYLES = [
    { id: 'bold', label: 'Bold', sampleClass: 'font-extrabold tracking-tight text-lg' },
    { id: 'minimal', label: 'Minimal', sampleClass: 'font-semibold tracking-normal text-base' },
    { id: 'thin', label: 'Thin', sampleClass: 'font-extralight tracking-wide text-lg' },
    { id: 'compact', label: 'Compact', sampleClass: 'font-bold tracking-tight text-sm' }
];

function ElementTile({ icon: Icon, label, subtitle, active, onClick, isBright }) {
    return (
        <button
            type="button"
            onClick={onClick}
            className={`group relative p-2.5 rounded-2xl border text-left transition-all duration-200 cursor-pointer flex items-start justify-between gap-2 active:scale-[0.98] ${
                active
                    ? (isBright
                        ? 'bg-accent/15 border-accent/55 shadow-[0_6px_18px_-6px_var(--accent-30)] text-zinc-950'
                        : 'bg-accent/15 border-accent/50 shadow-[0_6px_22px_-6px_var(--accent-30)] text-white')
                    : (isBright
                        ? 'bg-black/[0.03] hover:bg-black/[0.06] border-black/[0.07] text-zinc-700'
                        : 'bg-white/[0.04] hover:bg-white/[0.08] border-white/[0.08] text-white/75')
            }`}
        >
            <div className="flex items-start gap-2 min-w-0">
                <div className={`w-7 h-7 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                    active
                        ? 'bg-accent text-zinc-950'
                        : (isBright ? 'bg-black/[0.06] text-zinc-600' : 'bg-white/[0.08] text-white/60')
                }`}>
                    <Icon size={13} strokeWidth={2.2} />
                </div>
                <div className="min-w-0">
                    <div className="text-[11px] font-semibold leading-tight truncate">{label}</div>
                    {subtitle && (
                        <div className={`text-[9.5px] leading-tight mt-0.5 truncate ${
                            isBright ? 'text-zinc-500' : 'text-white/45'
                        }`}>
                            {subtitle}
                        </div>
                    )}
                </div>
            </div>
            <div className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 mt-0.5 transition-all ${
                active
                    ? 'bg-accent border-accent text-zinc-950'
                    : (isBright ? 'border-black/15 bg-white/50' : 'border-white/20 bg-white/5')
            }`}>
                {active && <Check size={9} strokeWidth={3} />}
            </div>
        </button>
    );
}

function PresetWireframe({ wireframe, isBright, isActive }) {
    const lineColor = isActive
        ? 'bg-accent'
        : (isBright ? 'bg-zinc-500/45' : 'bg-white/45');
    return (
        <div className={`w-full h-9 rounded-lg border flex flex-col px-2 py-1.5 gap-1 ${
            wireframe.center ? 'justify-center items-center' : 'justify-start items-center'
        } ${
            isBright ? 'bg-black/[0.04] border-black/[0.08]' : 'bg-black/30 border-white/[0.08]'
        }`}>
            {wireframe.clock && <div className={`w-6 h-1.5 rounded-full ${lineColor}`} />}
            {wireframe.bar && <div className={`w-10 h-1.5 rounded-full opacity-75 ${lineColor}`} />}
            {wireframe.links && (
                <div className="flex gap-1 mt-0.5">
                    <span className={`w-1.5 h-1.5 rounded-full opacity-60 ${lineColor}`} />
                    <span className={`w-1.5 h-1.5 rounded-full opacity-60 ${lineColor}`} />
                    <span className={`w-1.5 h-1.5 rounded-full opacity-60 ${lineColor}`} />
                </div>
            )}
            {!wireframe.clock && !wireframe.bar && !wireframe.links && (
                <div className={`w-3 h-3 rounded-full opacity-25 ${lineColor}`} />
            )}
        </div>
    );
}

export default function HomeCustomizePopover({ isOpen, onClose, isBright }) {
    const { t } = useTranslation();
    const settings = useUIStore((state) => state.settings) || {};
    const setSettingValue = useUIStore((state) => state.setSettingValue);
    const setSettingsBatch = useUIStore((state) => state.setSettingsBatch);
    const panelRef = useRef(null);

    useEffect(() => {
        if (!isOpen) return undefined;
        const onKeyDown = (e) => {
            if (e.key === 'Escape') {
                e.preventDefault();
                onClose?.();
            }
        };
        const onMouseDown = (e) => {
            if (e.target?.closest?.('[data-home-customize-trigger]')) return;
            if (panelRef.current && !panelRef.current.contains(e.target)) {
                onClose?.();
            }
        };
        window.addEventListener('keydown', onKeyDown);
        window.addEventListener('mousedown', onMouseDown, true);
        return () => {
            window.removeEventListener('keydown', onKeyDown);
            window.removeEventListener('mousedown', onMouseDown, true);
        };
    }, [isOpen, onClose]);

    if (!isOpen || typeof document === 'undefined') return null;

    const showClock = settings.homeShowClock !== false;
    const showDate = settings.homeShowDate !== false;
    const showSearchBar = settings.homeShowSearchBar !== false;
    const clockFormat = settings.homeClockFormat || '24h';
    const showSeconds = Boolean(settings.homeClockShowSeconds);
    const clockStyle = settings.homeClockStyle || 'bold';
    const verticalAlign = settings.homeVerticalAlign || 'upper';
    const showGreeting = Boolean(settings.homeShowGreeting);
    const greetingMode = settings.homeGreetingMode || 'auto';
    const customMotto = settings.homeCustomMotto || '';
    const showQuickLinks = Boolean(settings.homeShowQuickLinks);

    const isPresetActive = (preset) => {
        const v = preset.values;
        return (
            showClock === v.homeShowClock &&
            showDate === v.homeShowDate &&
            showSearchBar === v.homeShowSearchBar &&
            showGreeting === v.homeShowGreeting &&
            showQuickLinks === v.homeShowQuickLinks &&
            (!v.homeClockStyle || clockStyle === v.homeClockStyle) &&
            (!v.homeVerticalAlign || verticalAlign === v.homeVerticalAlign)
        );
    };

    const handleResetMinimal = () => {
        setSettingsBatch({
            homeShowClock: true,
            homeShowDate: true,
            homeShowSearchBar: true,
            homeClockFormat: '24h',
            homeClockShowSeconds: false,
            homeClockStyle: 'bold',
            homeVerticalAlign: 'upper',
            homeShowGreeting: false,
            homeGreetingMode: 'auto',
            homeCustomMotto: '',
            homeShowQuickLinks: false
        });
    };

    const cardClass = getLiquidGlassCardClasses(isBright);
    const sectionLabelClass = `text-[10px] font-bold uppercase tracking-wider px-0.5 flex items-center gap-1.5 ${
        isBright ? 'text-zinc-500' : 'text-white/45'
    }`;

    return createPortal(
        <div
            ref={panelRef}
            onClick={(e) => e.stopPropagation()}
            onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); }}
            style={getLiquidGlassInlineStyle(isBright)}
            className={`fixed bottom-16 right-5 w-[392px] max-w-[calc(100vw-28px)] max-h-[calc(100vh-110px)] flex flex-col rounded-[28px] overflow-hidden z-[9500] origin-bottom-right animate-pop-in select-none ${getLiquidGlassSurfaceClasses(isBright)}`}
        >
            {/* Header */}
            <div className={`flex items-center justify-between px-4 py-3.5 border-b ${isBright ? 'border-black/[0.08]' : 'border-white/[0.08]'}`}>
                <div className="flex items-center gap-2.5 min-w-0">
                    <div className={`w-8 h-8 rounded-2xl border flex items-center justify-center shrink-0 ${
                        isBright ? 'bg-accent/15 border-accent/35 text-zinc-900' : 'bg-accent/15 border-accent/35 text-accent'
                    }`}>
                        <SlidersHorizontal size={14} />
                    </div>
                    <div className="min-w-0">
                        <div className={`text-xs font-bold tracking-tight truncate ${isBright ? 'text-zinc-950' : 'text-white'}`}>
                            {t('home.customize.title', null, 'Home Studio')}
                        </div>
                        <div className={`text-[10px] truncate ${isBright ? 'text-zinc-500' : 'text-white/50'}`}>
                            {t('home.customize.subtitle', null, 'Shape your New Tab experience')}
                        </div>
                    </div>
                </div>
                <div className="flex items-center gap-1">
                    <button
                        type="button"
                        onClick={handleResetMinimal}
                        className={`w-7 h-7 rounded-full flex items-center justify-center transition cursor-pointer ${
                            isBright ? 'text-zinc-500 hover:text-zinc-900 hover:bg-black/[0.06]' : 'text-white/60 hover:text-white hover:bg-white/10'
                        }`}
                        title={t('home.customize.reset', null, 'Reset Minimal')}
                    >
                        <RotateCcw size={13} />
                    </button>
                    <button
                        type="button"
                        onClick={onClose}
                        className={`w-7 h-7 rounded-full flex items-center justify-center transition cursor-pointer ${
                            isBright ? 'text-zinc-500 hover:text-zinc-900 hover:bg-black/[0.06]' : 'text-white/60 hover:text-white hover:bg-white/10'
                        }`}
                        title={t('common.close', null, 'Close')}
                    >
                        <X size={14} />
                    </button>
                </div>
            </div>

            {/* Body */}
            <div className="p-4 space-y-4 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {/* 1-Click Presets */}
                <div className="space-y-2">
                    <div className={sectionLabelClass}>
                        <LayoutTemplate size={11} className="text-accent" />
                        <span>{t('home.customize.presets', null, 'Layout Presets')}</span>
                    </div>
                    <div className="grid grid-cols-4 gap-2">
                        {HOME_PRESETS.map((preset) => {
                            const active = isPresetActive(preset);
                            return (
                                <button
                                    key={preset.id}
                                    type="button"
                                    onClick={() => setSettingsBatch(preset.values)}
                                    className={`p-1.5 rounded-2xl border flex flex-col gap-1.5 text-center transition-all cursor-pointer active:scale-95 ${
                                        active
                                            ? 'bg-accent/15 border-accent/60 shadow-[0_4px_16px_-6px_var(--accent-35)]'
                                            : (isBright
                                                ? 'bg-black/[0.025] hover:bg-black/[0.05] border-black/[0.07]'
                                                : 'bg-white/[0.03] hover:bg-white/[0.07] border-white/[0.08]')
                                    }`}
                                >
                                    <PresetWireframe wireframe={preset.wireframe} isBright={isBright} isActive={active} />
                                    <span className={`text-[9.5px] font-semibold leading-tight truncate ${
                                        active
                                            ? (isBright ? 'text-zinc-950' : 'text-accent')
                                            : (isBright ? 'text-zinc-700' : 'text-white/75')
                                    }`}>
                                        {preset.label.split(' ')[0]}
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                </div>

                {/* Elements Grid */}
                <div className="space-y-2">
                    <div className={sectionLabelClass}>
                        <Sparkles size={11} className="text-accent" />
                        <span>{t('home.customize.elements', null, 'Elements')}</span>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                        <ElementTile
                            icon={Clock}
                            label={t('home.customize.showClock', null, 'Clock')}
                            subtitle={showClock ? `${clockFormat.toUpperCase()}${showSeconds ? ' + sec' : ''}` : 'Hidden'}
                            active={showClock}
                            onClick={() => setSettingValue('homeShowClock', !showClock)}
                            isBright={isBright}
                        />
                        <ElementTile
                            icon={Calendar}
                            label={t('home.customize.showDate', null, 'Date')}
                            subtitle={showDate ? 'Visible' : 'Hidden'}
                            active={showDate}
                            onClick={() => setSettingValue('homeShowDate', !showDate)}
                            isBright={isBright}
                        />
                        <ElementTile
                            icon={Search}
                            label={t('home.customize.showSearchBar', null, 'Search Bar')}
                            subtitle={showSearchBar ? 'Centered pill' : 'Type → URL bar'}
                            active={showSearchBar}
                            onClick={() => setSettingValue('homeShowSearchBar', !showSearchBar)}
                            isBright={isBright}
                        />
                        <ElementTile
                            icon={Link2}
                            label={t('home.customize.quickLinks', null, 'Quick Links')}
                            subtitle={showQuickLinks ? 'Shortcuts row' : 'Hidden'}
                            active={showQuickLinks}
                            onClick={() => setSettingValue('homeShowQuickLinks', !showQuickLinks)}
                            isBright={isBright}
                        />
                    </div>
                    <ElementTile
                        icon={Type}
                        label={t('home.customize.greeting', null, 'Greeting / Motto')}
                        subtitle={showGreeting ? (greetingMode === 'custom' ? (customMotto || 'Custom text') : 'Time-based greeting') : 'Show a subtle greeting or custom line'}
                        active={showGreeting}
                        onClick={() => setSettingValue('homeShowGreeting', !showGreeting)}
                        isBright={isBright}
                    />
                    {showGreeting && (
                        <div className={`p-2.5 rounded-2xl border space-y-2 animate-slide-down-fade ${cardClass}`}>
                            <SlidingPillSwitcher
                                size="xs"
                                isBright={isBright}
                                value={greetingMode}
                                onChange={(val) => setSettingValue('homeGreetingMode', val)}
                                options={[
                                    { id: 'auto', label: t('home.customize.greetingAuto', null, 'Auto') },
                                    { id: 'custom', label: t('home.customize.greetingCustom', null, 'Custom') }
                                ]}
                            />
                            {greetingMode === 'custom' && (
                                <input
                                    type="text"
                                    value={customMotto}
                                    onChange={(e) => setSettingValue('homeCustomMotto', e.target.value)}
                                    placeholder={t('home.customize.mottoPlaceholder', null, 'Write a motto or reminder...')}
                                    className={`w-full h-8 px-3 rounded-xl border text-xs outline-none transition-colors ${
                                        isBright
                                            ? 'bg-white/70 border-black/10 text-zinc-900 placeholder-zinc-400 focus:border-accent'
                                            : 'bg-black/30 border-white/10 text-white placeholder-white/40 focus:border-accent'
                                    }`}
                                />
                            )}
                        </div>
                    )}
                </div>

                {/* Clock Typography */}
                {showClock && (
                    <div className="space-y-2 animate-fade-in">
                        <div className="flex items-center justify-between">
                            <div className={sectionLabelClass}>
                                <Clock size={11} className="text-accent" />
                                <span>{t('home.customize.clockStyle', null, 'Clock Style')}</span>
                            </div>
                            <div className="flex items-center gap-1.5">
                                <button
                                    type="button"
                                    onClick={() => setSettingValue('homeClockFormat', clockFormat === '24h' ? '12h' : '24h')}
                                    className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold border cursor-pointer transition ${
                                        isBright
                                            ? 'bg-black/[0.04] hover:bg-black/[0.08] border-black/10 text-zinc-700'
                                            : 'bg-white/[0.06] hover:bg-white/[0.12] border-white/10 text-white/80'
                                    }`}
                                >
                                    {clockFormat.toUpperCase()}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setSettingValue('homeClockShowSeconds', !showSeconds)}
                                    className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold border cursor-pointer transition ${
                                        showSeconds
                                            ? 'bg-accent/20 border-accent/50 text-accent'
                                            : (isBright
                                                ? 'bg-black/[0.04] hover:bg-black/[0.08] border-black/10 text-zinc-500'
                                                : 'bg-white/[0.04] hover:bg-white/[0.08] border-white/10 text-white/50')
                                    }`}
                                >
                                    :sec
                                </button>
                            </div>
                        </div>
                        <div className="grid grid-cols-4 gap-2">
                            {CLOCK_STYLES.map((st) => {
                                const active = clockStyle === st.id;
                                return (
                                    <button
                                        key={st.id}
                                        type="button"
                                        onClick={() => setSettingValue('homeClockStyle', st.id)}
                                        className={`py-2 px-1 rounded-2xl border flex flex-col items-center justify-center gap-0.5 transition-all cursor-pointer active:scale-95 ${
                                            active
                                                ? 'bg-accent/15 border-accent/60 shadow-[0_4px_14px_-6px_var(--accent-35)]'
                                                : (isBright
                                                    ? 'bg-black/[0.025] hover:bg-black/[0.05] border-black/[0.07]'
                                                    : 'bg-white/[0.03] hover:bg-white/[0.07] border-white/[0.08]')
                                        }`}
                                    >
                                        <span className={`leading-none tabular-nums ${st.sampleClass} ${
                                            active
                                                ? (isBright ? 'text-zinc-950' : 'text-accent')
                                                : (isBright ? 'text-zinc-800' : 'text-white/85')
                                        }`}>
                                            12:34
                                        </span>
                                        <span className={`text-[9px] font-medium ${isBright ? 'text-zinc-500' : 'text-white/45'}`}>
                                            {st.label}
                                        </span>
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                )}

                {/* Vertical Position */}
                <div className="space-y-2">
                    <div className={sectionLabelClass}>
                        <AlignVerticalJustifyCenter size={11} className="text-accent" />
                        <span>{t('home.customize.position', null, 'Vertical Position')}</span>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                        {[
                            { id: 'upper', label: t('home.customize.posUpper', null, 'Upper'), icon: AlignVerticalJustifyStart },
                            { id: 'center', label: t('home.customize.posCenter', null, 'Center'), icon: AlignVerticalJustifyCenter },
                            { id: 'lower', label: t('home.customize.posLower', null, 'Lower'), icon: AlignVerticalJustifyEnd }
                        ].map((pos) => {
                            const PosIcon = pos.icon;
                            const active = verticalAlign === pos.id;
                            return (
                                <button
                                    key={pos.id}
                                    type="button"
                                    onClick={() => setSettingValue('homeVerticalAlign', pos.id)}
                                    className={`py-2 px-2.5 rounded-2xl border flex items-center justify-center gap-1.5 text-[11px] font-semibold transition-all cursor-pointer active:scale-95 ${
                                        active
                                            ? 'bg-accent/15 border-accent/60 text-accent shadow-[0_4px_14px_-6px_var(--accent-35)]'
                                            : (isBright
                                                ? 'bg-black/[0.025] hover:bg-black/[0.05] border-black/[0.07] text-zinc-600'
                                                : 'bg-white/[0.03] hover:bg-white/[0.07] border-white/[0.08] text-white/65')
                                    }`}
                                >
                                    <PosIcon size={12} />
                                    <span className={active && isBright ? 'text-zinc-950' : ''}>{pos.label}</span>
                                </button>
                            );
                        })}
                    </div>
                </div>
            </div>
        </div>,
        document.getElementById('root') || document.body
    );
}
