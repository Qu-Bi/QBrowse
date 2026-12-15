import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Puzzle, X, Loader2 } from 'lucide-react';
import useExtensionStore from '../../store/useExtensionStore';
import useUIStore, { getAnimationTimeout } from '../../store/useUIStore';
import useTabStore from '../../store/useTabStore';
import useProfileStore from '../../store/useProfileStore';
import { getLiquidGlassInlineStyle, getLiquidGlassSurfaceClasses } from '../common/ContextMenuProvider';
import { useTranslation } from '../../i18n/index';

export default function ExtensionPopoutModal() {
    const { t } = useTranslation();
    const activePopout = useExtensionStore((state) => state.activePopout);
    const dismissActivePopout = useExtensionStore((state) => state.dismissActivePopout);
    const theme = useUIStore((state) => state.theme);
    const activeSpace = useTabStore((state) => state.activeSpace);
    const activeProfileId = useProfileStore((state) => state.activeProfileId);

    const isBright = theme === 'light' && activeSpace !== 'ghost' && activeSpace !== 'tor';

    const [displayedPopout, setDisplayedPopout] = useState(null);
    const [isClosing, setIsClosing] = useState(false);
    const [isLoaded, setIsLoaded] = useState(false);
    const [popoutZoom, setPopoutZoom] = useState(() => {
        try {
            const saved = parseFloat(localStorage.getItem('qbrowse_ext_popout_zoom'));
            if (!Number.isNaN(saved) && saved >= 0.7 && saved <= 1.0) return saved;
        } catch (_) {}
        return 0.9;
    });

    const webviewRef = useRef(null);
    const closeTimerRef = useRef(null);
    const closedWinIdsRef = useRef(new Set());

    const updatePopoutZoom = (nextZoom) => {
        const clamped = Math.round(Math.min(1.0, Math.max(0.7, nextZoom)) * 100) / 100;
        setPopoutZoom(clamped);
        try {
            localStorage.setItem('qbrowse_ext_popout_zoom', String(clamped));
        } catch (_) {}
    };

    const startExitAnimation = useCallback((notifyMain, targetWinId) => {
        if (notifyMain && targetWinId != null && !closedWinIdsRef.current.has(targetWinId)) {
            closedWinIdsRef.current.add(targetWinId);
            dismissActivePopout(targetWinId);
        }
        setIsClosing(true);
        if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
        closeTimerRef.current = setTimeout(() => {
            setDisplayedPopout(null);
            setIsClosing(false);
            closeTimerRef.current = null;
        }, getAnimationTimeout(220));
    }, [dismissActivePopout]);

    useEffect(() => {
        if (activePopout) {
            if (closeTimerRef.current) {
                clearTimeout(closeTimerRef.current);
                closeTimerRef.current = null;
            }
            const isNewWindow = !displayedPopout || displayedPopout.winId !== activePopout.winId;
            setDisplayedPopout(activePopout);
            setIsClosing(false);
            if (isNewWindow) {
                setIsLoaded(false);
            }
        } else if (displayedPopout && !isClosing) {
            startExitAnimation(false, displayedPopout.winId);
        }
    }, [activePopout, displayedPopout, isClosing, startExitAnimation]);

    useEffect(() => {
        return () => {
            if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
        };
    }, []);

    const handleClose = useCallback(() => {
        if (!displayedPopout || isClosing) return;
        startExitAnimation(true, displayedPopout.winId);
    }, [displayedPopout, isClosing, startExitAnimation]);

    useEffect(() => {
        if (!displayedPopout) return undefined;
        const onKeyDown = (e) => {
            if (e.key === 'Escape') {
                e.preventDefault();
                handleClose();
            }
        };
        window.addEventListener('keydown', onKeyDown);
        const unsubEscape = window.electronAPI?.onExtWebviewEscape?.((payload) => {
            try {
                const wvId = webviewRef.current?.getWebContentsId?.();
                if (!payload?.webContentsId || !wvId || payload.webContentsId === wvId) {
                    handleClose();
                }
            } catch (_) {
                handleClose();
            }
        });
        return () => {
            window.removeEventListener('keydown', onKeyDown);
            if (typeof unsubEscape === 'function') unsubEscape();
        };
    }, [displayedPopout, handleClose]);

    useEffect(() => {
        const wv = webviewRef.current;
        if (!wv || !displayedPopout) return undefined;
        const winId = displayedPopout.winId;

        const onDomReady = () => {
            try {
                wv.executeJavaScript(`try{window.__QBROWSE_POPOUT_WIN_ID__=${Number(winId)};}catch(_){}`).catch(() => {});
            } catch (_) {}
            try {
                if (typeof wv.setZoomFactor === 'function') {
                    wv.setZoomFactor(popoutZoom);
                }
            } catch (_) {}
            try {
                if (typeof wv.getWebContentsId === 'function') {
                    window.electronAPI?.extPopoutReady?.(winId, wv.getWebContentsId())?.catch?.(() => {});
                }
            } catch (_) {}
            try {
                wv.focus();
            } catch (_) {}
            setIsLoaded(true);
        };

        const onClose = () => {
            if (!closedWinIdsRef.current.has(winId)) {
                closedWinIdsRef.current.add(winId);
                dismissActivePopout(winId);
            }
            if (!isClosing) {
                startExitAnimation(false, winId);
            }
        };

        const onNewWindow = (e) => {
            if (e?.url && /^https?:\/\//i.test(e.url)) {
                useTabStore.getState().handleNewTab(e.url, true);
            }
        };

        wv.addEventListener('dom-ready', onDomReady);
        wv.addEventListener('close', onClose);
        wv.addEventListener('destroyed', onClose);
        wv.addEventListener('new-window', onNewWindow);
        return () => {
            wv.removeEventListener('dom-ready', onDomReady);
            wv.removeEventListener('close', onClose);
            wv.removeEventListener('destroyed', onClose);
            wv.removeEventListener('new-window', onNewWindow);
        };
    }, [displayedPopout?.winId, dismissActivePopout, isClosing, popoutZoom, startExitAnimation]);

    useEffect(() => {
        const wv = webviewRef.current;
        if (!wv || !displayedPopout || !isLoaded) return;
        try {
            if (typeof wv.setZoomFactor === 'function') {
                wv.setZoomFactor(popoutZoom);
            }
        } catch (_) {}
    }, [popoutZoom, isLoaded, displayedPopout?.winId]);

    if (!displayedPopout) return null;

    const cardWidth = Math.min(Math.max(Number(displayedPopout.width) || 400, 360), 760);
    const bodyHeight = Math.min(Math.max(Number(displayedPopout.height) || 560, 400), 680);
    const partition = `persist:profile_${displayedPopout.profileId || activeProfileId || 'default'}`;

    return (
        <div
            data-testid="extension-popout-modal"
            onClick={handleClose}
            className={`fixed inset-0 z-[95000] flex items-center justify-center p-4 bg-black/45 backdrop-blur-[3px] transition-opacity duration-200 ${
                isClosing ? 'opacity-0 pointer-events-none' : 'opacity-100'
            }`}
        >
            <div
                onClick={(e) => e.stopPropagation()}
                onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); }}
                style={{
                    ...getLiquidGlassInlineStyle(isBright),
                    width: `min(${cardWidth}px, calc(100vw - 32px))`
                }}
                className={`flex flex-col rounded-3xl overflow-hidden shadow-2xl ${getLiquidGlassSurfaceClasses(isBright)} ${
                    isClosing ? 'animate-pop-out pointer-events-none' : 'animate-pop-in'
                }`}
            >
                <div className={`flex items-center justify-between px-3.5 py-2.5 border-b select-none ${
                    isBright ? 'border-black/[0.08]' : 'border-white/[0.08]'
                }`}>
                    <div className="flex items-center gap-2 min-w-0">
                        {displayedPopout.iconUrl ? (
                            <img src={displayedPopout.iconUrl} alt="" className="w-4 h-4 rounded object-contain shrink-0" />
                        ) : (
                            <Puzzle size={14} className="text-accent shrink-0" />
                        )}
                        <span className={`text-xs font-semibold truncate ${isBright ? 'text-zinc-900' : 'text-white/95'}`}>
                            {displayedPopout.name || 'Extension'}
                        </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                        <div className={`flex items-center rounded-full px-1 py-0.5 text-[10px] font-mono ${
                            isBright ? 'bg-black/[0.05] text-zinc-600' : 'bg-white/[0.07] text-white/65'
                        }`}>
                            <button
                                type="button"
                                onClick={() => updatePopoutZoom(popoutZoom - 0.05)}
                                className="px-1 hover:text-accent transition cursor-pointer"
                                title="Zoom out"
                            >
                                -
                            </button>
                            <span className="px-0.5 min-w-[30px] text-center">{Math.round(popoutZoom * 100)}%</span>
                            <button
                                type="button"
                                onClick={() => updatePopoutZoom(popoutZoom + 0.05)}
                                className="px-1 hover:text-accent transition cursor-pointer"
                                title="Zoom in"
                            >
                                +
                            </button>
                        </div>
                        <button
                            type="button"
                            onClick={handleClose}
                            className={`p-1 rounded-full transition-all duration-150 active:scale-90 cursor-pointer ${
                                isBright ? 'hover:bg-black/[0.06] text-zinc-600' : 'hover:bg-white/10 text-white/65'
                            }`}
                            title={t('common.close', null, 'Close')}
                        >
                            <X size={14} />
                        </button>
                    </div>
                </div>

                <div
                    style={{ height: `min(${bodyHeight}px, calc(100vh - 110px))` }}
                    className="relative w-full overflow-hidden"
                >
                    {!isLoaded && (
                        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                            <Loader2 size={20} className="animate-spin text-accent/80" />
                        </div>
                    )}
                    <webview
                        key={displayedPopout.winId}
                        ref={webviewRef}
                        src={displayedPopout.url}
                        partition={partition}
                        className={`w-full h-full bg-transparent transition-opacity duration-200 ${
                            isLoaded ? 'opacity-100' : 'opacity-0'
                        }`}
                        allowpopups="true"
                    />
                </div>
            </div>
        </div>
    );
}
