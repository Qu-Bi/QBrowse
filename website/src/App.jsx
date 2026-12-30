import React, { useEffect, useState } from 'react';
import { MotionConfig } from 'framer-motion';
import AmbientBackdrop from './components/AmbientBackdrop.jsx';
import Navbar, { ACCENT_PRESETS } from './components/Navbar.jsx';
import Hero from './components/Hero.jsx';
import StickyStory from './components/StickyStory.jsx';
import InteractiveShowcase from './components/InteractiveShowcase.jsx';
import FeatureBento from './components/FeatureBento.jsx';
import PrivacySection from './components/PrivacySection.jsx';
import DownloadSection from './components/DownloadSection.jsx';
import FaqSection from './components/FaqSection.jsx';
import Footer from './components/Footer.jsx';
import AccountPage from './pages/AccountPage.jsx';
import { TRANSLATIONS } from './i18n/translations.js';
import { useLatestRelease } from './hooks/useLatestRelease.js';

function isAccountRoute() {
  if (typeof window === 'undefined') return false;
  const p = window.location.pathname;
  const h = window.location.hash;
  const q = new URLSearchParams(window.location.search);
  return (
    /^\/account\/?$/i.test(p) ||
    /^\/auth\/action\/?$/i.test(p) ||
    /^#\/account\/?$/i.test(h) ||
    (q.has('mode') && q.has('oobCode'))
  );
}

export default function App() {
  const [route, setRoute] = useState(() => (isAccountRoute() ? 'account' : 'home'));

  const [lang, setLang] = useState(() => {
    try {
      const saved = localStorage.getItem('qbrowse_site_lang');
      if (saved === 'en' || saved === 'pl') return saved;
    } catch (_) {}
    if (typeof navigator !== 'undefined' && /^pl/i.test(navigator.language || '')) {
      return 'pl';
    }
    return 'en';
  });

  const [theme, setTheme] = useState(() => {
    try {
      const saved = localStorage.getItem('qbrowse_site_theme');
      if (saved === 'light' || saved === 'dark') return saved;
    } catch (_) {}
    return 'dark';
  });

  const [accentIdx, setAccentIdx] = useState(0);

  const release = useLatestRelease();
  const t = TRANSLATIONS[lang] || TRANSLATIONS.en;

  useEffect(() => {
    const syncRoute = () => setRoute(isAccountRoute() ? 'account' : 'home');
    window.addEventListener('popstate', syncRoute);
    window.addEventListener('hashchange', syncRoute);
    return () => {
      window.removeEventListener('popstate', syncRoute);
      window.removeEventListener('hashchange', syncRoute);
    };
  }, []);

  const navigateTo = (target) => {
    if (target === 'account') {
      window.history.pushState({}, '', '/account');
      setRoute('account');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      window.history.pushState({}, '', '/');
      setRoute('home');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  useEffect(() => {
    document.documentElement.lang = lang;
    try {
      localStorage.setItem('qbrowse_site_lang', lang);
    } catch (_) {}
  }, [lang]);

  useEffect(() => {
    const meta = document.querySelector('meta[name="color-scheme"]');
    if (meta) meta.setAttribute('content', theme);
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem('qbrowse_site_theme', theme);
    } catch (_) {}
  }, [theme]);

  useEffect(() => {
    const preset = ACCENT_PRESETS[accentIdx % ACCENT_PRESETS.length];
    document.documentElement.style.setProperty('--accent', preset.hex);
    document.documentElement.style.setProperty('--accent-rgb', preset.rgb);
    const lightInkMap = {
      '#d4bc94': '#8a6829',
      '#38bdf8': '#0369a1',
      '#34d399': '#047857',
      '#a78bfa': '#6d28d9',
      '#fb7185': '#be123c'
    };
    document.documentElement.style.setProperty(
      '--accent-ink',
      theme === 'light' ? lightInkMap[preset.hex] || preset.hex : preset.hex
    );
  }, [accentIdx, theme]);

  return (
    <MotionConfig reducedMotion="user">
      <div className="relative min-h-screen bg-[var(--bg)] text-[var(--ink)]">
        <AmbientBackdrop theme={theme} />

        <Navbar
          t={t}
          lang={lang}
          onSetLang={setLang}
          theme={theme}
          onToggleTheme={() => setTheme((cur) => (cur === 'dark' ? 'light' : 'dark'))}
          accentIdx={accentIdx}
          onSetAccentIdx={setAccentIdx}
          primaryUrl={release.primaryUrl}
          version={release.version}
          route={route}
          onNavigate={navigateTo}
        />

        {route === 'account' ? (
          <AccountPage lang={lang} onBack={() => navigateTo('home')} />
        ) : (
          <main className="relative z-10">
            <Hero
              t={t}
              lang={lang}
              primaryUrl={release.primaryUrl}
              version={release.version}
              detectedOS={release.detectedOS}
            />
            <StickyStory t={t} lang={lang} />
            <InteractiveShowcase t={t} />
            <FeatureBento t={t} />
            <PrivacySection t={t} repoUrl={release.repoUrl} />
            <DownloadSection
              t={t}
              version={release.version}
              urls={release.urls}
              detectedOS={release.detectedOS}
              releaseUrl={release.releaseUrl}
            />
            <FaqSection t={t} />
          </main>
        )}

        <Footer
          t={t}
          primaryUrl={release.primaryUrl}
          detectedOS={release.detectedOS}
          heroCtaForOs={t.hero.ctaForOs}
          onNavigateAccount={() => navigateTo('account')}
        />
      </div>
    </MotionConfig>
  );
}
