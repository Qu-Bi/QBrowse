import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import ShowcaseFrame from './ShowcaseFrame.jsx';
import SpacePillSwitcher from './SpacePillSwitcher.jsx';
import { StorySpaceMockup, StorySplitMockup, StoryGlassMockup } from './mockups/StoryMockups.jsx';

export default function StickyStory({ t, lang }) {
  const [activeIdx, setActiveIdx] = useState(0);

  const renderFallback = (idx) => {
    if (idx === 0) return <StorySpaceMockup />;
    if (idx === 1) return <StorySplitMockup />;
    return <StoryGlassMockup lang={lang} />;
  };

  const activeStep = t.story.steps[activeIdx];

  return (
    <section id="features" className="relative z-10 max-w-6xl mx-auto px-4 sm:px-6 py-20 md:py-28">
      <motion.div
        initial={{ opacity: 0, y: 24 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: false, amount: 0.2 }}
        transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
        className="text-center md:text-left mb-8 md:mb-14"
      >
        <p className="font-mono-meta text-[11px] uppercase tracking-[0.2em] text-accent mb-3">
          {t.story.eyebrow}
        </p>
        <h2 className="font-serif-display text-4xl sm:text-5xl md:text-6xl leading-[1.04]">
          {t.story.heading}
        </h2>
      </motion.div>

      {/* Mobile Flagship Pill Switcher (clean UX instead of wall of text) */}
      <div className="lg:hidden mb-5 overflow-x-auto no-scrollbar pb-1">
        <SpacePillSwitcher
          idPrefix="story-mobile-switcher"
          size="sm"
          fullWidth
          value={String(activeIdx)}
          onChange={(v) => setActiveIdx(Number(v))}
          options={t.story.steps.map((s, i) => ({
            id: String(i),
            label: `${s.num} · ${s.badge.split(' ')[0]}`
          }))}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-12 items-start">
        {/* Desktop left numbered narrative steps */}
        <div className="hidden lg:flex lg:col-span-5 flex-col gap-2">
          {t.story.steps.map((step, idx) => {
            const isActive = idx === activeIdx;
            return (
              <button
                key={step.num}
                type="button"
                onClick={() => setActiveIdx(idx)}
                className={`relative text-left py-6 pl-5 pr-4 border-l-2 transition-all duration-300 cursor-pointer ${
                  isActive
                    ? 'border-accent opacity-100'
                    : 'border-[var(--border)] opacity-50 hover:opacity-85'
                }`}
              >
                <div className="flex items-center gap-3 mb-2">
                  <span className="font-mono-meta text-[11px] text-accent">{step.num}</span>
                  <span className="font-mono-meta text-[10px] uppercase tracking-widest text-[var(--ink-subtle)]">
                    {step.badge}
                  </span>
                </div>
                <h3 className="font-serif-display text-3xl leading-tight mb-2">
                  {step.title}
                </h3>
                <p className="text-sm text-[var(--ink-muted)] leading-relaxed">
                  {step.desc}
                </p>
              </button>
            );
          })}
        </div>

        {/* Right sticky framed preview with real Enter + Exit animations */}
        <div className="lg:col-span-7 lg:sticky lg:top-28 space-y-4">
          {/* Mobile active copy */}
          <AnimatePresence mode="wait">
            <motion.div
              key={`copy-${activeIdx}`}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.24 }}
              className="lg:hidden glass-card rounded-2xl p-4"
            >
              <h3 className="font-serif-display text-2xl leading-tight mb-1.5">
                {activeStep.title}
              </h3>
              <p className="text-xs sm:text-sm text-[var(--ink-muted)] leading-relaxed">
                {activeStep.desc}
              </p>
            </motion.div>
          </AnimatePresence>

          <div className="glass-frame rounded-[1.5rem] p-1.5 sm:p-2 overflow-hidden">
            <AnimatePresence mode="wait">
              <motion.div
                key={`story-frame-${activeIdx}`}
                initial={{ opacity: 0, y: 18, scale: 0.97, filter: 'blur(8px)' }}
                animate={{ opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }}
                exit={{ opacity: 0, y: -18, scale: 0.97, filter: 'blur(8px)' }}
                transition={{ duration: 0.34, ease: [0.22, 1, 0.36, 1] }}
              >
                <ShowcaseFrame
                  file={activeStep.file}
                  alt={activeStep.title}
                  fadeBottom={false}
                  eager
                  fallback={renderFallback(activeIdx)}
                />
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      </div>
    </section>
  );
}
