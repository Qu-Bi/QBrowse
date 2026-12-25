import { create } from 'zustand';
import useUIStore from './useUIStore';
import { t } from '../i18n/index';

const DEFAULT_PROFILE_ID = 'default';

export const AVATAR_MAP = {
    rocket: 'rocket',
    zap: 'zap',
    fox: 'fox',
    alien: 'alien',
    galaxy: 'galaxy',
    gem: 'gem',
    dragon: 'dragon',
    crown: 'crown',
    shield: 'shield',
    dna: 'dna',
    coffee: 'coffee',
    target: 'target'
};

const LEGACY_EMOJI_MAP = {
    '\u{1F680}': 'rocket', '\u{26A1}': 'zap', '\u{1F98A}': 'fox', '\u{1F47E}': 'alien',
    '\u{1F30C}': 'galaxy', '\u{1F48E}': 'gem', '\u{1F409}': 'dragon', '\u{1F451}': 'crown',
    '\u{1F6E1}\u{FE0F}': 'shield', '\u{1F6E1}': 'shield', '\u{1F9EC}': 'dna', '\u{2615}': 'coffee', '\u{1F3AF}': 'target'
};

export const getAvatarEmoji = (avatarOrPreset) => {
    if (!avatarOrPreset) return 'rocket';
    return LEGACY_EMOJI_MAP[avatarOrPreset] || AVATAR_MAP[avatarOrPreset] || avatarOrPreset;
};

const loadInitialProfiles = () => {
    try {
        const stored = localStorage.getItem('qbrowse_profiles');
        if (stored) {
            let parsed = JSON.parse(stored);
            if (Array.isArray(parsed) && parsed.length > 0) {
                let modified = false;
                parsed = parsed.map(p => {
                    const newAvatar = getAvatarEmoji(p.avatar);
                    let newColor = p.color;
                    if (!newColor) {
                        newColor = '#d4bc94';
                    }
                    if (newAvatar !== p.avatar || newColor !== p.color) {
                        modified = true;
                        return { ...p, avatar: newAvatar, color: newColor };
                    }
                    return p;
                });
                if (modified) {
                    localStorage.setItem('qbrowse_profiles', JSON.stringify(parsed));
                }
                return parsed;
            }
        }
    } catch (e) {}

    // Initial Migration: Preserve existing user data as the default profile
    const existingName = localStorage.getItem('qbrowse_profile_username') || 'Personal';
    let existingAvatar = localStorage.getItem('qbrowse_profile_avatar_preset') || 'rocket';
    existingAvatar = getAvatarEmoji(existingAvatar);
    const existingAvatarUrl = localStorage.getItem('qbrowse_profile_avatar_url') || '';
    const existingColor = '#d4bc94'; // Nice sandy yellow signature color

    const defaultProfile = {
        id: DEFAULT_PROFILE_ID,
        name: existingName,
        avatar: existingAvatar,
        avatarUrl: existingAvatarUrl,
        color: existingColor,
        isDefault: true,
        createdAt: Date.now()
    };

    localStorage.setItem('qbrowse_profiles', JSON.stringify([defaultProfile]));
    return [defaultProfile];
};

const useProfileStore = create((set, get) => ({
    profiles: loadInitialProfiles(),
    activeProfileId: localStorage.getItem('qbrowse_active_profile_id') || DEFAULT_PROFILE_ID,

    getActiveProfile: () => {
        const { profiles, activeProfileId } = get();
        return profiles.find(p => p.id === activeProfileId) || profiles[0] || null;
    },

    createProfile: ({ name, avatar = 'rocket', color = '#d4bc94', avatarUrl = '' }) => {
        const id = `p_${Date.now()}`;
        const newProfile = {
            id,
            name: (name || 'New Profile').trim(),
            avatar: getAvatarEmoji(avatar),
            avatarUrl,
            color,
            isDefault: false,
            createdAt: Date.now()
        };

        set(state => {
            const next = [...state.profiles, newProfile];
            localStorage.setItem('qbrowse_profiles', JSON.stringify(next));
            return { profiles: next };
        });

        useUIStore.getState().showToast(t('stores.profile.created', { name: newProfile.name }, `Profile "${newProfile.name}" created!`));
        return newProfile;
    },

    updateProfile: (id, updates) => {
        set(state => {
            const next = state.profiles.map(p => {
                if (p.id === id) {
                    const updated = { ...p, ...updates };
                    delete updated.silent;
                    // If updating active profile, sync accent color
                    if (id === state.activeProfileId && updates.color) {
                        if (useUIStore.getState().accentColor !== updates.color) {
                            useUIStore.getState().setAccentColor(updates.color);
                        }
                    }
                    return updated;
                }
                return p;
            });
            localStorage.setItem('qbrowse_profiles', JSON.stringify(next));
            return { profiles: next };
        });
        if (!updates?.silent) {
            useUIStore.getState().showToast(t('stores.profile.updated', 'Profile updated'));
        }
    },

    deleteProfile: async (id) => {
        const { profiles, activeProfileId, switchProfile } = get();
        if (profiles.length <= 1) {
            useUIStore.getState().showToast(t('stores.profile.cannotDeleteLast', 'Cannot delete the only remaining profile'));
            return false;
        }

        const target = profiles.find(p => p.id === id);
        if (!target) return false;

        // If deleting active profile, switch to first remaining profile first
        if (id === activeProfileId) {
            const fallback = profiles.find(p => p.id !== id);
            if (fallback) {
                await switchProfile(fallback.id);
            }
        }

        set(state => {
            const next = state.profiles.filter(p => p.id !== id);
            localStorage.setItem('qbrowse_profiles', JSON.stringify(next));
            return { profiles: next };
        });

        // Clean up storage keys for this profile
        try {
            localStorage.removeItem(`qbrowse_tabs_${id}_personal`);
            localStorage.removeItem(`qbrowse_tabs_${id}_work`);
            localStorage.removeItem(`qbrowse_tabs_${id}_ghost`);
            localStorage.removeItem(`qbrowse_history_${id}`);
            localStorage.removeItem(`qbrowse_vault_${id}`);
            localStorage.removeItem(`qbrowse_auth_${id}`);
            localStorage.removeItem(`qbrowse_master_passphrase_${id}`);
            localStorage.removeItem(`qbrowse_sync_categories_${id}`);
        } catch (e) {}

        useUIStore.getState().showToast(t('stores.profile.deleted', { name: target.name }, `Deleted profile "${target.name}"`));
        return true;
    },

    switchProfile: async (targetId) => {
        const { activeProfileId, profiles } = get();
        if (targetId === activeProfileId) return;

        const target = profiles.find(p => p.id === targetId);
        if (!target) return;

        const uiStore = useUIStore.getState();

        // 1. Serialize and save current profile state
        try {
            const tabStore = window.__tabStore?.getState();
            if (tabStore?.serializeCurrentProfileTabs) {
                tabStore.serializeCurrentProfileTabs(activeProfileId);
            }
            const historyStore = window.__historyStore?.getState();
            if (historyStore?.serializeCurrentProfileHistory) {
                historyStore.serializeCurrentProfileHistory(activeProfileId);
            }
            const vaultStore = window.__vaultStore?.getState();
            if (vaultStore?.serializeCurrentProfileVault) {
                vaultStore.serializeCurrentProfileVault(activeProfileId);
            }
            const syncStore = window.__syncStore?.getState();
            if (syncStore?.serializeCurrentProfileSync) {
                syncStore.serializeCurrentProfileSync(activeProfileId);
            }
        } catch (e) {
            console.warn('[ProfileStore] Error saving current profile state:', e);
        }

        // 2. Set new active profile ID
        set({ activeProfileId: targetId });
        localStorage.setItem('qbrowse_active_profile_id', targetId);

        // 3. Apply profile theme color
        if (target.color) {
            uiStore.setAccentColor(target.color);
        }

        // 4. Hydrate target profile data across stores
        try {
            const tabStore = window.__tabStore?.getState();
            if (tabStore?.loadProfileTabs) {
                tabStore.loadProfileTabs(targetId);
            }
            const historyStore = window.__historyStore?.getState();
            if (historyStore?.loadProfileHistory) {
                historyStore.loadProfileHistory(targetId);
            }
            const vaultStore = window.__vaultStore?.getState();
            if (vaultStore?.loadProfileVault) {
                vaultStore.loadProfileVault(targetId);
            }
            const syncStore = window.__syncStore?.getState();
            if (syncStore?.loadProfileSync) {
                syncStore.loadProfileSync(targetId);
            }
        } catch (e) {
            console.warn('[ProfileStore] Error loading new profile state:', e);
        }

        uiStore.showToast(t('stores.profile.switched', { name: target.name }, `Switched to profile: ${target.name}`));
    }
}));

// Expose globally for cross-store references
if (typeof window !== 'undefined') {
    window.__profileStore = useProfileStore;
    try {
        const storedAccent = localStorage.getItem('qbrowse_accent_color');
        const initialActive = useProfileStore.getState().getActiveProfile();
        if (storedAccent && storedAccent.startsWith('#')) {
            useUIStore.getState().setAccentColor(storedAccent, { skipTimestamp: true });
        } else if (initialActive && initialActive.color) {
            useUIStore.getState().setAccentColor(initialActive.color, { skipTimestamp: true });
        }
    } catch (e) {}
}

export default useProfileStore;
