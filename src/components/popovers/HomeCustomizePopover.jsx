import React, { useEffect, useRef } from 'react';
import { SlidersHorizontal, RotateCcw, X, Clock, Calendar, Search, Sparkles, Link2 } from 'lucide-react';
import useUIStore from '../../store/useUIStore';
import { getLiquidGlassInlineStyle, getLiquidGlassSurfaceClasses, getLiquidGlassCardClasses } from '../common/ContextMenuProvider';
import { SlidingPillSwitcher } from '../common/SlidingPillSwitcher';
import { useTranslation } from '../../i18n/index';

const MiniSwitch = ({ checked, onToggle, isBright }) => (
    <button
        type="button"
        onClick={onToggle}
        className={`relative w-8 h-4.5 rounded-full border p-0.5 transition-colors duration-200 cursor-pointer flex items-center shrink-0 ${
            checked ? '' : (isBright ? 'bg-black/15 border-black/10' : 'bg-white/15 border-transparent')
        }`}
        style={checked ? { backgroundColor: 'var(--accent-switch-track, var(--accent))', borderColor: 'var(--accent-switch-border, transparent)' } : undefined}
    >
        <span
            className={`w-3.5 h-3.5 rounded-full shadow-xs ring-1 ring-black/10 transition-transform duration-200 ease-[cubic-bezier(0.34,1.56,0.64,1)] ${checked ? 'translate-x-[14px]' : 'translate-x-0'}`}
            style={{ backgroundColor: checked ? 'var(--accent-thumb, #ffffff)' : '#ffffff' }}
        />
    </button>
);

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

    if (!isOpen) return null;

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

    return (
        <div
            ref={panelRef}
            onClick={(e) => e.stopPropagation()}
            onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); }}
            style={getLiquidGlassInlineStyle(isBright)}
            className={`absolute bottom-14 right-5 w-80 max-w-[calc(100vw-32px)] max-h-[calc(100vh-120px)] flex flex-col rounded-3xl overflow-hidden z-[60] origin-bottom-right animate-pop-in select-none ${getLiquidGlassSurfaceClasses(isBright)}`}
        >
            {/* Header */}
            <div className={`flex items-center justify-between px-4 py-3 border-b ${isBright ? 'border-black/[0.08]' : 'border-white/[0.08]'}`}>
                <div className="flex items-center gap-2 min-w-0">
                    <div className={`w-7 h-7 rounded-full border flex items-center justify-center shrink-0 ${isBright ? 'bg-accent/15 border-accent/30 text-zinc-900' : 'bg-accent/15 border-accent/30 text-accent'}`}>
                        <SlidersHorizontal size={13} />
                    </div>
                    <span className="text-xs font-bold tracking-tight truncate">
                        {t('home.customize.title', null, 'Customize Home')}
                    </span>
                </div>
                <div className="flex items-center gap-1">
                    <button
                        type="button"
                        onClick={handleResetMinimal}
                        className={`p-1.5 rounded-full transition cursor-pointer ${isBright ? 'text-zinc-500 hover:text-zinc-900 hover:bg-black/[0.06]' : 'text-white/60 hover:text-white hover:bg-white/10'}`}
                        title={t('home.customize.reset', null, 'Reset Minimal')}
                    >
                        <RotateCcw size={12} />
                    </button>
                    <button
                        type="button"
                        onClick={onClose}
                        className={`p-1.5 rounded-full transition cursor-pointer ${isBright ? 'text-zinc-500 hover:text-zinc-900 hover:bg-black/[0.06]' : 'text-white/60 hover:text-white hover:bg-white/10'}`}
                        title={t('common.close', null, 'Close')}
                    >
                        <X size={13} />
                    </button>
                </div>
            </div>

            {/* Body */}
            <div className="p-3.5 space-y-3 overflow-y-auto">
                {/* Clock & Date Visibility */}
                <div className={`p-2.5 rounded-2xl border space-y-2.5 ${cardClass}`}>
                    <div className="flex items-center justify-between">
                        <span className="text-xs font-medium flex items-center gap-2">
                            <Clock size={12} className="text-accent" />
                            {t('home.customize.showClock', null, 'Show Clock')}
                        </span>
                        <MiniSwitch checked={showClock} onToggle={() => setSettingValue('homeShowClock', !showClock)} isBright={isBright} />
                    </div>
                    <div className="flex items-center justify-between">
                        <span className="text-xs font-medium flex items-center gap-2">
                            <Calendar size={12} className="text-accent" />
                            {t('home.customize.showDate', null, 'Show Date')}
                        </span>
                        <MiniSwitch checked={showDate} onToggle={() => setSettingValue('homeShowDate', !showDate)} isBright={isBright} />
                    </div>
                    {showClock && (
                        <>
                            <div className="flex items-center justify-between">
                                <span className={`text-[11px] font-medium ${isBright ? 'text-zinc-600' : 'text-white/70'}`}>
                                    {t('home.customize.showSeconds', null, 'Show Seconds')}
                                </span>
                                <MiniSwitch checked={showSeconds} onToggle={() => setSettingValue('homeClockShowSeconds', !showSeconds)} isBright={isBright} />
                            </div>
                            <SlidingPillSwitcher
                                size="xs"
                                isBright={isBright}
                                value={clockFormat}
                                onChange={(val) => setSettingValue('homeClockFormat', val)}
                                options={[
                                    { id: '24h', label: '24h' },
                                    { id: '12h', label: '12h' }
                                ]}
                            />
                            <SlidingPillSwitcher
                                size="xs"
                                isBright={isBright}
                                value={clockStyle}
                                onChange={(val) => setSettingValue('homeClockStyle', val)}
                                options={[
                                    { id: 'bold', label: t('home.customize.styleBold', null, 'Bold') },
                                    { id: 'minimal', label: t('home.customize.styleMinimal', null, 'Minimal') },
                                    { id: 'thin', label: t('home.customize.styleThin', null, 'Thin') },
                                    { id: 'compact', label: t('home.customize.styleCompact', null, 'Compact') }
                                ]}
                            />
                        </>
                    )}
                </div>

                {/* Alignment */}
                <div className={`p-2.5 rounded-2xl border space-y-2 ${cardClass}`}>
                    <div className={`text-[10px] font-mono uppercase tracking-wider font-bold ${isBright ? 'text-zinc-600' : 'text-white/60'}`}>
                        {t('home.customize.alignment', null, 'Vertical Position')}
                    </div>
                    <SlidingPillSwitcher
                        size="xs"
                        isBright={isBright}
                        value={verticalAlign}
                        onChange={(val) => setSettingValue('homeVerticalAlign', val)}
                        options={[
                            { id: 'upper', label: t('home.customize.alignUpper', null, 'Upper') },
                            { id: 'center', label: t('home.customize.alignCenter', null, 'Center') },
                            { id: 'lower', label: t('home.customize.alignLower', null, 'Lower') }
                        ]}
                    />
                </div>

                {/* Elements: Search, Greeting, Quick Links */}
                <div className={`p-2.5 rounded-2xl border space-y-2.5 ${cardClass}`}>
                    <div className="flex items-center justify-between">
                        <span className="text-xs font-medium flex items-center gap-2">
                            <Search size={12} className="text-accent" />
                            {t('home.customize.showSearchBar', null, 'Search Bar')}
                        </span>
                        <MiniSwitch checked={showSearchBar} onToggle={() => setSettingValue('homeShowSearchBar', !showSearchBar)} isBright={isBright} />
                    </div>
                    <div className="flex items-center justify-between">
                        <span className="text-xs font-medium flex items-center gap-2">
                            <Sparkles size={12} className="text-accent" />
                            {t('home.customize.greeting', null, 'Greeting / Motto')}
                        </span>
                        <MiniSwitch checked={showGreeting} onToggle={() => setSettingValue('homeShowGreeting', !showGreeting)} isBright={isBright} />
                    </div>
                    {showGreeting && (
                        <div className="space-y-2 pt-0.5">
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
                                    maxLength={80}
                                    value={customMotto}
                                    onChange={(e) => setSettingValue('homeCustomMotto', e.target.value)}
                                    placeholder={t('home.customize.mottoPlaceholder', null, 'Enter subtle motto or note...')}
                                    className={`w-full h-8 rounded-full px-3 text-xs outline-none border transition ${
                                        isBright
                                            ? 'bg-black/[0.04] border-black/10 focus:border-accent text-zinc-900 placeholder:text-zinc-400'
                                            : 'bg-black/30 border-white/10 focus:border-accent text-white placeholder:text-white/40'
                                    }`}
                                />
                            )}
                        </div>
                    )}
                    <div className="flex items-center justify-between">
                        <span className="text-xs font-medium flex items-center gap-2">
                            <Link2 size={12} className="text-accent" />
                            {t('home.customize.quickLinks', null, 'Quick Links')}
                        </span>
                        <MiniSwitch checked={showQuickLinks} onToggle={() => setSettingValue('homeShowQuickLinks', !showQuickLinks)} isBright={isBright} />
                    </div>
                </div>
            </div>
        </div>
    );
}
