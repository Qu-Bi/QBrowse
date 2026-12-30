import React from 'react';

/**
 * Fixed full-viewport atmospheric light canvas.
 * Gives every Liquid Glass card, navbar pill, switcher, and drawer crisp
 * shapes, wallpaper ribbons, and warm light to refract via backdrop-filter.
 */
export default function AmbientBackdrop({ theme }) {
  const isLight = theme === 'light';

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 z-0 pointer-events-none overflow-hidden select-none"
    >
      {/* Crisp Twilight Liquid Glass Wallpaper layer for unmistakable glass refraction */}
      <img
        src="/showcase/default-wallpaper.jpg"
        alt=""
        className={`w-full h-full object-cover transition-opacity duration-700 ${
          isLight ? 'opacity-[0.22] saturate-[1.2]' : 'opacity-[0.42] saturate-[1.2]'
        }`}
      />

      {/* Subtle architectural hairline dot grid so blur frosting reads clearly on scroll */}
      <div
        className="absolute inset-0"
        style={{
          backgroundImage: isLight
            ? 'radial-gradient(rgba(20, 19, 18, 0.08) 1px, transparent 1px)'
            : 'radial-gradient(rgba(255, 255, 255, 0.06) 1px, transparent 1px)',
          backgroundSize: '36px 36px'
        }}
      />

      {/* Slow drifting refraction orbs */}
      <div
        className="ambient-orb-a absolute -top-[18vh] -left-[12vw] w-[62vw] h-[62vw] max-w-[820px] max-h-[820px] rounded-full blur-[100px]"
        style={{
          background: isLight
            ? 'radial-gradient(circle, rgba(var(--accent-rgb), 0.48), rgba(244, 198, 134, 0.18) 55%, transparent 75%)'
            : 'radial-gradient(circle, rgba(var(--accent-rgb), 0.30), rgba(114, 96, 178, 0.16) 52%, transparent 74%)'
        }}
      />

      <div
        className="ambient-orb-b absolute top-[38vh] -right-[14vw] w-[58vw] h-[58vw] max-w-[780px] max-h-[780px] rounded-full blur-[110px]"
        style={{
          background: isLight
            ? 'radial-gradient(circle, rgba(96, 165, 250, 0.24), rgba(var(--accent-rgb), 0.20) 55%, transparent 75%)'
            : 'radial-gradient(circle, rgba(76, 110, 214, 0.24), rgba(var(--accent-rgb), 0.16) 55%, transparent 76%)'
        }}
      />

      <div
        className="ambient-orb-a absolute bottom-[-16vh] left-[22vw] w-[54vw] h-[54vw] max-w-[720px] max-h-[720px] rounded-full blur-[110px]"
        style={{
          background: isLight
            ? 'radial-gradient(circle, rgba(var(--accent-rgb), 0.34), rgba(167, 139, 250, 0.16) 55%, transparent 75%)'
            : 'radial-gradient(circle, rgba(var(--accent-rgb), 0.22), rgba(52, 211, 153, 0.10) 55%, transparent 75%)'
        }}
      />
    </div>
  );
}
