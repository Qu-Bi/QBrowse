import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ArrowDown, Moon, Sun, Menu, X } from 'lucide-react';
import SpacePillSwitcher from './SpacePillSwitcher.jsx';

export const ACCENT_PRESETS = [
  { hex: '#d4bc94', rgb: '212, 188, 148', name: 'Champagne Gold' },
  { hex: '#38bdf8', rgb: '56, 189, 248', name: 'Arctic Sky' },
  { hex: '#34d399', rgb: '52, 211, 153', name: 'Emerald' },
  { hex: '#a78bfa', rgb: '167, 139, 250', name: 'Iris Violet' },
  { hex: '#fb7185', rgb: '251, 113, 133', name: 'Rose' }
];

export default function Navbar({
  t,
  lang,
  onSetLang,
  theme,
  onToggleTheme,
  accentIdx,
  onSetAccentIdx,
  primaryUrl,
  version,
  route = 'home',
  onNavigate
}) {
  const [scrolled, setScrolled] = useState(false);
  const [activeSection, setActiveSection] = useState('features');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => {
      setScrolled(window.scrollY > 360);
      const ids = ['features', 'interactive', 'privacy', 'download', 'faq'];
      let current = 'features';
      for (const id of ids) {
        const el = document.getElementById(id);
        if (el) {
          const rect = el.getBoundingClientRect();
          if (rect.top <= 240) {
            current = id;
          }
        }
      }
      setActiveSection(current === 'interactive' ? 'features' : current);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const currentAccent = ACCENT_PRESETS[accentIdx % ACCENT_PRESETS.length];

  const navLinks = [
    { id: 'features', label: t.nav.features, href: '#features' },
    { id: 'privacy', label: t.nav.privacy, href: '#privacy' },
    { id: 'download', label: t.nav.download, href: '#download' },
    { id: 'faq', label: t.nav.faq, href: '#faq' },
    { id: 'account', label: t.nav.account || 'Account', href: '/account' }
  ];

  const jumpTo = (id) => {
    setMobileMenuOpen(false);
    if (id === 'account') {
      setActiveSection('account');
      onNavigate?.('account');
      return;
    }
    if (route === 'account') {
      onNavigate?.('home');
      setTimeout(() => {
        document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 120);
      setActiveSection(id);
      return;
    }
    setActiveSection(id);
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <header className="fixed top-0 left-0 right-0 z-50 pointer-events-none px-3.5 sm:px-5 pt-3.5 md:pt-5">
      {/* DESKTOP FLOATING PILL BAR (>= md) */}
      <div className="hidden md:flex max-w-7xl mx-auto items-center justify-between gap-4">
        <div className="w-36" />

        <nav
          aria-label="Primary navigation"
          className="pointer-events-auto glass-pill rounded-full px-2 py-1.5 flex items-center gap-2"
        >
          <a
            href="#"
            className="flex items-center gap-2 pl-2 pr-1 py-1 rounded-full hover:opacity-85 transition-opacity"
          >
            <img src="/icon.png" alt="QBrowse" className="w-5 h-5 rounded-md object-contain" />
            <span className="text-xs font-semibold tracking-tight">QBrowse</span>
          </a>

          <SpacePillSwitcher
            idPrefix="nav-desktop-sections"
            size="xs"
            value={route === 'account' ? 'account' : activeSection}
            onChange={jumpTo}
            options={navLinks.map((l) => ({ id: l.id, label: l.label }))}
          />

          <SpacePillSwitcher
            idPrefix="nav-desktop-lang"
            size="xs"
            value={lang}
            onChange={onSetLang}
            options={[
              { id: 'en', label: 'EN' },
              { id: 'pl', label: 'PL' }
            ]}
          />

          <button
            type="button"
            onClick={onToggleTheme}
            className="w-7 h-7 rounded-full flex items-center justify-center text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-white/10 transition-colors cursor-pointer"
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          >
            {theme === 'dark' ? <Sun size={13} /> : <Moon size={13} />}
          </button>

          <button
            type="button"
            onClick={() => onSetAccentIdx((accentIdx + 1) % ACCENT_PRESETS.length)}
            className="w-7 h-7 rounded-full flex items-center justify-center hover:bg-white/10 transition-colors cursor-pointer"
            aria-label={`Change accent color (${currentAccent.name})`}
            title={`Accent: ${currentAccent.name}`}
          >
            <span
              className="w-3 h-3 rounded-full ring-1 ring-white/35 transition-colors duration-300"
              style={{ backgroundColor: currentAccent.hex }}
            />
          </button>
        </nav>

        <div className="w-36 flex justify-end">
          <AnimatePresence>
            {scrolled && (
              <motion.a
                key="nav-download-cta"
                href={primaryUrl}
                initial={{ opacity: 0, y: -10, scale: 0.94 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -10, scale: 0.94 }}
                transition={{ type: 'spring', stiffness: 420, damping: 30 }}
                className="pointer-events-auto glass-pill rounded-full px-4 py-2 text-xs font-semibold flex items-center gap-1.5 hover:border-accent transition-colors"
                title={version}
              >
                <span>{t.nav.downloadCta}</span>
                <ArrowDown size={12} className="text-accent" />
              </motion.a>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* MOBILE CLEAN BAR + ANIMATED LIQUID GLASS DRAWER (< md) */}
      <div className="md:hidden pointer-events-auto flex flex-col gap-2">
        <div className="glass-pill rounded-full px-2.5 py-2 flex items-center justify-between gap-2">
          <a href="#" className="flex items-center gap-2 pl-1">
            <img src="/icon.png" alt="QBrowse" className="w-6 h-6 rounded-lg object-contain" />
            <span className="text-sm font-semibold tracking-tight">QBrowse</span>
          </a>

          <div className="flex items-center gap-1.5">
            <SpacePillSwitcher
              idPrefix="nav-mobile-lang"
              size="xs"
              value={lang}
              onChange={onSetLang}
              options={[
                { id: 'en', label: 'EN' },
                { id: 'pl', label: 'PL' }
              ]}
            />
            <button
              type="button"
              onClick={onToggleTheme}
              className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-white/10 transition-colors cursor-pointer"
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            >
              {theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((o) => !o)}
              className="w-8 h-8 rounded-full flex items-center justify-center border border-[var(--border)] bg-white/5 text-[var(--ink)] cursor-pointer"
              aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={mobileMenuOpen}
            >
              <AnimatePresence mode="wait">
                {mobileMenuOpen ? (
                  <motion.span
                    key="close"
                    initial={{ opacity: 0, rotate: -90, scale: 0.7 }}
                    animate={{ opacity: 1, rotate: 0, scale: 1 }}
                    exit={{ opacity: 0, rotate: 90, scale: 0.7 }}
                    transition={{ duration: 0.16 }}
                  >
                    <X size={15} />
                  </motion.span>
                ) : (
                  <motion.span
                    key="menu"
                    initial={{ opacity: 0, rotate: 90, scale: 0.7 }}
                    animate={{ opacity: 1, rotate: 0, scale: 1 }}
                    exit={{ opacity: 0, rotate: -90, scale: 0.7 }}
                    transition={{ duration: 0.16 }}
                  >
                    <Menu size={15} />
                  </motion.span>
                )}
              </AnimatePresence>
            </button>
          </div>
        </div>

        {/* Mobile Liquid Glass Drawer with real Enter + Exit animations */}
        <AnimatePresence>
          {mobileMenuOpen && (
            <motion.div
              key="mobile-glass-drawer"
              initial={{ opacity: 0, y: -14, scale: 0.96, filter: 'blur(10px)' }}
              animate={{ opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }}
              exit={{ opacity: 0, y: -14, scale: 0.96, filter: 'blur(10px)' }}
              transition={{ type: 'spring', stiffness: 380, damping: 32 }}
              className="glass-drawer rounded-3xl p-4 flex flex-col gap-3"
            >
              <div className="flex flex-col gap-1">
                {navLinks.map((link) => (
                  <button
                    key={link.id}
                    type="button"
                    onClick={() => jumpTo(link.id)}
                    className={`w-full text-left px-4 py-3 rounded-2xl text-sm font-medium transition-colors cursor-pointer ${
                      activeSection === link.id
                        ? 'bg-accent/20 text-accent border border-accent/40'
                        : 'text-[var(--ink)] hover:bg-white/5 border border-transparent'
                    }`}
                  >
                    {link.label}
                  </button>
                ))}
              </div>

              <div className="pt-3 border-t border-[var(--border)] flex items-center justify-between px-1">
                <span className="text-[11px] font-mono-meta text-[var(--ink-subtle)]">Accent</span>
                <div className="flex items-center gap-2">
                  {ACCENT_PRESETS.map((preset, idx) => (
                    <button
                      key={preset.hex}
                      type="button"
                      onClick={() => onSetAccentIdx(idx)}
                      aria-label={preset.name}
                      className={`w-6 h-6 rounded-full cursor-pointer transition-transform ${
                        idx === accentIdx ? 'scale-115 ring-2 ring-white/70' : 'opacity-70'
                      }`}
                      style={{ backgroundColor: preset.hex }}
                    />
                  ))}
                </div>
              </div>

              <a
                href={primaryUrl}
                onClick={() => setMobileMenuOpen(false)}
                className="cta-primary w-full rounded-2xl py-3 text-sm font-semibold flex items-center justify-center gap-2"
              >
                <span>{t.nav.downloadCta} ({version})</span>
                <ArrowDown size={14} />
              </a>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </header>
  );
}
