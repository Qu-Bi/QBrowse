import React from 'react';
import { motion } from 'framer-motion';
import { Plus } from 'lucide-react';

export default function FaqSection({ t }) {
  return (
    <section
      id="faq"
      aria-labelledby="faq-heading"
      className="relative z-10 max-w-6xl mx-auto px-4 sm:px-6 py-16 md:py-24"
    >
      <motion.div
        initial={{ opacity: 0, y: 24 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: false, amount: 0.16 }}
        transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
        className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start"
      >
        <div className="lg:col-span-4 lg:sticky lg:top-28">
          <p className="font-mono-meta text-[11px] uppercase tracking-[0.2em] text-accent mb-3">
            {t.faq.eyebrow}
          </p>
          <h2 id="faq-heading" className="font-serif-display text-4xl sm:text-5xl leading-tight">
            {t.faq.heading}
          </h2>
        </div>

        <div className="lg:col-span-8 glass-card rounded-[1.5rem] px-5 sm:px-7 py-2">
          {t.faq.items.map((item, idx) => (
            <details
              key={item.q}
              className={`faq-item ${idx === t.faq.items.length - 1 ? 'border-b-0' : ''}`}
            >
              <summary className="text-base sm:text-lg font-medium tracking-tight hover:text-accent transition-colors">
                <span>{item.q}</span>
                <Plus size={18} className="faq-chevron" aria-hidden="true" />
              </summary>
              <div className="pb-5 pr-4 text-sm text-[var(--ink-muted)] leading-relaxed">
                {item.a}
              </div>
            </details>
          ))}
        </div>
      </motion.div>
    </section>
  );
}
