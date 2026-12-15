import React from 'react';
import {
    Check, ChevronDown, ChevronUp, Edit2, Ghost, GitPullRequest, GripVertical, Layers, Plus, Trash2, X
} from 'lucide-react';
import {
    SPACE_ICONS, SectionHeader, SettingToggle, getSpaceIconComponent, renderTemplateParts
} from '../settingsShared';
import { createPortal } from 'react-dom';
import { getLiquidGlassInlineStyle, getLiquidGlassMenuClasses } from '../../common/ContextMenuProvider';
import { useGitHubStore } from '../../../store/useGitHubStore';
import useTabStore from '../../../store/useTabStore';

export default function SpacesTab(props) {
    const {
        activeIconPickerSpaceId,
        deletingSpace,
        dragOverSpaceIdx,
        draggedSpaceIdx,
        editingSpaceId,
        editingSpaceName,
        formatOpenTabs,
        getLocalizedSpaceName,
        handleCreateSpace,
        handleDeleteSpace,
        handleMoveSpaceDown,
        handleMoveSpaceUp,
        handleSaveSpaceName,
        handleSpaceDrop,
        iconPickerCoords,
        isBright,
        isCreatingSpace,
        newSpaceIcon,
        newSpaceName,
        newSpaceShowGitHub,
        setActiveIconPickerSpaceId,
        setDeletingSpace,
        setDragOverSpaceIdx,
        setDraggedSpaceIdx,
        setEditingSpaceId,
        setEditingSpaceName,
        setIconPickerCoords,
        setIsCreatingSpace,
        setNewSpaceIcon,
        setNewSpaceName,
        setNewSpaceShowGitHub,
        settings,
        showToast,
        spaceItemRefs,
        t,
        updateSpace
    } = props;

    const spacesList = Array.isArray(settings?.customSpaces) && settings.customSpaces.length > 0
            ? settings.customSpaces
            : [
                { id: 'personal', name: 'Personal', icon: 'User', showGitHub: false, isBuiltIn: true },
                { id: 'work', name: 'Work', icon: 'Layers', showGitHub: true, isBuiltIn: false }
            ];

        return (
            <div className="animate-tab-fade space-y-6">
                {/* Header Section */}
                <div className="flex items-center justify-between flex-wrap gap-4 pr-14">
                    <div>
                        <h3 className="text-2xl font-bold mb-1 flex items-center gap-2.5">
                            <Layers className="text-accent" size={22} /> {t('cfg.spaces.title', null, 'Workspaces')}
                        </h3>
                        <p className={`text-xs ${isBright ? 'text-zinc-500' : 'text-zinc-400'}`}>
                            {t('cfg.spaces.subtitle', null, 'Separate tab environments with independent history and GitHub Live tracking.')}
                        </p>
                    </div>
                    <button
                        type="button"
                        disabled={spacesList.length >= 8 && !isCreatingSpace}
                        onClick={() => {
                            if (spacesList.length >= 8 && !isCreatingSpace) {
                                showToast(t('cfg.spaces.toastMaxReached', null, 'Maximum of 8 workspaces reached'));
                                return;
                            }
                            setIsCreatingSpace(prev => !prev);
                            if (!isCreatingSpace) {
                                setNewSpaceName('');
                                setNewSpaceIcon('Layers');
                                setNewSpaceShowGitHub(false);
                            }
                        }}
                        className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-2 transition active:scale-95 shadow-sm ${spacesList.length >= 8 && !isCreatingSpace
                                ? (isBright ? 'bg-black/5 text-zinc-400 cursor-not-allowed' : 'bg-white/5 text-zinc-500 cursor-not-allowed border border-white/5')
                                : isCreatingSpace
                                    ? (isBright ? 'bg-black/10 text-zinc-800 hover:bg-black/15 cursor-pointer' : 'bg-white/10 text-white hover:bg-white/15 cursor-pointer')
                                    : 'bg-accent hover:bg-accent-hover text-zinc-950 cursor-pointer'
                            }`}
                        title={spacesList.length >= 8 && !isCreatingSpace ? t('cfg.spaces.maxReachedTitle', null, 'Maximum of 8 workspaces reached') : t('cfg.spaces.createTitle', null, 'Create new workspace')}
                    >
                        <Plus size={14} className={`transition-transform duration-300 ${isCreatingSpace ? 'rotate-45' : ''}`} />
                        <span>{isCreatingSpace ? t('cfg.common.cancel', null, 'Cancel') : spacesList.length >= 8 ? t('cfg.spaces.maxReachedBtn', null, 'Max 8 Reached') : t('cfg.spaces.newWorkspaceBtn', null, 'New Workspace')}</span>
                    </button>
                </div>

                {/* Create Space Form */}
                <div className={`grid transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${isCreatingSpace ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0 pointer-events-none'}`}>
                    <div className="overflow-hidden min-h-0">
                        <form
                            onSubmit={handleCreateSpace}
                            className={`p-4 rounded-2xl border flex flex-col gap-4 my-2 ${isBright
                                    ? 'bg-black/[0.02] border-black/[0.07]'
                                    : 'bg-white/[0.02] border-white/[0.06]'
                                }`}
                        >
                            <div className={`text-xs font-semibold tracking-wide ${isBright ? 'text-zinc-800' : 'text-zinc-200'}`}>
                                {t('cfg.spaces.createFormTitle', null, 'Create Workspace')}
                            </div>

                            {/* Name Input */}
                            <div>
                                <input
                                    type="text"
                                    placeholder={t('cfg.spaces.namePlaceholder', null, 'Workspace name (e.g. Work, Research, Dev)...')}
                                    value={newSpaceName}
                                    onChange={(e) => setNewSpaceName(e.target.value)}
                                    className={`w-full px-3.5 py-2 rounded-xl text-xs outline-none focus:border-accent border transition ${isBright ? 'bg-white border-black/15 text-zinc-900 placeholder:text-zinc-400' : 'bg-black/40 border-white/[0.1] text-white placeholder:text-white/30'
                                        }`}
                                    autoFocus={isCreatingSpace}
                                />
                            </div>

                            {/* Icon Picker (Clean icon buttons with tooltips, no ugly cut-off text) */}
                            <div>
                                <label className={`text-[11px] block mb-2 font-medium ${isBright ? 'text-zinc-600' : 'text-zinc-400'}`}>
                                    {t('cfg.spaces.chooseIcon', null, 'Choose Icon')}
                                </label>
                                <div className="flex flex-wrap gap-1.5">
                                    {SPACE_ICONS.map((item) => {
                                        const IconComp = item.icon;
                                        const isSelected = newSpaceIcon === item.id;
                                        return (
                                            <button
                                                key={item.id}
                                                type="button"
                                                onClick={() => setNewSpaceIcon(item.id)}
                                                title={t(`cfg.spaceIcons.${item.id}`, null, item.label)}
                                                className={`w-9 h-9 rounded-xl flex items-center justify-center transition-all duration-150 cursor-pointer border hover:scale-110 active:scale-90 ${isSelected
                                                        ? 'bg-accent border-accent text-zinc-950 font-bold shadow-sm ring-2 ring-accent/30'
                                                        : (isBright
                                                            ? 'bg-black/[0.03] hover:bg-black/[0.07] border-black/[0.06] text-zinc-600'
                                                            : 'bg-white/[0.03] hover:bg-white/[0.08] border-white/[0.06] text-white/70 hover:text-white')
                                                    }`}
                                            >
                                                <IconComp size={16} />
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>

                            {/* GitHub Live Toggle */}
                            <div className={`p-3 rounded-xl border flex items-center justify-between gap-3 ${isBright ? 'bg-black/[0.02] border-black/[0.06]' : 'bg-white/[0.02] border-white/[0.04]'
                                }`}>
                                <div className="flex items-center gap-2.5">
                                    <GitPullRequest size={16} className="text-emerald-400 shrink-0" />
                                    <div>
                                        <div className={`text-xs font-medium ${isBright ? 'text-zinc-800' : 'text-zinc-200'}`}>
                                            {t('cfg.spaces.enableGithubLive', null, 'Enable GitHub Live')}
                                        </div>
                                        <div className={`text-[11px] ${isBright ? 'text-zinc-500' : 'text-zinc-400'}`}>
                                            {t('cfg.spaces.enableGithubLiveDesc', null, 'Show open pull requests and notifications in the sidebar for this workspace.')}
                                        </div>
                                    </div>
                                </div>
                                <SettingToggle
                                    isChecked={newSpaceShowGitHub}
                                    onToggle={() => setNewSpaceShowGitHub(prev => !prev)}
                                />
                            </div>

                            {/* Submit / Cancel Buttons */}
                            <div className="flex items-center justify-end gap-2 pt-1">
                                <button
                                    type="button"
                                    onClick={() => {
                                        setIsCreatingSpace(false);
                                        setNewSpaceName('');
                                        setNewSpaceIcon('Layers');
                                        setNewSpaceShowGitHub(false);
                                    }}
                                    className={`px-3 py-1.5 rounded-xl text-xs font-medium transition cursor-pointer ${isBright ? 'hover:bg-black/5 text-zinc-600' : 'hover:bg-white/5 text-white/60'
                                        }`}
                                >
                                    {t('cfg.common.cancel', null, 'Cancel')}
                                </button>
                                <button
                                    type="submit"
                                    className="px-4 py-1.5 rounded-xl bg-accent hover:bg-accent-hover text-zinc-950 font-bold text-xs flex items-center gap-1.5 transition active:scale-95 shadow-sm cursor-pointer"
                                >
                                    <Plus size={14} /> {t('cfg.spaces.addWorkspaceBtn', null, 'Add Workspace')}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>

                {/* Workspaces List Section */}
                <div className="space-y-3">
                    <SectionHeader
                        icon={Layers}
                        title={t('cfg.spaces.activeListTitle', { count: spacesList.length }, `Active Workspaces (${spacesList.length} / 8)`)}
                        description={t('cfg.spaces.activeListDesc', null, 'Drag handle or rows to reorder your workspaces.')}
                    />

                    <div className="space-y-2">
                        {spacesList.map((sp, idx) => {
                            const IconComponent = getSpaceIconComponent(sp.icon);
                            const isPersonal = sp.id === 'personal';
                            const displaySpaceName = getLocalizedSpaceName(sp);
                            const personalSpace = spacesList.find(item => item.id === 'personal');
                            const personalSpaceLabel = getLocalizedSpaceName(personalSpace) || t('nav.personal', null, 'Personal');
                            const isEditingThis = editingSpaceId === sp.id;
                            const isDeletingThis = deletingSpace?.id === sp.id;
                            const isIconPickerOpen = activeIconPickerSpaceId === sp.id;
                            const tabCount = (useTabStore.getState().getTabsForSpace?.(sp.id) || []).length;
                            const isBeingDragged = draggedSpaceIdx === idx;
                            const isDragOver = dragOverSpaceIdx === idx && draggedSpaceIdx !== idx;

                            return (
                                <div
                                    key={sp.id}
                                    ref={(el) => {
                                        if (el) spaceItemRefs.current[sp.id] = el;
                                        else delete spaceItemRefs.current[sp.id];
                                    }}
                                    draggable={!isEditingThis && !isDeletingThis && !isIconPickerOpen}
                                    onDragStart={(e) => {
                                        setDraggedSpaceIdx(idx);
                                        e.dataTransfer.effectAllowed = 'move';
                                        e.dataTransfer.setData('text/plain', String(idx));
                                    }}
                                    onDragOver={(e) => {
                                        e.preventDefault();
                                        e.dataTransfer.dropEffect = 'move';
                                        if (dragOverSpaceIdx !== idx) setDragOverSpaceIdx(idx);
                                    }}
                                    onDragLeave={(e) => {
                                        if (e.currentTarget.contains(e.relatedTarget)) return;
                                        if (dragOverSpaceIdx === idx) setDragOverSpaceIdx(null);
                                    }}
                                    onDrop={(e) => handleSpaceDrop(e, idx)}
                                    onDragEnd={() => {
                                        setDraggedSpaceIdx(null);
                                        setDragOverSpaceIdx(null);
                                    }}
                                    className={`relative rounded-2xl border transition-[border-color,box-shadow,background-color,opacity,transform] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${isIconPickerOpen ? 'z-40' : isDragOver ? 'z-30' : 'z-10'
                                        } ${isBeingDragged
                                            ? 'opacity-35 scale-[0.98] border-dashed border-accent/60 bg-accent/5 shadow-none'
                                            : isDragOver
                                                ? 'ring-2 ring-accent/70 shadow-xl border-accent bg-accent/[0.06]'
                                                : (isBright
                                                    ? 'bg-black/[0.02] hover:bg-black/[0.04] border-black/[0.07] hover:border-black/[0.14]'
                                                    : 'bg-white/[0.02] hover:bg-white/[0.04] border-white/[0.06] hover:border-white/[0.12]')
                                        }`}
                                >
                                    <div className="p-3 px-4 flex items-center justify-between gap-3">
                                        {/* Left: Grip, Icon & Details */}
                                        <div className="flex items-center gap-2.5 min-w-0">
                                            {/* Reorder Drag Handle */}
                                            <div
                                                className={`p-1 rounded text-zinc-500 transition-colors cursor-grab active:cursor-grabbing shrink-0 select-none ${isBright ? 'hover:text-zinc-800 hover:bg-black/5' : 'hover:text-zinc-200 hover:bg-white/5'
                                                    }`}
                                                title={t('cfg.spaces.dragHandleTitle', null, 'Drag to reorder workspace')}
                                            >
                                                <GripVertical size={14} />
                                            </div>

                                            {/* Icon button (Click to change icon) */}
                                            <div className="relative">
                                                <button
                                                    type="button"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        if (isIconPickerOpen) {
                                                            setActiveIconPickerSpaceId(null);
                                                            setIconPickerCoords(null);
                                                        } else {
                                                            const rect = e.currentTarget.getBoundingClientRect();
                                                            const pickerW = 256;
                                                            const pickerH = 96;
                                                            const spaceBelow = window.innerHeight - rect.bottom - 12;
                                                            const openAbove = spaceBelow < pickerH + 8 && rect.top > pickerH + 20;
                                                            const left = Math.max(12, Math.min(rect.left, window.innerWidth - pickerW - 12));
                                                            const top = Math.max(12, Math.min(rect.bottom + 8, window.innerHeight - pickerH - 12));
                                                            const bottom = Math.max(12, window.innerHeight - rect.top + 8);
                                                            setIconPickerCoords({ top, bottom, left, openAbove });
                                                            setActiveIconPickerSpaceId(sp.id);
                                                        }
                                                    }}
                                                    title={t('cfg.spaces.changeIconTitle', null, 'Change workspace icon')}
                                                    className={`w-9 h-9 rounded-xl flex items-center justify-center transition-all duration-200 cursor-pointer group active:scale-90 ${isBright
                                                            ? 'bg-black/[0.04] hover:bg-black/[0.08] text-zinc-800 border border-black/[0.06]'
                                                            : 'bg-white/[0.04] hover:bg-white/[0.08] text-white/80 hover:text-white border border-white/[0.06]'
                                                        }`}
                                                >
                                                    <IconComponent size={16} className="transition-transform duration-200 group-hover:scale-110" />
                                                </button>

                                                {/* Anchored Flagship Liquid Glass Icon Picker Popover (Portaled to body for true backdrop blur) */}
                                                {isIconPickerOpen && iconPickerCoords && typeof document !== 'undefined' && createPortal(
                                                    <>
                                                        <div
                                                            className="fixed inset-0 z-[99990] bg-transparent cursor-default"
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                setActiveIconPickerSpaceId(null);
                                                                setIconPickerCoords(null);
                                                            }}
                                                            onContextMenu={(e) => {
                                                                e.preventDefault();
                                                                e.stopPropagation();
                                                                setActiveIconPickerSpaceId(null);
                                                                setIconPickerCoords(null);
                                                            }}
                                                        />
                                                        <div
                                                            onClick={(e) => e.stopPropagation()}
                                                            onMouseDown={(e) => e.stopPropagation()}
                                                            onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); }}
                                                            className={`fixed z-[99995] !p-2.5 grid grid-cols-7 gap-1.5 w-64 animate-pop-in ${getLiquidGlassMenuClasses(isBright)}`}
                                                            style={{
                                                                ...(iconPickerCoords.openAbove
                                                                    ? { bottom: `${iconPickerCoords.bottom}px` }
                                                                    : { top: `${iconPickerCoords.top}px` }),
                                                                left: `${iconPickerCoords.left}px`,
                                                                ...getLiquidGlassInlineStyle(isBright)
                                                            }}
                                                        >
                                                            {SPACE_ICONS.map((ic) => {
                                                                const Ic = ic.icon;
                                                                const isCur = (sp.icon || 'Layers') === ic.id;
                                                                return (
                                                                    <button
                                                                        key={ic.id}
                                                                        type="button"
                                                                        onClick={(e) => {
                                                                            e.stopPropagation();
                                                                            updateSpace(sp.id, { icon: ic.id });
                                                                            setActiveIconPickerSpaceId(null);
                                                                            setIconPickerCoords(null);
                                                                            showToast(t('cfg.spaces.toastIconUpdated', null, 'Workspace icon updated'));
                                                                        }}
                                                                        title={t(`cfg.spaceIcons.${ic.id}`, null, ic.label)}
                                                                        className={`w-8 h-8 rounded-lg flex items-center justify-center transition-all duration-150 cursor-pointer hover:scale-115 active:scale-90 ${isCur
                                                                                ? 'bg-accent text-zinc-950 font-bold shadow-sm'
                                                                                : (isBright
                                                                                    ? 'hover:bg-black/[0.06] text-zinc-700 hover:text-zinc-950'
                                                                                    : 'hover:bg-white/10 text-white/75 hover:text-white')
                                                                            }`}
                                                                    >
                                                                        <Ic size={15} />
                                                                    </button>
                                                                );
                                                            })}
                                                        </div>
                                                    </>,
                                                    document.body
                                                )}
                                            </div>

                                            {/* Name & Subtitle Info */}
                                            <div className="min-w-0">
                                                {isEditingThis ? (
                                                    <div className="flex items-center gap-1.5">
                                                        <input
                                                            type="text"
                                                            value={editingSpaceName}
                                                            onChange={(e) => setEditingSpaceName(e.target.value)}
                                                            onKeyDown={(e) => {
                                                                if (e.key === 'Enter') handleSaveSpaceName(sp.id);
                                                                if (e.key === 'Escape') setEditingSpaceId(null);
                                                            }}
                                                            maxLength={30}
                                                            className={`px-2.5 py-1 text-xs rounded-lg outline-none border focus:border-accent ${isBright ? 'bg-white border-black/[0.12] text-zinc-900' : 'bg-black/40 border-white/[0.10] text-white'
                                                                }`}
                                                            autoFocus
                                                        />
                                                        <button
                                                            type="button"
                                                            onClick={() => handleSaveSpaceName(sp.id)}
                                                            className="p-1 rounded-md text-emerald-400 hover:bg-emerald-500/10 cursor-pointer"
                                                            title={t('cfg.common.save', null, 'Save')}
                                                        >
                                                            <Check size={14} />
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() => setEditingSpaceId(null)}
                                                            className="p-1 rounded-md text-zinc-400 hover:bg-white/5 cursor-pointer"
                                                            title={t('cfg.common.cancel', null, 'Cancel')}
                                                        >
                                                            <X size={14} />
                                                        </button>
                                                    </div>
                                                ) : (
                                                    <div className="flex items-center gap-2 group/name">
                                                        <span className={`text-sm font-medium truncate ${isBright ? 'text-zinc-900' : 'text-zinc-100'}`}>
                                                            {displaySpaceName}
                                                        </span>
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                setEditingSpaceId(sp.id);
                                                                setEditingSpaceName(sp.name);
                                                            }}
                                                            title={t('cfg.common.rename', null, 'Rename')}
                                                            className={`opacity-0 group-hover/name:opacity-100 p-1 rounded-md transition cursor-pointer ${isBright ? 'hover:bg-black/5 text-zinc-500' : 'hover:bg-white/5 text-zinc-400'
                                                                }`}
                                                        >
                                                            <Edit2 size={12} />
                                                        </button>
                                                    </div>
                                                )}

                                                {/* Clean Subtitle Info */}
                                                <div className="text-[11px] text-zinc-400 flex items-center gap-1.5 mt-0.5">
                                                    {isPersonal ? (
                                                        <>
                                                            <span className={isBright ? 'text-zinc-500' : 'text-zinc-400'}>{t('cfg.common.default', null, 'Default')}</span>
                                                            <span>•</span>
                                                            <span>{formatOpenTabs(tabCount)}</span>
                                                        </>
                                                    ) : (
                                                        <>
                                                            <span>{formatOpenTabs(tabCount)}</span>
                                                        </>
                                                    )}
                                                    {sp.showGitHub && (
                                                        <>
                                                            <span>•</span>
                                                            <span className="flex items-center gap-1 text-emerald-400">
                                                                <GitPullRequest size={10} /> {t('cfg.spaces.githubLiveLabel', null, 'GitHub Live')}
                                                            </span>
                                                        </>
                                                    )}
                                                </div>
                                            </div>
                                        </div>

                                        {/* Right: Controls (GitHub Live toggle, Reorder, Delete) */}
                                        <div className="flex items-center gap-2 sm:gap-3">
                                            {/* GitHub Live Toggle */}
                                            <div className={`flex items-center gap-2 pr-2.5 border-r ${isBright ? 'border-black/[0.07]' : 'border-white/[0.06]'}`}>
                                                <span className={`text-xs hidden sm:inline ${isBright ? 'text-zinc-600' : 'text-zinc-400'
                                                    }`}>
                                                    {t('cfg.spaces.githubLiveLabel', null, 'GitHub Live')}
                                                </span>
                                                <SettingToggle
                                                    isChecked={!!sp.showGitHub}
                                                    onToggle={() => {
                                                        updateSpace(sp.id, { showGitHub: !sp.showGitHub });
                                                        setTimeout(() => {
                                                            useGitHubStore.getState().syncWithConfig?.();
                                                        }, 50);
                                                    }}
                                                />
                                            </div>

                                            {/* Reorder Buttons */}
                                            <div className="flex items-center">
                                                <button
                                                    type="button"
                                                    disabled={idx === 0}
                                                    onClick={() => handleMoveSpaceUp(idx)}
                                                    title={t('cfg.common.moveUp', null, 'Move Up')}
                                                    className={`p-1.5 rounded-lg transition-all duration-150 cursor-pointer active:scale-75 hover:scale-110 ${idx === 0
                                                            ? 'opacity-20 cursor-not-allowed hover:scale-100 active:scale-100'
                                                            : (isBright ? 'hover:bg-black/5 text-zinc-600 hover:text-zinc-950' : 'hover:bg-white/10 text-zinc-300 hover:text-white')
                                                        }`}
                                                >
                                                    <ChevronUp size={15} />
                                                </button>
                                                <button
                                                    type="button"
                                                    disabled={idx === spacesList.length - 1}
                                                    onClick={() => handleMoveSpaceDown(idx)}
                                                    title={t('cfg.common.moveDown', null, 'Move Down')}
                                                    className={`p-1.5 rounded-lg transition-all duration-150 cursor-pointer active:scale-75 hover:scale-110 ${idx === spacesList.length - 1
                                                            ? 'opacity-20 cursor-not-allowed hover:scale-100 active:scale-100'
                                                            : (isBright ? 'hover:bg-black/5 text-zinc-600 hover:text-zinc-950' : 'hover:bg-white/10 text-zinc-300 hover:text-white')
                                                        }`}
                                                >
                                                    <ChevronDown size={15} />
                                                </button>
                                            </div>

                                            {/* Delete Button (non-personal only) */}
                                            {!isPersonal && (
                                                <button
                                                    type="button"
                                                    onClick={() => setDeletingSpace(sp)}
                                                    title={t('cfg.spaces.deleteWorkspaceTitle', null, 'Delete Workspace')}
                                                    className={`p-1.5 rounded-lg transition-all duration-150 cursor-pointer active:scale-75 hover:scale-110 ${isBright
                                                            ? 'hover:bg-rose-50 text-zinc-400 hover:text-rose-600'
                                                            : 'hover:bg-rose-500/10 text-zinc-400 hover:text-rose-400'
                                                        }`}
                                                >
                                                    <Trash2 size={15} />
                                                </button>
                                            )}
                                        </div>
                                    </div>

                                    {/* Delete Confirmation Bar (Smooth accordion + rounded corners clipped to card) */}
                                    <div className={`grid transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${isDeletingThis ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0 pointer-events-none'
                                        }`}>
                                        <div className="overflow-hidden min-h-0">
                                            <div className={`p-3 px-4 border-t rounded-b-[15px] flex items-center justify-between gap-3 flex-wrap ${isBright ? 'bg-rose-50/60 border-rose-100 text-rose-950' : 'bg-rose-500/10 border-rose-500/20 text-rose-200'
                                                }`}>
                                                <span className={`text-xs ${isBright ? 'text-rose-900' : 'text-rose-200'}`}>
                                                    {renderTemplateParts(
                                                        t('cfg.spaces.deleteConfirm', null, 'Delete {name}? Open tabs will move to {personal}.'),
                                                        {
                                                            name: <strong>{displaySpaceName}</strong>,
                                                            personal: <strong>{personalSpaceLabel}</strong>
                                                        }
                                                    )}
                                                </span>
                                                <div className="flex items-center gap-2">
                                                    <button
                                                        type="button"
                                                        onClick={() => setDeletingSpace(null)}
                                                        className={`px-3 py-1 rounded-lg text-xs font-medium transition cursor-pointer active:scale-95 ${isBright ? 'bg-black/5 hover:bg-black/10 text-zinc-700' : 'bg-white/5 hover:bg-white/10 text-white/70'
                                                            }`}
                                                    >
                                                        {t('cfg.common.cancel', null, 'Cancel')}
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => handleDeleteSpace(sp.id)}
                                                        className="px-3 py-1 rounded-lg bg-rose-500 hover:bg-rose-600 text-white font-bold text-xs transition active:scale-95 shadow-sm cursor-pointer"
                                                    >
                                                        {t('cfg.common.delete', null, 'Delete')}
                                                    </button>
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </div>

                {/* Private Modes Note */}
                <div className={`p-3.5 rounded-xl border flex items-center gap-3 ${isBright ? 'bg-black/[0.02] border-black/[0.07] text-zinc-600' : 'bg-white/[0.02] border-white/[0.06] text-zinc-400'
                    }`}>
                    <Ghost size={16} className="text-accent shrink-0" />
                    <p className="text-xs">
                        <strong className={isBright ? 'text-zinc-800' : 'text-zinc-200'}>{t('cfg.spaces.privateNoteTitle', null, 'Private Browsing:')}</strong> {t('cfg.spaces.privateNoteDesc', null, 'Ghost and Tor modes run in RAM with zero disk persistence and can be launched directly from the sidebar.')}
                    </p>
                </div>
            </div>
        );
}
