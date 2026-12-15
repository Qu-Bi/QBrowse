import React from 'react';
import {
    Check, Compass, Edit2, Globe, Plus, Search, SlidersHorizontal, Sparkles, Trash2, Zap
} from 'lucide-react';
import {
    SectionHeader, SettingCard, SettingToggle, renderTemplateParts
} from '../settingsShared';
import { getAllBangs } from '../../../utils/searchBangs';
import { getAllSearchEngines } from '../../../utils/searchEngines';

export default function SearchTab(props) {
    const {
        addCustomBang,
        bangFilter,
        editingEngineId,
        engineColorInput,
        engineKeywordInput,
        engineNameInput,
        engineUrlInput,
        handleEditSearchEngine,
        handleSaveSearchEngine,
        isAddingBang,
        isAddingEngine,
        isBright,
        newBangColor,
        newBangName,
        newBangPrefix,
        newBangUrl,
        removeCustomBang,
        removeCustomSearchEngine,
        setBangFilter,
        setDefaultSearchEngine,
        setEditingEngineId,
        setEngineColorInput,
        setEngineKeywordInput,
        setEngineNameInput,
        setEngineUrlInput,
        setIsAddingBang,
        setIsAddingEngine,
        setNewBangColor,
        setNewBangName,
        setNewBangPrefix,
        setNewBangUrl,
        settings,
        showToast,
        t,
        toggleSetting
    } = props;

    return (
        <div className="animate-tab-fade space-y-6">
            <div>
                <h3 className="text-2xl font-bold mb-1">{t('cfg.search.title', null, 'Search & Omnibox')}</h3>
                <p className={`text-xs ${isBright ? 'text-zinc-500' : 'text-zinc-400'}`}>{t('cfg.search.subtitle', null, 'Configure default search engines, live suggestions, and smart search bangs.')}</p>
            </div>

            {/* Default Search Engine */}
            <div className="space-y-3">
                <SectionHeader
                    icon={Search}
                    title={t('cfg.search.defaultEngineSectionTitle', null, 'Default Search Engine')}
                    description={t('cfg.search.defaultEngineSectionDesc', null, 'Select the primary search provider used across the Omnibox and context menus.')}
                />
                <div className={`p-5 rounded-2xl border transition-all duration-200 flex flex-col gap-3.5 ${isBright
                        ? 'bg-black/[0.02] border-black/[0.07]'
                        : 'bg-white/[0.02] border-white/[0.06]'
                    }`}>
                    <div className="flex items-center gap-3">
                        <div className={`w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 border ${isBright ? 'bg-black/[0.04] text-accent border-black/[0.07]' : 'bg-white/[0.03] text-accent/80 border-white/[0.06]'
                            }`}>
                            <Search size={15} />
                        </div>
                        <div>
                            <h4 className={`text-sm font-semibold tracking-tight ${isBright ? 'text-zinc-900' : 'text-white'}`}>
                                {t('cfg.search.primaryProviderTitle', null, 'Primary Search Provider')}
                            </h4>
                            <p className={`text-xs leading-relaxed mt-0.5 ${isBright ? 'text-zinc-500' : 'text-zinc-400'}`}>
                                {t('cfg.search.primaryProviderDesc', null, 'Default search engine used when entering queries in the Omnibox, right-click menus, and navigation fallback.')}
                            </p>
                        </div>
                    </div>

                    {/* Engine Pill Chips */}
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                        {getAllSearchEngines(settings?.customSearchEngines || []).map(se => {
                            const isDefault = (settings.searchEngine || 'google') === se.id;
                            return (
                                <button
                                    key={se.id}
                                    type="button"
                                    onClick={() => {
                                        setDefaultSearchEngine(se.id);
                                        showToast(t('cfg.search.toastDefaultSearch', { name: se.name }, `Default search: ${se.name}`));
                                    }}
                                    className={`py-1.5 px-3 rounded-xl text-xs font-semibold border transition cursor-pointer flex items-center gap-2 ${isDefault
                                            ? 'bg-accent text-zinc-950 font-bold border-accent/40 shadow-sm'
                                            : (isBright
                                                ? 'bg-black/[0.02] hover:bg-black/[0.05] border-black/[0.07] text-zinc-700 hover:text-black'
                                                : 'bg-white/[0.02] hover:bg-white/[0.06] border-white/[0.06] text-white/70 hover:text-white')
                                        }`}
                                >
                                    <span
                                        className="w-2 h-2 rounded-full flex-shrink-0"
                                        style={{ backgroundColor: isDefault ? '#09090b' : (se.color || '#4285F4') }}
                                    />
                                    <span>{se.name}</span>
                                    {isDefault && <Check size={11} strokeWidth={3} className="text-zinc-950" />}
                                </button>
                            );
                        })}
                    </div>
                </div>
            </div>

            {/* Manage Search Engines & Custom Shortcuts */}
            <div className="space-y-3">
                <SectionHeader
                    icon={Compass}
                    title={t('cfg.search.keywordsSectionTitle', null, 'Omnibox Keywords & Custom Engines')}
                    description={t('cfg.search.keywordsSectionDesc', null, 'Assign short keyword triggers to search websites directly from the address bar.')}
                />
                <div className={`p-5 rounded-2xl border transition-all duration-200 flex flex-col gap-4 ${isBright
                        ? 'bg-black/[0.02] border-black/[0.07]'
                        : 'bg-white/[0.02] border-white/[0.06]'
                    }`}>
                    <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                            <div className={`w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 border ${isBright ? 'bg-black/[0.04] text-accent border-black/[0.07]' : 'bg-white/[0.03] text-accent/80 border-white/[0.06]'
                                }`}>
                                <Compass size={15} />
                            </div>
                            <div>
                                <h4 className={`text-sm font-semibold tracking-tight ${isBright ? 'text-zinc-900' : 'text-white'}`}>
                                    {t('cfg.search.customShortcutsTitle', null, 'Custom Search Shortcuts')}
                                </h4>
                                <p className={`text-xs leading-relaxed mt-0.5 ${isBright ? 'text-zinc-500' : 'text-zinc-400'}`}>
                                    {renderTemplateParts(
                                        t('cfg.search.customShortcutsDesc', null, 'Type a keyword followed by your query (e.g. {code}).'),
                                        {
                                            code: <span className="font-mono text-accent font-semibold px-1 py-0.2 rounded bg-accent/10 border border-accent/20">yt query</span>
                                        }
                                    )}
                                </p>
                            </div>
                        </div>

                        <button
                            type="button"
                            onClick={() => {
                                if (isAddingEngine) {
                                    setIsAddingEngine(false);
                                    setEditingEngineId(null);
                                } else {
                                    setEditingEngineId(null);
                                    setEngineNameInput('');
                                    setEngineKeywordInput('');
                                    setEngineUrlInput('');
                                    setEngineColorInput('#d4bc94');
                                    setIsAddingEngine(true);
                                }
                            }}
                            className="px-3 py-1.5 rounded-xl bg-accent hover:bg-accent-hover text-zinc-950 font-bold text-xs flex items-center gap-1.5 transition active:scale-95 shadow-sm cursor-pointer"
                        >
                            <Plus size={13} className={`transition-transform duration-300 ${isAddingEngine ? 'rotate-45' : ''}`} />
                            <span>{isAddingEngine ? t('cfg.common.cancel', null, 'Cancel') : t('cfg.search.addEngineBtn', null, 'Add Engine')}</span>
                        </button>
                    </div>

                    {/* Add / Edit Engine Form Accordion */}
                    <div className={`grid transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${isAddingEngine ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0 pointer-events-none'}`}>
                        <div className="overflow-hidden min-h-0">
                            <div className={`p-4 rounded-xl border flex flex-col gap-3 my-1 ${isBright
                                    ? 'bg-black/[0.03] border-black/10'
                                    : 'bg-black/40 border-white/10'
                                }`}>
                                <div className="flex items-center justify-between">
                                    <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-accent">
                                        {editingEngineId ? t('cfg.search.editEngineHeader', null, 'EDIT SEARCH ENGINE') : t('cfg.search.newEngineHeader', null, 'NEW SEARCH ENGINE')}
                                    </span>
                                    <span className={`text-[10px] font-mono ${isBright ? 'text-zinc-400' : 'text-white/40'}`}>
                                        {t('cfg.search.queryVarHint', null, '%s = query')}
                                    </span>
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                                    <div>
                                        <label className={`text-[10px] block mb-1 font-mono font-bold uppercase ${isBright ? 'text-zinc-600' : 'text-white/50'}`}>{t('cfg.search.engineNameLabel', null, 'Engine Name')}</label>
                                        <input
                                            type="text"
                                            placeholder={t('cfg.search.engineNamePlaceholder', null, 'e.g. YouTube, GitHub')}
                                            value={engineNameInput}
                                            onChange={(e) => setEngineNameInput(e.target.value)}
                                            className={`w-full px-3 py-1.5 rounded-xl text-xs outline-none focus:border-accent border ${isBright ? 'bg-white border-black/15 text-zinc-900' : 'bg-black/40 border-white/[0.08] text-white'
                                                }`}
                                        />
                                    </div>
                                    <div>
                                        <label className={`text-[10px] block mb-1 font-mono font-bold uppercase ${isBright ? 'text-zinc-600' : 'text-white/50'}`}>{t('cfg.search.keywordShortcutLabel', null, 'Keyword Shortcut')}</label>
                                        <input
                                            type="text"
                                            placeholder={t('cfg.search.keywordShortcutPlaceholder', null, 'e.g. yt, gh, wiki')}
                                            value={engineKeywordInput}
                                            onChange={(e) => setEngineKeywordInput(e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, ''))}
                                            className={`w-full px-3 py-1.5 rounded-xl text-xs font-mono outline-none focus:border-accent border ${isBright ? 'bg-white border-black/15 text-zinc-900' : 'bg-black/40 border-white/[0.08] text-white'
                                                }`}
                                        />
                                    </div>
                                    <div>
                                        <label className={`text-[10px] block mb-1 font-mono font-bold uppercase ${isBright ? 'text-zinc-600' : 'text-white/50'}`}>{t('cfg.search.colorAccentLabel', null, 'Color Accent')}</label>
                                        <div className="flex items-center gap-2 pt-1">
                                            {['#d4bc94', '#4285F4', '#FF0000', '#A855F7', '#10B981', '#F59E0B', '#38BDF8', '#EC4899'].map(c => (
                                                <button
                                                    key={c}
                                                    type="button"
                                                    onClick={() => setEngineColorInput(c)}
                                                    className={`w-4 h-4 rounded-full transition-transform cursor-pointer border ${engineColorInput === c ? 'scale-125 border-white shadow-md' : 'border-transparent hover:scale-110'}`}
                                                    style={{ backgroundColor: c }}
                                                />
                                            ))}
                                        </div>
                                    </div>
                                </div>

                                <div>
                                    <label className={`text-[10px] block mb-1 font-mono font-bold uppercase ${isBright ? 'text-zinc-600' : 'text-white/50'}`}>
                                        {t('cfg.search.urlTemplateLabel', null, 'Search URL Template')}
                                    </label>
                                    <input
                                        type="text"
                                        placeholder="https://www.youtube.com/results?search_query=%s"
                                        value={engineUrlInput}
                                        onChange={(e) => setEngineUrlInput(e.target.value)}
                                        className={`w-full px-3 py-1.5 rounded-xl text-xs font-mono outline-none focus:border-accent border ${isBright ? 'bg-white border-black/15 text-zinc-900' : 'bg-black/40 border-white/[0.08] text-white'
                                            }`}
                                    />
                                </div>

                                <div className="flex justify-end gap-2 mt-0.5">
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setIsAddingEngine(false);
                                            setEditingEngineId(null);
                                        }}
                                        className={`px-3 py-1.5 rounded-xl text-xs font-medium transition cursor-pointer ${isBright ? 'bg-black/5 hover:bg-black/10 text-zinc-700' : 'bg-white/5 hover:bg-white/10 text-white/70'
                                            }`}
                                    >
                                        {t('cfg.common.cancel', null, 'Cancel')}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={handleSaveSearchEngine}
                                        className="px-4 py-1.5 rounded-xl bg-accent hover:bg-accent-hover text-zinc-950 font-bold text-xs transition cursor-pointer active:scale-95 shadow-sm"
                                    >
                                        {editingEngineId ? t('cfg.search.updateEngineBtn', null, 'Update Engine') : t('cfg.search.saveEngineBtn', null, 'Save Engine')}
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* Custom Engines List */}
                    <div className="space-y-1.5">
                        {(settings?.customSearchEngines || []).length === 0 ? (
                            <div className={`p-4 rounded-xl border border-dashed text-center text-xs ${isBright ? 'bg-black/[0.01] border-black/10 text-zinc-500' : 'bg-white/[0.01] border-white/10 text-white/40'
                                }`}>
                                {t('cfg.search.noCustomEngines', null, 'No custom search engines configured. Click "Add Engine" above to create Omnibox shortcuts for any website.')}
                            </div>
                        ) : (
                            (settings.customSearchEngines || []).map(engine => {
                                const isDefault = (settings.searchEngine || 'google') === engine.id;
                                return (
                                    <div
                                        key={engine.id}
                                        className={`p-2.5 px-3.5 rounded-xl border flex items-center justify-between gap-3 transition ${isBright
                                                ? 'bg-black/[0.02] border-black/[0.07] hover:bg-black/[0.04]'
                                                : 'bg-white/[0.02] border-white/[0.06] hover:bg-white/[0.04]'
                                            }`}
                                    >
                                        <div className="flex items-center gap-3 min-w-0 flex-1">
                                            <div className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: engine.color || '#d4bc94' }} />
                                            <div className="min-w-0">
                                                <div className="flex items-center gap-2">
                                                    <span className={`text-xs font-bold ${isBright ? 'text-zinc-900' : 'text-white'}`}>{engine.name}</span>
                                                    <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-accent/15 text-accent font-bold border border-accent/25">
                                                        {engine.keyword}
                                                    </span>
                                                </div>
                                                <p className={`text-[11px] font-mono truncate mt-0.5 ${isBright ? 'text-zinc-500' : 'text-zinc-400'}`}>{engine.url}</p>
                                            </div>
                                        </div>

                                        <div className="flex items-center gap-1.5 flex-shrink-0">
                                            {!isDefault && (
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        setDefaultSearchEngine(engine.id);
                                                        showToast(t('cfg.search.toastDefaultSearch', { name: engine.name }, `Default search: ${engine.name}`));
                                                    }}
                                                    className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition cursor-pointer ${isBright ? 'bg-black/[0.04] hover:bg-black/[0.08] border-black/[0.07] text-zinc-700' : 'bg-white/[0.04] hover:bg-white/[0.08] border-white/[0.06] text-white/70 hover:text-white'
                                                        }`}
                                                >
                                                    {t('cfg.search.makeDefaultBtn', null, 'Make Default')}
                                                </button>
                                            )}
                                            <button
                                                type="button"
                                                onClick={() => handleEditSearchEngine(engine)}
                                                className={`p-1.5 rounded-lg border border-transparent transition cursor-pointer ${isBright ? 'hover:bg-black/5 text-zinc-600' : 'hover:bg-white/10 text-white/60 hover:text-white'
                                                    }`}
                                                title={t('cfg.search.editEngineTitle', null, 'Edit Engine')}
                                            >
                                                <Edit2 size={13} />
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    removeCustomSearchEngine(engine.id);
                                                    showToast(t('cfg.search.toastRemovedEngine', { name: engine.name }, `Removed "${engine.name}"`));
                                                }}
                                                className="p-1.5 rounded-lg text-rose-400/80 hover:text-rose-400 hover:bg-rose-500/10 transition cursor-pointer"
                                                title={t('cfg.search.deleteEngineTitle', null, 'Delete Engine')}
                                            >
                                                <Trash2 size={13} />
                                            </button>
                                        </div>
                                    </div>
                                );
                            })
                        )}
                    </div>
                </div>
            </div>

            {/* Smart Search Bangs & Shortcuts Section */}
            <div className="space-y-3">
                <SectionHeader
                    icon={Sparkles}
                    title={t('cfg.search.bangsSectionTitle', null, 'Smart Search Bangs')}
                    description={t('cfg.search.bangsSectionDesc', null, 'Route searches directly to specific engines using ! or @ prefixes in the Omnibox.')}
                />
                <div className={`p-5 rounded-2xl border transition-all duration-200 flex flex-col gap-4 ${isBright
                        ? 'bg-black/[0.02] border-black/[0.07]'
                        : 'bg-white/[0.02] border-white/[0.06]'
                    }`}>
                    <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                            <div className={`w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 border ${isBright ? 'bg-black/[0.04] text-accent border-black/[0.07]' : 'bg-white/[0.03] text-accent/80 border-white/[0.06]'
                                }`}>
                                <Sparkles size={15} />
                            </div>
                            <div>
                                <h4 className={`text-sm font-semibold tracking-tight ${isBright ? 'text-zinc-900' : 'text-white'}`}>
                                    {t('cfg.search.bangsDirectoryTitle', null, 'Bang Triggers Directory')}
                                </h4>
                                <p className={`text-xs leading-relaxed mt-0.5 ${isBright ? 'text-zinc-500' : 'text-zinc-400'}`}>
                                    {renderTemplateParts(
                                        t('cfg.search.bangsDirectoryDesc', null, 'Type {bang1} or {bang2} in the address bar to route searches immediately.'),
                                        {
                                            bang1: <span className="font-mono text-accent font-semibold px-1 py-0.2 rounded bg-accent/10 border border-accent/20">!yt</span>,
                                            bang2: <span className="font-mono text-accent font-semibold px-1 py-0.2 rounded bg-accent/10 border border-accent/20">@wiki</span>
                                        }
                                    )}
                                </p>
                            </div>
                        </div>

                        <button
                            type="button"
                            onClick={() => setIsAddingBang(!isAddingBang)}
                            className="px-3 py-1.5 rounded-xl bg-accent hover:bg-accent-hover text-zinc-950 font-bold text-xs flex items-center gap-1.5 transition active:scale-95 shadow-sm cursor-pointer shrink-0"
                        >
                            <Plus size={13} className={`transition-transform duration-300 ${isAddingBang ? 'rotate-45' : ''}`} />
                            <span>{isAddingBang ? t('cfg.common.cancel', null, 'Cancel') : t('cfg.search.addBangBtn', null, 'Add Bang')}</span>
                        </button>
                    </div>

                    {/* Add Custom Bang Form Accordion */}
                    <div className={`grid transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${isAddingBang ? 'grid-rows-[1fr] opacity-100 mb-1' : 'grid-rows-[0fr] opacity-0 pointer-events-none'}`}>
                        <div className="overflow-hidden min-h-0">
                            <div className={`p-4 rounded-xl border flex flex-col gap-3 my-1 ${isBright ? 'bg-black/[0.03] border-black/10' : 'bg-black/40 border-white/10'
                                }`}>
                                <p className="text-xs font-bold text-accent uppercase tracking-wider">{t('cfg.search.createBangTitle', null, 'Create Custom Search Bang')}</p>
                                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                                    <div>
                                        <label className={`text-[10px] block mb-1 font-semibold ${isBright ? 'text-zinc-600' : 'text-white/50'}`}>{t('cfg.search.shortcutPrefixLabel', null, 'Shortcut Prefix')}</label>
                                        <div className="relative flex items-center">
                                            <span className="absolute left-3 text-xs font-mono opacity-50">! / @</span>
                                            <input
                                                type="text"
                                                placeholder={t('cfg.search.shortcutPrefixPlaceholder', null, 'e.g. keep or aw')}
                                                value={newBangPrefix}
                                                onChange={(e) => setNewBangPrefix(e.target.value.replace(/^[!@]/, ''))}
                                                className={`w-full pl-12 pr-3 py-2 border rounded-xl text-xs focus:outline-none focus:border-accent font-mono ${isBright ? 'bg-white border-black/15 text-zinc-900' : 'bg-white/[0.03] border-white/[0.06] text-white'
                                                    }`}
                                            />
                                        </div>
                                    </div>
                                    <div>
                                        <label className={`text-[10px] block mb-1 font-semibold ${isBright ? 'text-zinc-600' : 'text-white/50'}`}>{t('cfg.search.engineNameLabel', null, 'Engine Name')}</label>
                                        <input
                                            type="text"
                                            placeholder={t('cfg.search.bangEnginePlaceholder', null, 'e.g. Google Keep or ArchWiki')}
                                            value={newBangName}
                                            onChange={(e) => setNewBangName(e.target.value)}
                                            className={`w-full px-3 py-2 border rounded-xl text-xs focus:outline-none focus:border-accent ${isBright ? 'bg-white border-black/15 text-zinc-900' : 'bg-white/[0.03] border-white/[0.06] text-white'
                                                }`}
                                        />
                                    </div>
                                    <div>
                                        <label className={`text-[10px] block mb-1 font-semibold ${isBright ? 'text-zinc-600' : 'text-white/50'}`}>{t('cfg.search.colorAccentLabel', null, 'Color Accent')}</label>
                                        <div className="flex items-center gap-2 pt-1">
                                            {['#d4bc94', '#4285F4', '#FF0000', '#A855F7', '#10B981', '#F59E0B', '#38BDF8'].map(c => (
                                                <button
                                                    key={c}
                                                    type="button"
                                                    onClick={() => setNewBangColor(c)}
                                                    className={`w-5 h-5 rounded-full transition-transform cursor-pointer border ${newBangColor === c ? 'scale-125 border-white shadow-md' : 'border-transparent hover:scale-110'}`}
                                                    style={{ backgroundColor: c }}
                                                />
                                            ))}
                                        </div>
                                    </div>
                                </div>
                                <div>
                                    <label className={`text-[10px] block mb-1 font-semibold ${isBright ? 'text-zinc-600' : 'text-white/50'}`}>{t('cfg.search.bangUrlLabel', { token: '{q}' }, 'Search URL Template (Use {q} for search query)')}</label>
                                    <input
                                        type="text"
                                        placeholder={t('cfg.search.bangUrlPlaceholder', { token: '{q}' }, 'e.g. https://wiki.archlinux.org/index.php?search={q}')}
                                        value={newBangUrl}
                                        onChange={(e) => setNewBangUrl(e.target.value)}
                                        className={`w-full px-3 py-2 border rounded-xl text-xs focus:outline-none focus:border-accent font-mono ${isBright ? 'bg-white border-black/15 text-zinc-900' : 'bg-white/[0.03] border-white/[0.06] text-white'
                                            }`}
                                    />
                                </div>
                                <div className="flex justify-end gap-2 mt-1">
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setIsAddingBang(false);
                                            setNewBangPrefix('');
                                            setNewBangName('');
                                            setNewBangUrl('');
                                        }}
                                        className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer ${isBright ? 'bg-black/5 hover:bg-black/10 text-zinc-700' : 'bg-white/5 hover:bg-white/10 text-white/70'
                                            }`}
                                    >
                                        {t('cfg.common.cancel', null, 'Cancel')}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            const p = newBangPrefix.trim().toLowerCase();
                                            const n = newBangName.trim() || p;
                                            const u = newBangUrl.trim();
                                            if (!p || !u) {
                                                showToast(t('cfg.search.toastBangMissingFields', null, 'Please enter both shortcut prefix and search URL'));
                                                return;
                                            }
                                            addCustomBang({ prefix: p, name: n, url: u, color: newBangColor });
                                            showToast(t('cfg.search.toastBangAdded', { prefix: p }, `Custom bang "!${p}" added!`));
                                            setIsAddingBang(false);
                                            setNewBangPrefix('');
                                            setNewBangName('');
                                            setNewBangUrl('');
                                        }}
                                        className="px-4 py-1.5 rounded-xl bg-accent hover:bg-accent-hover text-zinc-950 font-bold text-xs shadow-md transition cursor-pointer"
                                    >
                                        {t('cfg.search.saveBangBtn', null, 'Save Bang')}
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* Filter Search Bar */}
                    <div className="relative">
                        <Search size={14} className={`absolute left-3 top-2.5 ${isBright ? 'text-zinc-400' : 'text-white/40'}`} />
                        <input
                            type="text"
                            placeholder={t('cfg.search.filterBangsPlaceholder', null, 'Filter bangs by name, shortcut (!yt, @github), or category...')}
                            value={bangFilter}
                            onChange={(e) => setBangFilter(e.target.value)}
                            className={`w-full pl-9 pr-3 py-2 border rounded-xl text-xs transition outline-none focus:border-accent ${isBright ? 'bg-black/[0.03] border-black/10 text-zinc-900 placeholder-zinc-400' : 'bg-black/30 border-white/10 text-white placeholder-white/30'
                                }`}
                        />
                    </div>

                    {/* Bangs Grid */}
                    {(() => {
                        const allBangs = getAllBangs(settings?.customBangs || []);
                        const f = bangFilter.trim().toLowerCase().replace(/^[!@]/, '');
                        const matchedBangs = f
                            ? allBangs.filter(b =>
                                b.name.toLowerCase().includes(f) ||
                                b.prefix.toLowerCase().includes(f) ||
                                b.bangs.some(trigger => trigger.toLowerCase().includes(f)) ||
                                (b.category && b.category.toLowerCase().includes(f))
                            )
                            : allBangs;
                        const visibleLimit = f ? 100 : 60;
                        const visibleBangs = matchedBangs.slice(0, visibleLimit);

                        return (
                            <>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 max-h-72 overflow-y-auto hide-scroll pr-1">
                                    {visibleBangs.map(bang => {
                                        const BangIcon = bang.icon || Search;
                                        const isCustom = !!bang.isCustom;
                                        return (
                                            <div
                                                key={bang.id}
                                                className={`p-3 border rounded-xl flex items-center justify-between gap-3 transition group ${isBright
                                                        ? 'bg-black/[0.02] border-black/[0.07] hover:border-black/15'
                                                        : 'bg-black/30 border-white/[0.06] hover:border-white/15'
                                                    }`}
                                            >
                                                <div className="flex items-center gap-2.5 min-w-0">
                                                    <div
                                                        className="w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0"
                                                        style={{ backgroundColor: `${bang.color}20`, color: bang.color }}
                                                    >
                                                        <BangIcon size={16} />
                                                    </div>
                                                    <div className="flex flex-col min-w-0">
                                                        <div className="flex items-center gap-1.5">
                                                            <span className={`font-bold text-xs truncate ${isBright ? 'text-zinc-900' : 'text-white'}`}>{bang.name}</span>
                                                            <span className={`text-[10px] px-1.5 py-0.2 rounded font-mono font-semibold ${isBright ? 'bg-black/[0.05] text-zinc-700' : 'bg-white/[0.06] text-zinc-300'
                                                                }`}>
                                                                !{bang.prefix}
                                                            </span>
                                                            {bang.category && (
                                                                <span className={`text-[9px] px-1.5 py-0.2 rounded-full truncate ${isBright ? 'bg-black/[0.04] text-zinc-500' : 'bg-white/[0.04] text-zinc-400'
                                                                    }`}>
                                                                    {bang.category}
                                                                </span>
                                                            )}
                                                        </div>
                                                        <span className={`text-[10px] truncate font-mono mt-0.5 ${isBright ? 'text-zinc-500' : 'text-zinc-400'}`}>
                                                            {bang.url}
                                                        </span>
                                                    </div>
                                                </div>

                                                {isCustom && (
                                                    <button
                                                        onClick={() => {
                                                            removeCustomBang(bang.prefix);
                                                            showToast(t('cfg.search.toastBangRemoved', { prefix: bang.prefix }, `Removed custom bang "!${bang.prefix}"`));
                                                        }}
                                                        className={`p-1.5 rounded-lg hover:bg-red-500/20 hover:text-red-400 transition cursor-pointer flex-shrink-0 ${isBright ? 'text-zinc-400' : 'text-white/30'
                                                            }`}
                                                        title={t('cfg.search.deleteCustomBangTitle', null, 'Delete custom bang')}
                                                    >
                                                        <Trash2 size={13} />
                                                    </button>
                                                )}
                                            </div>
                                        );
                                    })}
                                </div>
                                <div className={`text-[11px] flex items-center justify-between pt-1 ${isBright ? 'text-zinc-500' : 'text-zinc-400'}`}>
                                    <span>
                                        {f
                                            ? t('cfg.search.bangsFilterCount', { shown: visibleBangs.length, total: matchedBangs.length }, `Showing ${visibleBangs.length} of ${matchedBangs.length} matching bangs`)
                                            : t('cfg.search.bangsPreviewCount', { shown: visibleBangs.length, total: allBangs.length }, `Showing ${visibleBangs.length} of ${allBangs.length} — filter above to browse all`)
                                        }
                                    </span>
                                </div>
                            </>
                        );
                    })()}
                </div>
            </div>

            {/* Omnibox Behavior & Display */}
            <div className="space-y-3">
                <SectionHeader
                    icon={SlidersHorizontal}
                    title={t('cfg.search.behaviorSectionTitle', null, 'Omnibox Behavior & Display')}
                    description={t('cfg.search.behaviorSectionDesc', null, 'Control inline calculations, live autocomplete, and URL formatting.')}
                />
                <SettingCard icon={Search} title={t('cfg.search.smartCalcTitle', null, 'Smart Calculator in Omnibox')} description={t('cfg.search.smartCalcDesc', null, 'Solve math equations directly in the address bar dropdown.')}>
                    <SettingToggle isChecked={!!settings.smartCalc} onToggle={() => toggleSetting('smartCalc')} />
                </SettingCard>

                <SettingCard icon={Zap} title={t('cfg.search.liveSearchTitle', null, 'Live Search Suggestions')} description={t('cfg.search.liveSearchDesc', null, 'Send typed queries to your search engine for live autocomplete.')}>
                    <SettingToggle isChecked={!!settings.liveSearch} onToggle={() => toggleSetting('liveSearch')} />
                </SettingCard>

                <SettingCard icon={Globe} title={t('cfg.search.showFullUrlsTitle', null, 'Show Full Raw URLs')} description={t('cfg.search.showFullUrlsDesc', null, 'Display complete protocol and parameters instead of simplified domain names.')}>
                    <SettingToggle isChecked={!!settings.showFullUrls} onToggle={() => toggleSetting('showFullUrls')} />
                </SettingCard>
            </div>
        </div>
    );
}
