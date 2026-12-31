import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { Lock, Pause, Play, ArrowUpRight } from 'lucide-react';

export default function PrivacySection({ t, repoUrl }) {
  const [paused, setPaused] = useState(false);
  const items = [...t.privacy.pills, ...t.privacy.pills];

  return (
    <section id="privacy" className="relative z-10 max-w-6xl mx-auto px-4 sm:px-6 py-16 md:py-24">
      <motion.div
        initial={{ opacity: 0, y: 26, scale: 0.985 }}
        whileInView={{ opacity: 1, y: 0, scale: 1 }}
        viewport={{ once: false, amount: 0.16 }}
        transition={{ duration: 0.65, ease: [0.16, 1, 0.3, 1] }}
        className="glass-frame relative rounded-[2rem] border border-dashed border-[var(--border-strong)] px-4 sm:px-8 py-14 md:py-20 text-center overflow-hidden"
      >
        <div className="flex justify-center mb-6">
          <motion.div
            initial={{ scale: 0.78, opacity: 0 }}
            whileInView={{ scale: 1, opacity: 1 }}
            viewport={{ once: false, amount: 0.3 }}
            transition={{ type: 'spring', stiffness: 360, damping: 24 }}
            className="glass-pill w-12 h-12 rounded-2xl flex items-center justify-center text-accent"
          >
            <Lock size={19} />
          </motion.div>
        </div>

        <h2 className="font-serif-display text-4xl sm:text-5xl md:text-6xl leading-[1.02]">
          {t.privacy.titleTop}
        </h2>

        {/* Clean Toggle-Pill Marquee without grey edge banding */}
        <div
          className="relative my-8 -mx-4 sm:-mx-8 overflow-hidden py-2"
          style={{
            WebkitMaskImage: 'linear-gradient(to right, transparent, #000 12%, #000 88%, transparent)',
            maskImage: 'linear-gradient(to right, transparent, #000 12%, #000 88%, transparent)'
          }}
        >
          <div className={`privacy-marquee-track ${paused ? 'is-paused' : ''}`}>
            {items.map((pill, idx) => (
              <div
                key={`${pill.label}-${idx}`}
                className="shrink-0 glass-pill rounded-full px-4 py-2 inline-flex items-center gap-2.5 text-xs"
              >
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: pill.dot }} />
                <span className="font-medium text-[var(--ink)]">{pill.label}</span>
                <span className="font-mono-meta text-[10px] text-[var(--ink-subtle)] px-2 py-0.5 rounded-full border border-[var(--border)]">
                  {pill.state}
                </span>
              </div>
            ))}
          </div>
        </div>

        <h2 className="font-serif-display text-4xl sm:text-5xl md:text-6xl leading-[1.02] italic text-accent">
          {t.privacy.titleBottom}
        </h2>

        <p className="max-w-xl mx-auto mt-6 text-sm sm:text-base text-[var(--ink-muted)] leading-relaxed">
          {t.privacy.desc}
        </p>

        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <a
            href={repoUrl}
            target="_blank"
            rel="noreferrer"
            className="glass-pill rounded-full px-5 py-2.5 text-xs font-semibold inline-flex items-center gap-1.5 hover:border-accent transition-colors"
          >
            {t.privacy.cta}
            <ArrowUpRight size={13} className="text-accent" />
          </a>

          <button
            type="button"
            onClick={() => setPaused((p) => !p)}
            aria-label={paused ? t.privacy.play : t.privacy.pause}
            className="glass-pill rounded-full px-3.5 py-2.5 text-xs font-mono-meta text-[var(--ink-muted)] hover:text-[var(--ink)] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            {paused ? <Play size={12} /> : <Pause size={12} />}
            <span>{paused ? t.privacy.play : t.privacy.pause}</span>
          </button>
        </div>
      </motion.div>
    </section>
  );
}
