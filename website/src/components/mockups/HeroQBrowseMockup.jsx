import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Shield, Lock, Sparkles, Search, Plus, User, Layers, Ghost,
  Globe, Compass, Pin, Volume2, ArrowUpRight
} from 'lucide-react';
import SpacePillSwitcher from '../SpacePillSwitcher.jsx';

const SPACE_CONFIG = {
  personal: {
    color: '#d4bc94',
    label: 'Personal',
    url: 'qbrowse://home',
    greeting: 'Good afternoon',
    clock: '12:04',
    tabs: [
      { title: 'Design Inspiration', active: true, domain: 'are.na', audio: false },
      { title: 'QBrowse Architecture', active: false, domain: 'github.com', audio: false },
      { title: 'Ambient Focus Mix', active: false, domain: 'youtube.com', audio: true },
      { title: 'Weekend Notes', active: false, domain: 'local', audio: false }
    ],
    badge: 'Shield Active · 42 blocked'
  },
  work: {
    color: '#38bdf8',
    label: 'Work',
    url: 'github.com/Qu-Bi/QBrowse/pulls',
    greeting: 'Work Mode',
    clock: '12:04',
    tabs: [
      { title: 'PR #128 · Shield Nags', active: true, domain: 'github.com', audio: false },
      { title: 'CI Build Pipeline', active: false, domain: 'actions', audio: false },
      { title: 'Rust Core Docs', active: false, domain: 'docs.rs', audio: false },
      { title: 'Release Notes v1.6.7', active: false, domain: 'linear.app', audio: false }
    ],
    badge: 'GitHub Live · 3 reviews'
  },
  ghost: {
    color: '#a78bfa',
    label: 'Ghost',
    url: 'ghost://private-session',
    greeting: 'Zero trace',
    clock: '12:04',
    tabs: [
      { title: 'Private Search', active: true, domain: 'ram-only', audio: false },
      { title: 'Temp Tab #2', active: false, domain: 'no-cookies', audio: false }
    ],
    badge: 'RAM Only · No History'
  },
  tor: {
    color: '#34d399',
    label: 'Tor',
    url: 'tor://circuit-de-ch-is',
    greeting: 'Onion Circuit',
    clock: '12:04',
    tabs: [
      { title: 'SOCKS5h Exit Verify', active: true, domain: 'check.tor', audio: false },
      { title: 'Encrypted News', active: false, domain: '.onion', audio: false }
    ],
    badge: '3-Hop · DE → CH → IS'
  }
};

export default function HeroQBrowseMockup({ lang = 'en' }) {
  const [space, setSpace] = useState('personal');
  const meta = SPACE_CONFIG[space];

  const spaceOptions = [
    { id: 'personal', label: lang === 'pl' ? 'Osob.' : 'Personal', icon: User, color: '#d4bc94' },
    { id: 'work', label: lang === 'pl' ? 'Praca' : 'Work', icon: Layers, color: '#38bdf8' },
    { id: 'ghost', label: 'Ghost', icon: Ghost, color: '#a78bfa' },
    { id: 'tor', label: 'Tor', icon: Shield, color: '#34d399' }
  ];

  const searchPlaceholder =
    lang === 'pl' ? 'Szukaj prywatnie lub zapytaj AI…' : 'Search privately or ask local AI…';

  return (
    <div className="w-full overflow-hidden rounded-[1.15rem] bg-[#0a0c14]/75 text-[#f5f3ee] select-none border border-white/10">
      {/* DESKTOP BROWSER WINDOW (>= sm) */}
      <div className="hidden sm:flex aspect-[16/10] w-full overflow-hidden relative">
        {/* Background Wallpaper inside the window so inner sidebar actually blurs it */}
        <img
          src="/showcase/default-wallpaper.jpg"
          alt=""
          aria-hidden="true"
          className="absolute inset-0 w-full h-full object-cover opacity-90"
        />
        <motion.div
          animate={{
            background: `radial-gradient(55% 60% at 68% 45%, ${meta.color}33, transparent 72%), linear-gradient(180deg, rgba(8,10,16,0.22), rgba(8,10,16,0.68))`
          }}
          transition={{ duration: 0.45 }}
          className="absolute inset-0 pointer-events-none"
        />

        {/* Real Liquid Glass Floating Sidebar */}
        <aside className="relative z-10 w-56 lg:w-64 shrink-0 m-2.5 mr-0 rounded-2xl border border-white/15 bg-[#0e1019]/45 backdrop-blur-2xl flex flex-col p-3 gap-2.5 shadow-[0_12px_40px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.18)]">
          {/* Window traffic dots + version */}
          <div className="flex items-center justify-between px-1">
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-400/80" />
              <span className="w-2.5 h-2.5 rounded-full bg-amber-300/80" />
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400/80" />
            </div>
            <span className="text-[10px] font-mono-meta text-white/45">v1.6.7</span>
          </div>

          {/* Floating Omnibox inside sidebar */}
          <div className="rounded-xl border border-white/15 bg-white/[0.08] px-2.5 py-2 flex items-center gap-2 text-[11px] text-white/80">
            <Search size={12} style={{ color: meta.color }} className="shrink-0 transition-colors" />
            <AnimatePresence mode="wait">
              <motion.span
                key={meta.url}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.2 }}
                className="truncate font-mono-meta text-[10px]"
              >
                {meta.url}
              </motion.span>
            </AnimatePresence>
          </div>

          {/* Pinned Apps Grid */}
          <div className="grid grid-cols-3 gap-1.5">
            {[
              { icon: Globe, lbl: 'GH' },
              { icon: Compass, lbl: 'RD' },
              { icon: Pin, lbl: 'AI' }
            ].map(({ icon: PIcon, lbl }) => (
              <div
                key={lbl}
                className="h-9 rounded-xl border border-white/10 bg-white/[0.06] hover:bg-white/[0.12] transition-colors flex items-center justify-center gap-1 text-[10px] font-mono-meta text-white/80"
              >
                <PIcon size={11} style={{ color: meta.color }} />
                <span>{lbl}</span>
              </div>
            ))}
          </div>

          {/* Animated Tab List */}
          <div className="flex-1 flex flex-col gap-1 overflow-hidden pt-1">
            <AnimatePresence mode="wait">
              <motion.div
                key={space}
                initial={{ opacity: 0, x: -8 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 8 }}
                transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                className="flex flex-col gap-1"
              >
                {meta.tabs.map((tab) => (
                  <div
                    key={tab.title}
                    className={`px-2.5 py-2 rounded-xl text-[11px] flex items-center justify-between gap-2 border transition-colors ${
                      tab.active
                        ? 'bg-white/[0.12] text-white font-medium shadow-sm'
                        : 'border-transparent text-white/60 hover:bg-white/[0.05]'
                    }`}
                    style={tab.active ? { borderColor: `${meta.color}66` } : undefined}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-1.5 h-1.5 rounded-full shrink-0"
                        style={{ backgroundColor: tab.active ? meta.color : 'rgba(255,255,255,0.28)' }}
                      />
                      <span className="truncate">{tab.title}</span>
                    </div>
                    {tab.audio && <Volume2 size={11} style={{ color: meta.color }} className="shrink-0" />}
                  </div>
                ))}
              </motion.div>
            </AnimatePresence>
          </div>

          {/* Flagship Space Switcher at Sidebar bottom */}
          <div className="pt-2 border-t border-white/10">
            <div className="flex items-center justify-between gap-1 rounded-full bg-black/35 border border-white/10 p-1">
              {spaceOptions.map((opt) => {
                const Icon = opt.icon;
                const isAct = space === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setSpace(opt.id)}
                    aria-label={opt.label}
                    title={opt.label}
                    className="relative flex-1 h-7 rounded-full flex items-center justify-center cursor-pointer transition-colors"
                  >
                    {isAct && (
                      <motion.span
                        layoutId="hero-sidebar-space-pill"
                        transition={{ type: 'spring', stiffness: 440, damping: 32 }}
                        className="absolute inset-0 rounded-full"
                        style={{
                          backgroundColor: `${opt.color}2b`,
                          border: `1px solid ${opt.color}88`,
                          boxShadow: `0 2px 10px ${opt.color}38, inset 0 1px 0 rgba(255,255,255,0.2)`
                        }}
                      />
                    )}
                    <Icon
                      size={12}
                      className="relative z-10 transition-colors"
                      style={{ color: isAct ? opt.color : 'rgba(255,255,255,0.55)' }}
                    />
                  </button>
                );
              })}
            </div>
          </div>
        </aside>

        {/* Main Zen Workspace Canvas */}
        <div className="relative z-10 flex-1 flex flex-col items-center justify-center p-8 lg:p-12 text-center">
          <AnimatePresence mode="wait">
            <motion.div
              key={space}
              initial={{ opacity: 0, y: 12, scale: 0.97, filter: 'blur(6px)' }}
              animate={{ opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }}
              exit={{ opacity: 0, y: -12, scale: 0.97, filter: 'blur(6px)' }}
              transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
              className="flex flex-col items-center gap-3 w-full max-w-md"
            >
              <span
                className="text-[10px] font-mono-meta uppercase tracking-[0.24em] px-3 py-1 rounded-full border backdrop-blur-xl bg-black/25"
                style={{ borderColor: `${meta.color}55`, color: meta.color }}
              >
                {meta.label} · {meta.greeting}
              </span>

              <div className="font-serif-display text-6xl lg:text-8xl leading-none tracking-tight text-white drop-shadow-[0_8px_32px_rgba(0,0,0,0.4)]">
                {meta.clock}
              </div>

              <div className="w-full max-w-sm mt-2 rounded-2xl border border-white/20 bg-white/[0.10] backdrop-blur-2xl px-4 py-3.5 flex items-center justify-between text-xs text-white/85 shadow-[0_20px_50px_rgba(0,0,0,0.35),inset_0_1px_0_rgba(255,255,255,0.22)]">
                <span className="flex items-center gap-2 truncate">
                  <Sparkles size={13} style={{ color: meta.color }} className="shrink-0" />
                  <span className="truncate">{searchPlaceholder}</span>
                </span>
                <span className="px-1.5 py-0.5 rounded-md bg-white/15 text-[10px] font-mono-meta shrink-0">⌘K</span>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                <span className="px-3 py-1 rounded-full bg-black/35 border border-white/15 backdrop-blur-xl text-[10px] font-mono-meta text-emerald-300 flex items-center gap-1.5">
                  <Shield size={10} /> {meta.badge}
                </span>
                <span className="px-3 py-1 rounded-full bg-black/35 border border-white/15 backdrop-blur-xl text-[10px] font-mono-meta text-white/80 flex items-center gap-1.5">
                  <Lock size={10} style={{ color: meta.color }} /> Sec-GPC On
                </span>
              </div>
            </motion.div>
          </AnimatePresence>
        </div>

        {/* Floating Mini Corner Action */}
        <div className="absolute top-3.5 right-3.5 z-10 flex items-center gap-1.5">
          <div className="w-7 h-7 rounded-full border border-white/15 bg-black/30 backdrop-blur-xl flex items-center justify-center text-white/75">
            <Plus size={12} />
          </div>
          <div className="px-2.5 h-7 rounded-full border border-white/15 bg-black/30 backdrop-blur-xl flex items-center gap-1 text-[10px] font-mono-meta text-white/75">
            <span>Split</span>
            <ArrowUpRight size={10} style={{ color: meta.color }} />
          </div>
        </div>
      </div>

      {/* DEDICATED MOBILE SHOWCASE CARD (< sm) */}
      <div className="sm:hidden relative p-5 flex flex-col gap-4 overflow-hidden min-h-[290px]">
        <img
          src="/showcase/default-wallpaper.jpg"
          alt=""
          aria-hidden="true"
          className="absolute inset-0 w-full h-full object-cover opacity-85"
        />
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background: `radial-gradient(80% 70% at 50% 25%, ${meta.color}38, transparent 70%), linear-gradient(180deg, rgba(8,10,16,0.28), rgba(8,10,16,0.82))`
          }}
        />

        <div className="relative z-10 flex items-center justify-between text-[10px] font-mono-meta text-white/70">
          <span className="flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: meta.color }} />
            {meta.label}
          </span>
          <span className="text-emerald-300">{meta.badge}</span>
        </div>

        <AnimatePresence mode="wait">
          <motion.div
            key={space}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.22 }}
            className="relative z-10 my-auto text-center py-2"
          >
            <div className="font-serif-display text-6xl text-white leading-none">{meta.clock}</div>
            <div className="mt-3 rounded-2xl border border-white/20 bg-white/[0.12] backdrop-blur-2xl px-3.5 py-2.5 flex items-center gap-2 text-xs text-white/85">
              <Sparkles size={12} style={{ color: meta.color }} className="shrink-0" />
              <span className="truncate font-mono-meta text-[11px]">{meta.url}</span>
            </div>
          </motion.div>
        </AnimatePresence>

        <div className="relative z-10 overflow-x-auto no-scrollbar">
          <SpacePillSwitcher
            idPrefix="hero-mobile-space"
            size="xs"
            fullWidth
            value={space}
            onChange={setSpace}
            options={spaceOptions}
          />
        </div>
      </div>
    </div>
  );
}
