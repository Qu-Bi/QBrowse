import React from 'react';
import { motion } from 'framer-motion';
import ShowcaseFrame from './ShowcaseFrame.jsx';
import {
  VaultMockup,
  TorrentMockup,
  ExtensionsMockup,
  SmartDarkMockup,
  ReaderMockup,
  AndroidMockup
} from './mockups/BentoMockups.jsx';

const BENTO_FALLBACKS = [
  VaultMockup,
  TorrentMockup,
  ExtensionsMockup,
  SmartDarkMockup,
  ReaderMockup,
  AndroidMockup
];

export default function FeatureBento({ t }) {
  return (
    <section className="relative z-10 max-w-6xl mx-auto px-4 sm:px-6 py-16 md:py-24">
      <motion.div
        initial={{ opacity: 0, y: 24 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: false, amount: 0.2 }}
        transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
        className="text-center max-w-2xl mx-auto mb-10 md:mb-14"
      >
        <p className="font-mono-meta text-[11px] uppercase tracking-[0.2em] text-accent mb-3">
          {t.bento.eyebrow}
        </p>
        <h2 className="font-serif-display text-4xl sm:text-5xl md:text-6xl leading-[1.05]">
          {t.bento.heading}
        </h2>
      </motion.div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
        {t.bento.cards.map((card, idx) => {
          const FallbackComp = BENTO_FALLBACKS[idx] || VaultMockup;
          return (
            <motion.article
              key={card.badge}
              initial={{ opacity: 0, y: 26, scale: 0.985 }}
              whileInView={{ opacity: 1, y: 0, scale: 1 }}
              whileHover={{ y: -3 }}
              viewport={{ once: false, amount: 0.14 }}
              transition={{ duration: 0.45, delay: (idx % 2) * 0.08, ease: [0.16, 1, 0.3, 1] }}
              className="glass-card rounded-[1.5rem] p-5 sm:p-7 flex flex-col justify-between gap-5"
            >
              <div>
                <span className="inline-flex px-2.5 py-1 rounded-full border border-[var(--border)] bg-[var(--bg-elevated)] font-mono-meta text-[10px] uppercase tracking-widest text-[var(--ink-subtle)] mb-3.5">
                  {card.badge}
                </span>
                <h3 className="font-serif-display text-2xl sm:text-3xl leading-tight mb-2">
                  {card.title}
                </h3>
                <p className="text-sm text-[var(--ink-muted)] leading-relaxed">
                  {card.desc}
                </p>
              </div>

              {idx === 5 ? (
                <div className="mx-auto w-full max-w-[220px] sm:max-w-[240px] rounded-[2rem] border border-[var(--border-strong)] bg-[#090a10] p-1.5 shadow-[0_24px_60px_rgba(0,0,0,0.52),inset_0_1px_0_rgba(255,255,255,0.18)]">
                  <ShowcaseFrame
                    file={card.file}
                    alt={card.title}
                    fadeBottom={false}
                    className="rounded-[1.6rem]"
                    fallback={<FallbackComp />}
                  />
                </div>
              ) : (
                <ShowcaseFrame
                  file={card.file}
                  alt={card.title}
                  fadeBottom={false}
                  fallback={<FallbackComp />}
                />
              )}
            </motion.article>
          );
        })}
      </div>
    </section>
  );
}
