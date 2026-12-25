import React, { useState, useMemo } from 'react';
import {
    AppWindow, Plus, ExternalLink, Trash2, Pencil, RefreshCw,
    Search, Play, Check, X, Eraser, MonitorDown, Sparkles
} from 'lucide-react';
import usePwaStore from '../../../store/usePwaStore';
import useUIStore from '../../../store/useUIStore';
import useTabStore from '../../../store/useTabStore';
import useProfileStore from '../../../store/useProfileStore';
import { WebsiteFavicon } from '../../common/OmniboxLeadingIcon';
import { useTranslation } from '../../../i18n/index';
import { getLiquidGlassCardClasses } from '../../common/ContextMenuProvider';

export default function AppsTab({ isBright = false }) {
    const { t } = useTranslation();
    const installedPwas = usePwaStore((state) => state.installedPwas) || [];
    const installPwa = usePwaStore((state) => state.installPwa);
    const updatePwa = usePwaStore((state) => state.updatePwa);
    const clearPwaData = usePwaStore((state) => state.clearPwaData);
    const uninstallPwa = usePwaStore((state) => state.uninstallPwa);
    const launchPwa = usePwaStore((state) => state.launchPwa);
    const showToast = useUIStore((state) => state.showToast);
    const closeModal = useUIStore((state) => state.closeModal);
    const activeProfileId = useProfileStore((state) => state.activeProfileId) || 'default';

    const [quickUrl, setQuickUrl] = useState('');
    const [quickName, setQuickName] = useState('');
    const [createShortcut, setCreateShortcut] = useState(true);
    const [isInstalling, setIsInstalling] = useState(false);

    const [searchQuery, setSearchQuery] = useState('');
    const [editingId, setEditingId] = useState(null);
    const [editName, setEditName] = useState('');
    const [editUrl, setEditUrl] = useState('');
    const [confirmDeleteId, setConfirmDeleteId] = useState(null);
    const [deletingIds, setDeletingIds] = useState(() => new Set());
    const [actionDoneKey, setActionDoneKey] = useState(null);

    const flashDone = (key) => {
        setActionDoneKey(key);
        setTimeout(() => {
            setActionDoneKey((prev) => (prev === key ? null : prev));
        }, 1200);
    };

    const cardClass = getLiquidGlassCardClasses(isBright);
    const inputClass = isBright
        ? 'bg-black/[0.04] border-black/10 text-zinc-900 placeholder-zinc-400 focus:border-accent focus:bg-white'
        : 'bg-black/30 border-white/10 text-white placeholder-white/40 focus:border-accent focus:bg-black/45';

    const filteredApps = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        if (!q) return installedPwas;
        return installedPwas.filter((p) =>
            String(p?.name || '').toLowerCase().includes(q) ||
            String(p?.origin || '').toLowerCase().includes(q) ||
            String(p?.startUrl || '').toLowerCase().includes(q)
        );
    }, [installedPwas, searchQuery]);

    const handleQuickInstall = async (e) => {
        e.preventDefault();
        const raw = quickUrl.trim();
        if (!raw) return;
        const normalized = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
        let parsed;
        try {
            parsed = new URL(normalized);
        } catch {
            showToast?.(t('pwa.invalidUrl', null, 'Please enter a valid website URL'), 'error');
            return;
        }
        const name = quickName.trim() || parsed.hostname.replace(/^www\./i, '');
        setIsInstalling(true);
        try {
            const res = await installPwa({
                name,
                shortName: name,
                startUrl: parsed.href,
                origin: parsed.origin,
                scope: `${parsed.origin}/`,
                iconUrl: `https://www.google.com/s2/favicons?domain=${encodeURIComponent(parsed.hostname)}&sz=128`,
                profileId: activeProfileId,
                createDesktopShortcut: createShortcut
            });
            if (res?.ok) {
                showToast?.(t('pwa.installedToast', { name }, `Installed "${name}" as an app`), 'success');
                setQuickUrl('');
                setQuickName('');
                flashDone('quick-install');
            } else {
                showToast?.(res?.error || t('pwa.installFailed', null, 'Failed to install app'), 'error');
            }
        } finally {
            setIsInstalling(false);
        }
    };

    const startEdit = (pwa) => {
        setEditingId(pwa.id);
        setEditName(pwa.name || '');
        setEditUrl(pwa.startUrl || '');
        setConfirmDeleteId(null);
    };

    const saveEdit = async (pwaId, recreateShortcuts = false) => {
        const res = await updatePwa(pwaId, {
            name: editName.trim(),
            startUrl: editUrl.trim(),
            recreateShortcuts,
            createDesktop: true
        });
        if (res?.ok) {
            showToast?.(
                recreateShortcuts
                    ? t('pwa.shortcutsRecreated', null, 'App updated & shortcuts recreated')
                    : t('pwa.appUpdated', null, 'App updated'),
                'success'
            );
            flashDone(`save-${pwaId}`);
            setTimeout(() => setEditingId((cur) => (cur === pwaId ? null : cur)), 250);
        } else {
            showToast?.(res?.error || t('pwa.updateFailed', null, 'Failed to update app'), 'error');
        }
    };

    const handleClearData = async (pwa) => {
        const res = await clearPwaData(pwa.id);
        if (res?.ok) {
            flashDone(`clear-${pwa.id}`);
            showToast?.(t('pwa.dataCleared', { name: pwa.name }, `Cleared storage & cookies for ${pwa.name}`), 'success');
        } else {
            showToast?.(res?.error || t('pwa.clearDataFailed', null, 'Failed to clear app data'), 'error');
        }
    };

    const handleUninstall = async (pwa) => {
        setConfirmDeleteId(null);
        setDeletingIds((prev) => {
            const next = new Set(prev);
            next.add(pwa.id);
            return next;
        });
        setTimeout(async () => {
            const res = await uninstallPwa(pwa.id);
            setDeletingIds((prev) => {
                const next = new Set(prev);
                next.delete(pwa.id);
                return next;
            });
            if (res?.ok) {
                showToast?.(t('pwa.uninstalledToast', { name: pwa.name }, `Uninstalled "${pwa.name}"`));
            } else {
                showToast?.(res?.error || t('pwa.uninstallFailed', null, 'Failed to uninstall app'), 'error');
            }
        }, 220);
    };

    return (
        <div className="animate-tab-fade space-y-6">
            <div className="animate-slide-down-fade">
                <h3 className="text-2xl font-bold mb-1 flex items-center gap-2.5">
                    <span className={`w-9 h-9 rounded-2xl border flex items-center justify-center transition-transform duration-300 hover:scale-105 hover:rotate-[-4deg] ${
                        isBright ? 'bg-accent/15 border-accent/35 text-zinc-900' : 'bg-accent/15 border-accent/35 text-accent'
                    }`}>
                        <AppWindow size={18} />
                    </span>
                    <span>{t('pwa.managerTitle', null, 'Web Apps (PWAs)')}</span>
                </h3>
                <p className={`text-xs ${isBright ? 'text-zinc-500' : 'text-zinc-400'}`}>
                    {t('pwa.managerSubtitle', null, 'Install any website as a standalone desktop app with its own window, icon, and OS shortcuts.')}
                </p>
            </div>

            {/* Quick Install Card */}
            <form
                onSubmit={handleQuickInstall}
                className={`group p-4 rounded-2xl border space-y-3 transition-all duration-300 focus-within:border-accent/60 focus-within:shadow-[0_0_24px_-8px_var(--accent-35)] animate-tile-in ${cardClass}`}
            >
                <div className="flex items-center gap-2 text-xs font-bold">
                    <MonitorDown size={14} className="text-accent transition-transform duration-200 group-hover:translate-y-0.5" />
                    <span>{t('pwa.quickInstallTitle', null, 'Quick Install by URL')}</span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-[1fr_180px_auto] gap-2">
                    <input
                        type="text"
                        value={quickUrl}
                        onChange={(e) => setQuickUrl(e.target.value)}
                        placeholder="https://music.youtube.com"
                        className={`h-9 px-3 rounded-xl border text-xs font-mono outline-none transition-all duration-200 ${inputClass}`}
                    />
                    <input
                        type="text"
                        value={quickName}
                        onChange={(e) => setQuickName(e.target.value)}
                        placeholder={t('pwa.optionalNamePh', null, 'App name (optional)')}
                        className={`h-9 px-3 rounded-xl border text-xs outline-none transition-all duration-200 ${inputClass}`}
                    />
                    <button
                        type="submit"
                        disabled={isInstalling || !quickUrl.trim()}
                        className="h-9 px-4 rounded-xl bg-accent text-zinc-950 text-xs font-bold flex items-center justify-center gap-1.5 hover:brightness-110 hover:shadow-[0_6px_18px_-6px_var(--accent-45)] transition-all duration-200 active:scale-95 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed shrink-0"
                    >
                        {isInstalling ? (
                            <RefreshCw size={13} className="animate-spin" />
                        ) : actionDoneKey === 'quick-install' ? (
                            <Check size={14} className="animate-pop-in" />
                        ) : (
                            <Plus size={14} />
                        )}
                        <span>{t('pwa.installBtn', null, 'Install')}</span>
                    </button>
                </div>
                <label className={`inline-flex items-center gap-2 text-[11px] cursor-pointer select-none transition-colors ${isBright ? 'text-zinc-600 hover:text-zinc-900' : 'text-white/70 hover:text-white'}`}>
                    <input
                        type="checkbox"
                        checked={createShortcut}
                        onChange={(e) => setCreateShortcut(e.target.checked)}
                        className="accent-[var(--accent)] rounded transition-transform active:scale-90"
                    />
                    <span>{t('pwa.createShortcut', null, 'Create Desktop shortcut')}</span>
                </label>
            </form>

            {/* Installed Apps List */}
            <div className="space-y-3">
                <div className="flex items-center justify-between gap-3">
                    <div className={`text-xs font-bold uppercase tracking-wider flex items-center gap-2 ${isBright ? 'text-zinc-500' : 'text-white/50'}`}>
                        <span>{t('pwa.installedAppsTitle', null, 'Installed Apps')}</span>
                        <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono transition-all duration-200 ${isBright ? 'bg-black/[0.06] text-zinc-700' : 'bg-white/10 text-white/80'}`}>
                            {installedPwas.length}
                        </span>
                    </div>
                    {installedPwas.length > 3 && (
                        <div className={`flex items-center gap-1.5 h-8 px-2.5 rounded-xl border transition-all duration-200 focus-within:border-accent ${inputClass}`}>
                            <Search size={12} className="opacity-50" />
                            <input
                                type="text"
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                placeholder={t('common.search', null, 'Search...')}
                                className="bg-transparent text-xs outline-none w-36"
                            />
                        </div>
                    )}
                </div>

                {filteredApps.length === 0 ? (
                    <div className={`p-8 rounded-2xl border border-dashed text-center space-y-2 animate-pop-in ${
                        isBright ? 'border-black/15 text-zinc-500' : 'border-white/15 text-white/50'
                    }`}>
                        <Sparkles size={22} className="mx-auto text-accent opacity-80 animate-pulse" />
                        <div className="text-sm font-semibold">
                            {installedPwas.length === 0
                                ? t('pwa.emptyTitle', null, 'No installed Web Apps yet')
                                : t('pwa.noMatchTitle', null, 'No matching Web Apps')}
                        </div>
                        <p className="text-xs max-w-sm mx-auto opacity-80">
                            {t('pwa.emptyDesc', null, 'Click the Install button in the URL bar on any PWA site, right-click a page and choose "Install App (PWA)...", or use Quick Install above.')}
                        </p>
                    </div>
                ) : (
                    <div className="space-y-2.5">
                        {filteredApps.map((pwa, idx) => {
                            const isEditing = editingId === pwa.id;
                            const isConfirmingDelete = confirmDeleteId === pwa.id;
                            const isDeleting = deletingIds.has(pwa.id);
                            const isClearedFlash = actionDoneKey === `clear-${pwa.id}`;
                            const isSavedFlash = actionDoneKey === `save-${pwa.id}`;

                            return (
                                <div
                                    key={pwa.id}
                                    style={{ animationDelay: `${Math.min(idx, 10) * 40}ms` }}
                                    className={`group p-3.5 rounded-2xl border transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] animate-tile-in ${
                                        isDeleting ? 'animate-row-collapse pointer-events-none opacity-0' : ''
                                    } ${
                                        isEditing
                                            ? (isBright ? 'border-accent/55 shadow-md ring-1 ring-accent/20' : 'border-accent/50 shadow-lg ring-1 ring-accent/25')
                                            : (isBright ? 'hover:border-black/15 hover:shadow-md' : 'hover:border-white/15 hover:shadow-lg')
                                    } ${cardClass}`}
                                >
                                    <div className="flex items-center justify-between gap-3 flex-wrap">
                                        <div className="flex items-center gap-3 min-w-0 flex-1">
                                            <div className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 overflow-hidden transition-transform duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] group-hover:scale-105 ${
                                                isBright ? 'bg-white/80 border-black/10' : 'bg-black/30 border-white/10'
                                            }`}>
                                                <WebsiteFavicon
                                                    url={pwa.startUrl}
                                                    src={pwa.iconUrl || ''}
                                                    size={24}
                                                    fallback={<AppWindow size={18} className="text-accent" />}
                                                />
                                            </div>
                                            <div className="min-w-0 flex-1">
                                                <div className="flex items-center gap-2 min-w-0">
                                                    <span className={`text-sm font-bold truncate ${isBright ? 'text-zinc-950' : 'text-white'}`}>
                                                        {pwa.name}
                                                    </span>
                                                    {pwa.isRunning && (
                                                        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wider bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 shrink-0 animate-pop-in">
                                                            <span className="relative flex h-1.5 w-1.5">
                                                                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                                                                <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-emerald-400" />
                                                            </span>
                                                            <span>{t('pwa.runningBadge', null, 'Running')}</span>
                                                        </span>
                                                    )}
                                                </div>
                                                <div className={`text-[11px] font-mono truncate ${isBright ? 'text-zinc-500' : 'text-white/50'}`}>
                                                    {pwa.startUrl}
                                                </div>
                                            </div>
                                        </div>

                                        <div className="flex items-center gap-1.5 shrink-0">
                                            <button
                                                type="button"
                                                onClick={() => launchPwa(pwa.id)}
                                                className="h-8 px-3 rounded-xl bg-accent text-zinc-950 text-[11px] font-bold flex items-center gap-1 hover:brightness-110 hover:shadow-[0_4px_14px_-4px_var(--accent-45)] transition-all duration-200 active:scale-95 cursor-pointer"
                                                title={pwa.isRunning ? t('pwa.focusTooltip', null, 'Focus app window') : t('pwa.launchTooltip', null, 'Launch app window')}
                                            >
                                                <Play size={11} className="fill-current transition-transform duration-200 group-hover:scale-110" />
                                                <span>{pwa.isRunning ? t('pwa.focusBtn', null, 'Focus') : t('pwa.launchBtn', null, 'Launch')}</span>
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    useTabStore.getState().handleNewTab(pwa.startUrl);
                                                    closeModal?.();
                                                }}
                                                className={`w-8 h-8 rounded-xl border flex items-center justify-center transition-all duration-200 active:scale-90 cursor-pointer ${
                                                    isBright ? 'bg-black/[0.04] hover:bg-black/[0.08] border-black/10 text-zinc-700' : 'bg-white/[0.06] hover:bg-white/[0.12] border-white/10 text-white/80'
                                                }`}
                                                title={t('pwa.openInTabTooltip', null, 'Open in browser tab')}
                                            >
                                                <ExternalLink size={13} />
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => (isEditing ? setEditingId(null) : startEdit(pwa))}
                                                className={`w-8 h-8 rounded-xl border flex items-center justify-center transition-all duration-200 active:scale-90 cursor-pointer ${
                                                    isEditing
                                                        ? 'bg-accent/20 border-accent/50 text-accent rotate-12'
                                                        : (isBright ? 'bg-black/[0.04] hover:bg-black/[0.08] border-black/10 text-zinc-700' : 'bg-white/[0.06] hover:bg-white/[0.12] border-white/10 text-white/80')
                                                }`}
                                                title={t('pwa.editTooltip', null, 'Edit app & shortcuts')}
                                            >
                                                <Pencil size={13} />
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => handleClearData(pwa)}
                                                className={`w-8 h-8 rounded-xl border flex items-center justify-center transition-all duration-200 active:scale-90 cursor-pointer ${
                                                    isClearedFlash
                                                        ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-400'
                                                        : (isBright ? 'bg-black/[0.04] hover:bg-amber-500/15 border-black/10 text-zinc-700 hover:text-amber-700' : 'bg-white/[0.06] hover:bg-amber-500/20 border-white/10 text-white/80 hover:text-amber-300')
                                                }`}
                                                title={t('pwa.clearDataTooltip', null, 'Clear app storage & cookies')}
                                            >
                                                {isClearedFlash ? <Check size={13} className="animate-pop-in" /> : <Eraser size={13} />}
                                            </button>
                                            {isConfirmingDelete ? (
                                                <div className="flex items-center gap-1 animate-pop-in">
                                                    <button
                                                        type="button"
                                                        onClick={() => handleUninstall(pwa)}
                                                        className="h-8 px-2.5 rounded-xl bg-red-500/90 hover:bg-red-500 text-white text-[11px] font-bold cursor-pointer transition-all duration-150 active:scale-95"
                                                    >
                                                        {t('common.confirm', null, 'Confirm')}
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => setConfirmDeleteId(null)}
                                                        className={`w-8 h-8 rounded-xl border flex items-center justify-center cursor-pointer transition-all duration-150 active:scale-90 ${
                                                            isBright ? 'border-black/10 text-zinc-600 hover:bg-black/5' : 'border-white/10 text-white/70 hover:bg-white/10'
                                                        }`}
                                                    >
                                                        <X size={13} />
                                                    </button>
                                                </div>
                                            ) : (
                                                <button
                                                    type="button"
                                                    onClick={() => setConfirmDeleteId(pwa.id)}
                                                    className={`w-8 h-8 rounded-xl border flex items-center justify-center transition-all duration-200 active:scale-90 cursor-pointer ${
                                                        isBright ? 'bg-black/[0.04] hover:bg-red-500/10 border-black/10 text-zinc-500 hover:text-red-600' : 'bg-white/[0.06] hover:bg-red-500/20 border-white/10 text-white/60 hover:text-red-400'
                                                    }`}
                                                    title={t('pwa.uninstallTooltip', null, 'Uninstall app')}
                                                >
                                                    <Trash2 size={13} />
                                                </button>
                                            )}
                                        </div>
                                    </div>

                                    {/* Smooth CSS Grid Accordion for Edit Drawer */}
                                    <div
                                        className={`grid transition-[grid-template-rows,opacity,margin] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                                            isEditing ? 'grid-rows-[1fr] opacity-100 mt-3' : 'grid-rows-[0fr] opacity-0 mt-0 pointer-events-none'
                                        }`}
                                    >
                                        <div className="overflow-hidden">
                                            <div className={`pt-3 border-t space-y-2.5 ${isBright ? 'border-black/[0.08]' : 'border-white/[0.08]'}`}>
                                                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                                                    <input
                                                        type="text"
                                                        value={editName}
                                                        onChange={(e) => setEditName(e.target.value)}
                                                        placeholder={t('pwa.appNamePlaceholder', null, 'App name')}
                                                        className={`h-8 px-3 rounded-xl border text-xs outline-none transition-colors ${inputClass}`}
                                                    />
                                                    <input
                                                        type="text"
                                                        value={editUrl}
                                                        onChange={(e) => setEditUrl(e.target.value)}
                                                        placeholder="https://..."
                                                        className={`h-8 px-3 rounded-xl border text-xs font-mono outline-none transition-colors ${inputClass}`}
                                                    />
                                                </div>
                                                <div className="flex items-center justify-end gap-2">
                                                    <button
                                                        type="button"
                                                        onClick={() => saveEdit(pwa.id, true)}
                                                        className={`h-8 px-3 rounded-xl border text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer transition-all duration-200 active:scale-95 ${
                                                            isBright ? 'bg-black/[0.04] hover:bg-black/[0.08] border-black/10 text-zinc-800' : 'bg-white/[0.06] hover:bg-white/[0.12] border-white/10 text-white/85'
                                                        }`}
                                                    >
                                                        <RefreshCw size={11} className="transition-transform duration-300 hover:rotate-180" />
                                                        <span>{t('pwa.recreateShortcuts', null, 'Save & Recreate Shortcuts')}</span>
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => saveEdit(pwa.id, false)}
                                                        className={`h-8 px-3.5 rounded-xl text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-all duration-200 active:scale-95 ${
                                                            isSavedFlash
                                                                ? 'bg-emerald-500 text-white'
                                                                : 'bg-accent text-zinc-950 hover:brightness-110'
                                                        }`}
                                                    >
                                                        <Check size={12} className={isSavedFlash ? 'animate-pop-in' : ''} />
                                                        <span>{isSavedFlash ? t('common.saved', null, 'Saved!') : t('common.save', null, 'Save')}</span>
                                                    </button>
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>
        </div>
    );
}
