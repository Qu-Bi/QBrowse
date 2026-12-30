import React, { useRef } from 'react';
import { motion, useScroll, useTransform } from 'framer-motion';
import { ArrowDown } from 'lucide-react';
import ShowcaseFrame from './ShowcaseFrame.jsx';
import HeroQBrowseMockup from './mockups/HeroQBrowseMockup.jsx';

export default function Hero({ t, lang, primaryUrl, version, detectedOS }) {
  const runwayRef = useRef(null);
  const { scrollYProgress } = useScroll({
    target: runwayRef,
    offset: ['start start', 'end end']
  });

  // Desktop sticky runway choreography (235vh scroll distance)
  // Explicit end keyframes + clamp: true keep faded layers strictly invisible for the rest of the runway.
  const headlineY = useTransform(scrollYProgress, [0, 0.34, 1], [0, -56, -56], { clamp: true });
  const copyOpacity = useTransform(scrollYProgress, [0, 0.10, 0.30, 1], [1, 1, 0, 0], { clamp: true });

  const wordmarkY = useTransform(scrollYProgress, [0.04, 0.56, 1], [120, -14, -36], { clamp: true });
  const wordmarkScale = useTransform(scrollYProgress, [0.04, 0.56, 1], [0.88, 1.04, 1.07], { clamp: true });
  const wordmarkOpacity = useTransform(scrollYProgress, [0.04, 0.45, 0.72, 1], [0, 0.44, 0.36, 0.24], { clamp: true });

  const mockupY = useTransform(scrollYProgress, [0, 0.48, 1], [34, -22, -38], { clamp: true });
  const mockupScale = useTransform(scrollYProgress, [0, 0.48, 1], [0.95, 1.03, 0.99], { clamp: true });

  const scrollCueOpacity = useTransform(scrollYProgress, [0, 0.06, 1], [1, 0, 0], { clamp: true });

  // Solid opaque curved bottom arc + Download CTA sliding purely via Y (zero translucent bleed in Light mode)
  const arcY = useTransform(scrollYProgress, [0.58, 0.92, 1], ['105%', '0%', '0%'], { clamp: true });

  const osCta = t.hero.ctaForOs[detectedOS] || t.hero.ctaForOs.windows;
  const scrollHint = lang === 'pl' ? 'Przewiń, aby odkryć' : 'Scroll to explore';

  return (
    <section ref={runwayRef} className="relative z-10 md:h-[235vh]">
      {/* Desktop: Cinematic sticky viewport runway */}
      <div className="hidden md:flex md:sticky md:top-0 md:h-screen flex-col justify-between overflow-hidden pt-24 lg:pt-28">
        {/* Atmospheric Backdrop filling the pinned hero frame */}
        <div className="absolute inset-0 pointer-events-none overflow-hidden">
          <img
            src="/showcase/default-wallpaper.jpg"
            alt=""
            aria-hidden="true"
            className="w-full h-full object-cover opacity-95 scale-[1.03]"
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                'radial-gradient(62% 52% at 50% 18%, rgba(var(--accent-rgb), 0.25), transparent 72%), linear-gradient(180deg, rgba(7,8,13,0.44) 0%, rgba(7,8,13,0.28) 54%, rgba(7,8,13,0.88) 100%)'
            }}
          />
        </div>

        {/* Editorial Headline */}
        <motion.div
          style={{ y: headlineY, opacity: copyOpacity }}
          className="relative z-10 max-w-4xl mx-auto px-6 text-center text-[#f5f3ee] pt-2 will-change-transform"
        >
          <h1 className="font-serif-display text-6xl lg:text-[5.25rem] xl:text-[5.75rem] leading-[0.98] tracking-tight text-white drop-shadow-[0_6px_28px_rgba(0,0,0,0.4)]">
            <span className="block overflow-hidden pb-1">
              <motion.span
                className="block"
                initial={{ y: '105%', opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                transition={{ duration: 0.72, ease: [0.16, 1, 0.3, 1] }}
              >
                {t.hero.titleLine1}
              </motion.span>
            </span>
            <span className="block overflow-hidden pb-1">
              <motion.span
                className="block italic"
                style={{ color: 'var(--accent)' }}
                initial={{ y: '105%', opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                transition={{ duration: 0.78, delay: 0.1, ease: [0.16, 1, 0.3, 1] }}
              >
                {t.hero.titleLine2}
              </motion.span>
            </span>
          </h1>

          <motion.p
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, delay: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="mt-4 text-base lg:text-lg text-white/80 max-w-2xl mx-auto leading-relaxed"
          >
            {t.hero.subtitle}
          </motion.p>

          <motion.div
            style={{ opacity: scrollCueOpacity }}
            className="mt-5 inline-flex items-center gap-1.5 text-[11px] font-mono-meta tracking-[0.14em] uppercase text-white/70 pointer-events-none"
          >
            <span>{scrollHint}</span>
            <ArrowDown size={12} className="animate-bounce" />
          </motion.div>
        </motion.div>

        {/* Center stage: Giant QBROWSE wordmark emerging from behind the browser frame */}
        <div className="relative z-10 max-w-5xl w-full mx-auto px-6 mt-auto pb-8 lg:pb-12">
          <motion.div
            style={{ y: wordmarkY, scale: wordmarkScale, opacity: wordmarkOpacity }}
            aria-hidden="true"
            className="relative z-0 font-serif-display text-center text-[13vw] lg:text-[11.2rem] xl:text-[12.2rem] leading-none tracking-[0.06em] text-white select-none pointer-events-none -mb-16 lg:-mb-20 origin-bottom will-change-transform"
          >
            QBROWSE
          </motion.div>

          <motion.div
            style={{ y: mockupY, scale: mockupScale }}
            initial={{ opacity: 0, y: 40, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.85, delay: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 glass-frame rounded-[1.65rem] p-2 will-change-transform"
          >
            <ShowcaseFrame
              file="hero-desktop.png"
              alt="QBrowse Desktop Browser workspace"
              fadeBottom={false}
              eager
              fallback={<HeroQBrowseMockup lang={lang} />}
            />
          </motion.div>
        </div>

        {/* Solid opaque curved bottom arc + Download CTA sliding purely via Y onto var(--bg) */}
        <motion.div
          style={{ y: arcY }}
          className="absolute inset-x-0 bottom-0 z-30 pointer-events-auto will-change-transform"
        >
          <svg
            viewBox="0 0 1440 120"
            preserveAspectRatio="none"
            aria-hidden="true"
            className="w-full h-24 lg:h-28 block"
          >
            <path
              d="M0,120 L0,96 Q720,-42 1440,96 L1440,120 Z"
              fill="var(--arc-fill)"
              style={{ transition: 'fill 0.35s ease' }}
            />
          </svg>

          <div
            className="pb-10 lg:pb-12 pt-2 flex flex-col items-center gap-2.5 px-6 text-center transition-colors duration-300"
            style={{ backgroundColor: 'var(--bg)' }}
          >
            <a
              href={primaryUrl}
              className="cta-primary rounded-full px-7 py-3.5 text-sm font-semibold inline-flex items-center justify-center gap-2.5 shadow-lg"
            >
              <span>{osCta}</span>
              <ArrowDown size={15} />
            </a>
            <div className="text-xs text-[var(--ink-muted)] font-mono-meta">
              {t.hero.availablePlatforms} · {version}
            </div>
            <div className="text-[11px] text-[var(--ink-subtle)]">
              {t.hero.ctaSub}
            </div>
          </div>
        </motion.div>
      </div>

      {/* Mobile: Crisp single-viewport hero with clean emergence and full-width Download CTA */}
      <div className="md:hidden relative min-h-[92vh] flex flex-col justify-between overflow-x-clip pt-24">
        <div className="absolute inset-x-0 top-0 bottom-28 pointer-events-none overflow-hidden">
          <img
            src="/showcase/default-wallpaper.jpg"
            alt=""
            aria-hidden="true"
            className="w-full h-full object-cover opacity-95 scale-[1.03]"
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                'radial-gradient(68% 54% at 50% 18%, rgba(var(--accent-rgb), 0.25), transparent 72%), linear-gradient(180deg, rgba(7,8,13,0.46) 0%, rgba(7,8,13,0.32) 54%, rgba(7,8,13,0.88) 100%)'
            }}
          />
        </div>

        <div className="relative z-10 max-w-xl mx-auto px-5 text-center text-[#f5f3ee] pt-3">
          <h1 className="font-serif-display text-[2.85rem] sm:text-5xl leading-[0.98] tracking-tight text-white drop-shadow-[0_6px_28px_rgba(0,0,0,0.4)]">
            <span className="block overflow-hidden pb-1">
              <motion.span
                className="block"
                initial={{ y: '105%', opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                transition={{ duration: 0.72, ease: [0.16, 1, 0.3, 1] }}
              >
                {t.hero.titleLine1}
              </motion.span>
            </span>
            <span className="block overflow-hidden pb-1">
              <motion.span
                className="block italic"
                style={{ color: 'var(--accent)' }}
                initial={{ y: '105%', opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                transition={{ duration: 0.78, delay: 0.1, ease: [0.16, 1, 0.3, 1] }}
              >
                {t.hero.titleLine2}
              </motion.span>
            </span>
          </h1>
          <p className="mt-4 text-[13.5px] text-white/80 leading-relaxed">
            {t.hero.subtitle}
          </p>
        </div>

        <div className="relative z-10 w-full px-3.5 mt-8 -mb-10">
          <div
            aria-hidden="true"
            className="relative z-0 font-serif-display text-center text-[17.5vw] leading-none tracking-[0.06em] text-white/25 select-none pointer-events-none -mb-7"
          >
            QBROWSE
          </div>
          <div className="relative z-10 glass-frame rounded-[1.45rem] p-1.5">
            <ShowcaseFrame
              file="hero-desktop.png"
              alt="QBrowse Desktop Browser workspace"
              fadeBottom={false}
              eager
              fallback={<HeroQBrowseMockup lang={lang} />}
            />
          </div>
        </div>

        <div className="relative z-20 w-full mt-10">
          <svg
            viewBox="0 0 1440 120"
            preserveAspectRatio="none"
            aria-hidden="true"
            className="w-full h-14 block"
          >
            <path
              d="M0,120 L0,96 Q720,-42 1440,96 L1440,120 Z"
              fill="var(--arc-fill)"
              style={{ transition: 'fill 0.35s ease' }}
            />
          </svg>
          <div
            className="pb-12 pt-2 flex flex-col items-center gap-2.5 px-5 text-center transition-colors duration-300"
            style={{ backgroundColor: 'var(--bg)' }}
          >
            <a
              href={primaryUrl}
              className="cta-primary w-full rounded-full px-7 py-3.5 text-sm font-semibold inline-flex items-center justify-center gap-2.5 shadow-lg"
            >
              <span>{osCta}</span>
              <ArrowDown size={15} />
            </a>
            <div className="text-[11px] text-[var(--ink-muted)] font-mono-meta">
              {t.hero.availablePlatforms} · {version}
            </div>
            <div className="text-[11px] text-[var(--ink-subtle)]">
              {t.hero.ctaSub}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
