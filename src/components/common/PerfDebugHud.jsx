import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Activity, ChevronDown, ChevronUp, Download, Flag } from 'lucide-react';
import useUIStore from '../../store/useUIStore';
import { getLiquidGlassInlineStyle, getLiquidGlassSurfaceClasses } from '../../utils/liquidGlassStyles';
import { startRendererPerfCollector } from '../../utils/perfDebugRenderer';

export default function PerfDebugHud() {
    const theme = useUIStore((state) => state.theme);
    const isBright = theme === 'light' || theme === 'bright';
    const [status, setStatus] = useState(null);
    const [liveFps, setLiveFps] = useState(0);
    const [collapsed, setCollapsed] = useState(false);
    const [isExporting, setIsExporting] = useState(false);
    const [lagFlash, setLagFlash] = useState(false);
    const collectorRef = useRef(null);

    useEffect(() => {
        let cancelled = false;
        let pollTimer = null;

        const init = async () => {
            if (!window.electronAPI?.perfDebugGetStatus) return;
            try {
                const initial = await window.electronAPI.perfDebugGetStatus();
                if (cancelled || !initial?.enabled) return;
                setStatus(initial);

                collectorRef.current = startRendererPerfCollector({
                    onLiveUpdate: ({ fps }) => {
                        if (!cancelled) setLiveFps(fps);
                    },
                });

                pollTimer = setInterval(async () => {
                    try {
                        const next = await window.electronAPI.perfDebugGetStatus();
                        if (!cancelled && next?.enabled) {
                            setStatus(next);
                        }
                    } catch (_) {}
                }, 2000);
            } catch (_) {}
        };

        init();

        return () => {
            cancelled = true;
            if (pollTimer) clearInterval(pollTimer);
            if (collectorRef.current) {
                collectorRef.current.cleanup();
                collectorRef.current = null;
            }
        };
    }, []);

    const handleMarkLag = useCallback(async () => {
        if (!collectorRef.current) return;
        try {
            const res = await collectorRef.current.triggerLagMark('User marked stutter');
            setLagFlash(true);
            setTimeout(() => setLagFlash(false), 900);
            if (res?.ok) {
                setStatus((prev) => (prev ? { ...prev, lagMarkCount: res.lagMarkCount } : prev));
                useUIStore.getState().showToast?.(`Lag spike #${res.lagMarkCount} recorded`);
            }
        } catch (_) {}
    }, []);

    const handleExport = useCallback(async () => {
        if (isExporting || !window.electronAPI?.perfDebugExportReport) return;
        setIsExporting(true);
        try {
            const res = await window.electronAPI.perfDebugExportReport({
                toDesktop: true,
                revealInExplorer: true,
            });
            if (res?.ok) {
                useUIStore.getState().showToast?.(`Perf report saved: ${res.filename}`);
            } else {
                useUIStore.getState().showToast?.('Failed to export performance report');
            }
        } catch (_) {
            useUIStore.getState().showToast?.('Failed to export performance report');
        } finally {
            setIsExporting(false);
        }
    }, [isExporting]);

    useEffect(() => {
        if (!status?.enabled) return;
        const onKeyDown = (e) => {
            if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'l') {
                e.preventDefault();
                handleMarkLag();
            } else if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'e') {
                e.preventDefault();
                handleExport();
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [status?.enabled, handleMarkLag, handleExport]);

    if (!status?.enabled || typeof document === 'undefined') {
        return null;
    }

    const ramMB = Math.round(status.latestRamMB || 0);
    const dotColor =
        liveFps > 0 && liveFps < 25
            ? 'bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.8)]'
            : liveFps > 0 && liveFps < 48
            ? 'bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.8)]'
            : 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]';

    return createPortal(
        <div
            id="qbrowse-perf-debug-hud"
            className={`fixed bottom-4 right-4 z-[99995] rounded-2xl px-2.5 py-1.5 flex items-center gap-2 text-[11px] font-medium select-none animate-fade-in ${getLiquidGlassSurfaceClasses(isBright)}`}
            style={getLiquidGlassInlineStyle(isBright)}
        >
            <span className={`w-2 h-2 rounded-full shrink-0 ${dotColor}`} />
            <span className="font-mono tabular-nums flex items-center gap-1.5">
                <Activity size={12} className="text-accent shrink-0" />
                <span>{liveFps > 0 ? `${liveFps} FPS` : 'REC'}</span>
                <span className={isBright ? 'text-zinc-400' : 'text-white/30'}>·</span>
                <span>{ramMB} MB</span>
            </span>

            {!collapsed && (
                <>
                    <button
                        type="button"
                        onClick={handleMarkLag}
                        title="Mark a lag/stutter moment (Ctrl+Shift+L)"
                        className={`px-2 py-1 rounded-lg border flex items-center gap-1 text-[10px] font-semibold transition cursor-pointer active:scale-95 ${
                            lagFlash
                                ? 'bg-amber-500/30 border-amber-400/50 text-amber-300'
                                : (isBright
                                    ? 'bg-black/[0.04] hover:bg-black/[0.08] border-black/[0.08] text-zinc-800'
                                    : 'bg-white/[0.06] hover:bg-white/[0.12] border-white/[0.10] text-white/90')
                        }`}
                    >
                        <Flag size={10} />
                        <span>Lag!{status.lagMarkCount > 0 ? ` (${status.lagMarkCount})` : ''}</span>
                    </button>

                    <button
                        type="button"
                        onClick={handleExport}
                        disabled={isExporting}
                        title="Export full performance report JSON to Desktop (Ctrl+Shift+E)"
                        className="px-2 py-1 rounded-lg border bg-accent/15 hover:bg-accent/25 border-accent/35 text-accent flex items-center gap-1 text-[10px] font-semibold transition cursor-pointer active:scale-95 disabled:opacity-50"
                    >
                        <Download size={10} />
                        <span>{isExporting ? 'Saving...' : 'Export'}</span>
                    </button>
                </>
            )}

            <button
                type="button"
                onClick={() => setCollapsed((v) => !v)}
                title={collapsed ? 'Expand diagnostics HUD' : 'Collapse diagnostics HUD'}
                className={`p-0.5 rounded-md transition cursor-pointer ${
                    isBright ? 'hover:bg-black/[0.06] text-zinc-500' : 'hover:bg-white/[0.08] text-white/50'
                }`}
            >
                {collapsed ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
            </button>
        </div>,
        document.body
    );
}
