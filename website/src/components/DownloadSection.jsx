import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Download, Copy, Check, ArrowUpRight, Monitor, Terminal, Laptop, Smartphone } from 'lucide-react';

const PLATFORM_ICONS = {
  windows: Monitor,
  linux: Terminal,
  macos: Laptop,
  android: Smartphone
};

export default function DownloadSection({ t, version, urls, detectedOS, releaseUrl }) {
  const [copiedId, setCopiedId] = useState(null);

  const handleCopy = (id, cmd) => {
    navigator.clipboard?.writeText(cmd).then(() => {
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1800);
    }).catch(() => {});
  };

  return (
    <section id="download" className="relative z-10 max-w-6xl mx-auto px-4 sm:px-6 py-16 md:py-24">
      <motion.div
        initial={{ opacity: 0, y: 24 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: false, amount: 0.2 }}
        transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
        className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10"
      >
        <div>
          <p className="font-mono-meta text-[11px] uppercase tracking-[0.2em] text-accent mb-3">
            {t.download.eyebrow} · {version}
          </p>
          <h2 className="font-serif-display text-4xl sm:text-5xl md:text-6xl leading-[1.04]">
            {t.download.heading}
          </h2>
          <p className="mt-3 text-sm text-[var(--ink-muted)] max-w-xl">
            {t.download.subtitle}
          </p>
        </div>

        <a
          href={releaseUrl}
          target="_blank"
          rel="noreferrer"
          className="text-xs font-mono-meta text-[var(--ink-muted)] hover:text-accent inline-flex items-center gap-1 transition-colors self-start md:self-auto"
        >
          {t.download.allReleases}
          <ArrowUpRight size={13} />
        </a>
      </motion.div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {t.download.platforms.map((p, idx) => {
          const Icon = PLATFORM_ICONS[p.id] || Monitor;
          const isCurrent = p.id === detectedOS;
          const href = urls[p.id] || releaseUrl;

          return (
            <motion.div
              key={p.id}
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              whileHover={{ y: -4 }}
              viewport={{ once: false, amount: 0.16 }}
              transition={{ duration: 0.45, delay: idx * 0.06, ease: [0.16, 1, 0.3, 1] }}
              className={`glass-card rounded-[1.5rem] p-5 flex flex-col justify-between gap-5 ${
                isCurrent ? 'border-accent ring-1 ring-[var(--accent)]/35' : ''
              }`}
            >
              <div>
                <div className="flex items-center justify-between mb-4">
                  <span className="w-10 h-10 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] flex items-center justify-center text-accent">
                    <Icon size={18} />
                  </span>
                  {isCurrent && (
                    <span className="px-2.5 py-0.5 rounded-full bg-accent text-[#0b0c10] text-[10px] font-mono-meta font-semibold uppercase tracking-wide">
                      {t.download.recommended}
                    </span>
                  )}
                </div>

                <h3 className="text-lg font-semibold tracking-tight">{p.name}</h3>
                <p className="text-xs text-[var(--ink-muted)] mt-1">{p.meta}</p>
              </div>

              <div className="space-y-2.5">
                {p.cmd && (
                  <button
                    type="button"
                    onClick={() => handleCopy(p.id, p.cmd)}
                    className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2 flex items-center justify-between gap-2 text-[10px] font-mono-meta text-[var(--ink-muted)] hover:border-accent transition-colors cursor-pointer"
                    title={t.download.copy}
                  >
                    <span className="truncate">{p.cmd}</span>
                    <AnimatePresence mode="wait" initial={false}>
                      {copiedId === p.id ? (
                        <motion.span
                          key="copied"
                          initial={{ scale: 0.5, opacity: 0 }}
                          animate={{ scale: 1, opacity: 1 }}
                          exit={{ scale: 0.5, opacity: 0 }}
                          transition={{ duration: 0.16 }}
                          className="shrink-0"
                        >
                          <Check size={12} className="text-emerald-400" />
                        </motion.span>
                      ) : (
                        <motion.span
                          key="copy"
                          initial={{ scale: 0.5, opacity: 0 }}
                          animate={{ scale: 1, opacity: 1 }}
                          exit={{ scale: 0.5, opacity: 0 }}
                          transition={{ duration: 0.16 }}
                          className="shrink-0 opacity-70"
                        >
                          <Copy size={12} />
                        </motion.span>
                      )}
                    </AnimatePresence>
                  </button>
                )}

                <a
                  href={href}
                  target="_blank"
                  rel="noreferrer"
                  className={`w-full rounded-full py-2.5 px-4 text-xs font-semibold inline-flex items-center justify-center gap-2 transition-all ${
                    isCurrent
                      ? 'cta-primary'
                      : 'border border-[var(--border-strong)] hover:border-accent hover:bg-white/5'
                  }`}
                >
                  <Download size={13} />
                  <span>{p.btn}</span>
                </a>
              </div>
            </motion.div>
          );
        })}
      </div>
    </section>
  );
}
