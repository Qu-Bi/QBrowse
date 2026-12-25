import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { AppWindow, X, MonitorDown, ExternalLink, Check } from 'lucide-react';
import usePwaStore from '../../store/usePwaStore';
import useUIStore from '../../store/useUIStore';
import useTabStore from '../../store/useTabStore';
import useProfileStore from '../../store/useProfileStore';
import { getLiquidGlassInlineStyle, getLiquidGlassSurfaceClasses, getLiquidGlassCardClasses } from '../common/ContextMenuProvider';
import { WebsiteFavicon } from '../common/OmniboxLeadingIcon';
import { useTranslation } from '../../i18n/index';

export default function InstallPwaModal() {
    const { t } = useTranslation();
    const draft = usePwaStore((state) => state.installModalDraft);
    const closeInstallModal = usePwaStore((state) => state.closeInstallModal);
    const installPwa = usePwaStore((state) => state.installPwa);
    const launchPwa = usePwaStore((state) => state.launchPwa);
    const showToast = useUIStore((state) => state.showToast);
    const theme = useUIStore((state) => state.theme);
    const activeSpace = useTabStore((state) => state.activeSpace);
    const activeProfileId = useProfileStore((state) => state.activeProfileId) || 'default';
    const isBright = theme === 'light' && activeSpace !== 'ghost' && activeSpace !== 'tor';

    const [name, setName] = useState('');
    const [createDesktopShortcut, setCreateDesktopShortcut] = useState(true);
    const [launchAfterInstall, setLaunchAfterInstall] = useState(true);
    const [isInstalling, setIsInstalling] = useState(false);

    useEffect(() => {
        if (draft) {
            setName(draft.name || draft.shortName || '');
            setCreateDesktopShortcut(true);
            setLaunchAfterInstall(true);
            setIsInstalling(false);
        }
    }, [draft]);

    useEffect(() => {
        if (!draft) return undefined;
        const onKey = (e) => {
            if (e.key === 'Escape') closeInstallModal();
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [draft, closeInstallModal]);

    if (!draft || typeof document === 'undefined') return null;

    const handleSubmit = async (e) => {
        e.preventDefault();
        const trimmedName = name.trim() || draft.name || draft.origin;
        setIsInstalling(true);
        try {
            const res = await installPwa({
                ...draft,
                name: trimmedName,
                profileId: activeProfileId,
                createDesktopShortcut
            });
            if (res?.ok) {
                showToast?.(t('pwa.installedToast', { name: trimmedName }, `Installed "${trimmedName}" as an app`), 'success');
                if (launchAfterInstall && res.pwa?.id) {
                    launchPwa(res.pwa.id);
                }
            } else {
                showToast?.(res?.error || t('pwa.installFailed', null, 'Failed to install app'), 'error');
            }
        } catch (err) {
            showToast?.(err?.message || t('pwa.installFailed', null, 'Failed to install app'), 'error');
        } finally {
            setIsInstalling(false);
        }
    };

    const cardClass = getLiquidGlassCardClasses(isBright);

    return createPortal(
        <div
            className="fixed inset-0 z-[50000] flex items-center justify-center bg-black/45 backdrop-blur-md animate-fade-in p-4"
            onClick={closeInstallModal}
        >
            <form
                onSubmit={handleSubmit}
                onClick={(e) => e.stopPropagation()}
                style={getLiquidGlassInlineStyle(isBright)}
                className={`w-full max-w-[400px] rounded-[28px] overflow-hidden animate-modal-spring select-none ${getLiquidGlassSurfaceClasses(isBright)}`}
            >
                <div className={`flex items-center justify-between px-5 py-4 border-b ${isBright ? 'border-black/[0.08]' : 'border-white/[0.08]'}`}>
                    <div className="flex items-center gap-2.5">
                        <div className={`w-8 h-8 rounded-2xl border flex items-center justify-center ${
                            isBright ? 'bg-accent/15 border-accent/35 text-zinc-900' : 'bg-accent/15 border-accent/35 text-accent'
                        }`}>
                            <MonitorDown size={15} />
                        </div>
                        <div>
                            <h3 className={`text-sm font-bold leading-tight ${isBright ? 'text-zinc-950' : 'text-white'}`}>
                                {t('pwa.installTitle', null, 'Install Web App')}
                            </h3>
                            <p className={`text-[10.5px] ${isBright ? 'text-zinc-500' : 'text-white/50'}`}>
                                {t('pwa.installSubtitle', null, 'Run as a standalone window')}
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={closeInstallModal}
                        className={`w-7 h-7 rounded-full flex items-center justify-center transition cursor-pointer ${
                            isBright ? 'text-zinc-500 hover:bg-black/[0.06] hover:text-zinc-900' : 'text-white/60 hover:bg-white/10 hover:text-white'
                        }`}
                    >
                        <X size={14} />
                    </button>
                </div>

                <div className="p-5 space-y-4">
                    <div className={`p-3.5 rounded-2xl border flex items-center gap-3.5 animate-tile-in ${cardClass}`}>
                        <div className={`w-12 h-12 rounded-2xl border flex items-center justify-center shrink-0 overflow-hidden transition-transform duration-300 hover:scale-105 ${
                            isBright ? 'bg-white/80 border-black/10' : 'bg-black/30 border-white/10'
                        }`}>
                            <WebsiteFavicon
                                url={draft.startUrl}
                                src={draft.iconUrl || ''}
                                size={32}
                                fallback={<AppWindow size={22} className="text-accent" />}
                            />
                        </div>
                        <div className="min-w-0 flex-1">
                            <input
                                type="text"
                                value={name}
                                onChange={(e) => setName(e.target.value)}
                                placeholder={t('pwa.appNamePlaceholder', null, 'App name')}
                                className={`w-full bg-transparent text-sm font-bold outline-none border-b border-transparent focus:border-accent pb-0.5 ${
                                    isBright ? 'text-zinc-950 placeholder-zinc-400' : 'text-white placeholder-white/40'
                                }`}
                                autoFocus
                            />
                            <div className={`text-[11px] font-mono truncate flex items-center gap-1 mt-0.5 ${
                                isBright ? 'text-zinc-500' : 'text-white/50'
                            }`}>
                                <ExternalLink size={10} className="shrink-0" />
                                <span className="truncate">{draft.origin || draft.startUrl}</span>
                            </div>
                        </div>
                    </div>

                    <div className="space-y-2">
                        <button
                            type="button"
                            onClick={() => setCreateDesktopShortcut((v) => !v)}
                            className={`w-full px-3.5 py-2.5 rounded-2xl border flex items-center justify-between text-xs font-medium transition-all duration-200 active:scale-[0.98] cursor-pointer ${cardClass}`}
                        >
                            <span className={isBright ? 'text-zinc-800' : 'text-white/85'}>
                                {t('pwa.createShortcut', null, 'Create Desktop shortcut')}
                            </span>
                            <span className={`w-4 h-4 rounded-md border flex items-center justify-center transition-all duration-200 ${
                                createDesktopShortcut ? 'bg-accent border-accent text-zinc-950 scale-105' : (isBright ? 'border-black/20' : 'border-white/25')
                            }`}>
                                {createDesktopShortcut && <Check size={10} strokeWidth={3} className="animate-pop-in" />}
                            </span>
                        </button>
                        <button
                            type="button"
                            onClick={() => setLaunchAfterInstall((v) => !v)}
                            className={`w-full px-3.5 py-2.5 rounded-2xl border flex items-center justify-between text-xs font-medium transition-all duration-200 active:scale-[0.98] cursor-pointer ${cardClass}`}
                        >
                            <span className={isBright ? 'text-zinc-800' : 'text-white/85'}>
                                {t('pwa.launchAfter', null, 'Open app window after installing')}
                            </span>
                            <span className={`w-4 h-4 rounded-md border flex items-center justify-center transition-all duration-200 ${
                                launchAfterInstall ? 'bg-accent border-accent text-zinc-950 scale-105' : (isBright ? 'border-black/20' : 'border-white/25')
                            }`}>
                                {launchAfterInstall && <Check size={10} strokeWidth={3} className="animate-pop-in" />}
                            </span>
                        </button>
                    </div>
                </div>

                <div className={`px-5 py-3.5 border-t flex items-center justify-end gap-2 ${isBright ? 'border-black/[0.08]' : 'border-white/[0.08]'}`}>
                    <button
                        type="button"
                        onClick={closeInstallModal}
                        className={`px-4 py-2 rounded-full border text-xs font-semibold transition cursor-pointer ${
                            isBright
                                ? 'bg-black/[0.04] hover:bg-black/[0.08] border-black/10 text-zinc-700'
                                : 'bg-white/[0.06] hover:bg-white/[0.12] border-white/10 text-white/80'
                        }`}
                    >
                        {t('common.cancel', null, 'Cancel')}
                    </button>
                    <button
                        type="submit"
                        disabled={isInstalling}
                        className="px-5 py-2 rounded-full text-xs font-bold bg-accent text-zinc-950 hover:brightness-110 transition active:scale-95 cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
                    >
                        <MonitorDown size={13} />
                        <span>{isInstalling ? t('pwa.installing', null, 'Installing...') : t('pwa.installBtn', null, 'Install')}</span>
                    </button>
                </div>
            </form>
        </div>,
        document.getElementById('root') || document.body
    );
}
