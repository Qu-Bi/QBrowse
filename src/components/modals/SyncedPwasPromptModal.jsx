import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { AppWindow, Check, CloudDownload, X, Loader2 } from 'lucide-react';
import usePwaStore from '../../store/usePwaStore';
import useUIStore from '../../store/useUIStore';
import useTabStore from '../../store/useTabStore';
import useProfileStore from '../../store/useProfileStore';
import { getLiquidGlassInlineStyle, getLiquidGlassSurfaceClasses, getLiquidGlassCardClasses } from '../../utils/liquidGlassStyles';
import { WebsiteFavicon } from '../common/OmniboxLeadingIcon';
import { useTranslation } from '../../i18n/index';

export default function SyncedPwasPromptModal() {
    const { t } = useTranslation();
    const pendingSyncedPwas = usePwaStore((state) => state.pendingSyncedPwas) || [];
    const installSyncedPwas = usePwaStore((state) => state.installSyncedPwas);
    const dismissSyncedPwas = usePwaStore((state) => state.dismissSyncedPwas);
    const showToast = useUIStore((state) => state.showToast);
    const theme = useUIStore((state) => state.theme);
    const activeSpace = useTabStore((state) => state.activeSpace);
    const activeProfileId = useProfileStore((state) => state.activeProfileId) || 'default';
    const isBright = theme === 'light' && activeSpace !== 'ghost' && activeSpace !== 'tor';

    const [selectedIds, setSelectedIds] = useState([]);
    const [isInstalling, setIsInstalling] = useState(false);

    useEffect(() => {
        if (pendingSyncedPwas.length > 0) {
            setSelectedIds(pendingSyncedPwas.map((p) => p.id));
            setIsInstalling(false);
        }
    }, [pendingSyncedPwas]);

    useEffect(() => {
        if (pendingSyncedPwas.length === 0) return undefined;
        const onKey = (e) => {
            if (e.key === 'Escape' && !isInstalling) dismissSyncedPwas([], false);
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [pendingSyncedPwas.length, isInstalling, dismissSyncedPwas]);

    if (pendingSyncedPwas.length === 0 || typeof document === 'undefined') return null;

    const toggleId = (id) => {
        if (isInstalling) return;
        setSelectedIds((prev) =>
            prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
        );
    };

    const handleInstall = async () => {
        const chosen = pendingSyncedPwas.filter((p) => selectedIds.includes(p.id));
        if (chosen.length === 0) {
            dismissSyncedPwas([], false);
            return;
        }
        setIsInstalling(true);
        try {
            const results = await installSyncedPwas(chosen, activeProfileId);
            const okCount = results.filter((r) => r.ok).length;
            showToast(
                t('pwa.syncedInstalledToast', { count: okCount }, `Installed ${okCount} synced web app${okCount === 1 ? '' : 's'}`)
            );
        } finally {
            setIsInstalling(false);
        }
    };

    const handleDismissForever = () => {
        const ids = [];
        pendingSyncedPwas.forEach((p) => {
            if (p.id) ids.push(p.id);
            if (p.origin) ids.push(p.origin);
        });
        dismissSyncedPwas(ids, true);
    };

    return createPortal(
        <div
            className="fixed inset-0 z-[95000] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-fade-in"
            onClick={() => { if (!isInstalling) dismissSyncedPwas([], false); }}
        >
            <div
                style={getLiquidGlassInlineStyle(isBright)}
                className={`w-full max-w-md rounded-3xl p-5 border animate-modal-spring ${getLiquidGlassSurfaceClasses(isBright)} ${
                    isBright ? 'text-zinc-900 border-black/10' : 'text-white border-white/15'
                }`}
                onClick={(e) => e.stopPropagation()}
            >
                <div className="flex items-start justify-between gap-3 mb-4">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-2xl bg-accent/20 border border-accent/35 text-accent flex items-center justify-center flex-shrink-0">
                            <CloudDownload size={19} />
                        </div>
                        <div>
                            <h3 className="text-sm font-bold leading-snug">
                                {t('pwa.syncedTitle', null, 'Synced Web Apps Found')}
                            </h3>
                            <p className={`text-[11px] leading-snug ${isBright ? 'text-zinc-600' : 'text-white/60'}`}>
                                {t('pwa.syncedDesc', null, 'Choose which web apps from your other QBrowse devices to install here.')}
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        disabled={isInstalling}
                        onClick={() => dismissSyncedPwas([], false)}
                        className={`p-1.5 rounded-xl transition cursor-pointer ${isBright ? 'hover:bg-black/5 text-zinc-500' : 'hover:bg-white/10 text-white/60'}`}
                        title={t('common.close', null, 'Close')}
                    >
                        <X size={15} />
                    </button>
                </div>

                <div className="space-y-2 max-h-64 overflow-y-auto pr-0.5 mb-4">
                    {pendingSyncedPwas.map((pwa, idx) => {
                        const checked = selectedIds.includes(pwa.id);
                        return (
                            <button
                                key={pwa.id}
                                type="button"
                                disabled={isInstalling}
                                onClick={() => toggleId(pwa.id)}
                                style={{ animationDelay: `${Math.min(idx, 8) * 35}ms` }}
                                className={`w-full flex items-center gap-3 p-3 rounded-2xl border text-left transition-all duration-150 cursor-pointer animate-tile-in active:scale-[0.985] ${getLiquidGlassCardClasses(isBright)} ${
                                    checked
                                        ? 'border-accent/55 bg-accent/10'
                                        : (isBright ? 'border-black/[0.08] opacity-75' : 'border-white/[0.08] opacity-75')
                                }`}
                            >
                                <div className={`w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 overflow-hidden ${isBright ? 'bg-black/[0.04]' : 'bg-white/[0.06]'}`}>
                                    {pwa.iconUrl ? (
                                        <WebsiteFavicon url={pwa.startUrl} iconUrl={pwa.iconUrl} size={22} />
                                    ) : (
                                        <AppWindow size={18} className="text-accent" />
                                    )}
                                </div>
                                <div className="flex-1 min-w-0">
                                    <div className="text-xs font-semibold truncate">{pwa.name}</div>
                                    <div className={`text-[10px] font-mono truncate ${isBright ? 'text-zinc-500' : 'text-white/50'}`}>
                                        {pwa.origin}
                                    </div>
                                </div>
                                <div className={`w-5 h-5 rounded-lg border flex items-center justify-center transition-all duration-150 ${
                                    checked
                                        ? 'bg-accent border-accent text-zinc-950 scale-100'
                                        : (isBright ? 'border-black/20 bg-white/60 scale-95' : 'border-white/25 bg-black/30 scale-95')
                                }`}>
                                    {checked && <Check size={12} strokeWidth={3} />}
                                </div>
                            </button>
                        );
                    })}
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/10">
                    <button
                        type="button"
                        disabled={isInstalling}
                        onClick={handleDismissForever}
                        className={`px-3 py-1.5 rounded-xl text-[11px] font-medium transition cursor-pointer ${
                            isBright ? 'text-zinc-500 hover:text-zinc-800 hover:bg-black/5' : 'text-white/50 hover:text-white hover:bg-white/10'
                        }`}
                    >
                        {t('pwa.dontAskForThese', null, "Don't ask")}
                    </button>
                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            disabled={isInstalling}
                            onClick={() => dismissSyncedPwas([], false)}
                            className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                                isBright ? 'bg-black/[0.04] border-black/10 text-zinc-700 hover:bg-black/[0.08]' : 'bg-white/[0.06] border-white/10 text-white/80 hover:bg-white/12'
                            }`}
                        >
                            {t('pwa.laterBtn', null, 'Later')}
                        </button>
                        <button
                            type="button"
                            disabled={isInstalling || selectedIds.length === 0}
                            onClick={handleInstall}
                            className="px-4 py-1.5 rounded-xl text-xs font-bold bg-accent text-zinc-950 hover:brightness-110 disabled:opacity-45 disabled:cursor-not-allowed transition flex items-center gap-1.5 cursor-pointer active:scale-95 shadow-sm"
                        >
                            {isInstalling && <Loader2 size={13} className="animate-spin" />}
                            <span>
                                {t('pwa.installSelected', { count: selectedIds.length }, `Install (${selectedIds.length})`)}
                            </span>
                        </button>
                    </div>
                </div>
            </div>
        </div>,
        document.body
    );
}
