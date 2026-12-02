import React from 'react';
import GhostHopGame from '../common/GhostHopGame';

export default function GhostGamePage({ isBright = false, onNavigateHome }) {
    return (
        <div className="relative w-full h-full overflow-hidden">
            <GhostHopGame isBright={isBright} arcadeMode={true} onNavigateHome={onNavigateHome} />
        </div>
    );
}
