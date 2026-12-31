import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Plus } from 'lucide-react';

export default function FaqSection({ t }) {
  const [openIdx, setOpenIdx] = useState(null);

  const toggle = (idx) => {
    setOpenIdx((cur) => (cur === idx ? null : idx));
  };

  return (
    <section
      id="faq"
      aria-labelledby="faq-heading"
      className="relative z-10 max-w-6xl mx-auto px-4 sm:px-6 py-16 md:py-24"
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: false, amount: 0.2 }}
          transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
          className="lg:col-span-4 lg:sticky lg:top-28"
        >
          <p className="font-mono-meta text-[11px] uppercase tracking-[0.2em] text-accent mb-3">
            {t.faq.eyebrow}
          </p>
          <h2 id="faq-heading" className="font-serif-display text-4xl sm:text-5xl leading-tight">
            {t.faq.heading}
          </h2>
        </motion.div>

        <div className="lg:col-span-8 glass-card rounded-[1.5rem] px-4 sm:px-7 py-2 overflow-hidden">
          {t.faq.items.map((item, idx) => {
            const isOpen = openIdx === idx;
            const isLast = idx === t.faq.items.length - 1;
            const panelId = `faq-panel-${idx}`;

            return (
              <motion.div
                key={item.q}
                initial={{ opacity: 0, y: 18 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.12 }}
                transition={{
                  duration: 0.45,
                  delay: idx * 0.055,
                  ease: [0.16, 1, 0.3, 1]
                }}
                className={`relative ${!isLast ? 'border-b border-[var(--border)]' : ''}`}
              >
                {/* Animated active left accent bar */}
                <AnimatePresence>
                  {isOpen && (
                    <motion.span
                      layoutId="faq-active-bar"
                      initial={{ opacity: 0, scaleY: 0.4 }}
                      animate={{ opacity: 1, scaleY: 1 }}
                      exit={{ opacity: 0, scaleY: 0.4 }}
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className="absolute left-0 top-4 bottom-4 w-[2.5px] rounded-full bg-accent origin-center"
                      aria-hidden="true"
                    />
                  )}
                </AnimatePresence>

                <button
                  type="button"
                  aria-expanded={isOpen}
                  aria-controls={panelId}
                  onClick={() => toggle(idx)}
                  className={`w-full text-left py-5 px-2 sm:px-3 flex items-center justify-between gap-4 cursor-pointer select-none transition-colors duration-200 ${
                    isOpen ? 'text-accent pl-4 sm:pl-5' : 'text-[var(--ink)] hover:text-accent'
                  }`}
                >
                  <span className="text-[15px] sm:text-lg font-medium tracking-tight leading-snug">
                    {item.q}
                  </span>
                  <motion.span
                    animate={{ rotate: isOpen ? 45 : 0, scale: isOpen ? 1.08 : 1 }}
                    transition={{ type: 'spring', stiffness: 440, damping: 28 }}
                    className={`shrink-0 ${isOpen ? 'text-accent' : 'text-[var(--ink-subtle)]'}`}
                    aria-hidden="true"
                  >
                    <Plus size={18} />
                  </motion.span>
                </button>

                <AnimatePresence initial={false}>
                  {isOpen && (
                    <motion.div
                      id={panelId}
                      role="region"
                      initial={{ height: 0, opacity: 0, filter: 'blur(4px)' }}
                      animate={{ height: 'auto', opacity: 1, filter: 'blur(0px)' }}
                      exit={{ height: 0, opacity: 0, filter: 'blur(4px)' }}
                      transition={{
                        height: { duration: 0.34, ease: [0.22, 1, 0.36, 1] },
                        opacity: { duration: 0.24, ease: 'easeOut' },
                        filter: { duration: 0.24, ease: 'easeOut' }
                      }}
                      className="overflow-hidden"
                    >
                      <motion.p
                        initial={{ y: -6 }}
                        animate={{ y: 0 }}
                        exit={{ y: -6 }}
                        transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
                        className="pb-5 pl-4 pr-6 sm:pl-5 sm:pr-8 text-sm text-[var(--ink-muted)] leading-relaxed"
                      >
                        {item.a}
                      </motion.p>
                    </motion.div>
                  )}
                </AnimatePresence>
              </motion.div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
