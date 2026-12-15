import React, { useState, useEffect } from 'react';
import {
    FileCode2, Code2, Plus, Upload, Download, Trash2, Pencil, RefreshCw,
    FolderPlus, Copy, Terminal, Sliders, Database, Globe, Link2, Check, X
} from 'lucide-react';
import useUserscriptStore from '../../store/useUserscriptStore';
import useExtensionStore from '../../store/useExtensionStore';
import useProfileStore from '../../store/useProfileStore';
import useUIStore from '../../store/useUIStore';
import { SlidingPillSwitcher } from '../common/SlidingPillSwitcher';
import { getLiquidGlassCardClasses } from '../common/ContextMenuProvider';
import { useTranslation } from '../../i18n/index';

const NEW_USERSCRIPT_TEMPLATE = `// ==UserScript==
// @name         New QBrowse Script
// @namespace    https://qbrowse.app/
// @version      1.0.0
// @description  Describe what this script does
// @match        https://*/*
// @grant        GM_addStyle
// @run-at       document-end
// ==/UserScript==

(function() {
    'use strict';
    // Your code here...
})();
`;

const TogglePill = ({ checked, onToggle, isBright }) => (
    <button
        type="button"
        onClick={(e) => { e.stopPropagation(); onToggle?.(); }}
        className={`w-9 h-5 rounded-full border flex items-center p-0.5 transition-all duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] active:scale-90 cursor-pointer shrink-0 ${
            checked
                ? (isBright ? 'shadow-[0_2px_8px_var(--accent-40)]' : 'shadow-[0_0_12px_var(--accent-40)]')
                : (isBright ? 'bg-zinc-200/90 hover:bg-zinc-300 border-black/10' : 'bg-white/15 hover:bg-white/25 border-transparent')
        }`}
        style={checked ? { backgroundColor: 'var(--accent-switch-track, var(--accent))', borderColor: 'var(--accent-switch-border, transparent)' } : undefined}
    >
        <div
            className={`w-4 h-4 rounded-full shadow-md ring-1 ring-black/10 transition-all duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] ${
                checked ? 'translate-x-4 scale-100' : 'translate-x-0 scale-90 opacity-90'
            }`}
            style={{ backgroundColor: checked ? 'var(--accent-thumb, #ffffff)' : '#ffffff' }}
        />
    </button>
);

export default function UserscriptsSettings({ isBright }) {
    const { t } = useTranslation();
    const showToast = useUIStore((state) => state.showToast);
    const activeProfileId = useProfileStore((state) => state.activeProfileId);

    const {
        scripts,
        config,
        fetchScripts,
        fetchConfig,
        setConfig,
        fetchFromUrl,
        setPendingInstallPrompt,
        saveScript,
        updateScript,
        updateScriptSettings,
        getScriptStorage,
        clearScriptStorage,
        toggleScript,
        deleteScript,
        importFromFile,
        exportScriptToFile
    } = useUserscriptStore();

    const {
        extensions,
        developerMode,
        setDeveloperMode,
        setAllowUserScripts,
        inspectServiceWorker,
        reloadExtension,
        pickAndInstallUnpacked
    } = useExtensionStore();

    const [urlInput, setUrlInput] = useState('');
    const [isFetchingUrl, setIsFetchingUrl] = useState(false);
    const [editingScript, setEditingScript] = useState(null); // { id, code }
    const [expandedSettingsId, setExpandedSettingsId] = useState(null);
    const [storageMap, setStorageMap] = useState({});
    const [newMatchInput, setNewMatchInput] = useState('');
    const [newExcludeInput, setNewExcludeInput] = useState('');

    useEffect(() => {
        fetchScripts();
        fetchConfig();
    }, []);

    const handleFetchUrl = async (e) => {
        e.preventDefault();
        const trimmed = urlInput.trim();
        if (!trimmed || isFetchingUrl) return;
        setIsFetchingUrl(true);
        const res = await fetchFromUrl(trimmed);
        setIsFetchingUrl(false);
        if (res?.ok) {
            setUrlInput('');
            setPendingInstallPrompt(res);
        } else {
            showToast(res?.error || t('tools.userscripts.fetchFailed', null, 'Could not load .user.js from URL'), 'error');
        }
    };

    const handleToggleSettingsDrawer = async (scriptId) => {
        if (expandedSettingsId === scriptId) {
            setExpandedSettingsId(null);
            return;
        }
        setExpandedSettingsId(scriptId);
        const data = await getScriptStorage(scriptId);
        setStorageMap((prev) => ({ ...prev, [scriptId]: data || {} }));
    };

    const cardClass = `rounded-2xl border p-4 transition-all ${
        isBright ? 'bg-black/[0.02] border-black/[0.07]' : 'bg-white/[0.025] border-white/[0.07]'
    }`;

    return (
        <div className="animate-tab-fade space-y-6">
            <div>
                <h3 className="text-2xl font-bold mb-1">{t('tools.userscripts.settingsTitle', null, 'Userscripts & Developer Mode')}</h3>
                <p className={`text-xs ${isBright ? 'text-zinc-500' : 'text-zinc-400'}`}>
                    {t('tools.userscripts.settingsSubtitle', null, 'Run built-in .user.js scripts, install directly from GreasyFork, or manage Extension Developer Mode & Tampermonkey.')}
                </p>
            </div>

            {/* Section 1: Userscripts Engine & GreasyFork Integration */}
            <div className="space-y-3">
                <div className="flex items-center gap-2">
                    <FileCode2 size={14} className="text-accent" />
                    <h4 className={`text-xs font-bold uppercase font-mono ${isBright ? 'text-zinc-700' : 'text-zinc-300'}`}>
                        {t('tools.userscripts.engineSection', null, 'Userscripts Engine')}
                    </h4>
                </div>

                <div className={`${cardClass} divide-y ${isBright ? 'divide-black/[0.05]' : 'divide-white/[0.05]'} space-y-3`}>
                    <div className="flex items-center justify-between gap-3">
                        <div>
                            <div className="text-xs font-semibold">{t('tools.userscripts.enableEngine', null, 'Enable Built-in Userscripts')}</div>
                            <div className={`text-[11px] ${isBright ? 'text-zinc-500' : 'text-zinc-400'}`}>
                                {t('tools.userscripts.enableEngineDesc', null, 'Automatically execute matching enabled scripts on webpages.')}
                            </div>
                        </div>
                        <TogglePill checked={config.enabled !== false} onToggle={() => setConfig({ enabled: !config.enabled })} isBright={isBright} />
                    </div>

                    <div className="pt-3 flex items-center justify-between gap-3 flex-wrap">
                        <div className="min-w-0 flex-1">
                            <div className="text-xs font-semibold">{t('tools.userscripts.installTarget', null, 'GreasyFork / .user.js Install Target')}</div>
                            <div className={`text-[11px] ${isBright ? 'text-zinc-500' : 'text-zinc-400'}`}>
                                {t('tools.userscripts.installTargetDesc', null, 'Choose whether clicking .user.js links installs into QBrowse Built-in, opens for Tampermonkey/Violentmonkey, or asks each time.')}
                            </div>
                        </div>
                        <SlidingPillSwitcher
                            size="sm"
                            isBright={isBright}
                            value={config.installTarget || (config.interceptInstall === false ? 'extension' : 'builtin')}
                            onChange={(val) => setConfig({ installTarget: val })}
                            options={[
                                { id: 'builtin', label: t('tools.userscripts.targetBuiltin', null, 'QBrowse') },
                                { id: 'extension', label: t('tools.userscripts.targetExtension', null, 'Extension') },
                                { id: 'ask', label: t('tools.userscripts.targetAsk', null, 'Ask') }
                            ]}
                        />
                    </div>

                    <div className="pt-3 flex items-center justify-between gap-3">
                        <div>
                            <div className="text-xs font-semibold">{t('tools.userscripts.allowPrivate', null, 'Allow in Ghost & Tor Spaces')}</div>
                            <div className={`text-[11px] ${isBright ? 'text-zinc-500' : 'text-zinc-400'}`}>
                                {t('tools.userscripts.allowPrivateDesc', null, 'Keep disabled unless you want userscripts active in private/onion sessions.')}
                            </div>
                        </div>
                        <TogglePill checked={Boolean(config.allowInPrivate)} onToggle={() => setConfig({ allowInPrivate: !config.allowInPrivate })} isBright={isBright} />
                    </div>
                </div>
            </div>

            {/* Section 2: Installed Built-in Userscripts */}
            <div className="space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2">
                        <Globe size={14} className="text-accent" />
                        <h4 className={`text-xs font-bold uppercase font-mono ${isBright ? 'text-zinc-700' : 'text-zinc-300'}`}>
                            {t('tools.userscripts.installedSection', null, 'Installed Userscripts')} ({scripts.length})
                        </h4>
                    </div>
                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            onClick={async () => {
                                const res = await importFromFile();
                                if (res?.ok) showToast(t('tools.extensions.scriptImported', null, 'Userscript imported'));
                            }}
                            className={`px-3 py-1.5 rounded-full border text-xs font-medium flex items-center gap-1.5 transition cursor-pointer ${
                                isBright ? 'bg-black/[0.03] border-black/10 text-zinc-700 hover:bg-black/[0.06]' : 'bg-white/[0.06] border-white/10 text-white/80 hover:bg-white/10'
                            }`}
                        >
                            <Upload size={12} />
                            <span>{t('tools.extensions.importUserscript', null, 'Import .user.js')}</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => setEditingScript({ id: null, code: NEW_USERSCRIPT_TEMPLATE })}
                            className="px-3.5 py-1.5 rounded-full text-xs font-bold bg-accent text-zinc-950 hover:brightness-110 transition flex items-center gap-1.5 cursor-pointer"
                        >
                            <Plus size={13} />
                            <span>{t('tools.extensions.newScript', null, 'New Script')}</span>
                        </button>
                    </div>
                </div>

                {/* Install from URL */}
                <form onSubmit={handleFetchUrl} className="flex items-center gap-2">
                    <div className={`flex-1 flex items-center h-10 rounded-full border px-3.5 ${
                        isBright ? 'bg-white border-black/10 text-zinc-900' : 'bg-black/30 border-white/10 text-white'
                    }`}>
                        <Link2 size={13} className="text-accent mr-2 shrink-0" />
                        <input
                            type="url"
                            value={urlInput}
                            onChange={(e) => setUrlInput(e.target.value)}
                            placeholder={t('tools.userscripts.urlPlaceholder', null, 'Paste GreasyFork / GitHub .user.js URL to install...')}
                            className="w-full bg-transparent text-xs outline-none"
                        />
                    </div>
                    <button
                        type="submit"
                        disabled={!urlInput.trim() || isFetchingUrl}
                        className="px-4 h-10 rounded-full text-xs font-bold bg-accent text-zinc-950 hover:brightness-110 transition cursor-pointer disabled:opacity-40"
                    >
                        {isFetchingUrl ? '...' : t('tools.extensions.installBtn', null, 'Install')}
                    </button>
                </form>

                {editingScript ? (
                    <div className={`${cardClass} space-y-3`}>
                        <div className="flex items-center justify-between">
                            <span className="text-xs font-bold">{editingScript.id ? t('tools.userscripts.editScript', null, 'Edit Userscript') : t('tools.userscripts.createScript', null, 'Create Userscript')}</span>
                            <button type="button" onClick={() => setEditingScript(null)} className="p-1 rounded-full hover:bg-white/10 cursor-pointer"><X size={14} /></button>
                        </div>
                        <textarea
                            value={editingScript.code}
                            onChange={(e) => setEditingScript((prev) => ({ ...prev, code: e.target.value }))}
                            spellCheck={false}
                            className={`w-full h-72 p-3 rounded-2xl border font-mono text-xs leading-relaxed outline-none resize-y ${
                                isBright ? 'bg-white border-black/10 text-zinc-900' : 'bg-black/40 border-white/10 text-white/90'
                            }`}
                        />
                        <div className="flex items-center justify-end gap-2">
                            <button
                                type="button"
                                onClick={() => setEditingScript(null)}
                                className={`px-3.5 py-1.5 rounded-full border text-xs font-medium cursor-pointer ${
                                    isBright ? 'bg-black/[0.03] border-black/10 text-zinc-700' : 'bg-white/[0.06] border-white/10 text-white/75'
                                }`}
                            >
                                {t('common.cancel', null, 'Cancel')}
                            </button>
                            <button
                                type="button"
                                onClick={async () => {
                                    const res = await saveScript({ id: editingScript.id, code: editingScript.code, enabled: true });
                                    if (res?.ok) {
                                        showToast(t('tools.extensions.scriptSaved', null, 'Userscript saved'));
                                        setEditingScript(null);
                                    }
                                }}
                                className="px-4 py-1.5 rounded-full text-xs font-bold bg-accent text-zinc-950 hover:brightness-110 transition flex items-center gap-1.5 cursor-pointer"
                            >
                                <Check size={13} />
                                <span>{t('common.save', null, 'Save')}</span>
                            </button>
                        </div>
                    </div>
                ) : scripts.length === 0 ? (
                    <div className={`${cardClass} text-center py-8 text-xs ${isBright ? 'text-zinc-500' : 'text-zinc-400'}`}>
                        {t('tools.extensions.noUserscripts', null, 'No built-in userscripts installed yet. Import a .user.js file, create one, or click Install on GreasyFork.')}
                    </div>
                ) : (
                    <div className="space-y-2.5">
                        {scripts.map((script) => {
                            const meta = script.meta || {};
                            const isExpanded = expandedSettingsId === script.id;
                            const scriptStorage = storageMap[script.id] || {};
                            const storageKeys = Object.keys(scriptStorage);
                            const canUpdate = Boolean(meta.downloadURL || meta.updateURL || script.sourceUrl);
                            return (
                                <div key={script.id} className={`${cardClass} space-y-2.5 ${!script.enabled ? 'opacity-65' : ''}`}>
                                    <div className="flex items-center justify-between gap-3">
                                        <div className="flex items-center gap-3 min-w-0">
                                            <div className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 overflow-hidden ${isBright ? 'bg-black/[0.04] border-black/10' : 'bg-white/[0.06] border-white/10'}`}>
                                                {meta.icon ? <img src={meta.icon} alt="" className="w-5 h-5 object-contain rounded" /> : <FileCode2 size={16} className="text-accent" />}
                                            </div>
                                            <div className="min-w-0">
                                                <div className="flex items-center gap-2">
                                                    <span className="text-xs font-bold truncate">{meta.name || 'Untitled Script'}</span>
                                                    {meta.version && (
                                                        <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded-md ${isBright ? 'bg-black/[0.05] text-zinc-600' : 'bg-white/10 text-white/65'}`}>
                                                            v{meta.version}
                                                        </span>
                                                    )}
                                                </div>
                                                <p className={`text-[11px] truncate ${isBright ? 'text-zinc-500' : 'text-zinc-400'}`}>
                                                    {meta.description || (meta.matches?.[0] || '@match *')}
                                                </p>
                                            </div>
                                        </div>

                                        <div className="flex items-center gap-1 shrink-0">
                                            {canUpdate && (
                                                <button
                                                    type="button"
                                                    onClick={async () => {
                                                        const res = await updateScript(script.id);
                                                        if (res?.ok) {
                                                            showToast(res.updated ? `Updated to v${res.newVersion}` : 'Already up to date');
                                                        } else {
                                                            showToast(res?.error || 'Update failed', 'error');
                                                        }
                                                    }}
                                                    className={`p-1.5 rounded-lg transition cursor-pointer ${isBright ? 'text-zinc-600 hover:bg-black/[0.06]' : 'text-white/60 hover:bg-white/10 hover:text-white'}`}
                                                    title={t('tools.userscripts.checkUpdate', null, 'Check for updates')}
                                                >
                                                    <RefreshCw size={13} />
                                                </button>
                                            )}
                                            <button
                                                type="button"
                                                onClick={() => handleToggleSettingsDrawer(script.id)}
                                                className={`p-1.5 rounded-lg transition cursor-pointer ${isExpanded ? 'text-accent bg-accent/15' : (isBright ? 'text-zinc-600 hover:bg-black/[0.06]' : 'text-white/60 hover:bg-white/10 hover:text-white')}`}
                                                title={t('tools.userscripts.scriptSettings', null, 'Script settings & storage')}
                                            >
                                                <Sliders size={13} />
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => setEditingScript({ id: script.id, code: script.code })}
                                                className={`p-1.5 rounded-lg transition cursor-pointer ${isBright ? 'text-zinc-600 hover:bg-black/[0.06]' : 'text-white/60 hover:bg-white/10 hover:text-white'}`}
                                                title={t('common.edit', null, 'Edit')}
                                            >
                                                <Pencil size={13} />
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => exportScriptToFile(script.id)}
                                                className={`p-1.5 rounded-lg transition cursor-pointer ${isBright ? 'text-zinc-600 hover:bg-black/[0.06]' : 'text-white/60 hover:bg-white/10 hover:text-white'}`}
                                                title={t('tools.userscripts.export', null, 'Export .user.js')}
                                            >
                                                <Download size={13} />
                                            </button>
                                            <TogglePill checked={script.enabled !== false} onToggle={() => toggleScript(script.id, !script.enabled)} isBright={isBright} />
                                            <button
                                                type="button"
                                                onClick={() => deleteScript(script.id)}
                                                className={`p-1.5 rounded-lg transition cursor-pointer ${isBright ? 'text-zinc-500 hover:text-red-600 hover:bg-red-500/10' : 'text-white/50 hover:text-red-400 hover:bg-red-500/15'}`}
                                                title={t('common.delete', null, 'Delete')}
                                            >
                                                <Trash2 size={13} />
                                            </button>
                                        </div>
                                    </div>

                                    {isExpanded && (
                                        <div className={`pt-3 border-t space-y-3 ${isBright ? 'border-black/[0.06]' : 'border-white/[0.08]'}`}>
                                            <div className="space-y-1.5">
                                                <div className={`text-[10px] font-mono uppercase tracking-wider font-bold ${isBright ? 'text-zinc-600' : 'text-white/60'}`}>
                                                    {t('tools.userscripts.runAtOverride', null, 'Execution Timing (@run-at)')}
                                                </div>
                                                <SlidingPillSwitcher
                                                    size="xs"
                                                    isBright={isBright}
                                                    value={script.runAtOverride || 'auto'}
                                                    onChange={(val) => updateScriptSettings(script.id, { runAtOverride: val })}
                                                    options={[
                                                        { id: 'auto', label: 'Auto' },
                                                        { id: 'document-start', label: 'Start' },
                                                        { id: 'document-end', label: 'End' },
                                                        { id: 'document-idle', label: 'Idle' }
                                                    ]}
                                                />
                                            </div>

                                            {/* Custom Matches / Excludes */}
                                            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                                                <div className={`p-2.5 rounded-xl border space-y-1.5 ${getLiquidGlassCardClasses(isBright)}`}>
                                                    <div className="text-[10px] font-mono uppercase font-bold opacity-70">Custom @match</div>
                                                    <div className="flex flex-wrap gap-1">
                                                        {(script.customMatches || []).map((pat, idx) => (
                                                            <span key={idx} className="inline-flex items-center gap-1 text-[10px] font-mono px-1.5 py-0.5 rounded bg-accent/15 text-accent">
                                                                {pat}
                                                                <button type="button" onClick={() => updateScriptSettings(script.id, { customMatches: script.customMatches.filter((_, i) => i !== idx) })} className="cursor-pointer"><X size={10} /></button>
                                                            </span>
                                                        ))}
                                                    </div>
                                                    <div className="flex gap-1">
                                                        <input
                                                            type="text"
                                                            value={newMatchInput}
                                                            onChange={(e) => setNewMatchInput(e.target.value)}
                                                            placeholder="https://example.com/*"
                                                            className={`flex-1 min-w-0 h-7 px-2 rounded-lg text-[11px] font-mono border outline-none ${isBright ? 'bg-white border-black/10' : 'bg-black/30 border-white/10'}`}
                                                        />
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                if (!newMatchInput.trim()) return;
                                                                updateScriptSettings(script.id, { customMatches: [...(script.customMatches || []), newMatchInput.trim()] });
                                                                setNewMatchInput('');
                                                            }}
                                                            className="px-2 h-7 rounded-lg text-[11px] font-bold bg-accent text-zinc-950 cursor-pointer"
                                                        >+</button>
                                                    </div>
                                                </div>

                                                <div className={`p-2.5 rounded-xl border space-y-1.5 ${getLiquidGlassCardClasses(isBright)}`}>
                                                    <div className="text-[10px] font-mono uppercase font-bold opacity-70">Custom @exclude</div>
                                                    <div className="flex flex-wrap gap-1">
                                                        {(script.customExcludes || []).map((pat, idx) => (
                                                            <span key={idx} className="inline-flex items-center gap-1 text-[10px] font-mono px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-400">
                                                                {pat}
                                                                <button type="button" onClick={() => updateScriptSettings(script.id, { customExcludes: script.customExcludes.filter((_, i) => i !== idx) })} className="cursor-pointer"><X size={10} /></button>
                                                            </span>
                                                        ))}
                                                    </div>
                                                    <div className="flex gap-1">
                                                        <input
                                                            type="text"
                                                            value={newExcludeInput}
                                                            onChange={(e) => setNewExcludeInput(e.target.value)}
                                                            placeholder="https://example.com/admin/*"
                                                            className={`flex-1 min-w-0 h-7 px-2 rounded-lg text-[11px] font-mono border outline-none ${isBright ? 'bg-white border-black/10' : 'bg-black/30 border-white/10'}`}
                                                        />
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                if (!newExcludeInput.trim()) return;
                                                                updateScriptSettings(script.id, { customExcludes: [...(script.customExcludes || []), newExcludeInput.trim()] });
                                                                setNewExcludeInput('');
                                                            }}
                                                            className="px-2 h-7 rounded-lg text-[11px] font-bold bg-accent text-zinc-950 cursor-pointer"
                                                        >+</button>
                                                    </div>
                                                </div>
                                            </div>

                                            {/* GM Storage */}
                                            <div className="flex items-center justify-between gap-2 text-[11px]">
                                                <span className="flex items-center gap-1.5 opacity-75">
                                                    <Database size={12} className="text-accent" />
                                                    <span>GM Storage: {storageKeys.length} {storageKeys.length === 1 ? 'key' : 'keys'}</span>
                                                </span>
                                                {storageKeys.length > 0 && (
                                                    <button
                                                        type="button"
                                                        onClick={async () => {
                                                            await clearScriptStorage(script.id);
                                                            setStorageMap((prev) => ({ ...prev, [script.id]: {} }));
                                                            showToast('Script storage cleared');
                                                        }}
                                                        className="px-2.5 py-1 rounded-full text-[11px] font-medium text-rose-400 hover:bg-rose-500/15 transition cursor-pointer"
                                                    >
                                                        Clear Storage
                                                    </button>
                                                )}
                                            </div>
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>

            {/* Section 3: Extension Developer Mode */}
            <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                        <Code2 size={14} className="text-accent" />
                        <h4 className={`text-xs font-bold uppercase font-mono ${isBright ? 'text-zinc-700' : 'text-zinc-300'}`}>
                            {t('tools.extensions.developerMode', null, 'Extension Developer Mode')}
                        </h4>
                    </div>
                    {developerMode && (
                        <button
                            type="button"
                            onClick={() => pickAndInstallUnpacked(activeProfileId)}
                            className={`px-3 py-1.5 rounded-full border text-xs font-medium flex items-center gap-1.5 transition cursor-pointer ${
                                isBright ? 'bg-black/[0.03] border-black/10 text-zinc-700 hover:bg-black/[0.06]' : 'bg-white/[0.06] border-white/10 text-white/80 hover:bg-white/10'
                            }`}
                        >
                            <FolderPlus size={12} />
                            <span>{t('tools.extensions.loadUnpacked', null, 'Load Unpacked')}</span>
                        </button>
                    )}
                </div>

                <div className={`${cardClass} space-y-3`}>
                    <div className="flex items-center justify-between gap-3">
                        <div>
                            <div className="text-xs font-semibold">{t('tools.extensions.developerMode', null, 'Developer Mode')}</div>
                            <div className={`text-[11px] ${isBright ? 'text-zinc-500' : 'text-zinc-400'}`}>
                                {t('tools.extensions.developerModeDesc', null, 'Enable unpacked extension loading, Service Worker inspection, and per-extension userScripts API controls.')}
                            </div>
                        </div>
                        <TogglePill checked={developerMode} onToggle={() => setDeveloperMode(!developerMode)} isBright={isBright} />
                    </div>

                    {developerMode && extensions.length > 0 && (
                        <div className={`pt-3 border-t space-y-2 ${isBright ? 'border-black/[0.06]' : 'border-white/[0.06]'}`}>
                            {extensions.map((ext) => (
                                <div key={ext.id} className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 flex-wrap ${getLiquidGlassCardClasses(isBright)}`}>
                                    <div className="min-w-0">
                                        <div className="text-xs font-semibold truncate">{ext.name || ext.id}</div>
                                        <div className={`text-[10px] font-mono truncate ${isBright ? 'text-zinc-500' : 'text-white/50'}`}>{ext.id}</div>
                                    </div>
                                    <div className="flex items-center gap-1.5 text-[11px] font-mono">
                                        <button
                                            type="button"
                                            onClick={() => {
                                                navigator.clipboard?.writeText(ext.id);
                                                showToast(t('tools.extensions.idCopied', null, 'Extension ID copied'));
                                            }}
                                            className={`px-2 py-1 rounded-lg border flex items-center gap-1 cursor-pointer ${isBright ? 'border-black/10 hover:bg-black/[0.05]' : 'border-white/10 hover:bg-white/10'}`}
                                        >
                                            <Copy size={11} /> ID
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => inspectServiceWorker(ext.id)}
                                            className={`px-2 py-1 rounded-lg border flex items-center gap-1 cursor-pointer ${isBright ? 'border-black/10 hover:bg-black/[0.05]' : 'border-white/10 hover:bg-white/10'}`}
                                        >
                                            <Terminal size={11} /> Inspect
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => reloadExtension(ext.id)}
                                            className={`px-2 py-1 rounded-lg border flex items-center gap-1 cursor-pointer ${isBright ? 'border-black/10 hover:bg-black/[0.05]' : 'border-white/10 hover:bg-white/10'}`}
                                        >
                                            <RefreshCw size={11} />
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setAllowUserScripts(ext.id, ext.allowUserScripts === false)}
                                            className={`px-2 py-1 rounded-lg border cursor-pointer ${
                                                ext.allowUserScripts !== false
                                                    ? 'bg-accent/20 border-accent/40 text-accent font-semibold'
                                                    : (isBright ? 'border-black/10' : 'border-white/10 opacity-60')
                                            }`}
                                        >
                                            userScripts: {ext.allowUserScripts !== false ? 'ON' : 'OFF'}
                                        </button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
