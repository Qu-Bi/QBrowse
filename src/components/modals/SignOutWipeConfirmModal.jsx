import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { LogOut, AlertTriangle, ShieldAlert, Loader2, X } from 'lucide-react';
import { useTranslation } from '../../i18n/index';
import useSyncStore from '../../store/useSyncStore';
import useUIStore from '../../store/useUIStore';
import useTabStore from '../../store/useTabStore';
import {
    getLiquidGlassSurfaceClasses,
    getLiquidGlassCardClasses,
    getLiquidGlassInlineStyle
} from '../../utils/liquidGlassStyles';

export default function SignOutWipeConfirmModal() {
    const { t } = useTranslation();
    const pendingSignOutConfirm = useSyncStore((s) => s.pendingSignOutConfirm);
    const isWipingOnSignOut = useSyncStore((s) => s.isWipingOnSignOut);
    const cancelLogoutConfirm = useSyncStore((s) => s.cancelLogoutConfirm);
    const logout = useSyncStore((s) => s.logout);

    const theme = useUIStore((s) => s.theme);
    const activeSpace = useTabStore((s) => s.activeSpace);
    const isBright = theme === 'light' && activeSpace !== 'ghost' && activeSpace !== 'tor';

    useEffect(() => {
        if (!pendingSignOutConfirm || isWipingOnSignOut) return;
        const onKey = (e) => {
            if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                cancelLogoutConfirm();
            }
        };
        window.addEventListener('keydown', onKey, true);
        return () => window.removeEventListener('keydown', onKey, true);
    }, [pendingSignOutConfirm, isWipingOnSignOut, cancelLogoutConfirm]);

    if (!pendingSignOutConfirm) return null;

    return createPortal(
        <div
            className="fixed inset-0 z-[95000] flex items-center justify-center p-4 bg-black/55 backdrop-blur-md animate-fade-in"
            onClick={() => { if (!isWipingOnSignOut) cancelLogoutConfirm(); }}
        >
            <div
                onClick={(e) => e.stopPropagation()}
                style={getLiquidGlassInlineStyle(isBright)}
                className={`w-full max-w-md rounded-3xl p-6 border shadow-2xl animate-modal-spring ${getLiquidGlassSurfaceClasses(isBright)} ${
                    isBright ? 'text-zinc-900' : 'text-white'
                }`}
            >
                <div className="flex items-start justify-between gap-3 mb-4">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-2xl bg-red-500/15 border border-red-500/30 flex items-center justify-center text-red-400 shrink-0">
                            <AlertTriangle size={20} />
                        </div>
                        <div>
                            <h3 className="text-base font-bold leading-tight">
                                {t('pop.sync.signOutWipeTitle', null, 'Sign Out & Wipe Local Data?')}
                            </h3>
                            <p className={`text-xs mt-0.5 ${isBright ? 'text-zinc-500' : 'text-white/55'}`}>
                                {t('pop.sync.signOutWipeSubtitle', null, 'Your encrypted cloud data remains safely stored in QSync.')}
                            </p>
                        </div>
                    </div>
                    {!isWipingOnSignOut && (
                        <button
                            type="button"
                            onClick={cancelLogoutConfirm}
                            className={`p-1.5 rounded-xl transition cursor-pointer ${
                                isBright ? 'text-zinc-400 hover:text-zinc-700 hover:bg-black/5' : 'text-white/45 hover:text-white hover:bg-white/10'
                            }`}
                        >
                            <X size={16} />
                        </button>
                    )}
                </div>

                <div className={`rounded-2xl p-3.5 mb-5 space-y-2 text-xs leading-relaxed ${getLiquidGlassCardClasses(isBright)}`}>
                    <p className={isBright ? 'text-zinc-700' : 'text-white/80'}>
                        {t(
                            'pop.sync.signOutWipeBody',
                            null,
                            'Signing out of QBrowse Cloud will permanently erase all local tabs, browsing history, QVault passwords, settings, presets, GitHub integration tokens, profiles, extensions, cookies, and site data from this device, and unregister this device from QSync.'
                        )}
                    </p>
                    <p className={`flex items-center gap-1.5 text-[11px] font-medium ${isBright ? 'text-emerald-700' : 'text-emerald-300/90'}`}>
                        <ShieldAlert size={13} className="shrink-0" />
                        <span>
                            {t('pop.sync.signOutWipeKept', null, 'Downloaded AI models and Firebase configuration are kept.')}
                        </span>
                    </p>
                </div>

                <div className="flex items-center gap-2.5">
                    <button
                        type="button"
                        disabled={isWipingOnSignOut}
                        onClick={cancelLogoutConfirm}
                        className={`flex-1 py-2.5 px-4 rounded-xl text-xs font-semibold transition cursor-pointer border ${
                            isBright
                                ? 'bg-black/[0.04] hover:bg-black/[0.08] border-black/10 text-zinc-700'
                                : 'bg-white/[0.06] hover:bg-white/[0.12] border-white/10 text-white/85'
                        } disabled:opacity-40`}
                    >
                        {t('common.cancel', null, 'Cancel')}
                    </button>
                    <button
                        type="button"
                        disabled={isWipingOnSignOut}
                        onClick={() => logout({ confirmed: true })}
                        className="flex-1 py-2.5 px-4 rounded-xl text-xs font-bold bg-red-500 hover:bg-red-600 text-white shadow-lg shadow-red-500/25 transition cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-60"
                    >
                        {isWipingOnSignOut ? (
                            <>
                                <Loader2 size={14} className="animate-spin" />
                                <span>{t('pop.sync.wipingLocalData', null, 'Wiping Data...')}</span>
                            </>
                        ) : (
                            <>
                                <LogOut size={14} />
                                <span>{t('pop.sync.signOutWipeConfirmBtn', null, 'Sign Out & Wipe')}</span>
                            </>
                        )}
                    </button>
                </div>
            </div>
        </div>,
        document.body
    );
}
