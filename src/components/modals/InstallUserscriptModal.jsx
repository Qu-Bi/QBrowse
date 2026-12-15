import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { FileCode2, X, Check, Download, Code2, ShieldAlert, Globe, ChevronDown, ChevronUp, Loader2, Puzzle } from 'lucide-react';
import useUserscriptStore from '../../store/useUserscriptStore';
import useUIStore from '../../store/useUIStore';
import useTabStore from '../../store/useTabStore';
import { getLiquidGlassInlineStyle, getLiquidGlassSurfaceClasses, getLiquidGlassCardClasses } from '../common/ContextMenuProvider';
import { useTranslation } from '../../i18n/index';

export default function InstallUserscriptModal() {
    const { t } = useTranslation();
    const pendingInstallPrompt = useUserscriptStore((state) => state.pendingInstallPrompt);
    const dismissInstallPrompt = useUserscriptStore((state) => state.dismissInstallPrompt);
    const saveScript = useUserscriptStore((state) => state.saveScript);
    const downloadRaw = useUserscriptStore((state) => state.downloadRaw);
    const openInTab = useUserscriptStore((state) => state.openInTab);

    const showToast = useUIStore((state) => state.showToast);
    const theme = useUIStore((state) => state.theme);
    const activeSpace = useTabStore((state) => state.activeSpace);
    const isBright = theme === 'light' && activeSpace !== 'ghost' && activeSpace !== 'tor';

    const [showSource, setShowSource] = useState(false);
    const [isInstalling, setIsInstalling] = useState(false);

    if (!pendingInstallPrompt || typeof document === 'undefined') return null;

    const { url, code, meta = {}, existingId, existingVersion } = pendingInstallPrompt;
    let sourceHost = '';
    try { sourceHost = new URL(url).hostname; } catch (_) {}

    const matches = [...(meta.matches || []), ...(meta.includes || [])];
    const grants = meta.grants || [];
    const requires = meta.requires || [];

    const handleInstall = async () => {
        setIsInstalling(true);
        const res = await saveScript({
            id: existingId || undefined,
            code,
            enabled: true,
            sourceUrl: url
        });
        setIsInstalling(false);
        if (res?.ok) {
            showToast(
                existingId
                    ? t('tools.userscripts.updatedToast', { name: meta.name }, `Updated "${meta.name}"`)
                    : t('tools.userscripts.installedToast', { name: meta.name }, `Installed "${meta.name}"`),
                'success'
            );
            dismissInstallPrompt();
        } else {
            showToast(t('tools.userscripts.installFailed', null, 'Failed to install userscript'), 'error');
        }
    };

    const handleDownloadFile = async () => {
        await downloadRaw(url);
        dismissInstallPrompt();
    };

    const handleOpenInExtension = async () => {
        await openInTab(url);
        dismissInstallPrompt();
    };

    return createPortal(
        <div
            className="fixed inset-0 z-[90000] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-fade-in"
            onClick={dismissInstallPrompt}
        >
            <div
                style={getLiquidGlassInlineStyle(isBright)}
                onClick={(e) => e.stopPropagation()}
                className={`w-full max-w-lg rounded-3xl overflow-hidden animate-modal-spring select-none ${getLiquidGlassSurfaceClasses(isBright)}`}
            >
                {/* Header */}
                <div className={`flex items-center justify-between px-5 py-4 border-b ${isBright ? 'border-black/[0.08]' : 'border-white/[0.08]'}`}>
                    <div className="flex items-center gap-3 min-w-0">
                        <div className={`w-10 h-10 rounded-2xl border flex items-center justify-center shrink-0 overflow-hidden ${isBright ? 'bg-accent/15 border-accent/30 text-zinc-900' : 'bg-accent/15 border-accent/30 text-accent'}`}>
                            {meta.icon ? (
                                <img src={meta.icon} alt="" className="w-6 h-6 object-contain rounded" />
                            ) : (
                                <FileCode2 size={18} />
                            )}
                        </div>
                        <div className="min-w-0">
                            <div className="flex items-center gap-2">
                                <h3 className={`text-sm font-bold truncate ${isBright ? 'text-zinc-950' : 'text-white'}`}>
                                    {meta.name || 'Untitled Script'}
                                </h3>
                                {meta.version && (
                                    <span className={`text-[10px] font-mono px-2 py-0.5 rounded-full border shrink-0 ${isBright ? 'bg-black/[0.04] border-black/10 text-zinc-700' : 'bg-white/[0.08] border-white/10 text-white/75'}`}>
                                        {existingId && existingVersion && existingVersion !== meta.version
                                            ? `v${existingVersion} → v${meta.version}`
                                            : `v${meta.version}`}
                                    </span>
                                )}
                            </div>
                            <p className={`text-[11px] font-mono truncate mt-0.5 ${isBright ? 'text-zinc-500' : 'text-white/55'}`}>
                                {meta.author ? `${meta.author} • ` : ''}{sourceHost || url}
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={dismissInstallPrompt}
                        className={`w-8 h-8 rounded-full border flex items-center justify-center transition cursor-pointer ${
                            isBright ? 'bg-black/[0.03] border-black/10 text-zinc-600 hover:bg-black/[0.06]' : 'bg-white/[0.06] border-white/10 text-white/70 hover:bg-white/10'
                        }`}
                    >
                        <X size={14} />
                    </button>
                </div>

                {/* Body */}
                <div className="p-5 space-y-3.5 max-h-[65vh] overflow-y-auto">
                    {pendingInstallPrompt.installTarget === 'ask' && (
                        <div className={`px-3 py-2 rounded-2xl border text-[11px] flex items-center gap-2 ${
                            isBright ? 'bg-accent/10 border-accent/25 text-zinc-800' : 'bg-accent/10 border-accent/25 text-white/85'
                        }`}>
                            <Puzzle size={13} className="text-accent shrink-0" />
                            <span>{t('tools.userscripts.askTargetHint', null, 'Choose QBrowse Built-in or hand off to an extension (Tampermonkey / Violentmonkey).')}</span>
                        </div>
                    )}
                    {meta.description && (
                        <p className={`text-xs leading-relaxed ${isBright ? 'text-zinc-700' : 'text-white/80'}`}>
                            {meta.description}
                        </p>
                    )}

                    {/* Match Sites */}
                    <div className={`p-3 rounded-2xl border space-y-1.5 ${getLiquidGlassCardClasses(isBright)}`}>
                        <div className={`text-[10px] font-mono uppercase tracking-wider font-bold flex items-center gap-1.5 ${isBright ? 'text-zinc-600' : 'text-white/60'}`}>
                            <Globe size={11} className="text-accent" />
                            <span>{t('tools.userscripts.runsOn', null, 'Runs on')}</span>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                            {matches.length === 0 ? (
                                <span className={`text-[11px] italic ${isBright ? 'text-zinc-500' : 'text-white/50'}`}>No @match patterns</span>
                            ) : matches.slice(0, 8).map((m, i) => (
                                <span key={i} className={`text-[10.5px] font-mono px-2 py-0.5 rounded-lg border ${isBright ? 'bg-black/[0.04] border-black/[0.08] text-zinc-700' : 'bg-white/[0.06] border-white/10 text-white/80'}`}>
                                    {m}
                                </span>
                            ))}
                        </div>
                    </div>

                    {/* Grants & Requires */}
                    {(grants.length > 0 || requires.length > 0) && (
                        <div className={`p-3 rounded-2xl border space-y-2 ${getLiquidGlassCardClasses(isBright)}`}>
                            {grants.length > 0 && (
                                <div className="space-y-1">
                                    <div className={`text-[10px] font-mono uppercase tracking-wider font-bold flex items-center gap-1.5 ${isBright ? 'text-zinc-600' : 'text-white/60'}`}>
                                        <ShieldAlert size={11} className="text-amber-400" />
                                        <span>{t('tools.userscripts.permissions', null, 'Permissions (@grant)')}</span>
                                    </div>
                                    <div className="flex flex-wrap gap-1">
                                        {grants.map((g, i) => (
                                            <span key={i} className={`text-[10px] font-mono px-1.5 py-0.5 rounded-md border ${isBright ? 'bg-amber-500/10 border-amber-500/25 text-amber-800' : 'bg-amber-500/15 border-amber-500/30 text-amber-300'}`}>
                                                {g}
                                            </span>
                                        ))}
                                    </div>
                                </div>
                            )}
                            {requires.length > 0 && (
                                <div className="text-[10.5px] font-mono opacity-75">
                                    @require: {requires.length} external {requires.length === 1 ? 'library' : 'libraries'}
                                </div>
                            )}
                        </div>
                    )}

                    {/* Source Toggle */}
                    <button
                        type="button"
                        onClick={() => setShowSource((v) => !v)}
                        className={`w-full px-3 py-2 rounded-2xl border flex items-center justify-between text-xs font-medium transition cursor-pointer ${getLiquidGlassCardClasses(isBright)}`}
                    >
                        <span className="flex items-center gap-2">
                            <Code2 size={13} className="text-accent" />
                            <span>{t('tools.userscripts.viewSource', null, 'Inspect Source Code')}</span>
                        </span>
                        {showSource ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                    </button>

                    {showSource && (
                        <pre className={`p-3 rounded-2xl border text-[10.5px] font-mono max-h-48 overflow-auto whitespace-pre-wrap break-all ${
                            isBright ? 'bg-black/[0.04] border-black/10 text-zinc-800' : 'bg-black/40 border-white/10 text-white/85'
                        }`}>
                            {code}
                        </pre>
                    )}
                </div>

                {/* Footer */}
                <div className={`px-5 py-3.5 border-t flex items-center justify-between gap-2 flex-wrap ${isBright ? 'border-black/[0.08]' : 'border-white/[0.08]'}`}>
                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            onClick={handleDownloadFile}
                            className={`px-3 py-1.5 rounded-full border text-xs font-medium flex items-center gap-1.5 transition cursor-pointer ${
                                isBright ? 'bg-black/[0.03] border-black/10 text-zinc-700 hover:bg-black/[0.06]' : 'bg-white/[0.06] border-white/10 text-white/75 hover:bg-white/10'
                            }`}
                        >
                            <Download size={12} />
                            <span>{t('tools.userscripts.downloadFile', null, 'Download File')}</span>
                        </button>
                        <button
                            type="button"
                            onClick={handleOpenInExtension}
                            title={t('tools.userscripts.openInExtensionTitle', null, 'Open in tab for Tampermonkey / Violentmonkey')}
                            className={`px-3 py-1.5 rounded-full border text-xs font-medium flex items-center gap-1.5 transition cursor-pointer ${
                                isBright ? 'bg-black/[0.03] border-black/10 text-zinc-700 hover:bg-black/[0.06]' : 'bg-white/[0.06] border-white/10 text-white/75 hover:bg-white/10'
                            }`}
                        >
                            <Puzzle size={12} />
                            <span>{t('tools.userscripts.installViaExtension', null, 'Extension')}</span>
                        </button>
                    </div>
                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            onClick={dismissInstallPrompt}
                            disabled={isInstalling}
                            className={`px-3.5 py-1.5 rounded-full border text-xs font-semibold transition cursor-pointer ${
                                isBright ? 'bg-black/[0.03] border-black/10 text-zinc-700 hover:bg-black/[0.06]' : 'bg-white/[0.06] border-white/10 text-white/75 hover:bg-white/10'
                            }`}
                        >
                            {t('common.cancel', null, 'Cancel')}
                        </button>
                        <button
                            type="button"
                            onClick={handleInstall}
                            disabled={isInstalling}
                            className="px-4 py-1.5 rounded-full border border-accent/40 text-xs font-bold bg-accent text-zinc-950 hover:brightness-110 transition active:scale-95 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                            {isInstalling ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />}
                            <span>
                                {existingId
                                    ? t('tools.userscripts.updateScript', null, 'Update Script')
                                    : t('tools.userscripts.installScript', null, 'Install Script')}
                            </span>
                        </button>
                    </div>
                </div>
            </div>
        </div>,
        document.body
    );
}
