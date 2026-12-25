import React from 'react';

const PASSWORD_FONT_FAMILY = `'JetBrains Mono', 'Cascadia Mono', 'Fira Code', 'Consolas', ui-monospace, SFMono-Regular, Menlo, monospace`;

/**
 * Renders a password with distinct monospace typography (slashed zeros)
 * and Proton Pass / Bitwarden-style character color coding:
 *  - letters: neutral high-contrast ink
 *  - digits: blue / sky
 *  - symbols & other: rose / red
 */
export default function ColorCodedPassword({
    value = '',
    isBright = false,
    className = '',
    breakAll = false,
    as = 'span',
}) {
    const str = String(value || '');
    const Tag = as;

    return (
        <Tag
            className={`${breakAll ? 'break-all' : ''} select-all ${className}`}
            style={{
                fontFamily: PASSWORD_FONT_FAMILY,
                fontVariantNumeric: 'slashed-zero tabular-nums',
                fontFeatureSettings: '"zero" 1',
                letterSpacing: '0.04em',
            }}
        >
            {Array.from(str).map((ch, idx) => {
                let colorClass;
                if (/[0-9]/.test(ch)) {
                    colorClass = isBright
                        ? 'text-blue-600 font-semibold'
                        : 'text-sky-400 font-semibold';
                } else if (/[a-zA-Z]/.test(ch)) {
                    colorClass = isBright ? 'text-zinc-900' : 'text-white';
                } else {
                    colorClass = isBright
                        ? 'text-rose-600 font-semibold'
                        : 'text-rose-400 font-semibold';
                }
                return (
                    <span key={idx} className={colorClass}>
                        {ch}
                    </span>
                );
            })}
        </Tag>
    );
}
