import React, { useId, useState } from 'react';
import { motion } from 'framer-motion';

/**
 * QBrowse Flagship Liquid Glass Sliding Pill Switcher.
 * Replicates QBrowse Desktop's Signature SlidingPillSwitcher & Space Switcher:
 * - Subtle hover preview pill
 * - Spring-animated Liquid Glass active sliding pill with top specular highlight
 * - Per-option optional accent color (ideal for Personal / Work / Ghost / Tor)
 * - Optional shortLabel for crisp mobile fit without horizontal overflow
 */
export default function SpacePillSwitcher({
  options = [],
  value,
  onChange,
  size = 'md',
  className = '',
  fullWidth = false,
  idPrefix = ''
}) {
  const reactId = useId();
  const groupName = idPrefix || `qb-pill-${reactId}`;
  const [hoveredId, setHoveredId] = useState(null);

  const isXs = size === 'xs';
  const isSm = size === 'sm';
  const paddingClass = isXs ? 'p-0.5' : isSm ? 'p-0.5 sm:p-1' : 'p-1';
  const btnClass = isXs
    ? 'px-2 py-1 text-[10px] gap-1'
    : isSm
      ? 'px-2 sm:px-3 py-1.5 text-[10.5px] sm:text-[11px] gap-1 sm:gap-1.5'
      : 'px-2.5 sm:px-3.5 py-2 text-[11px] sm:text-xs gap-1 sm:gap-1.5';
  const iconSize = isXs ? 11 : isSm ? 12 : 13;

  return (
    <div
      role="tablist"
      onMouseLeave={() => setHoveredId(null)}
      className={`relative max-w-full ${
        fullWidth ? 'flex w-full' : 'inline-flex'
      } items-center rounded-full border border-[var(--border)] ${paddingClass} backdrop-blur-2xl ${className}`}
      style={{
        backgroundColor: 'var(--switcher-track)',
        boxShadow: 'inset 0 1px 2px rgba(0, 0, 0, 0.18), 0 4px 20px -8px rgba(0, 0, 0, 0.35)'
      }}
    >
      {options.map((opt) => {
        const isActive = opt.id === value;
        const isHovered = hoveredId === opt.id && !isActive;
        const Icon = opt.icon;
        const accentHex = opt.color || null;

        return (
          <button
            key={opt.id}
            role="tab"
            type="button"
            aria-selected={isActive}
            aria-label={opt.ariaLabel || opt.label}
            onMouseEnter={() => setHoveredId(opt.id)}
            onClick={(e) => {
              e.stopPropagation();
              onChange?.(opt.id);
            }}
            className={`relative min-w-0 ${fullWidth ? 'flex-1' : ''} inline-flex items-center justify-center rounded-full font-semibold transition-colors duration-200 cursor-pointer select-none whitespace-nowrap active:scale-95 ${btnClass}`}
            style={{
              color: isActive
                ? accentHex || 'var(--accent-ink)'
                : isHovered
                  ? 'var(--ink)'
                  : 'var(--ink-muted)'
            }}
          >
            {/* Hover Preview Pill */}
            {isHovered && (
              <motion.span
                layoutId={`${groupName}-hover`}
                transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                className="absolute inset-0 rounded-full pointer-events-none"
                style={{
                  backgroundColor: 'rgba(255, 255, 255, 0.08)'
                }}
              />
            )}

            {/* Signature Liquid Glass Active Sliding Pill */}
            {isActive && (
              <motion.span
                layoutId={`${groupName}-active`}
                transition={{ type: 'spring', stiffness: 420, damping: 32, mass: 0.72 }}
                className="absolute inset-0 rounded-full pointer-events-none"
                style={{
                  backgroundColor: accentHex ? `${accentHex}26` : 'var(--switcher-pill-bg)',
                  border: `1px solid ${accentHex ? `${accentHex}88` : 'var(--switcher-pill-border)'}`,
                  boxShadow: accentHex
                    ? `0 2px 14px ${accentHex}38, inset 0 1px 0 rgba(255, 255, 255, 0.24)`
                    : '0 2px 14px rgba(var(--accent-rgb), 0.24), inset 0 1px 0 rgba(255, 255, 255, 0.22)'
                }}
              />
            )}

            {opt.dot && (
              <span
                className="relative z-10 w-1.5 h-1.5 rounded-full shrink-0"
                style={{ backgroundColor: accentHex || 'var(--accent)' }}
              />
            )}
            {Icon && <Icon size={iconSize} className="relative z-10 shrink-0" />}
            {opt.label && opt.shortLabel ? (
              <>
                <span className="relative z-10 sm:hidden truncate">{opt.shortLabel}</span>
                <span className="relative z-10 hidden sm:inline">{opt.label}</span>
              </>
            ) : (
              opt.label && <span className="relative z-10 truncate">{opt.label}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
