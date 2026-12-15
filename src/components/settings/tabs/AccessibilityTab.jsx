import React from 'react';
import {
    Eye, Keyboard, Minus, Plus, RotateCcw, Sliders, Sparkles, Type, Volume2, VolumeX, Zap, ZoomIn
} from 'lucide-react';
import {
    SectionHeader, SettingCard, SettingToggle
} from '../settingsShared';

export default function AccessibilityTab(props) {
    const {
        isBright,
        isSystemReducedMotion,
        openReadAloud,
        osPlatform,
        setSettingValue,
        setZoomLevel,
        settings,
        showToast,
        t,
        toggleSetting
    } = props;

    return (
        <div className="animate-tab-fade space-y-6">
            <div className="flex items-center justify-between flex-wrap gap-3 pr-14">
                <div>
                    <h3 className="text-2xl font-bold mb-1">{t('cfg.accessibility.title', null, 'Accessibility')}</h3>
                    <p className={`text-xs ${isBright ? 'text-zinc-500' : 'text-zinc-400'}`}>
                        {t('cfg.accessibility.subtitle', null, 'Customize visual contrast, dyslexia typography, vestibular comfort, and navigation aids.')}
                    </p>
                </div>

                <button
                    onClick={() => {
                        openReadAloud();
                        showToast(t('cfg.accessibility.toastReadAloud', null, 'Read Aloud assistant launched.'));
                    }}
                    className="flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-accent text-zinc-950 font-bold hover:bg-accent-hover text-xs shadow-sm transition active:scale-95 cursor-pointer"
                >
                    <Volume2 size={14} />
                    <span>{t('cfg.accessibility.startReadAloud', null, 'Start Read Aloud')}</span>
                    <span className="px-1.5 py-0.5 rounded bg-black/15 text-[10px] font-mono">Alt+R</span>
                </button>
            </div>

            {/* Section 1: Visual Contrast & Typography */}
            <div className="space-y-3">
                <SectionHeader
                    icon={Eye}
                    title={t('cfg.accessibility.visualSectionTitle', null, 'Visual Contrast & Typography')}
                    description={t('cfg.accessibility.visualSectionDesc', null, 'High-contrast legibility, specialized typeface, minimum text sizing, and page scale.')}
                />

                <SettingCard
                    icon={Eye}
                    title={t('cfg.accessibility.highContrastTitle', null, 'High Contrast Mode')}
                    description={t('cfg.accessibility.highContrastDesc', null, 'Amplifies text luminance, defines stark contrast boundaries, and strips soft shadows across the QBrowse interface and web pages.')}
                >
                    <SettingToggle
                        isChecked={!!settings.a11yHighContrast}
                        onToggle={() => toggleSetting('a11yHighContrast')}
                    />
                </SettingCard>

                <SettingCard
                    icon={Type}
                    title={t('cfg.accessibility.dyslexiaTitle', null, 'Dyslexia-Friendly Font (OpenDyslexic)')}
                    description={t('cfg.accessibility.dyslexiaDesc', null, 'Applies gravity-weighted OpenDyslexic typography with increased letter spacing to combat letter flipping and improve reading comprehension.')}
                >
                    <SettingToggle
                        isChecked={!!settings.a11yDyslexiaFont}
                        onToggle={() => toggleSetting('a11yDyslexiaFont')}
                    />
                </SettingCard>

                <SettingCard
                    icon={Sliders}
                    title={t('cfg.accessibility.minTextSizeTitle', null, 'Minimum Text Size')}
                    description={t('cfg.accessibility.minTextSizeDesc', null, 'Enforces an absolute lower bound on font size so small captions and body text remain clearly readable.')}
                >
                    <div className="flex items-center gap-1.5">
                        {['default', '12px', '14px', '16px', '18px'].map((sz) => (
                            <button
                                key={sz}
                                onClick={() => setSettingValue('a11yMinFontSize', sz)}
                                className={`px-2.5 py-1 text-xs rounded-lg transition font-mono ${(settings.a11yMinFontSize || 'default') === sz
                                        ? 'bg-accent text-zinc-950 font-bold shadow-sm'
                                        : isBright
                                            ? 'bg-black/5 hover:bg-black/10 text-zinc-700'
                                            : 'bg-white/5 hover:bg-white/10 text-white/70'
                                    }`}
                            >
                                {sz === 'default' ? t('cfg.common.default', null, 'Default') : sz}
                            </button>
                        ))}
                    </div>
                </SettingCard>

                <SettingCard
                    icon={ZoomIn}
                    title={t('cfg.accessibility.pageZoomTitle', null, 'Default Page Zoom')}
                    description={t('cfg.accessibility.pageZoomDesc', null, 'Base magnification scale applied across tabs. Standard baseline is 100%.')}
                >
                    <div className="flex items-center gap-2">
                        {/* Dedicated Reset Slot on the LEFT - Fixed width (40px) so stepper pill NEVER shifts position! */}
                        <div className="w-10 h-10 flex items-center justify-center flex-shrink-0">
                            <button
                                type="button"
                                onClick={() => {
                                    setSettingValue('a11yPageZoom', 100);
                                    setZoomLevel(100);
                                }}
                                disabled={(settings.a11yPageZoom || 100) === 100}
                                title={t('cfg.accessibility.resetZoomTitle', null, 'Reset zoom to 100%')}
                                className={`w-9 h-9 rounded-xl flex items-center justify-center border transition-all duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] active:scale-90 cursor-pointer ${(settings.a11yPageZoom || 100) !== 100
                                        ? 'scale-100 opacity-100 pointer-events-auto rotate-0 shadow-sm'
                                        : 'scale-0 opacity-0 pointer-events-none -rotate-90'
                                    } ${isBright
                                        ? 'bg-black/[0.04] hover:bg-black/10 text-zinc-600 hover:text-zinc-900 border-black/10 shadow-xs'
                                        : 'bg-white/[0.04] hover:bg-white/10 text-white/60 hover:text-accent border-white/[0.08] shadow-xs'
                                    }`}
                            >
                                <RotateCcw size={14} strokeWidth={2.2} className="transition-transform duration-300 active:-rotate-45" />
                            </button>
                        </div>

                        {/* Substantial Liquid Glass Stepper Capsule (h-10) - Fixed geometry */}
                        <div className={`flex items-center h-10 rounded-2xl border backdrop-blur-xl transition-all ${isBright
                                ? 'bg-black/[0.03] hover:bg-black/[0.05] border-black/[0.08] shadow-[0_2px_8px_rgba(0,0,0,0.04),inset_0_1px_0_0_rgba(255,255,255,0.8)]'
                                : 'bg-white/[0.04] hover:bg-white/[0.06] border-white/[0.08] shadow-[0_4px_16px_rgba(0,0,0,0.3),inset_0_1px_0_0_rgba(255,255,255,0.08)]'
                            }`}>
                            {/* Minus Button */}
                            <button
                                type="button"
                                onClick={() => {
                                    const currentZoom = settings.a11yPageZoom || 100;
                                    const steps = [50, 67, 75, 80, 90, 100, 110, 125, 150, 175, 200];
                                    const lowerSteps = steps.filter(s => s < currentZoom);
                                    const nextVal = lowerSteps.length > 0 ? lowerSteps[lowerSteps.length - 1] : Math.max(50, currentZoom - 10);
                                    setSettingValue('a11yPageZoom', nextVal);
                                    setZoomLevel(nextVal);
                                }}
                                disabled={(settings.a11yPageZoom || 100) <= 50}
                                title={t('cfg.accessibility.zoomOutTitle', null, 'Zoom out')}
                                className={`w-10 h-full rounded-l-2xl flex items-center justify-center transition-all cursor-pointer active:scale-90 disabled:opacity-20 disabled:cursor-not-allowed ${isBright
                                        ? 'hover:bg-black/5 active:bg-black/10 text-zinc-700'
                                        : 'hover:bg-white/10 active:bg-white/15 text-white/80'
                                    }`}
                            >
                                <Minus size={14} strokeWidth={2.5} />
                            </button>

                            {/* Vertical Divider */}
                            <div className={`w-px h-5 ${isBright ? 'bg-black/10' : 'bg-white/10'}`} />

                            {/* Center Value */}
                            <div
                                onClick={() => {
                                    if ((settings.a11yPageZoom || 100) !== 100) {
                                        setSettingValue('a11yPageZoom', 100);
                                        setZoomLevel(100);
                                    }
                                }}
                                title={(settings.a11yPageZoom || 100) !== 100 ? t('cfg.accessibility.clickResetZoomTitle', null, 'Click to reset to 100%') : t('cfg.accessibility.defaultScaleTitle', null, 'Default scale (100%)')}
                                className={`w-20 h-full flex items-center justify-center select-none cursor-pointer transition-colors ${(settings.a11yPageZoom || 100) === 100
                                        ? isBright ? 'text-zinc-700' : 'text-zinc-200'
                                        : 'text-accent font-bold drop-shadow-[0_0_8px_rgba(212,188,148,0.25)]'
                                    }`}
                            >
                                <span className="font-mono text-sm font-bold tracking-tight">
                                    {settings.a11yPageZoom || 100}%
                                </span>
                            </div>

                            {/* Vertical Divider */}
                            <div className={`w-px h-5 ${isBright ? 'bg-black/10' : 'bg-white/10'}`} />

                            {/* Plus Button */}
                            <button
                                type="button"
                                onClick={() => {
                                    const currentZoom = settings.a11yPageZoom || 100;
                                    const steps = [50, 67, 75, 80, 90, 100, 110, 125, 150, 175, 200];
                                    const higherSteps = steps.filter(s => s > currentZoom);
                                    const nextVal = higherSteps.length > 0 ? higherSteps[0] : Math.min(200, currentZoom + 10);
                                    setSettingValue('a11yPageZoom', nextVal);
                                    setZoomLevel(nextVal);
                                }}
                                disabled={(settings.a11yPageZoom || 100) >= 200}
                                title={t('cfg.accessibility.zoomInTitle', null, 'Zoom in')}
                                className={`w-10 h-full rounded-r-2xl flex items-center justify-center transition-all cursor-pointer active:scale-90 disabled:opacity-20 disabled:cursor-not-allowed ${isBright
                                        ? 'hover:bg-black/5 active:bg-black/10 text-zinc-700'
                                        : 'hover:bg-white/10 active:bg-white/15 text-white/80'
                                    }`}
                            >
                                <Plus size={14} strokeWidth={2.5} />
                            </button>
                        </div>
                    </div>
                </SettingCard>
            </div>

            {/* Section 2: Motion & Vestibular */}
            <div className="space-y-3">
                <SectionHeader
                    icon={Zap}
                    title={t('cfg.accessibility.motionSectionTitle', null, 'Motion & Vestibular Comfort')}
                    description={t('cfg.accessibility.motionSectionDesc', null, 'Protect against motion sickness and vestibular strain by suppressing rapid animations.')}
                />

                <SettingCard
                    icon={Zap}
                    title={t('cfg.accessibility.reducedMotionTitle', null, 'Force Reduced Motion')}
                    description={
                        settings?.a11yReducedMotion
                            ? t('cfg.accessibility.reducedMotionForced', null, 'Reduced motion is manually forced on. Browser interface transitions, Tab Map 3D tilt, and web animations are suppressed.')
                            : isSystemReducedMotion
                                ? (osPlatform === 'darwin'
                                    ? t('cfg.accessibility.reducedMotionSysDarwin', null, 'macOS Reduce Motion is currently turned on in System Settings. Transitions and animations are automatically suppressed to match macOS.')
                                    : osPlatform === 'linux'
                                        ? t('cfg.accessibility.reducedMotionSysLinux', null, 'System Accessibility animations are currently turned off in your OS. Transitions and animations are automatically suppressed to match your desktop settings.')
                                        : t('cfg.accessibility.reducedMotionSysWin', null, 'Windows Accessibility animations are currently turned off in your OS. Transitions and animations are automatically suppressed to match Windows.'))
                                : (osPlatform === 'darwin'
                                    ? t('cfg.accessibility.reducedMotionDefDarwin', null, 'Disables browser interface transitions, suppresses parallax scrolling, and instructs websites to halt decorative animations. Automatically syncs with macOS Reduce Motion.')
                                    : osPlatform === 'linux'
                                        ? t('cfg.accessibility.reducedMotionDefLinux', null, 'Disables browser interface transitions, suppresses parallax scrolling, and instructs websites to halt decorative animations. Automatically syncs with OS Animation Effects.')
                                        : t('cfg.accessibility.reducedMotionDefWin', null, 'Disables browser interface transitions, suppresses parallax scrolling, and instructs websites to halt decorative animations. Automatically syncs with Windows Animation Effects.'))
                    }
                >
                    <SettingToggle
                        isChecked={!!settings.a11yReducedMotion}
                        onToggle={() => toggleSetting('a11yReducedMotion')}
                    />
                </SettingCard>

                <SettingCard
                    icon={VolumeX}
                    title={t('cfg.accessibility.autoplayTitle', null, 'Suppress Media Autoplay')}
                    description={t('cfg.accessibility.autoplayDesc', null, 'Prevents background video elements and HTML5 audiovisual streams from auto-playing without explicit user initiation.')}
                >
                    <SettingToggle
                        isChecked={!!settings.a11ySuppressAutoplay}
                        onToggle={() => toggleSetting('a11ySuppressAutoplay')}
                    />
                </SettingCard>
            </div>

            {/* Section 3: Keyboard & Motor Navigation */}
            <div className="space-y-3">
                <SectionHeader
                    icon={Keyboard}
                    title={t('cfg.accessibility.keyboardSectionTitle', null, 'Keyboard Navigation & Focus Indicators')}
                    description={t('cfg.accessibility.keyboardSectionDesc', null, 'Independent keyboard operation, high-visibility focus indicators, and text caret browsing.')}
                />

                <SettingCard
                    icon={Keyboard}
                    title={t('cfg.accessibility.caretTitle', null, 'Caret Browsing (Text Cursor Navigation)')}
                    description={t('cfg.accessibility.caretDesc', null, 'Place a moveable typing cursor on any web page to select text, scroll, and navigate purely via arrow keys. Press F7 at any time.')}
                >
                    <div className="flex items-center gap-3">
                        <span className={`text-[10px] font-mono px-2 py-0.5 rounded border ${isBright ? 'bg-black/[0.04] border-black/[0.07] text-zinc-600' : 'bg-white/[0.04] border-white/[0.06] text-zinc-400'}`}>F7</span>
                        <SettingToggle
                            isChecked={!!settings.a11yCaretBrowsing}
                            onToggle={() => toggleSetting('a11yCaretBrowsing')}
                        />
                    </div>
                </SettingCard>

                <SettingCard
                    icon={Sliders}
                    title={t('cfg.accessibility.focusRingsTitle', null, 'High-Visibility Keyboard Focus Rings')}
                    description={t('cfg.accessibility.focusRingsDesc', null, 'Renders a high-contrast 3px glowing amber border around whichever link, button, or input currently holds keyboard focus.')}
                >
                    <SettingToggle
                        isChecked={!!settings.a11yFocusRings}
                        onToggle={() => toggleSetting('a11yFocusRings')}
                    />
                </SettingCard>
            </div>

            {/* Section 4: Audio & Multimodal Reading */}
            <div className="space-y-3">
                <SectionHeader
                    icon={Volume2}
                    title={t('cfg.accessibility.audioSectionTitle', null, 'Auditory & Reading Assistance')}
                    description={t('cfg.accessibility.audioSectionDesc', null, 'Text-to-speech engine, automatic video subtitles, and mono audio downmixing.')}
                />

                <SettingCard
                    icon={Volume2}
                    title={t('cfg.accessibility.readAloudTitle', null, 'Read Aloud Floating Assistant')}
                    description={t('cfg.accessibility.readAloudDesc', null, 'Launches the dedicated text-to-speech toolbar to read web articles, news, or selected text with synchronized speech.')}
                >
                    <button
                        onClick={() => {
                            openReadAloud();
                            showToast(t('cfg.accessibility.toastReadAloud', null, 'Read Aloud assistant launched.'));
                        }}
                        className={`px-3 py-1.5 rounded-xl border text-xs font-medium transition active:scale-95 flex items-center gap-2 cursor-pointer ${isBright ? 'bg-black/[0.04] hover:bg-black/[0.08] border-black/[0.07] text-zinc-800' : 'bg-white/[0.04] hover:bg-white/[0.08] border-white/[0.06] text-white'
                            }`}
                    >
                        <span>{t('cfg.accessibility.launchToolbar', null, 'Launch Toolbar')}</span>
                        <span className="text-[10px] font-mono opacity-50">Alt+R</span>
                    </button>
                </SettingCard>

                <SettingCard
                    icon={Sparkles}
                    title={t('cfg.accessibility.captionsTitle', null, 'Force Video Closed Captions (Subtitles)')}
                    description={t('cfg.accessibility.captionsDesc', null, 'Automatically instructs HTML5 video players to activate native closed caption and subtitle text tracks by default.')}
                >
                    <SettingToggle
                        isChecked={!!settings.a11yVideoCaptions}
                        onToggle={() => toggleSetting('a11yVideoCaptions')}
                    />
                </SettingCard>

                <SettingCard
                    icon={VolumeX}
                    title={t('cfg.accessibility.monoAudioTitle', null, 'Mono Audio Downmix')}
                    description={t('cfg.accessibility.monoAudioDesc', null, 'Combines left and right stereo audio channels into both ears to ensure no content is missed for users with unilateral hearing.')}
                >
                    <SettingToggle
                        isChecked={!!settings.a11yMonoAudio}
                        onToggle={() => toggleSetting('a11yMonoAudio')}
                    />
                </SettingCard>
            </div>
        </div>
    );
}
