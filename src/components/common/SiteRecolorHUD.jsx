import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Palette, Pipette, Check, RotateCcw, Undo2, Trash2, X, Layers, Target, Sliders, ChevronRight } from 'lucide-react';
import useUIStore from '../../store/useUIStore';
import useTabStore from '../../store/useTabStore';
import { extractDomain } from '../../store/useVaultStore';
import SlidingPillSwitcher from './SlidingPillSwitcher';
import ColorPalettePicker from './ColorPalettePicker';
import { getLiquidGlassInlineStyle, getLiquidGlassSurfaceClasses } from './ContextMenuProvider';
import { useTranslation } from '../../i18n/index';

const THEME_SWATCHES = [
    { label: 'Blush', hex: '#f472b6' },
    { label: 'Rose', hex: '#fb7185' },
    { label: 'Berry', hex: '#ec4899' },
    { label: 'Orchid', hex: '#c084fc' },
    { label: 'Sky', hex: '#38bdf8' },
    { label: 'Mint', hex: '#34d399' },
    { label: 'Peach', hex: '#fb923c' },
    { label: 'Sand', hex: '#d4bc94' }
];

const MINI_ELEMENT_SWATCHES = ['#f472b6', '#ec4899', '#fdf2f8', '#831843', '#c084fc', '#1e1b2e', '#ffffff', '#12131a'];

function GlassSlider({ label, value, min = 0, max = 100, accentHex, onChange, isBright }) {
    const pct = Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100));
    const trackBg = isBright ? 'bg-black/[0.08]' : 'bg-white/[0.08]';
    const fillHex = accentHex || 'var(--accent)';

    return (
        <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[10.5px]">
                <span className={`font-medium ${isBright ? 'text-zinc-600' : 'text-white/60'}`}>{label}</span>
                <span className={`font-mono text-[10px] font-semibold tabular-nums ${isBright ? 'text-zinc-800' : 'text-white/85'}`}>
                    {value}%
                </span>
            </div>
            <div className="relative h-4 flex items-center group">
                <div className={`w-full h-1.5 rounded-full overflow-hidden ${trackBg}`}>
                    <div
                        className="h-full rounded-full transition-[width] duration-75 ease-out"
                        style={{ width: `${pct}%`, backgroundColor: fillHex }}
                    />
                </div>
                <div
                    className="pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-3.5 rounded-full bg-white shadow-[0_1px_5px_rgba(0,0,0,0.45)] border border-black/10 transition-transform duration-150 group-hover:scale-115 group-active:scale-125"
                    style={{ left: `${pct}%` }}
                />
                <input
                    type="range"
                    min={min}
                    max={max}
                    value={value}
                    onChange={(e) => onChange(Number(e.target.value))}
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                />
            </div>
        </div>
    );
}

function ColorWellRow({ label, value, fallbackHex, onChange, onClear, isBright }) {
    const activeHex = value && value !== 'transparent' ? value : (fallbackHex || '#f472b6');
    const isSet = Boolean(value);

    return (
        <div className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl border transition-colors duration-150 ${
            isBright
                ? 'bg-black/[0.03] border-black/[0.07] hover:bg-black/[0.05]'
                : 'bg-white/[0.04] border-white/[0.08] hover:bg-white/[0.06]'
        }`}>
            <div className="flex items-center gap-1.5 min-w-0">
                <span
                    className={`w-1.5 h-1.5 rounded-full shrink-0 transition-opacity ${isSet ? 'opacity-100' : 'opacity-25'}`}
                    style={{ backgroundColor: isSet ? activeHex : 'currentColor' }}
                />
                <span className={`text-[11px] font-medium truncate ${isBright ? 'text-zinc-700' : 'text-white/80'}`}>
                    {label}
                </span>
            </div>
            <div className="flex items-center gap-1 shrink-0">
                <ColorPalettePicker
                    value={activeHex}
                    onChange={onChange}
                    isBright={isBright}
                    defaultColor={fallbackHex || '#f472b6'}
                    label={label}
                    compact={true}
                />
                {isSet && (
                    <button
                        type="button"
                        onClick={onClear}
                        className={`w-5 h-5 rounded-full flex items-center justify-center transition-all duration-150 active:scale-90 cursor-pointer ${
                            isBright ? 'text-zinc-500 hover:bg-black/10 hover:text-zinc-900' : 'text-white/50 hover:bg-white/10 hover:text-white'
                        }`}
                        title="Clear"
                    >
                        <X size={10} />
                    </button>
                )}
            </div>
        </div>
    );
}

export default function SiteRecolorHUD() {
    const { t } = useTranslation();
    const isSiteRecolorActive = useUIStore(state => state.isSiteRecolorActive);
    const isSiteRecolorPicking = useUIStore(state => state.isSiteRecolorPicking);
    const recolorPickedCandidate = useUIStore(state => state.recolorPickedCandidate);
    const siteRecolorByDomain = useUIStore(state => state.siteRecolorByDomain);
    const recolorSessionByTab = useUIStore(state => state.recolorSessionByTab);
    const toggleSiteRecolor = useUIStore(state => state.toggleSiteRecolor);
    const setSiteRecolorPicking = useUIStore(state => state.setSiteRecolorPicking);
    const setRecolorPickedCandidate = useUIStore(state => state.setRecolorPickedCandidate);
    const updateDomainAutoRecolor = useUIStore(state => state.updateDomainAutoRecolor);
    const setDomainRecolorEnabled = useUIStore(state => state.setDomainRecolorEnabled);
    const upsertSiteRecolorRule = useUIStore(state => state.upsertSiteRecolorRule);
    const removeSiteRecolorRule = useUIStore(state => state.removeSiteRecolorRule);
    const undoLastSiteRecolorRule = useUIStore(state => state.undoLastSiteRecolorRule);
    const clearSiteRecolorForDomain = useUIStore(state => state.clearSiteRecolorForDomain);
    const showToast = useUIStore(state => state.showToast);
    const theme = useUIStore(state => state.theme);

    const activeSpace = useTabStore(state => state.activeSpace);
    const privateTabs = useTabStore(state => state.privateTabs);
    const workTabs = useTabStore(state => state.workTabs);
    const ghostTabs = useTabStore(state => state.ghostTabs);
    const torTabs = useTabStore(state => state.torTabs);
    const customSpaceTabs = useTabStore(state => state.customSpaceTabs);

    const isEphemeral = activeSpace === 'ghost' || activeSpace === 'tor';
    const isBright = theme === 'light' && !isEphemeral;

    const spaceTabs = activeSpace === 'personal'
        ? privateTabs
        : activeSpace === 'work'
            ? workTabs
            : activeSpace === 'ghost'
                ? ghostTabs
                : activeSpace === 'tor'
                    ? (torTabs || [])
                    : (customSpaceTabs?.[activeSpace] || []);
    const activeTab = (spaceTabs || []).find(tb => tb.active) || spaceTabs?.[0];
    const domain = activeTab?.url ? extractDomain(activeTab.url) : '';
    const storeOpts = useMemo(() => ({ ephemeral: isEphemeral, tabId: activeTab?.id }), [isEphemeral, activeTab?.id]);

    const domainConfig = isEphemeral
        ? (recolorSessionByTab?.[activeTab?.id] || null)
        : (domain ? (siteRecolorByDomain?.[domain] || null) : null);

    const autoTheme = domainConfig?.autoTheme || {
        enabled: false,
        color: '#f472b6',
        surfaceTint: 0.45,
        accentStrength: 1.0,
        shiftImages: false
    };
    const elementRules = Array.isArray(domainConfig?.elementRules) ? domainConfig.elementRules : [];
    const isDomainEnabled = domainConfig ? domainConfig.enabled !== false : true;

    // Tab mode ('theme' | 'elements')
    const [modeTab, setModeTab] = useState('theme');
    const activeModeTab = modeTab === 'elements' ? 'elements' : 'theme';

    // Local draft state for buttery 120fps slider/color-picker dragging + throttled store sync
    const [draftColor, setDraftColor] = useState(autoTheme.color || '#f472b6');
    const [draftTint, setDraftTint] = useState(Math.round((autoTheme.surfaceTint ?? 0.45) * 100));
    const [draftAccent, setDraftAccent] = useState(Math.round((autoTheme.accentStrength ?? 1.0) * 100));
    const [draftPickedColors, setDraftPickedColors] = useState({ bgColor: null, textColor: null, borderColor: null });
    const [isRendered, setIsRendered] = useState(false);
    const [isClosing, setIsClosing] = useState(false);
    const throttleTimerRef = useRef(null);
    const pendingPatchRef = useRef(null);
    const pickedTimerRef = useRef(null);
    const pendingPickedRef = useRef(null);
    const closeTimerRef = useRef(null);
    const latestPickedRuleRef = useRef(null);
    const latestCandidateRef = useRef(null);
    const isHudOpen = Boolean(isSiteRecolorActive && domain);

    useEffect(() => {
        if (isHudOpen) {
            if (closeTimerRef.current) {
                clearTimeout(closeTimerRef.current);
                closeTimerRef.current = null;
            }
            setIsRendered(true);
            setIsClosing(false);
        } else if (isRendered) {
            window.dispatchEvent(new CustomEvent('qbrowse-close-color-pickers'));
            setIsClosing(true);
            closeTimerRef.current = setTimeout(() => {
                setIsRendered(false);
                setIsClosing(false);
                closeTimerRef.current = null;
            }, 200);
        }
    }, [isHudOpen, isRendered]);

    useEffect(() => {
        setDraftColor(autoTheme.color || '#f472b6');
        setDraftTint(Math.round((autoTheme.surfaceTint ?? 0.45) * 100));
        setDraftAccent(Math.round((autoTheme.accentStrength ?? 1.0) * 100));
    }, [domain, autoTheme.color, autoTheme.surfaceTint, autoTheme.accentStrength]);

    useEffect(() => {
        if (recolorPickedCandidate) {
            setModeTab('elements');
        }
    }, [recolorPickedCandidate]);

    useEffect(() => {
        return () => {
            if (throttleTimerRef.current) clearTimeout(throttleTimerRef.current);
            if (pickedTimerRef.current) clearTimeout(pickedTimerRef.current);
            if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
        };
    }, []);

    const pushAutoPatchThrottled = (patch, immediate = false) => {
        pendingPatchRef.current = { ...(pendingPatchRef.current || {}), ...patch };
        if (immediate) {
            if (throttleTimerRef.current) {
                clearTimeout(throttleTimerRef.current);
                throttleTimerRef.current = null;
            }
            const toSend = pendingPatchRef.current;
            pendingPatchRef.current = null;
            updateDomainAutoRecolor(domain, toSend, storeOpts);
            return;
        }
        if (throttleTimerRef.current) return;
        throttleTimerRef.current = setTimeout(() => {
            throttleTimerRef.current = null;
            const toSend = pendingPatchRef.current;
            pendingPatchRef.current = null;
            if (toSend) {
                updateDomainAutoRecolor(domain, toSend, storeOpts);
            }
        }, 55);
    };

    const activePickedRule = useMemo(() => {
        if (!recolorPickedCandidate) return null;
        const found = elementRules.find(r =>
            r.selector === recolorPickedCandidate.selector ||
            (recolorPickedCandidate.ruleId && r.id === recolorPickedCandidate.ruleId)
        );
        return found || {
            id: recolorPickedCandidate.ruleId || null,
            selector: recolorPickedCandidate.selector,
            similarSelector: recolorPickedCandidate.similarSelector || recolorPickedCandidate.selector,
            applyToSimilar: Boolean(recolorPickedCandidate.applyToSimilar),
            label: recolorPickedCandidate.label || 'Element',
            bgColor: null,
            textColor: null,
            borderColor: null
        };
    }, [recolorPickedCandidate, elementRules]);

    latestPickedRuleRef.current = activePickedRule;
    latestCandidateRef.current = recolorPickedCandidate;

    useEffect(() => {
        if (!pickedTimerRef.current) {
            setDraftPickedColors({
                bgColor: activePickedRule?.bgColor ?? null,
                textColor: activePickedRule?.textColor ?? null,
                borderColor: activePickedRule?.borderColor ?? null
            });
        }
    }, [activePickedRule?.id, activePickedRule?.selector, activePickedRule?.bgColor, activePickedRule?.textColor, activePickedRule?.borderColor]);

    if (!isRendered || !domain) return null;

    const handleSelectAutoColor = (hex, immediate = true) => {
        setDraftColor(hex);
        pushAutoPatchThrottled({ enabled: true, color: hex }, immediate);
    };

    const handleTintChange = (pct) => {
        setDraftTint(pct);
        pushAutoPatchThrottled({ enabled: true, surfaceTint: pct / 100 }, false);
    };

    const handleAccentChange = (pct) => {
        setDraftAccent(pct);
        pushAutoPatchThrottled({ enabled: true, accentStrength: pct / 100 }, false);
    };

    const handleUpdatePickedColor = (field, val, immediate = false) => {
        if (!activePickedRule) return;
        setDraftPickedColors((prev) => ({ ...prev, [field]: val }));
        pendingPickedRef.current = { ...(pendingPickedRef.current || {}), [field]: val };
        const commitPicked = () => {
            const patch = pendingPickedRef.current;
            pendingPickedRef.current = null;
            const currentRule = latestPickedRuleRef.current;
            if (!patch || !currentRule) return;
            const nextRule = { ...currentRule, ...patch };
            const savedId = upsertSiteRecolorRule(domain, nextRule, storeOpts);
            const candidate = latestCandidateRef.current;
            if (savedId && candidate && !candidate.ruleId) {
                setRecolorPickedCandidate({ ...candidate, ruleId: savedId });
            }
        };
        if (immediate) {
            if (pickedTimerRef.current) {
                clearTimeout(pickedTimerRef.current);
                pickedTimerRef.current = null;
            }
            commitPicked();
            return;
        }
        if (pickedTimerRef.current) return;
        pickedTimerRef.current = setTimeout(() => {
            pickedTimerRef.current = null;
            commitPicked();
        }, 45);
    };

    const handleUpdatePickedScope = (scopeId) => {
        if (!activePickedRule || !scopeId) return;
        const nextSimilar = scopeId === 'similar';
        setRecolorPickedCandidate({ ...recolorPickedCandidate, applyToSimilar: nextSimilar });
        if (activePickedRule.id && (activePickedRule.bgColor || activePickedRule.textColor || activePickedRule.borderColor)) {
            upsertSiteRecolorRule(domain, { ...activePickedRule, applyToSimilar: nextSimilar }, storeOpts);
        }
    };

    const hasAnyCustom = Boolean(domainConfig && (autoTheme.enabled || elementRules.length > 0));

    // Compact glass capsule while crosshair element-picking is active (stays out of the way like ElementEraserHUD!)
    if (isSiteRecolorPicking && !isClosing) {
        return (
            <div
                id="qbrowse-site-recolor-hud"
                style={getLiquidGlassInlineStyle(isBright)}
                className={`absolute top-5 right-7 z-[60] flex items-center gap-2 rounded-full h-11 p-1.5 pl-3 pr-2 select-none ${
                    isClosing ? 'animate-pop-out pointer-events-none' : 'animate-pop-in'
                } ${getLiquidGlassSurfaceClasses(isBright)}`}
                onClick={(e) => e.stopPropagation()}
            >
                <span
                    className="w-2.5 h-2.5 rounded-full animate-pulse shrink-0"
                    style={{ backgroundColor: draftColor || 'var(--accent)' }}
                />
                <div className="flex flex-col leading-tight pr-1">
                    <span className={`text-[11.5px] font-semibold tracking-tight whitespace-nowrap ${isBright ? 'text-zinc-900' : 'text-white/95'}`}>
                        {t('chrome.recolorPickingActive', null, 'Click any item on the page')}
                    </span>
                    <span className={`text-[9.5px] whitespace-nowrap ${isBright ? 'text-zinc-500' : 'text-white/50'}`}>
                        {t('chrome.recolorPickHint', null, '↑ / ↓ selects bigger or smaller area · Esc cancels')}
                    </span>
                </div>
                <button
                    type="button"
                    onClick={() => setSiteRecolorPicking(false)}
                    className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-all duration-150 active:scale-95 cursor-pointer ${
                        isBright ? 'bg-black/[0.06] hover:bg-black/10 text-zinc-800' : 'bg-white/[0.09] hover:bg-white/[0.15] text-white'
                    }`}
                >
                    {t('common.cancel', null, 'Cancel')}
                </button>
            </div>
        );
    }

    return (
        <div
            id="qbrowse-site-recolor-hud"
            style={getLiquidGlassInlineStyle(isBright)}
            className={`absolute top-5 right-7 z-[60] w-[316px] max-w-[calc(100%-2rem)] max-h-[calc(100vh-120px)] overflow-y-auto rounded-[22px] p-3.5 select-none ${
                isClosing ? 'animate-recolor-hud-out pointer-events-none' : 'animate-recolor-hud-in'
            } ${getLiquidGlassSurfaceClasses(isBright)} ${
                isBright ? 'text-zinc-900' : 'text-white'
            }`}
            onClick={(e) => e.stopPropagation()}
        >
            {/* Header */}
            <div className={`flex items-center justify-between gap-2 pb-2.5 border-b ${isBright ? 'border-black/[0.07]' : 'border-white/[0.08]'}`}>
                <div className="flex items-center gap-2 min-w-0">
                    <div
                        className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 border transition-transform duration-200 ${
                            isBright ? 'bg-black/[0.04] border-black/[0.08]' : 'bg-white/[0.06] border-white/[0.10]'
                        }`}
                    >
                        <Palette size={13} style={{ color: autoTheme.enabled ? draftColor : undefined }} />
                    </div>
                    <div className="min-w-0">
                        <div className="text-[12px] font-semibold tracking-tight truncate">
                            {t('chrome.recolorTitle', null, 'Site Colors')}
                        </div>
                        <div className={`text-[10px] truncate ${isBright ? 'text-zinc-500' : 'text-white/45'}`}>
                            {domain}{isEphemeral ? ' · Session' : ''}
                        </div>
                    </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                    {domainConfig && (
                        <button
                            type="button"
                            onClick={() => setDomainRecolorEnabled(domain, !isDomainEnabled, storeOpts)}
                            className={`px-2 py-1 rounded-full text-[10px] font-semibold border transition-all duration-150 active:scale-95 cursor-pointer ${
                                isDomainEnabled
                                    ? (isBright ? 'bg-black/[0.06] border-black/15 text-zinc-900' : 'bg-white/[0.10] border-white/20 text-white')
                                    : (isBright ? 'bg-transparent border-black/10 text-zinc-400' : 'bg-transparent border-white/10 text-white/40')
                            }`}
                            title={isDomainEnabled ? 'Pause colors on this site' : 'Resume colors on this site'}
                        >
                            {isDomainEnabled ? 'Active' : 'Paused'}
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={() => toggleSiteRecolor(false)}
                        title="Close (Esc)"
                        className={`px-3 py-1 rounded-full text-[11px] font-semibold flex items-center gap-1 transition-all duration-150 active:scale-95 cursor-pointer ${
                            isBright ? 'bg-zinc-900 text-white hover:bg-zinc-800' : 'bg-accent text-zinc-950 hover:brightness-105'
                        }`}
                    >
                        <Check size={12} strokeWidth={2.5} />
                        <span>{t('chrome.eraserDone', null, 'Done')}</span>
                    </button>
                </div>
            </div>

            {/* Mode Switcher */}
            <div className="pt-2.5">
                <SlidingPillSwitcher
                    size="xs"
                    isBright={isBright}
                    value={activeModeTab}
                    onChange={(id) => {
                        if (id === 'theme' || id === 'elements') setModeTab(id);
                    }}
                    options={[
                        { id: 'theme', label: 'Whole Site', icon: Sliders },
                        { id: 'elements', label: elementRules.length > 0 ? `Elements (${elementRules.length})` : 'Pick Element', icon: Pipette }
                    ]}
                />
            </div>

            {/* Mode 1: Whole-Site Auto Theme */}
            {activeModeTab === 'theme' && (
                <div className="pt-3 space-y-3 animate-ext-view-in">
                    <div className="flex items-center justify-between gap-2">
                        <span className={`text-[11.5px] font-medium ${isBright ? 'text-zinc-800' : 'text-white/85'}`}>
                            {t('chrome.recolorAutoDomain', null, 'Auto-tint page palette')}
                        </span>
                        <button
                            type="button"
                            onClick={() => pushAutoPatchThrottled({ enabled: !autoTheme.enabled, color: draftColor }, true)}
                            className={`w-9 h-5 rounded-full border transition-colors duration-200 p-0.5 cursor-pointer flex items-center ${
                                autoTheme.enabled ? 'justify-end' : (isBright ? 'justify-start bg-black/15 border-black/10' : 'justify-start bg-white/15 border-transparent')
                            }`}
                            style={autoTheme.enabled ? {
                                backgroundColor: draftColor,
                                borderColor: (() => {
                                    const hex = (draftColor || '').replace('#', '');
                                    if (hex.length !== 6) return 'transparent';
                                    const lum = (0.2126 * parseInt(hex.slice(0, 2), 16) + 0.7152 * parseInt(hex.slice(2, 4), 16) + 0.0722 * parseInt(hex.slice(4, 6), 16)) / 255;
                                    return lum > 0.62 ? (isBright ? 'rgba(0,0,0,0.25)' : 'rgba(255,255,255,0.35)') : 'transparent';
                                })()
                            } : undefined}
                            aria-pressed={autoTheme.enabled}
                        >
                            <span
                                className="w-4 h-4 rounded-full shadow-sm ring-1 ring-black/10 transition-transform duration-200 block"
                                style={{
                                    backgroundColor: (() => {
                                        if (!autoTheme.enabled) return '#ffffff';
                                        const hex = (draftColor || '').replace('#', '');
                                        if (hex.length !== 6) return '#ffffff';
                                        const lum = (0.2126 * parseInt(hex.slice(0, 2), 16) + 0.7152 * parseInt(hex.slice(2, 4), 16) + 0.0722 * parseInt(hex.slice(4, 6), 16)) / 255;
                                        return lum > 0.62 ? '#18181b' : '#ffffff';
                                    })()
                                }}
                            />
                        </button>
                    </div>

                    {/* Curated Swatches + QBrowse Custom ColorPalettePicker */}
                    <div className="space-y-2.5">
                        <div className="flex items-center justify-between gap-1.5">
                            {THEME_SWATCHES.map((sw, idx) => {
                                const active = autoTheme.enabled && draftColor?.toLowerCase() === sw.hex;
                                return (
                                    <button
                                        key={sw.hex}
                                        type="button"
                                        onClick={() => handleSelectAutoColor(sw.hex, true)}
                                        title={sw.label}
                                        style={{ backgroundColor: sw.hex, animationDelay: `${idx * 18}ms` }}
                                        className={`w-6 h-6 rounded-full transition-all duration-200 cursor-pointer animate-color-swatch hover:scale-110 active:scale-95 ${
                                            active
                                                ? (isBright ? 'ring-2 ring-zinc-900 ring-offset-1 ring-offset-white scale-110' : 'ring-2 ring-white ring-offset-1 ring-offset-[#12131c] scale-110')
                                                : 'opacity-85 hover:opacity-100'
                                        }`}
                                    />
                                );
                            })}
                        </div>
                        <div className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl border ${
                            isBright ? 'bg-black/[0.025] border-black/[0.06]' : 'bg-white/[0.03] border-white/[0.07]'
                        }`}>
                            <span className={`text-[11px] font-medium ${isBright ? 'text-zinc-600' : 'text-white/65'}`}>
                                Custom color
                            </span>
                            <ColorPalettePicker
                                value={draftColor}
                                onChange={(hex) => handleSelectAutoColor(hex, false)}
                                isBright={isBright}
                                defaultColor="#f472b6"
                                label="Site Accent Color"
                                compact={true}
                            />
                        </div>
                    </div>

                    {/* Collapsible Smooth Sliders */}
                    <div
                        className="grid transition-[grid-template-rows,opacity] duration-250 ease-out"
                        style={{
                            gridTemplateRows: autoTheme.enabled ? '1fr' : '0fr',
                            opacity: autoTheme.enabled ? 1 : 0
                        }}
                    >
                        <div className="overflow-hidden">
                            <div className={`space-y-2.5 p-2.5 rounded-2xl border ${
                                isBright ? 'bg-black/[0.025] border-black/[0.06]' : 'bg-white/[0.03] border-white/[0.07]'
                            }`}>
                                <GlassSlider
                                    label="Background tint"
                                    value={draftTint}
                                    accentHex={draftColor}
                                    onChange={handleTintChange}
                                    isBright={isBright}
                                />
                                <GlassSlider
                                    label="Buttons & highlights"
                                    value={draftAccent}
                                    accentHex={draftColor}
                                    onChange={handleAccentChange}
                                    isBright={isBright}
                                />
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* Mode 2: Pick & Recolor Specific Elements */}
            {activeModeTab === 'elements' && (
                <div className="pt-3 space-y-2.5 animate-ext-view-in">
                    <button
                        type="button"
                        onClick={() => setSiteRecolorPicking(true)}
                        className={`w-full py-2 px-3 rounded-xl text-xs font-semibold flex items-center justify-between border transition-all duration-150 cursor-pointer active:scale-[0.98] ${
                            isBright
                                ? 'bg-black/[0.04] border-black/10 text-zinc-800 hover:bg-black/[0.08]'
                                : 'bg-white/[0.06] border-white/10 text-white/90 hover:bg-white/[0.11]'
                        }`}
                    >
                        <span className="flex items-center gap-2">
                            <Pipette size={13} className="text-accent" />
                            <span>{recolorPickedCandidate ? 'Pick another element' : 'Select element on page'}</span>
                        </span>
                        <ChevronRight size={13} className="opacity-50" />
                    </button>

                    {activePickedRule && (
                        <div className={`p-2.5 rounded-2xl border space-y-2 animate-pop-in ${
                            isBright ? 'bg-black/[0.03] border-black/[0.08]' : 'bg-white/[0.04] border-white/[0.10]'
                        }`}>
                            <div className="flex items-center justify-between gap-2">
                                <span className={`text-[11px] font-mono font-semibold truncate ${isBright ? 'text-zinc-800' : 'text-accent'}`}>
                                    {activePickedRule.label}
                                </span>
                                <button
                                    type="button"
                                    onClick={() => setRecolorPickedCandidate(null)}
                                    className={`p-1 rounded-full transition cursor-pointer ${
                                        isBright ? 'text-zinc-500 hover:bg-black/10' : 'text-white/50 hover:bg-white/10'
                                    }`}
                                >
                                    <X size={11} />
                                </button>
                            </div>

                            {recolorPickedCandidate?.similarSelector && recolorPickedCandidate.similarSelector !== recolorPickedCandidate.selector && (
                                <SlidingPillSwitcher
                                    size="xs"
                                    isBright={isBright}
                                    value={activePickedRule.applyToSimilar ? 'similar' : 'exact'}
                                    onChange={handleUpdatePickedScope}
                                    options={[
                                        { id: 'exact', label: 'Only this', icon: Target },
                                        { id: 'similar', label: `All similar (${recolorPickedCandidate.similarCount || '?'})`, icon: Layers }
                                    ]}
                                />
                            )}

                            <div className="space-y-1.5">
                                <ColorWellRow
                                    label="Background"
                                    value={draftPickedColors.bgColor}
                                    fallbackHex={recolorPickedCandidate?.currentColors?.bg || draftColor}
                                    onChange={(hex) => handleUpdatePickedColor('bgColor', hex, false)}
                                    onClear={() => handleUpdatePickedColor('bgColor', null, true)}
                                    isBright={isBright}
                                />
                                <ColorWellRow
                                    label="Text & icons"
                                    value={draftPickedColors.textColor}
                                    fallbackHex={recolorPickedCandidate?.currentColors?.text || '#ffffff'}
                                    onChange={(hex) => handleUpdatePickedColor('textColor', hex, false)}
                                    onClear={() => handleUpdatePickedColor('textColor', null, true)}
                                    isBright={isBright}
                                />
                                <ColorWellRow
                                    label="Border"
                                    value={draftPickedColors.borderColor}
                                    fallbackHex={recolorPickedCandidate?.currentColors?.border || draftColor}
                                    onChange={(hex) => handleUpdatePickedColor('borderColor', hex, false)}
                                    onClear={() => handleUpdatePickedColor('borderColor', null, true)}
                                    isBright={isBright}
                                />
                            </div>

                            <div className="flex items-center gap-1 pt-0.5 justify-between">
                                <span className={`text-[9.5px] ${isBright ? 'text-zinc-500' : 'text-white/45'}`}>Quick fill:</span>
                                <div className="flex items-center gap-1">
                                    {MINI_ELEMENT_SWATCHES.map((hex) => (
                                        <button
                                            key={hex}
                                            type="button"
                                            onClick={() => handleUpdatePickedColor('bgColor', hex, true)}
                                            className="w-3.5 h-3.5 rounded-full border border-white/25 cursor-pointer hover:scale-125 active:scale-95 transition-transform"
                                            style={{ backgroundColor: hex }}
                                            title={hex}
                                        />
                                    ))}
                                </div>
                            </div>
                        </div>
                    )}

                    {elementRules.length > 0 && (
                        <div className="space-y-1 max-h-32 overflow-y-auto pr-0.5">
                            {elementRules.map((r) => (
                                <div
                                    key={r.id}
                                    className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl border text-[11px] animate-ext-item-in ${
                                        isBright ? 'bg-black/[0.025] border-black/[0.06]' : 'bg-white/[0.04] border-white/[0.07]'
                                    }`}
                                >
                                    <button
                                        type="button"
                                        onClick={() => setRecolorPickedCandidate({
                                            ruleId: r.id,
                                            selector: r.selector,
                                            similarSelector: r.similarSelector,
                                            similarCount: r.applyToSimilar ? '?' : 1,
                                            applyToSimilar: r.applyToSimilar,
                                            label: r.label,
                                            currentColors: { bg: r.bgColor, text: r.textColor, border: r.borderColor }
                                        })}
                                        className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer hover:opacity-80"
                                    >
                                        <span className="flex items-center -space-x-1 shrink-0">
                                            {r.bgColor && <span className="w-2.5 h-2.5 rounded-full border border-white/40" style={{ backgroundColor: r.bgColor }} />}
                                            {r.textColor && <span className="w-2.5 h-2.5 rounded-full border border-white/40" style={{ backgroundColor: r.textColor }} />}
                                            {r.borderColor && <span className="w-2.5 h-2.5 rounded-full border border-white/40" style={{ backgroundColor: r.borderColor }} />}
                                        </span>
                                        <span className="font-mono truncate">{r.label}</span>
                                        {r.applyToSimilar && (
                                            <span className={`text-[9px] px-1.5 py-0.5 rounded-full shrink-0 ${isBright ? 'bg-black/[0.07] text-zinc-700' : 'bg-white/10 text-white/65'}`}>
                                                all
                                            </span>
                                        )}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => removeSiteRecolorRule(domain, r.id, storeOpts)}
                                        className={`p-1 rounded-full hover:bg-red-500/20 hover:text-red-400 transition cursor-pointer shrink-0 ${
                                            isBright ? 'text-zinc-400' : 'text-white/40'
                                        }`}
                                        title="Remove rule"
                                    >
                                        <Trash2 size={11} />
                                    </button>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            )}

            {/* Footer */}
            {hasAnyCustom && (
                <div className={`mt-3 pt-2.5 border-t flex items-center justify-between gap-2 ${isBright ? 'border-black/[0.07]' : 'border-white/[0.08]'}`}>
                    {elementRules.length > 0 ? (
                        <button
                            type="button"
                            onClick={() => {
                                if (undoLastSiteRecolorRule(domain, storeOpts)) {
                                    showToast(t('chrome.recolorUndoToast', null, 'Reverted last element color'));
                                }
                            }}
                            className={`flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium transition-all duration-150 active:scale-95 cursor-pointer ${
                                isBright ? 'hover:bg-black/5 text-zinc-700' : 'hover:bg-white/[0.08] text-white/75'
                            }`}
                        >
                            <Undo2 size={11} />
                            <span>Undo</span>
                        </button>
                    ) : <span />}
                    <button
                        type="button"
                        onClick={() => {
                            clearSiteRecolorForDomain(domain, storeOpts);
                            showToast(t('chrome.recolorResetToast', { domain }, `Reset custom colors for ${domain}`));
                        }}
                        className="flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium text-red-400 hover:bg-red-500/15 transition-all duration-150 active:scale-95 cursor-pointer"
                    >
                        <RotateCcw size={11} />
                        <span>{t('chrome.recolorResetBtn', null, 'Reset Site')}</span>
                    </button>
                </div>
            )}
        </div>
    );
}
