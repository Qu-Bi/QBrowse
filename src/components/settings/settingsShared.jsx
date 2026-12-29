import React, { createContext, useContext } from 'react';
import {
    Layers, Sparkles, Globe, Compass, User, Briefcase, Code, Bookmark,
    Coffee, Folder, Terminal, Shield, Heart, Rocket
} from 'lucide-react';
import useUIStore from '../../store/useUIStore';
import useTabStore from '../../store/useTabStore';
import { matchesSettingQuery, normalizeSearchText } from './settingsSearchIndex';

export const SettingsSearchContext = createContext({
    query: '',
    focusedTitle: '',
    highlightNonce: 0
});

export const SPACE_ICONS = [
    { id: 'User', label: 'User', icon: User },
    { id: 'Layers', label: 'Layers', icon: Layers },
    { id: 'Briefcase', label: 'Briefcase', icon: Briefcase },
    { id: 'Code', label: 'Code', icon: Code },
    { id: 'Rocket', label: 'Rocket', icon: Rocket },
    { id: 'Compass', label: 'Compass', icon: Compass },
    { id: 'Bookmark', label: 'Bookmark', icon: Bookmark },
    { id: 'Sparkles', label: 'Sparkles', icon: Sparkles },
    { id: 'Globe', label: 'Globe', icon: Globe },
    { id: 'Coffee', label: 'Coffee', icon: Coffee },
    { id: 'Folder', label: 'Folder', icon: Folder },
    { id: 'Terminal', label: 'Terminal', icon: Terminal },
    { id: 'Shield', label: 'Shield', icon: Shield },
    { id: 'Heart', label: 'Heart', icon: Heart }
];

export const getSpaceIconComponent = (iconName) => {
    const found = SPACE_ICONS.find(i => i.id === iconName);
    return found ? found.icon : Layers;
};

export const DEFAULT_STOCK_WALLPAPER = 'https://images.unsplash.com/photo-1604871000636-074fa5117945?q=80&w=2564&auto=format&fit=crop';
export const DEFAULT_STOCK_THUMBNAIL = 'https://images.unsplash.com/photo-1604871000636-074fa5117945?q=70&w=640&auto=format&fit=crop';

export const PERM_FALLBACK_LABELS = {
    camera: 'Camera',
    microphone: 'Microphone',
    media: 'Camera & Mic',
    geolocation: 'Location',
    notifications: 'Notifications',
    'clipboard-read': 'Clipboard',
    clipboard: 'Clipboard',
    midi: 'MIDI Devices',
    sensors: 'Motion & Sensors',
    'idle-detection': 'Idle Detection',
    'display-capture': 'Screen Share',
    'window-management': 'Window Management',
    'speaker-selection': 'Audio Output',
    openExternal: 'External Apps',
    sound: 'Sound',
    javascript: 'JavaScript'
};

export const renderTemplateParts = (template, replacements) => {
    if (typeof template !== 'string') return template;
    const regex = /(\{[a-zA-Z0-9_]+\})/g;
    return template.split(regex).map((part, idx) => {
        if (part.startsWith('{') && part.endsWith('}')) {
            const key = part.slice(1, -1);
            if (Object.prototype.hasOwnProperty.call(replacements, key)) {
                return <React.Fragment key={idx}>{replacements[key]}</React.Fragment>;
            }
        }
        return part;
    });
};

// Helper Card Component for Unified Styling (Top-level to preserve DOM instances and CSS transitions)
export const SettingCard = ({ icon: Icon, title, description, badge, children }) => {
    const theme = useUIStore(state => state.theme);
    const activeSpace = useTabStore(state => state.activeSpace);
    const isBright = theme === 'light' && activeSpace !== 'ghost' && activeSpace !== 'tor';
    const { query, focusedTitle } = useContext(SettingsSearchContext);

    const titleText = typeof title === 'string' ? title : '';
    const descText = typeof description === 'string' ? description : '';
    const badgeText = typeof badge === 'string' ? badge : '';
    const isSearchMatch = Boolean(query && matchesSettingQuery(query, titleText, descText, badgeText));
    const isFocusedMatch = Boolean(
        focusedTitle &&
        titleText &&
        normalizeSearchText(focusedTitle) === normalizeSearchText(titleText)
    );

    const cardHighlightClasses = isFocusedMatch
        ? (isBright
            ? 'ring-2 ring-accent border-accent/70 bg-accent/15 shadow-[0_0_24px_var(--accent-30)]'
            : 'ring-2 ring-accent border-accent/70 bg-accent/15 shadow-[0_0_28px_var(--accent-40)]')
        : isSearchMatch
            ? (isBright
                ? 'ring-2 ring-accent/70 border-accent/60 bg-accent/10 shadow-[0_0_18px_var(--accent-25)]'
                : 'ring-2 ring-accent/65 border-accent/55 bg-accent/10 shadow-[0_0_20px_var(--accent-30)]')
            : (isBright
                ? 'bg-black/[0.02] hover:bg-black/[0.035] border border-black/[0.07] hover:border-black/[0.14] shadow-[0_2px_12px_rgba(0,0,0,0.03),0_1px_2px_rgba(0,0,0,0.02)]'
                : 'bg-white/[0.02] hover:bg-white/[0.045] border border-white/[0.06] hover:border-white/[0.10]');

    return (
        <div
            data-settings-search-match={isSearchMatch ? 'true' : undefined}
            data-settings-search-focused={isFocusedMatch ? 'true' : undefined}
            className={`flex items-center justify-between p-3 px-3.5 rounded-xl border transition-all duration-200 group hover:-translate-y-0.5 hover:shadow-md ${cardHighlightClasses}`}
        >
            <div className="flex items-center gap-3 min-w-0 pr-4">
                {Icon && (
                    <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-all duration-200 group-hover:scale-110 ${isBright
                            ? 'bg-black/[0.04] text-accent border border-black/[0.07] group-hover:border-accent/40'
                            : 'bg-white/[0.03] text-accent/80 border border-white/[0.06] group-hover:border-accent/25 group-hover:text-accent'
                        }`}>
                        <Icon size={15} />
                    </div>
                )}
                <div className="min-w-0">
                    <div className="flex items-center gap-2">
                        <p className={`font-medium text-xs truncate transition-colors ${isBright
                                ? 'text-zinc-800 group-hover:text-zinc-950 font-semibold'
                                : 'text-zinc-200 group-hover:text-white'
                            }`}>{title}</p>
                        {badge && (
                            React.isValidElement(badge) ? (
                                badge
                            ) : (
                                <span className={`inline-flex items-center gap-1.5 text-[10.5px] font-semibold px-2.5 py-0.5 rounded-full border tracking-normal select-none ${isBright
                                        ? 'bg-amber-500/10 text-amber-700 border-black/[0.07]'
                                        : 'bg-amber-500/15 text-amber-300 border-white/[0.06]'
                                    }`}>
                                    {badge}
                                </span>
                            )
                        )}
                    </div>
                    {description && <div className={`text-[11px] mt-0.5 leading-snug ${isBright ? 'text-zinc-500' : 'text-zinc-400'
                        }`}>{description}</div>}
                </div>
            </div>
            <div className="shrink-0">
                {children}
            </div>
        </div>
    );
};

// Helper Toggle Switch Component (Top-level to preserve DOM instances and CSS transitions)
export const SettingToggle = ({ isChecked, onToggle, disabled = false }) => {
    const theme = useUIStore(state => state.theme);
    const activeSpace = useTabStore(state => state.activeSpace);
    const isBright = theme === 'light' && activeSpace !== 'ghost' && activeSpace !== 'tor';

    return (
        <button
            type="button"
            disabled={disabled}
            onClick={(e) => {
                e.stopPropagation();
                if (!disabled && onToggle) onToggle();
            }}
            className={`w-9 h-5 rounded-full border flex items-center p-0.5 transition-all duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] ${disabled ? 'opacity-40 cursor-not-allowed' : 'active:scale-90 cursor-pointer'} ${isChecked
                    ? (isBright ? 'shadow-[0_2px_8px_var(--accent-40)]' : 'shadow-[0_0_12px_var(--accent-40)]')
                    : (isBright ? 'bg-zinc-200/90 hover:bg-zinc-300 border-black/10' : 'bg-white/15 hover:bg-white/25 border-transparent')
                }`}
            style={isChecked ? { backgroundColor: 'var(--accent-switch-track, var(--accent))', borderColor: 'var(--accent-switch-border, transparent)' } : undefined}
        >
            <div
                className={`w-4 h-4 rounded-full shadow-md ring-1 ring-black/10 transition-all duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] ${isChecked ? 'translate-x-4 scale-100' : 'translate-x-0 scale-90 opacity-90'
                    }`}
                style={{ backgroundColor: isChecked ? 'var(--accent-thumb, #ffffff)' : (isBright ? '#ffffff' : 'rgba(255, 255, 255, 0.92)') }}
            />
        </button>
    );
};

// Helper Section Header Component for Unified Settings
export const SectionHeader = ({ icon: Icon, title, description, subtitle, badge, action }) => {
    const theme = useUIStore(state => state.theme);
    const activeSpace = useTabStore(state => state.activeSpace);
    const isBright = theme === 'light' && activeSpace !== 'ghost' && activeSpace !== 'tor';
    const descText = description || subtitle;
    const { query } = useContext(SettingsSearchContext);
    const isSearchMatch = Boolean(
        query &&
        matchesSettingQuery(
            query,
            typeof title === 'string' ? title : '',
            typeof descText === 'string' ? descText : ''
        )
    );

    return (
        <div
            data-settings-search-section-match={isSearchMatch ? 'true' : undefined}
            className={`flex items-center justify-between gap-3 pt-2 pb-1 rounded-lg transition-all duration-200 ${isSearchMatch ? 'px-2 -mx-2 bg-accent/[0.06] border border-accent/25' : ''}`}
        >
            <div className="flex items-center gap-2.5 min-w-0">
                {Icon && (
                    <div className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 ${isBright ? 'bg-black/[0.04] text-accent border border-black/[0.07]' : 'bg-white/[0.03] text-accent/80 border border-white/[0.06]'
                        }`}>
                        <Icon size={13} />
                    </div>
                )}
                <div className="min-w-0">
                    <div className="flex items-center gap-2">
                        <h4 className={`text-xs font-bold tracking-tight uppercase font-mono ${isBright ? 'text-zinc-700' : 'text-zinc-300'
                            }`}>
                            {title}
                        </h4>
                        {badge && (
                            <span className={`text-[10px] font-mono px-2 py-0.5 rounded-full border ${isBright
                                    ? 'bg-black/5 text-zinc-600 border-black/[0.07]'
                                    : 'bg-accent/10 text-accent border-accent/25'
                                }`}>
                                {badge}
                            </span>
                        )}
                    </div>
                    {descText && (
                        <p className={`text-[11px] mt-0.5 leading-snug ${isBright ? 'text-zinc-500' : 'text-zinc-400'}`}>
                            {descText}
                        </p>
                    )}
                </div>
            </div>
            {action && <div className="shrink-0">{action}</div>}
        </div>
    );
};
