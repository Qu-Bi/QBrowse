import React from 'react';
import {
    AlertCircle, BatteryCharging, Copy, Edit3, Eye, Globe, Image as ImageIcon, Layers, Link as LinkIcon, Maximize2, Moon, Palette, Play, Plus, RefreshCw, RotateCcw, Search, Sliders, SlidersHorizontal, Sparkles, Sun, Trash2, Upload, X, Zap
} from 'lucide-react';
import {
    DEFAULT_STOCK_THUMBNAIL, SectionHeader, SettingCard, SettingToggle
} from '../settingsShared';
import ColorPalettePicker from '../../common/ColorPalettePicker';
import { EXPERIENCE_PRESETS, applyExperiencePreset, getPresetIcon } from '../../../utils/experiencePresets';
import PresetLayoutWireframe, { PRESET_TAGLINES } from '../../common/PresetLayoutWireframe';
import SlidingPillSwitcher from '../../common/SlidingPillSwitcher';
import { TEXT_HIGHLIGHT_STYLES, TEXT_HIGHLIGHT_SWATCHES, normalizeHexColor } from '../../../utils/textHighlight';
import WallpaperPreviewThumbnail from '../../common/WallpaperPreviewThumbnail';
import useTabStore from '../../../store/useTabStore';
import useUIStore from '../../../store/useUIStore';

export default function AppearanceTab(props) {
    const {
        accentColor,
        activePresetId,
        appearanceSubTab,
        blurWallpaper,
        customPresets,
        customWallpaper,
        customWallpaperOriginalUrl,
        customWallpaperSource,
        darkExcludeMedia,
        darkExclusions,
        darkWhitelistError,
        darkWhitelistInput,
        darkWhitelistSearch,
        deleteCustomPreset,
        duplicatePreset,
        getLocalizedWallpaperBadge,
        handleAddDarkWhitelist,
        handleClearDarkWhitelist,
        handleImportWallpaperFile,
        handleImportWallpaperUrl,
        handleRemoveDarkWhitelist,
        handleResetDarkWhitelist,
        handleResetWallpaper,
        isBright,
        isCurrentLive,
        isForceDark,
        isGlassEnabled,
        isImportingFile,
        isImportingUrl,
        isSwipeEnabled,
        normalizedDarkInputPreview,
        openStudio,
        osPlatform,
        setAccentColor,
        setActivePresetId,
        setAppearanceSubTab,
        setDarkExcludeMedia,
        setDarkWhitelistError,
        setDarkWhitelistInput,
        setDarkWhitelistSearch,
        setIsForceDark,
        setIsGlassEnabled,
        setIsSwipeEnabled,
        setSettingValue,
        setStoreActivePresetId,
        setTextHighlightApplyToWeb,
        setTextHighlightColor,
        setTextHighlightStyle,
        setTheme,
        setWallpaperBlur,
        setUiGlassBlur,
        setWallpaperDimming,
        setWallpaperUrlInput,
        setWallpaperVideoCrossfadeDuration,
        setWallpaperVideoLoopMode,
        settings,
        showToast,
        storeActivePresetId,
        t,
        textHighlightApplyToWeb,
        textHighlightColor,
        textHighlightStyle,
        theme,
        toggleSetting,
        wallpaperBlur,
        uiGlassBlur,
        wallpaperDimming,
        wallpaperUrlInput,
        wallpaperVideoCrossfadeDuration,
        wallpaperVideoLoopMode
    } = props;

    return (
        <div className="animate-tab-fade space-y-6">
            <div>
                <h3 className="text-2xl font-bold mb-1">{t('cfg.appearance.title', null, 'Appearance & Themes')}</h3>
                <p className={`text-xs ${isBright ? 'text-zinc-500' : 'text-zinc-400'}`}>
                    {t('cfg.appearance.subtitle', null, 'Customize color themes, browsing presets, wallpapers, live playback, and surface glass effects.')}
                </p>
            </div>

            <SlidingPillSwitcher
                options={[
                    { id: 'theme', label: t('cfg.appearance.subTabs.theme', null, 'Theme & Colors'), icon: Palette },
                    { id: 'presets', label: t('cfg.appearance.subTabs.presets', null, 'Presets'), icon: Sparkles },
                    { id: 'wallpaper', label: t('cfg.appearance.subTabs.wallpaper', null, 'Wallpaper'), icon: ImageIcon },
                    { id: 'smartDark', label: t('cfg.appearance.subTabs.smartDark', null, 'Smart Dark'), icon: Moon },
                    { id: 'effects', label: t('cfg.appearance.subTabs.effects', null, 'Effects'), icon: Layers }
                ]}
                value={appearanceSubTab}
                onChange={setAppearanceSubTab}
                isBright={isBright}
                size="sm"
            />

            {/* 1. COLOR THEME & ACCENT */}
            {appearanceSubTab === 'theme' && (
                <div className="space-y-3">
                    <SectionHeader
                        icon={Palette}
                        title={t('cfg.appearance.colorThemeTitle', null, 'Color Theme & Accent')}
                        subtitle={t('cfg.appearance.colorThemeDesc', null, 'Select your primary interface surface and accent color.')}
                    />

                    <SettingCard
                        icon={theme === 'light' ? Sun : Moon}
                        title={t('cfg.appearance.interfaceThemeTitle', null, 'Browser Interface Theme')}
                        description={t('cfg.appearance.interfaceThemeDesc', null, 'Switch between dark obsidian and bright frosted interface.')}
                    >
                        <div className="min-w-[190px]">
                            <SlidingPillSwitcher
                                options={[
                                    { id: 'dark', label: t('cfg.appearance.themeDark', null, 'Dark'), icon: Moon },
                                    { id: 'light', label: t('cfg.appearance.themeBright', null, 'Bright'), icon: Sun }
                                ]}
                                value={theme === 'light' ? 'light' : 'dark'}
                                onChange={(val) => setTheme(val)}
                                isBright={isBright}
                            />
                        </div>
                    </SettingCard>

                    {/* Accent Color Swatches & Hex Picker */}
                    <div className={`p-3.5 px-4 rounded-xl border transition-all duration-200 space-y-3 ${isBright ? 'bg-black/[0.02] border-black/[0.07]' : 'bg-white/[0.02] border-white/[0.06]'
                        }`}>
                        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                            <div className="flex items-center gap-3 min-w-0">
                                <div className={`w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 ${isBright ? 'bg-black/[0.04] text-accent border border-black/[0.07]' : 'bg-white/[0.03] text-accent/80 border border-white/[0.06]'
                                    }`}>
                                    <Palette size={15} />
                                </div>
                                <div className="min-w-0">
                                    <p className={`font-medium text-xs ${isBright ? 'text-zinc-800 font-semibold' : 'text-zinc-200'}`}>
                                        {t('cfg.appearance.accentColorTitle', null, 'Accent Color')}
                                    </p>
                                    <p className={`text-[11px] mt-0.5 leading-snug ${isBright ? 'text-zinc-500' : 'text-zinc-400'}`}>
                                        {t('cfg.appearance.accentColorDesc', null, 'Rewrites all glass highlights, shadows, and active states instantly.')}
                                    </p>
                                </div>
                            </div>

                            <div className="flex gap-2.5 items-center flex-wrap flex-shrink-0">
                                {[
                                    { hex: '#d4bc94', name: t('cfg.appearance.accents.sand', null, 'Sand') },
                                    { hex: '#3b82f6', name: t('cfg.appearance.accents.ocean', null, 'Ocean') },
                                    { hex: '#10b981', name: t('cfg.appearance.accents.emerald', null, 'Emerald') },
                                    { hex: '#8b5cf6', name: t('cfg.appearance.accents.amethyst', null, 'Amethyst') },
                                    { hex: '#f43f5e', name: t('cfg.appearance.accents.rose', null, 'Rose') },
                                    { hex: '#f97316', name: t('cfg.appearance.accents.sunset', null, 'Sunset') },
                                    { hex: '#06b6d4', name: t('cfg.appearance.accents.cyber', null, 'Cyber') }
                                ].map((c) => (
                                    <button
                                        key={c.hex}
                                        type="button"
                                        onClick={() => setAccentColor(c.hex)}
                                        className={`w-7 h-7 rounded-full shadow-sm transition-transform hover:scale-110 flex items-center justify-center cursor-pointer ${accentColor === c.hex
                                                ? (isBright ? 'ring-2 ring-zinc-900 ring-offset-2 ring-offset-white scale-110' : 'ring-2 ring-white ring-offset-2 ring-offset-black/50 scale-110')
                                                : ''
                                            }`}
                                        style={{ backgroundColor: c.hex }}
                                        title={c.name}
                                    >
                                        {accentColor === c.hex && <div className="w-2 h-2 bg-white rounded-full" />}
                                    </button>
                                ))}
                                <div className={`w-px h-5 mx-0.5 ${isBright ? 'bg-black/10' : 'bg-white/10'}`} />

                                <ColorPalettePicker
                                    value={accentColor}
                                    onChange={(hex) => setAccentColor(hex)}
                                    isBright={isBright}
                                    defaultColor="#d4bc94"
                                    label={t('cfg.appearance.accentColorTitle', null, 'Accent Color')}
                                />
                            </div>
                        </div>
                    </div>

                    {/* Custom Text Highlight Color & Style */}
                    <div className={`p-4 rounded-2xl border space-y-3.5 ${isBright ? 'bg-black/[0.02] border-black/[0.07]' : 'bg-white/[0.02] border-white/[0.06]'
                        }`}>
                        <div className="flex items-start justify-between gap-3 flex-wrap">
                            <div className="flex items-center gap-3">
                                <div className={`w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 border ${isBright ? 'bg-black/[0.04] text-accent border-black/[0.07]' : 'bg-white/[0.03] text-accent/80 border-white/[0.06]'
                                    }`}>
                                    <Sparkles size={15} />
                                </div>
                                <div className="min-w-0">
                                    <p className={`font-medium text-xs ${isBright ? 'text-zinc-800 font-semibold' : 'text-zinc-200'}`}>
                                        {t('cfg.appearance.textHighlightTitle', null, 'Text Highlight Color & Style')}
                                    </p>
                                    <p className={`text-[11px] mt-0.5 leading-snug ${isBright ? 'text-zinc-500' : 'text-zinc-400'}`}>
                                        {t('cfg.appearance.textHighlightDesc', null, 'Customize how selected text looks across the browser and websites.')}
                                    </p>
                                </div>
                            </div>

                            <div className="flex items-center gap-2">
                                <span className={`text-[11px] font-medium ${isBright ? 'text-zinc-600' : 'text-zinc-400'}`}>
                                    {t('cfg.appearance.textHighlightWebLabel', null, 'Apply to Websites')}
                                </span>
                                <SettingToggle
                                    isChecked={textHighlightApplyToWeb}
                                    onToggle={() => setTextHighlightApplyToWeb(!textHighlightApplyToWeb)}
                                />
                            </div>
                        </div>

                        {/* 5 Style Selector Pills (Flagship SlidingPillSwitcher) */}
                        <SlidingPillSwitcher
                            options={TEXT_HIGHLIGHT_STYLES.map((st) => ({ id: st.id, label: t('cfg.appearance.highlightStyles.' + st.id, null, st.label) }))}
                            value={textHighlightStyle}
                            onChange={(id) => setTextHighlightStyle(id)}
                            isBright={isBright}
                            size="sm"
                        />

                        {/* Swatches + Custom Hex Input */}
                        <div className="flex items-center gap-2 flex-wrap">
                            {TEXT_HIGHLIGHT_SWATCHES.map((sw) => {
                                const active = textHighlightColor === sw.hex;
                                const displayBg = sw.hex === 'accent' ? accentColor : sw.hex;
                                return (
                                    <button
                                        key={sw.id}
                                        type="button"
                                        onClick={() => setTextHighlightColor(sw.hex)}
                                        className={`h-7 rounded-full shadow-sm transition-transform hover:scale-105 flex items-center justify-center cursor-pointer ${sw.hex === 'accent' ? 'px-2.5 gap-1.5 border' : 'w-7'
                                            } ${active
                                                ? (isBright ? 'ring-2 ring-zinc-900 ring-offset-2 ring-offset-white' : 'ring-2 ring-white ring-offset-2 ring-offset-black/50')
                                                : (sw.hex === 'accent' ? (isBright ? 'border-black/10 bg-white text-zinc-800' : 'border-white/15 bg-white/[0.06] text-zinc-200') : '')
                                            }`}
                                        style={sw.hex === 'accent' ? undefined : { backgroundColor: displayBg }}
                                        title={t('cfg.appearance.highlightSwatches.' + (sw.id === 'accent' ? 'accent' : sw.id.slice(1)), null, sw.name)}
                                    >
                                        {sw.hex === 'accent' ? (
                                            <>
                                                <span className="w-3 h-3 rounded-full" style={{ backgroundColor: accentColor }} />
                                                <span className="text-[11px] font-medium">{t('cfg.appearance.highlightAccentLabel', null, 'Accent')}</span>
                                            </>
                                        ) : (
                                            active && <div className="w-2 h-2 bg-white rounded-full" />
                                        )}
                                    </button>
                                );
                            })}
                            <div className={`w-px h-5 mx-0.5 ${isBright ? 'bg-black/10' : 'bg-white/10'}`} />
                            <ColorPalettePicker
                                value={textHighlightColor === 'accent' ? accentColor : normalizeHexColor(textHighlightColor, accentColor)}
                                onChange={(hex) => setTextHighlightColor(hex)}
                                isBright={isBright}
                                defaultColor={accentColor}
                                label={t('cfg.appearance.textHighlightTitle', null, 'Text Highlight Color & Style')}
                            />
                        </div>

                        {/* Live Selectable Preview */}
                        <div className={`px-3 py-2 rounded-xl border text-xs select-text cursor-text ${isBright ? 'bg-white/80 border-black/[0.07] text-zinc-700' : 'bg-black/30 border-white/[0.07] text-zinc-300'
                            }`}>
                            {t('cfg.appearance.textHighlightPreview', null, 'Drag to select this text and preview your highlight style live.')}
                        </div>

                        {/* Selection Highlights & Notes Toolbar Mode */}
                        <div className={`pt-3 border-t space-y-2.5 ${isBright ? 'border-black/[0.07]' : 'border-white/[0.06]'}`}>
                            <div className="min-w-0">
                                <p className={`font-medium text-xs ${isBright ? 'text-zinc-800 font-semibold' : 'text-zinc-200'}`}>
                                    {t('cfg.appearance.selectionToolsTitle', null, 'Selection Highlights & Notes')}
                                </p>
                                <p className={`text-[11px] mt-0.5 leading-snug ${isBright ? 'text-zinc-500' : 'text-zinc-400'}`}>
                                    {t('cfg.appearance.selectionToolsDesc', null, 'Choose how highlight and note actions appear when you select text on a webpage.')}
                                </p>
                            </div>
                            <SlidingPillSwitcher
                                options={[
                                    { id: 'popup', label: t('cfg.appearance.selectionToolsPopup', null, 'Floating Popup') },
                                    { id: 'contextMenu', label: t('cfg.appearance.selectionToolsMenu', null, 'Right-Click Menu') },
                                    { id: 'disabled', label: t('cfg.appearance.selectionToolsDisabled', null, 'Disabled') }
                                ]}
                                value={settings.selectionToolsMode || 'popup'}
                                onChange={(mode) => {
                                    setSettingValue('selectionToolsMode', mode);
                                    const toastKey = mode === 'popup'
                                        ? 'cfg.appearance.toastSelectionToolsPopup'
                                        : mode === 'contextMenu'
                                            ? 'cfg.appearance.toastSelectionToolsMenu'
                                            : 'cfg.appearance.toastSelectionToolsDisabled';
                                    const toastFallback = mode === 'popup'
                                        ? 'Selection toolbar: Floating Popup'
                                        : mode === 'contextMenu'
                                            ? 'Selection toolbar: Right-Click Menu only'
                                            : 'Selection highlight & note tools disabled';
                                    showToast(t(toastKey, null, toastFallback));
                                }}
                                isBright={isBright}
                                size="sm"
                            />
                        </div>
                    </div>
                </div>
            )}

            {appearanceSubTab === 'smartDark' && (
                <div className="space-y-3">

                    <SettingCard
                        icon={Eye}
                        title={t('cfg.appearance.smartDarkTitle', null, 'Smart Dark Mode (Websites)')}
                        description={t('cfg.appearance.smartDarkDesc', null, 'Smart luminosity engine inverts light websites while preserving native dark sites.')}
                    >
                        <SettingToggle isChecked={isForceDark} onToggle={() => setIsForceDark(!isForceDark)} />
                    </SettingCard>

                    <SettingCard
                        icon={ImageIcon}
                        title={t('cfg.appearance.smartDarkExcludeMediaTitle', null, 'Exclude Images & Videos')}
                        description={t('cfg.appearance.smartDarkExcludeMediaDesc', null, 'Keep photos, videos, canvas, and embedded players in natural colors instead of inverting them.')}
                    >
                        <SettingToggle isChecked={darkExcludeMedia} onToggle={() => setDarkExcludeMedia(!darkExcludeMedia)} />
                    </SettingCard>

                    {(() => {
                        const exclusionsList = Array.isArray(darkExclusions) ? darkExclusions : [];
                        const searchQuery = darkWhitelistSearch.trim().toLowerCase();
                        const filteredExclusions = searchQuery
                            ? exclusionsList.filter(d => d.toLowerCase().includes(searchQuery))
                            : exclusionsList;

                        return (
                            <div className={`p-4 rounded-2xl border space-y-3 ${isBright ? 'bg-black/[0.02] border-black/[0.07]' : 'bg-white/[0.02] border-white/[0.06]'
                                }`}>
                                {/* Header & Minimal Pill Actions */}
                                <div className="flex items-start justify-between gap-2 flex-wrap">
                                    <div className="space-y-0.5">
                                        <p className={`text-xs font-semibold ${isBright ? 'text-zinc-900' : 'text-zinc-100'}`}>
                                            {t('cfg.appearance.excludedDomainsTitle', null, 'Smart Dark Mode Whitelist')}
                                        </p>
                                        <p className={`text-[11px] leading-snug ${isBright ? 'text-zinc-500' : 'text-zinc-400'}`}>
                                            {t(
                                                'cfg.appearance.excludedDomainsDesc',
                                                null,
                                                'Sites listed here (and their subdomains) keep their native theme. Paste any domain, full URL, or *.domain.com wildcard.'
                                            )}
                                        </p>
                                    </div>

                                    <div className="flex items-center gap-1 flex-shrink-0">
                                        <button
                                            type="button"
                                            onClick={handleResetDarkWhitelist}
                                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium border transition cursor-pointer active:scale-95 ${isBright
                                                    ? 'bg-black/[0.03] border-black/[0.08] text-zinc-600 hover:bg-black/[0.06] hover:text-zinc-950'
                                                    : 'bg-white/[0.04] border-white/[0.08] text-zinc-400 hover:bg-white/[0.08] hover:text-white'
                                                }`}
                                            title={t('cfg.appearance.whitelistResetTooltip', null, 'Restore recommended natively-dark sites')}
                                        >
                                            <RotateCcw size={10} />
                                            <span>{t('cfg.appearance.whitelistResetBtn', null, 'Reset Defaults')}</span>
                                        </button>
                                        {exclusionsList.length > 0 && (
                                            <button
                                                type="button"
                                                onClick={handleClearDarkWhitelist}
                                                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium border transition cursor-pointer active:scale-95 ${isBright
                                                        ? 'bg-black/[0.03] border-black/[0.08] text-zinc-600 hover:bg-rose-500/10 hover:border-rose-500/25 hover:text-rose-600'
                                                        : 'bg-white/[0.04] border-white/[0.08] text-zinc-400 hover:bg-rose-500/15 hover:border-rose-500/25 hover:text-rose-300'
                                                    }`}
                                                title={t('cfg.appearance.whitelistClearTooltip', null, 'Remove all excluded domains')}
                                            >
                                                <Trash2 size={10} />
                                                <span>{t('cfg.common.clear', null, 'Clear')}</span>
                                            </button>
                                        )}
                                    </div>
                                </div>

                                {/* Add Domain / URL Form */}
                                <form onSubmit={handleAddDarkWhitelist} className="space-y-1.5">
                                    <div className="flex gap-2">
                                        <input
                                            type="text"
                                            value={darkWhitelistInput}
                                            onChange={(e) => {
                                                setDarkWhitelistInput(e.target.value);
                                                if (darkWhitelistError) setDarkWhitelistError('');
                                            }}
                                            placeholder={t('cfg.appearance.whitelistInputPlaceholder', null, 'e.g. github.com, https://docs.site.com, or *.example.com')}
                                            className={`flex-1 min-w-0 px-3.5 py-1.5 rounded-full text-xs font-mono outline-none border transition ${darkWhitelistError
                                                    ? 'border-rose-500/60 focus:border-rose-500'
                                                    : (isBright
                                                        ? 'bg-white border-black/15 text-zinc-900 placeholder:text-zinc-400 focus:border-accent'
                                                        : 'bg-black/40 border-white/[0.08] text-white placeholder:text-white/30 focus:border-accent')
                                                } ${isBright ? 'bg-white text-zinc-900' : 'bg-black/40 text-white'}`}
                                        />
                                        <button
                                            type="submit"
                                            disabled={!darkWhitelistInput.trim()}
                                            className="inline-flex items-center gap-1 px-4 py-1.5 rounded-full bg-accent hover:bg-accent-hover disabled:opacity-40 disabled:cursor-not-allowed text-zinc-950 font-semibold text-xs transition cursor-pointer active:scale-95 shadow-xs"
                                        >
                                            <Plus size={13} strokeWidth={2.5} />
                                            <span>{t('cfg.common.add', null, 'Add')}</span>
                                        </button>
                                    </div>

                                    {darkWhitelistError && (
                                        <p className="text-[11px] text-rose-400 flex items-center gap-1.5 pl-1">
                                            <AlertCircle size={11} className="flex-shrink-0" />
                                            <span>{darkWhitelistError}</span>
                                        </p>
                                    )}

                                    {!darkWhitelistError && normalizedDarkInputPreview && (
                                        <p className={`text-[11px] flex items-center gap-1.5 pl-1 ${isBright ? 'text-zinc-500' : 'text-zinc-400'}`}>
                                            <span>{t('cfg.appearance.whitelistWillAdd', null, 'Will add:')}</span>
                                            <span className={`font-mono font-semibold px-1.5 py-0.5 rounded ${isBright ? 'bg-black/[0.05] text-zinc-800' : 'bg-white/[0.07] text-accent'
                                                }`}>
                                                {normalizedDarkInputPreview}
                                            </span>
                                        </p>
                                    )}
                                </form>

                                {/* Search / Filter Input when list has multiple entries */}
                                {exclusionsList.length > 4 && (
                                    <div className={`relative flex items-center rounded-xl border px-2.5 ${isBright
                                            ? 'bg-white/80 border-black/[0.08] focus-within:border-accent'
                                            : 'bg-black/30 border-white/[0.06] focus-within:border-accent/60'
                                        }`}>
                                        <Search size={12} className={isBright ? 'text-zinc-400' : 'text-white/35'} />
                                        <input
                                            type="text"
                                            value={darkWhitelistSearch}
                                            onChange={(e) => setDarkWhitelistSearch(e.target.value)}
                                            placeholder={t('cfg.appearance.whitelistSearchPlaceholder', null, 'Filter excluded domains...')}
                                            className={`flex-1 min-w-0 bg-transparent border-none outline-none px-2 py-1.5 text-xs ${isBright ? 'text-zinc-800 placeholder:text-zinc-400' : 'text-white/90 placeholder:text-white/30'
                                                }`}
                                        />
                                        {searchQuery && (
                                            <span className={`text-[10px] font-mono mr-1.5 ${isBright ? 'text-zinc-500' : 'text-white/40'}`}>
                                                {filteredExclusions.length}/{exclusionsList.length}
                                            </span>
                                        )}
                                        {darkWhitelistSearch && (
                                            <button
                                                type="button"
                                                onClick={() => setDarkWhitelistSearch('')}
                                                className={`p-0.5 rounded transition cursor-pointer ${isBright ? 'text-zinc-400 hover:text-zinc-700' : 'text-white/35 hover:text-white'}`}
                                            >
                                                <X size={11} />
                                            </button>
                                        )}
                                    </div>
                                )}

                                {/* Excluded Domain Pills */}
                                <div className="flex flex-wrap gap-1.5 max-h-44 overflow-y-auto hide-scroll pt-0.5">
                                    {exclusionsList.length === 0 ? (
                                        <span className={`text-[11px] italic py-1 ${isBright ? 'text-zinc-400' : 'text-white/35'}`}>
                                            {t('cfg.appearance.whitelistEmpty', null, 'No excluded domains. Smart Dark Mode will evaluate all websites automatically.')}
                                        </span>
                                    ) : filteredExclusions.length === 0 ? (
                                        <span className={`text-[11px] italic py-1 ${isBright ? 'text-zinc-400' : 'text-white/35'}`}>
                                            {t('cfg.appearance.whitelistNoMatches', { query: darkWhitelistSearch }, `No whitelisted domains matching "${darkWhitelistSearch}".`)}
                                        </span>
                                    ) : (
                                        filteredExclusions.map((domain) => {
                                            const isWildcard = domain.startsWith('*.');
                                            return (
                                                <span
                                                    key={domain}
                                                    className={`inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-lg text-xs font-mono border transition ${isWildcard
                                                            ? (isBright
                                                                ? 'bg-amber-500/[0.08] border-amber-500/25 text-amber-900 shadow-xs'
                                                                : 'bg-accent/10 border-accent/25 text-accent')
                                                            : (isBright
                                                                ? 'bg-white border-black/10 text-zinc-800 shadow-xs'
                                                                : 'bg-white/[0.04] border-white/10 text-zinc-200')
                                                        }`}
                                                >
                                                    <Globe size={11} className={isWildcard ? 'text-accent opacity-90' : (isBright ? 'text-zinc-400' : 'text-white/35')} />
                                                    <span>{domain}</span>
                                                    <button
                                                        type="button"
                                                        onClick={() => handleRemoveDarkWhitelist(domain)}
                                                        className="p-0.5 rounded hover:bg-rose-500/20 hover:text-rose-400 text-zinc-400 transition cursor-pointer"
                                                        title={t('cfg.common.remove', null, 'Remove')}
                                                    >
                                                        <X size={11} />
                                                    </button>
                                                </span>
                                            );
                                        })
                                    )}
                                </div>
                            </div>
                        );
                    })()}
                </div>
            )}

            {/* 2. QUICK PRESETS */}
            {appearanceSubTab === 'presets' && (
                <div className="space-y-3">
                    <SectionHeader
                        icon={Sparkles}
                        title={t('cfg.appearance.quickPresetsTitle', null, 'Quick Presets')}
                        subtitle={t('cfg.appearance.quickPresetsDesc', null, 'Apply curated interface themes or open Preset Studio.')}
                        action={
                            <button
                                type="button"
                                onClick={() => openStudio()}
                                className={`inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg border transition cursor-pointer active:scale-95 ${isBright
                                        ? 'bg-black/[0.02] text-zinc-700 hover:text-zinc-950 border-black/[0.07] hover:border-black/20 hover:bg-black/5'
                                        : 'bg-white/[0.02] text-zinc-300 hover:text-white border-white/[0.06] hover:border-white/15 hover:bg-white/[0.05]'
                                    }`}
                            >
                                <Sliders size={13} strokeWidth={2} />
                                <span>{t('cfg.appearance.presetStudioArrow', null, 'Preset Studio')} &rarr;</span>
                            </button>
                        }
                    />

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {[...EXPERIENCE_PRESETS, ...(customPresets || [])].map((p) => {
                            const PresetIcon = getPresetIcon(p.icon);
                            const isSelected = (storeActivePresetId || activePresetId) === p.id;
                            const rawTagline = PRESET_TAGLINES[p.id] || p.tagline;
                            const displayName = p.isCustom ? p.name : t(`cfg.presets.${p.id}.name`, null, p.name);
                            const displayTagline = p.isCustom ? rawTagline : t(`cfg.presets.${p.id}.tagline`, null, rawTagline);

                            const handleActivate = () => {
                                const toastTarget = showToast || useUIStore.getState().showToast;
                                applyExperiencePreset(p, {
                                    uiStore: useUIStore.getState(),
                                    tabStore: useTabStore.getState(),
                                    showToast: () => toastTarget?.(t('cfg.presets.appliedToast', { name: displayName }, `Preset Applied: ${displayName}`))
                                });
                                setActivePresetId(p.id);
                                setStoreActivePresetId?.(p.id);
                            };

                            return (
                                <div
                                    key={p.id}
                                    className={`p-3.5 rounded-2xl border text-left transition-all duration-200 flex flex-col justify-between group relative ${isSelected
                                            ? (isBright
                                                ? 'bg-accent/15 border-accent text-zinc-950 shadow-md ring-1 ring-accent/30'
                                                : 'bg-accent/10 border-accent text-white shadow-[0_0_20px_rgba(var(--accent-rgb,212,188,148),0.15)] ring-1 ring-accent/40')
                                            : (isBright
                                                ? 'bg-black/[0.02] border-black/[0.07] hover:border-black/20 text-zinc-800 hover:shadow-xs'
                                                : 'bg-white/[0.02] border-white/[0.06] hover:border-white/15 text-zinc-200 hover:shadow-xs')
                                        }`}
                                >
                                    <div className="flex items-center justify-between gap-2 mb-2">
                                        <button
                                            type="button"
                                            onClick={handleActivate}
                                            className="flex items-center gap-2 min-w-0 text-left cursor-pointer outline-none active:scale-[0.99] flex-1"
                                        >
                                            <div
                                                className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 border"
                                                style={{
                                                    backgroundColor: `${p.accentColor}18`,
                                                    borderColor: `${p.accentColor}40`,
                                                    color: p.accentColor
                                                }}
                                            >
                                                <PresetIcon size={14} />
                                            </div>
                                            <div className="flex items-center gap-1.5 min-w-0">
                                                <span className="text-xs font-bold truncate">{displayName}</span>
                                                {isSelected && (
                                                    <span className="w-1.5 h-1.5 rounded-full bg-accent flex-shrink-0" />
                                                )}
                                            </div>
                                        </button>

                                        <div className="flex items-center gap-1 shrink-0">
                                            {p.isCustom && (
                                                <button
                                                    type="button"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        openStudio(p.id);
                                                    }}
                                                    title={t('cfg.appearance.editInStudio', null, 'Edit in Preset Studio')}
                                                    className={`p-1 rounded-lg border transition cursor-pointer ${isBright ? 'border-black/[0.07] hover:bg-black/5 text-zinc-600 hover:text-zinc-900' : 'border-white/[0.06] hover:bg-white/10 text-zinc-400 hover:text-white'
                                                        }`}
                                                >
                                                    <Edit3 size={11} />
                                                </button>
                                            )}
                                            <button
                                                type="button"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    duplicatePreset(p.id);
                                                }}
                                                title={t('cfg.appearance.duplicatePreset', null, 'Duplicate Preset')}
                                                className={`p-1 rounded-lg border transition cursor-pointer ${isBright ? 'border-black/[0.07] hover:bg-black/5 text-zinc-600' : 'border-white/[0.06] hover:bg-white/10 text-zinc-400 hover:text-white'
                                                    }`}
                                            >
                                                <Copy size={11} />
                                            </button>
                                            {p.isCustom && (
                                                <button
                                                    type="button"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        deleteCustomPreset(p.id);
                                                    }}
                                                    title={t('cfg.appearance.deleteCustomPreset', null, 'Delete Custom Preset')}
                                                    className="p-1 rounded-lg border border-red-500/30 text-red-400 hover:bg-red-500/10 transition cursor-pointer"
                                                >
                                                    <Trash2 size={11} />
                                                </button>
                                            )}
                                        </div>
                                    </div>

                                    <button
                                        type="button"
                                        onClick={handleActivate}
                                        className="w-full mb-2 cursor-pointer outline-none active:scale-[0.99] text-left"
                                    >
                                        <PresetLayoutWireframe preset={p} isSelected={isSelected} isBright={isBright} compact={true} />
                                    </button>

                                    <button
                                        type="button"
                                        onClick={handleActivate}
                                        className="w-full text-left cursor-pointer outline-none"
                                    >
                                        <p className={`text-[11px] leading-snug line-clamp-1 ${isBright ? 'text-zinc-600' : 'text-zinc-400'}`}>
                                            {displayTagline}
                                        </p>
                                    </button>
                                </div>
                            );
                        })}
                    </div>
                </div>
            )}

            {/* 3. WALLPAPER & BACKDROP + 4. LIVE WALLPAPER PLAYBACK */}
            {appearanceSubTab === 'wallpaper' && (
                <div className="space-y-6">
                    <div className="space-y-3">
                        <SectionHeader
                            icon={ImageIcon}
                            title={t('cfg.appearance.wallpaperTitle', null, 'Wallpaper & Backdrop')}
                            subtitle={t('cfg.appearance.wallpaperDesc', null, 'Customize homepage backgrounds, live video/GIF wallpapers, and transitions.')}
                            action={
                                customWallpaper && (
                                    <button
                                        type="button"
                                        onClick={handleResetWallpaper}
                                        className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-all cursor-pointer ${isBright
                                                ? 'bg-black/[0.02] text-zinc-700 hover:text-zinc-950 border-black/[0.07] hover:bg-black/5'
                                                : 'bg-white/[0.02] text-zinc-300 hover:text-white border-white/[0.06] hover:bg-white/[0.06]'
                                            }`}
                                        title={t('cfg.appearance.resetWallpaperTitle', null, 'Reset to default wallpaper')}
                                    >
                                        <RotateCcw size={12} />
                                        <span>{t('cfg.appearance.resetToDefault', null, 'Reset to Default')}</span>
                                    </button>
                                )
                            }
                        />

                        {/* Wallpaper Preview & Source Import Container */}
                        <div className={`p-3.5 px-4 rounded-xl border space-y-3 ${isBright ? 'bg-black/[0.02] border-black/[0.07]' : 'bg-white/[0.02] border-white/[0.06]'
                            }`}>
                            <div className={`flex flex-col sm:flex-row gap-4 items-start sm:items-center p-3 rounded-xl border ${isBright ? 'bg-white/75 border-black/[0.07]' : 'bg-black/30 border-white/[0.06]'
                                }`}>
                                <WallpaperPreviewThumbnail
                                    customWallpaper={customWallpaper}
                                    loopMode={wallpaperVideoLoopMode}
                                    crossfadeDuration={wallpaperVideoCrossfadeDuration}
                                    dimming={wallpaperDimming}
                                    blur={wallpaperBlur}
                                    blurEnabled={blurWallpaper}
                                    defaultThumbnail={DEFAULT_STOCK_THUMBNAIL}
                                />

                                <div className="flex-1 min-w-0 space-y-1">
                                    <div className="flex items-center gap-2 flex-wrap">
                                        <span className={`text-xs font-medium ${isBright ? 'text-zinc-800' : 'text-zinc-200'}`}>
                                            {t('cfg.appearance.activeSource', null, 'Active Source:')}
                                        </span>
                                        <span className="text-xs font-mono font-semibold text-accent">
                                            {getLocalizedWallpaperBadge(customWallpaper, customWallpaperSource)}
                                        </span>
                                        {customWallpaperSource === 'file' && (
                                            <span className={`text-[10px] italic ${isBright ? 'text-zinc-500' : 'text-zinc-400'}`}>
                                                {t('cfg.appearance.localOnlyNote', null, '(Local only, skipped during cloud sync)')}
                                            </span>
                                        )}
                                    </div>
                                    <p className={`text-[11px] leading-relaxed truncate ${isBright ? 'text-zinc-500' : 'text-zinc-400'}`}>
                                        {!customWallpaper
                                            ? t('cfg.appearance.wallpaperDescDefault', null, 'Default dynamic landscape wallpaper is active. Import your own photo, GIF, or looping video to personalize your workspace.')
                                            : customWallpaperSource === 'file'
                                                ? t('cfg.appearance.wallpaperDescFile', null, 'Using an imported local media file stored safely in your application data directory.')
                                                : t('cfg.appearance.wallpaperDescUrl', { url: customWallpaperOriginalUrl || customWallpaper }, `Loaded from web URL: ${customWallpaperOriginalUrl || customWallpaper}`)}
                                    </p>
                                </div>
                            </div>

                            {/* Import Controls */}
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                {/* Local File Import */}
                                <div className={`p-3 rounded-xl border flex flex-col justify-between gap-3 ${isBright ? 'bg-white/75 border-black/[0.07]' : 'bg-white/[0.02] border-white/[0.06]'
                                    }`}>
                                    <div>
                                        <p className={`text-xs font-medium flex items-center gap-1.5 ${isBright ? 'text-zinc-800' : 'text-zinc-200'}`}>
                                            <Upload size={13} className="text-accent" />
                                            <span>{t('cfg.appearance.chooseFromDrive', null, 'Choose from Hard Drive')}</span>
                                        </p>
                                        <p className={`text-[11px] mt-1 leading-snug ${isBright ? 'text-zinc-500' : 'text-zinc-400'}`}>
                                            {t('cfg.appearance.chooseFromDriveDesc', null, 'Pick a JPG, PNG, WebP, GIF, or MP4/WebM video from your PC. Automatically saved into app storage.')}
                                        </p>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={handleImportWallpaperFile}
                                        disabled={isImportingFile}
                                        className={`w-full py-2 px-3 rounded-lg text-xs font-semibold border transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 ${isBright
                                                ? 'bg-black/[0.04] hover:bg-black/[0.08] text-zinc-900 border-black/[0.07]'
                                                : 'bg-white/10 hover:bg-white/15 text-white border-white/[0.06]'
                                            }`}
                                    >
                                        {isImportingFile ? (
                                            <RefreshCw size={13} className="animate-spin text-accent" />
                                        ) : (
                                            <Upload size={13} />
                                        )}
                                        <span>{isImportingFile ? t('cfg.appearance.importing', null, 'Importing...') : t('cfg.appearance.browseMediaFile', null, 'Browse Media File...')}</span>
                                    </button>
                                </div>

                                {/* Web URL Import */}
                                <div className={`p-3 rounded-xl border flex flex-col justify-between gap-3 ${isBright ? 'bg-white/75 border-black/[0.07]' : 'bg-white/[0.02] border-white/[0.06]'
                                    }`}>
                                    <div>
                                        <p className={`text-xs font-medium flex items-center gap-1.5 ${isBright ? 'text-zinc-800' : 'text-zinc-200'}`}>
                                            <LinkIcon size={13} className="text-accent" />
                                            <span>{t('cfg.appearance.importFromUrl', null, 'Import from Web URL')}</span>
                                        </p>
                                        <p className={`text-[11px] mt-1 leading-snug ${isBright ? 'text-zinc-500' : 'text-zinc-400'}`}>
                                            {t('cfg.appearance.importFromUrlDesc', null, 'Paste any public image, GIF, or video URL (.mp4, .webm). Cached locally and synced across devices.')}
                                        </p>
                                    </div>
                                    <form onSubmit={handleImportWallpaperUrl} className="flex gap-2">
                                        <input
                                            type="url"
                                            value={wallpaperUrlInput}
                                            onChange={(e) => setWallpaperUrlInput(e.target.value)}
                                            placeholder="https://... (.jpg, .png, .gif, .mp4, .webm)"
                                            className={`flex-1 min-w-0 border focus:border-accent rounded-lg px-2.5 py-1.5 text-xs outline-none transition-colors ${isBright
                                                    ? 'bg-white border-black/[0.08] text-zinc-900 placeholder-zinc-400'
                                                    : 'bg-black/40 border-white/[0.06] text-white placeholder-white/25'
                                                }`}
                                        />
                                        <button
                                            type="submit"
                                            disabled={isImportingUrl || !wallpaperUrlInput.trim()}
                                            className="py-1.5 px-3 rounded-lg text-xs font-semibold bg-accent text-black hover:bg-accent/90 transition-all flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed flex-shrink-0"
                                        >
                                            {isImportingUrl ? (
                                                <RefreshCw size={12} className="animate-spin" />
                                            ) : (
                                                <span>{t('cfg.common.apply', null, 'Apply')}</span>
                                            )}
                                        </button>
                                    </form>
                                </div>
                            </div>
                        </div>

                        <SettingCard
                            icon={Sliders}
                            title={t('cfg.appearance.dimmingTitle', null, 'Backdrop Contrast Dimming')}
                            description={t('cfg.appearance.dimmingDesc', null, 'Adjust dark overlay to ensure text and tab readability over bright wallpapers.')}
                        >
                            <div className="flex items-center gap-3 flex-shrink-0">
                                <input
                                    type="range"
                                    min={0}
                                    max={80}
                                    step={5}
                                    value={wallpaperDimming}
                                    onChange={(e) => setWallpaperDimming(Number(e.target.value))}
                                    className={`w-32 sm:w-44 h-1.5 ${isBright ? 'bg-black/10' : 'bg-white/10'} rounded-lg appearance-none cursor-pointer accent-accent`}
                                />
                                <span className="text-xs font-mono font-semibold text-accent w-10 text-right select-none">{wallpaperDimming}%</span>
                            </div>
                        </SettingCard>

                        <SettingCard
                            icon={ImageIcon}
                            title={t('cfg.appearance.blurWallpaperTitle', null, 'Blur Wallpaper Background')}
                            description={t('cfg.appearance.blurWallpaperDesc', null, 'When disabled, the wallpaper stays crisp and sharp while UI panels retain frosted glass blur.')}
                        >
                            <SettingToggle
                                isChecked={!!blurWallpaper}
                                onToggle={() => toggleSetting('blurWallpaper')}
                            />
                        </SettingCard>

                        {blurWallpaper && (
                            <SettingCard
                                icon={SlidersHorizontal}
                                title={t('cfg.appearance.wallpaperBlurAmountTitle', null, 'Wallpaper Blur Intensity')}
                                description={t('cfg.appearance.wallpaperBlurAmountDesc', null, 'Adjust background wallpaper blur without affecting UI panel frosted glass blur.')}
                            >
                                <div className="flex items-center gap-3 flex-shrink-0">
                                    <input
                                        type="range"
                                        min={0}
                                        max={48}
                                        step={2}
                                        value={wallpaperBlur}
                                        onChange={(e) => setWallpaperBlur(Number(e.target.value))}
                                        className={`w-32 sm:w-44 h-1.5 ${isBright ? 'bg-black/10' : 'bg-white/10'} rounded-lg appearance-none cursor-pointer accent-accent`}
                                    />
                                    <span className="text-xs font-mono font-semibold text-accent w-10 text-right select-none">{wallpaperBlur}px</span>
                                </div>
                            </SettingCard>
                        )}

                        {isCurrentLive && (
                            <>
                                <SettingCard
                                    icon={RotateCcw}
                                    title={t('cfg.appearance.loopModeTitle', null, 'Live Wallpaper Loop Mode')}
                                    description={t('cfg.appearance.loopModeDesc', null, 'Choose how video and animated GIF wallpapers transition between cycles.')}
                                >
                                    <div className="min-w-[260px]">
                                        <SlidingPillSwitcher
                                            options={[
                                                { id: 'crossfade', label: t('cfg.appearance.loopCrossfade', null, 'Cross-Dissolve') },
                                                { id: 'dip', label: t('cfg.appearance.loopDip', null, 'Ambient Dip') },
                                                { id: 'cut', label: t('cfg.appearance.loopCut', null, 'Instant Cut') }
                                            ]}
                                            value={wallpaperVideoLoopMode}
                                            onChange={(mode) => setWallpaperVideoLoopMode(mode)}
                                            isBright={isBright}
                                            size="sm"
                                        />
                                    </div>
                                </SettingCard>

                                {wallpaperVideoLoopMode !== 'cut' && (
                                    <SettingCard
                                        icon={SlidersHorizontal}
                                        title={wallpaperVideoLoopMode === 'dip'
                                            ? t('cfg.appearance.dipDurationTitle', null, 'Ambient Dip Duration')
                                            : t('cfg.appearance.dissolveDurationTitle', null, 'Loop Dissolve Duration')}
                                        description={
                                            wallpaperVideoLoopMode === 'dip'
                                                ? t('cfg.appearance.dipDurationDesc', null, 'Total time of the ambient fade-down and return cycle.')
                                                : t('cfg.appearance.dissolveDurationDesc', null, 'Length of the blending overlap window between loop endings and beginnings.')
                                        }
                                    >
                                        <div className="flex items-center gap-3 flex-shrink-0">
                                            <input
                                                type="range"
                                                min={0.4}
                                                max={2.5}
                                                step={0.1}
                                                value={wallpaperVideoCrossfadeDuration}
                                                onChange={(e) => setWallpaperVideoCrossfadeDuration(Number(e.target.value))}
                                                className={`w-32 sm:w-44 h-1.5 ${isBright ? 'bg-black/10' : 'bg-white/10'} rounded-lg appearance-none cursor-pointer accent-accent`}
                                            />
                                            <span className="text-xs font-mono font-semibold text-accent w-10 text-right select-none">{wallpaperVideoCrossfadeDuration.toFixed(1)}s</span>
                                        </div>
                                    </SettingCard>
                                )}
                            </>
                        )}
                    </div>

                    {/* 4. LIVE WALLPAPER PLAYBACK */}
                    <div className="space-y-3">
                        <SectionHeader
                            icon={Play}
                            title={t('cfg.appearance.livePlaybackTitle', null, 'Live Wallpaper Playback')}
                            subtitle={t('cfg.appearance.livePlaybackDesc', null, 'Control when animated wallpapers play or pause to save resources.')}
                        />

                        <SettingCard
                            icon={Zap}
                            title={t('cfg.appearance.pauseUnfocusedTitle', null, 'Pause When Window is Unfocused')}
                            description={t('cfg.appearance.pauseUnfocusedDesc', null, 'Automatically pause video and animated GIF playback when QBrowse is minimized or unfocused to eliminate CPU/GPU drain.')}
                        >
                            <SettingToggle
                                isChecked={settings?.pauseWallpaperInBackground !== false}
                                onToggle={() => toggleSetting('pauseWallpaperInBackground')}
                            />
                        </SettingCard>

                        <SettingCard
                            icon={Globe}
                            title={t('cfg.appearance.pauseWebviewTitle', null, 'Pause While Browsing Websites')}
                            description={t('cfg.appearance.pauseWebviewDesc', null, 'Pause animated video and GIF wallpapers whenever an active website tab is open, resuming automatically on the New Tab page.')}
                        >
                            <SettingToggle
                                isChecked={!!settings?.pauseWallpaperOnWebview}
                                onToggle={() => toggleSetting('pauseWallpaperOnWebview')}
                            />
                        </SettingCard>

                        <SettingCard
                            icon={BatteryCharging}
                            title={t('cfg.appearance.pauseEcoTitle', null, 'Pause in Eco / Battery Saver Mode')}
                            description={t('cfg.appearance.pauseEcoDesc', null, 'Freeze animated wallpapers during laptop battery saving or Eco Mode.')}
                        >
                            <SettingToggle
                                isChecked={settings?.pauseWallpaperInEcoMode !== false}
                                onToggle={() => toggleSetting('pauseWallpaperInEcoMode')}
                            />
                        </SettingCard>
                    </div>
                </div>
            )}

            {/* 5. GLASS & SURFACE EFFECTS */}
            {appearanceSubTab === 'effects' && (
                <div className="space-y-3">
                    <SectionHeader
                        icon={Layers}
                        title={t('cfg.appearance.glassEffectsTitle', null, 'Glass & Surface Effects')}
                        subtitle={t('cfg.appearance.glassEffectsDesc', null, 'Adjust frosted glass blur intensity and ambient glow.')}
                    />

                    <SettingCard
                        icon={Sliders}
                        title={t('cfg.appearance.glassmorphismTitle', null, 'UI Transparency (Glassmorphism)')}
                        description={t('cfg.appearance.glassmorphismDesc', null, 'Disable backdrop-blur translucency for weaker GPUs.')}
                    >
                        <SettingToggle isChecked={isGlassEnabled} onToggle={() => setIsGlassEnabled(!isGlassEnabled)} />
                    </SettingCard>

                    <SettingCard
                        icon={Sparkles}
                        title={t('cfg.appearance.frostedBlurTitle', null, 'Liquid Glass UI Frosted Blur')}
                        description={t('cfg.appearance.frostedBlurDesc', null, 'Adjust frosted glass diffusion on UI surfaces (Sidebar, TopBar, and tab windows).')}
                    >
                        <div className="flex items-center gap-3 flex-shrink-0">
                            <input
                                type="range"
                                min={0}
                                max={48}
                                step={2}
                                value={uiGlassBlur}
                                onChange={(e) => setUiGlassBlur(Number(e.target.value))}
                                className={`w-32 sm:w-44 h-1.5 ${isBright ? 'bg-black/10' : 'bg-white/10'} rounded-lg appearance-none cursor-pointer accent-accent`}
                            />
                            <span className="text-xs font-mono font-semibold text-accent w-10 text-right select-none">{uiGlassBlur}px</span>
                        </div>
                    </SettingCard>

                    <SettingCard
                        icon={Maximize2}
                        title={t('cfg.appearance.swipeAnimTitle', null, 'Space Swipe Animations')}
                        description={t('cfg.appearance.swipeAnimDesc', null, 'Physical screen swipe transitions when switching workspace tabs.')}
                    >
                        <SettingToggle isChecked={isSwipeEnabled} onToggle={() => setIsSwipeEnabled(!isSwipeEnabled)} />
                    </SettingCard>

                    <SettingCard
                        icon={Sparkles}
                        title={t('cfg.appearance.faviconGlowTitle', null, 'Active Tab Favicon Glow')}
                        description={t('cfg.appearance.faviconGlowDesc', null, 'Render a subtle glowing aura around active tab favicons.')}
                    >
                        <SettingToggle isChecked={!!settings.faviconGlow} onToggle={() => toggleSetting('faviconGlow')} />
                    </SettingCard>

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
                </div>
            )}
        </div>
    );
}
