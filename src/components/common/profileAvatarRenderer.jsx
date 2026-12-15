import React from 'react';
import {
    Rocket, Zap, Sparkles, Terminal, Compass, Gem, Flame, Crown, Shield, Activity
} from 'lucide-react';

export const AVATAR_PRESETS = [
    { id: 'rocket', icon: Rocket, name: 'Rocket', nameKey: 'pop.profile.avatarRocket' },
    { id: 'zap', icon: Zap, name: 'Energy', nameKey: 'pop.profile.avatarEnergy' },
    { id: 'fox', icon: Sparkles, name: 'Cyber Fox', nameKey: 'pop.profile.avatarCyberFox' },
    { id: 'alien', icon: Terminal, name: 'Pixel', nameKey: 'pop.profile.avatarPixel' },
    { id: 'galaxy', icon: Compass, name: 'Cosmos', nameKey: 'pop.profile.avatarCosmos' },
    { id: 'gem', icon: Gem, name: 'Diamond', nameKey: 'pop.profile.avatarDiamond' },
    { id: 'dragon', icon: Flame, name: 'Dragon', nameKey: 'pop.profile.avatarDragon' },
    { id: 'crown', icon: Crown, name: 'Royal', nameKey: 'pop.profile.avatarRoyal' },
    { id: 'shield', icon: Shield, name: 'Guardian', nameKey: 'pop.profile.avatarGuardian' },
    { id: 'dna', icon: Activity, name: 'Genesis', nameKey: 'pop.profile.avatarGenesis' }
];

export const AVATAR_ICON_MAP = {
    rocket: Rocket,
    zap: Zap,
    fox: Sparkles,
    alien: Terminal,
    galaxy: Compass,
    gem: Gem,
    dragon: Flame,
    crown: Crown,
    shield: Shield,
    dna: Activity
};

export function renderProfileAvatar(avatar, size = 13, className = '', fallbackName = '') {
    const key = (avatar || 'rocket').toLowerCase();
    if (key === 'initials') {
        const parts = String(fallbackName || 'Q').trim().split(/\s+/).filter(Boolean);
        const initials = parts.length >= 2
            ? `${parts[0][0]}${parts[1][0]}`.toUpperCase()
            : (parts[0]?.slice(0, 2) || 'Q').toUpperCase();
        return (
            <span
                style={{ fontSize: `${Math.max(9, Math.round(size * 0.72))}px`, lineHeight: 1 }}
                className={`font-bold tracking-tight select-none ${className}`}
            >
                {initials}
            </span>
        );
    }
    const Icon = AVATAR_ICON_MAP[key] || Rocket;
    return <Icon size={size} className={className} />;
}
