import React from 'react';
import { X, Minus, Square, Maximize2 } from 'lucide-react';
import { useTranslation } from '../../i18n/index';

export default function WindowControls({
    isBright = false,
    frameCurvature = 'default',
    style = 'mac',
    order = 'auto',
    dockSide = 'left',
    compact = false
}) {
    const { t } = useTranslation();

    const effectiveControlsOrder = (order === 'close-first' || order === 'left')
        ? 'close-first'
        : (order === 'minimize-first' || order === 'right')
            ? 'minimize-first'
            : (dockSide === 'right' ? 'minimize-first' : 'close-first');

    const isCloseFirst = effectiveControlsOrder === 'close-first';

    if (style === 'windows') {
        const btnSize = compact ? 'w-5 h-5' : 'w-6 h-6';
        const btnClose = (
            <button
                key="win-close"
                type="button"
                onClick={() => window.electronAPI?.close?.()}
                className={`${btnSize} ${frameCurvature === 'square' ? 'rounded-none' : 'rounded-md'} flex items-center justify-center transition-all duration-150 active:scale-95 cursor-pointer hover:bg-red-500 hover:text-white ${isBright ? 'text-zinc-600' : 'text-white/70'}`}
                title={t('common.close', null, 'Close')}
            >
                <X size={compact ? 11 : 12} strokeWidth={2} />
            </button>
        );
        const btnMin = (
            <button
                key="win-min"
                type="button"
                onClick={() => window.electronAPI?.minimize?.()}
                className={`${btnSize} ${frameCurvature === 'square' ? 'rounded-none' : 'rounded-md'} flex items-center justify-center transition-all duration-150 active:scale-95 cursor-pointer ${isBright ? 'text-zinc-600 hover:text-zinc-950 hover:bg-black/[0.06]' : 'text-white/70 hover:text-white hover:bg-white/10'}`}
                title={t('chrome.windowMinimize', null, 'Minimize')}
            >
                <Minus size={compact ? 10 : 11} strokeWidth={2} />
            </button>
        );
        const btnMax = (
            <button
                key="win-max"
                type="button"
                onClick={() => window.electronAPI?.maximize?.()}
                className={`${btnSize} ${frameCurvature === 'square' ? 'rounded-none' : 'rounded-md'} flex items-center justify-center transition-all duration-150 active:scale-95 cursor-pointer ${isBright ? 'text-zinc-600 hover:text-zinc-950 hover:bg-black/[0.06]' : 'text-white/70 hover:text-white hover:bg-white/10'}`}
                title={t('chrome.windowMaximize', null, 'Maximize')}
            >
                <Square size={compact ? 9 : 10} strokeWidth={1.8} />
            </button>
        );

        return (
            <div className="flex items-center gap-0.5 flex-row shrink-0" style={{ WebkitAppRegion: 'no-drag' }}>
                {isCloseFirst ? [btnClose, btnMin, btnMax] : [btnMin, btnMax, btnClose]}
            </div>
        );
    }

    if (style === 'minimal') {
        const dotSize = compact ? 'w-3 h-3' : 'w-3.5 h-3.5';
        const btnClose = (
            <button
                key="min-close"
                type="button"
                onClick={() => window.electronAPI?.close?.()}
                className={`${dotSize} ${frameCurvature === 'square' ? 'rounded-none' : 'rounded-full'} border transition-all duration-200 hover:scale-110 active:scale-90 flex items-center justify-center group/btn cursor-pointer ${isBright
                    ? 'bg-black/10 border-black/15 hover:bg-red-500/20 hover:border-red-400 hover:shadow-[0_0_10px_rgba(239,68,68,0.4)]'
                    : 'bg-white/15 border-white/20 hover:bg-red-500/30 hover:border-red-400 hover:shadow-[0_0_10px_rgba(239,68,68,0.5)]'}`}
                title={t('common.close', null, 'Close')}
            >
                <X size={8} strokeWidth={2.5} className="opacity-0 group-hover/btn:opacity-100 text-red-400 transition-opacity duration-150" />
            </button>
        );
        const btnMin = (
            <button
                key="min-min"
                type="button"
                onClick={() => window.electronAPI?.minimize?.()}
                className={`${dotSize} ${frameCurvature === 'square' ? 'rounded-none' : 'rounded-full'} border transition-all duration-200 hover:scale-110 active:scale-90 flex items-center justify-center group/btn cursor-pointer ${isBright
                    ? 'bg-black/10 border-black/15 hover:bg-amber-500/20 hover:border-amber-400 hover:shadow-[0_0_10px_rgba(245,158,11,0.4)]'
                    : 'bg-white/15 border-white/20 hover:bg-amber-500/30 hover:border-amber-400 hover:shadow-[0_0_10px_rgba(245,158,11,0.5)]'}`}
                title={t('chrome.windowMinimize', null, 'Minimize')}
            >
                <Minus size={8} strokeWidth={2.5} className="opacity-0 group-hover/btn:opacity-100 text-amber-300 transition-opacity duration-150" />
            </button>
        );
        const btnMax = (
            <button
                key="min-max"
                type="button"
                onClick={() => window.electronAPI?.maximize?.()}
                className={`${dotSize} ${frameCurvature === 'square' ? 'rounded-none' : 'rounded-full'} border transition-all duration-200 hover:scale-110 active:scale-90 flex items-center justify-center group/btn cursor-pointer ${isBright
                    ? 'bg-black/10 border-black/15 hover:bg-emerald-500/20 hover:border-emerald-400 hover:shadow-[0_0_10px_rgba(16,185,129,0.4)]'
                    : 'bg-white/15 border-white/20 hover:bg-emerald-500/30 hover:border-emerald-400 hover:shadow-[0_0_10px_rgba(16,185,129,0.5)]'}`}
                title={t('chrome.windowMaximize', null, 'Maximize')}
            >
                <Maximize2 size={8} strokeWidth={2.5} className="opacity-0 group-hover/btn:opacity-100 text-emerald-300 transition-opacity duration-150" />
            </button>
        );

        return (
            <div className={`flex items-center ${compact ? 'gap-1.5' : 'gap-2'} flex-row shrink-0`} style={{ WebkitAppRegion: 'no-drag' }}>
                {isCloseFirst ? [btnClose, btnMin, btnMax] : [btnMin, btnMax, btnClose]}
            </div>
        );
    }

    // macOS Window Controls (Default)
    const dotSize = compact ? 'w-3 h-3' : 'w-3.5 h-3.5';
    const btnClose = (
        <button
            key="mac-close"
            type="button"
            onClick={() => window.electronAPI?.close?.()}
            className={`${dotSize} ${frameCurvature === 'square' ? 'rounded-none' : 'rounded-full'} bg-red-500/80 hover:bg-red-400 transition-all duration-150 hover:scale-110 active:scale-90 shadow-[0_0_8px_rgba(239,68,68,0.5)] flex items-center justify-center group/btn cursor-pointer`}
            title={t('common.close', null, 'Close')}
        >
            <X size={compact ? 8 : 10} className="opacity-0 group-hover/btn:opacity-100 text-black transition-opacity duration-150" />
        </button>
    );
    const btnMin = (
        <button
            key="mac-min"
            type="button"
            onClick={() => window.electronAPI?.minimize?.()}
            className={`${dotSize} ${frameCurvature === 'square' ? 'rounded-none' : 'rounded-full'} bg-yellow-500/80 hover:bg-yellow-400 transition-all duration-150 hover:scale-110 active:scale-90 shadow-[0_0_8px_rgba(234,179,8,0.5)] flex items-center justify-center group/btn cursor-pointer`}
            title={t('chrome.windowMinimize', null, 'Minimize')}
        >
            <Minus size={compact ? 8 : 10} className="opacity-0 group-hover/btn:opacity-100 text-black transition-opacity duration-150" />
        </button>
    );
    const btnMax = (
        <button
            key="mac-max"
            type="button"
            onClick={() => window.electronAPI?.maximize?.()}
            className={`${dotSize} ${frameCurvature === 'square' ? 'rounded-none' : 'rounded-full'} bg-green-500/80 hover:bg-green-400 transition-all duration-150 hover:scale-110 active:scale-90 shadow-[0_0_8px_rgba(34,197,94,0.5)] flex items-center justify-center group/btn cursor-pointer`}
            title={t('chrome.windowMaximize', null, 'Maximize')}
        >
            <Maximize2 size={compact ? 8 : 10} className="opacity-0 group-hover/btn:opacity-100 text-black transition-opacity duration-150" />
        </button>
    );

    return (
        <div className={`flex items-center ${compact ? 'gap-1.5' : 'gap-2'} flex-row shrink-0`} style={{ WebkitAppRegion: 'no-drag' }}>
            {isCloseFirst ? [btnClose, btnMin, btnMax] : [btnMin, btnMax, btnClose]}
        </div>
    );
}
