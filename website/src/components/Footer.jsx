import React from 'react';
import { motion } from 'framer-motion';
import { ArrowDown } from 'lucide-react';

export default function Footer({ t, primaryUrl, detectedOS, heroCtaForOs, onNavigateAccount }) {
  return (
    <footer className="relative z-10 pt-10">
      <motion.div
        initial={{ opacity: 0, y: 24 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: false, amount: 0.2 }}
        transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
        className="max-w-4xl mx-auto px-5 sm:px-6 text-center pb-16 md:pb-24"
      >
        <h2 className="font-serif-display text-4xl sm:text-6xl md:text-7xl leading-[1.02]">
          {t.footer.closingTitle}
        </h2>
        <p className="mt-4 text-sm text-[var(--ink-muted)]">
          {t.footer.closingSub}
        </p>
        <div className="mt-8">
          <a
            href={primaryUrl}
            className="cta-primary w-full sm:w-auto rounded-full px-7 py-3.5 text-sm font-semibold inline-flex items-center justify-center gap-2.5 shadow-lg"
          >
            <span>{heroCtaForOs[detectedOS] || heroCtaForOs.windows}</span>
            <ArrowDown size={15} />
          </a>
        </div>
      </motion.div>

      <div className="border-t border-[var(--border)] bg-[var(--bg-card)] backdrop-blur-2xl">
        <div className="max-w-6xl mx-auto px-5 sm:px-6 py-12 sm:py-14">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-8">
            {t.footer.cols.map((col) => (
              <div key={col.heading}>
                <h3 className="font-mono-meta text-[10px] uppercase tracking-[0.2em] text-[var(--ink-subtle)] mb-4">
                  {col.heading}
                </h3>
                <ul className="space-y-2.5 text-xs text-[var(--ink-muted)]">
                  {col.links.map((link) => (
                    <li key={link.label}>
                      <a
                        href={link.href}
                        target={link.external ? '_blank' : undefined}
                        rel={link.external ? 'noreferrer' : undefined}
                        className="hover:text-accent transition-colors"
                      >
                        {link.label}
                      </a>
                    </li>
                  ))}
                  {col.heading === 'PRIVACY' || col.heading === 'PRYWATNOŚĆ' ? (
                    <li>
                      <a
                        href="/account"
                        onClick={(e) => {
                          if (onNavigateAccount) {
                            e.preventDefault();
                            onNavigateAccount();
                          }
                        }}
                        className="hover:text-accent transition-colors"
                      >
                        {t.nav.account || 'Account'}
                      </a>
                    </li>
                  ) : null}
                </ul>
              </div>
            ))}
          </div>

          <div className="mt-12 pt-6 border-t border-[var(--border)] flex flex-col sm:flex-row items-center justify-between gap-4 text-center sm:text-left">
            <div className="flex items-center gap-2.5">
              <img src="/icon.png" alt="QBrowse" className="w-5 h-5 rounded-md" />
              <span className="text-xs font-mono-meta text-[var(--ink-subtle)]">
                {t.footer.copyright}
              </span>
            </div>
            <span className="font-mono-meta text-[10px] uppercase tracking-[0.2em] text-[var(--ink-subtle)]">
              Built with Chromium & Rust
            </span>
          </div>
        </div>
      </div>
    </footer>
  );
}
