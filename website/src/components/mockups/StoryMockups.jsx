import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { Layers, Sparkles, Shield, Lock, Globe, Columns2, Grid2x2 } from 'lucide-react';

export function StorySpaceMockup() {
  return (
    <div className="relative w-full aspect-[16/10] rounded-[1.15rem] overflow-hidden p-5 sm:p-7 flex flex-col justify-between">
      <img
        src="/showcase/default-wallpaper.jpg"
        alt=""
        aria-hidden="true"
        onError={(e) => { e.currentTarget.style.display = 'none'; }}
        className="absolute inset-0 w-full h-full object-cover opacity-55"
      />
      <div className="relative z-10 flex items-center justify-between gap-2">
        <span className="px-2.5 py-1 rounded-full bg-black/35 border border-white/15 backdrop-blur-xl text-[10px] font-mono-meta text-accent flex items-center gap-1.5">
          <Layers size={11} /> ORGANIZED SPACES
        </span>
        <span className="text-[10px] font-mono-meta text-white/60">tabs · notes · ephemeral</span>
      </div>

      {/* Layered Floating Glass Space Cards */}
      <div className="relative z-10 grid grid-cols-2 gap-3 my-auto pt-4">
        {[
          { name: 'Personal', jar: 'Tabs · Folders · Notes', tag: 'QSync E2EE', color: '#d4bc94', icon: Globe },
          { name: 'Work', jar: 'GitHub Work Mode', tag: 'Shared profile', color: '#38bdf8', icon: Layers },
          { name: 'Ghost', jar: 'memory:ghost', tag: 'Wiped on close', color: '#a78bfa', icon: Lock },
          { name: 'Tor', jar: 'socks5h://tor', tag: '3-hop Onion', color: '#34d399', icon: Shield }
        ].map((card, i) => {
          const Icon = card.icon;
          return (
            <motion.div
              key={card.name}
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.06, duration: 0.35 }}
              whileHover={{ y: -3, scale: 1.02 }}
              className="rounded-2xl border border-white/15 bg-[#0e1019]/55 backdrop-blur-2xl p-3.5 sm:p-4 text-white shadow-[0_14px_34px_rgba(0,0,0,0.4),inset_0_1px_0_rgba(255,255,255,0.16)]"
            >
              <div className="flex items-center justify-between mb-2">
                <span
                  className="w-7 h-7 rounded-lg flex items-center justify-center border"
                  style={{ backgroundColor: `${card.color}22`, borderColor: `${card.color}55`, color: card.color }}
                >
                  <Icon size={13} />
                </span>
                <span className="text-[9px] font-mono-meta px-2 py-0.5 rounded-full bg-white/10 text-white/75">
                  {card.tag}
                </span>
              </div>
              <div className="text-sm font-semibold">{card.name}</div>
              <div className="text-[10px] font-mono-meta text-white/45 mt-0.5 truncate">{card.jar}</div>
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}

export function StorySplitMockup() {
  const [focused, setFocused] = useState(1);

  return (
    <div className="relative w-full aspect-[16/10] rounded-[1.15rem] overflow-hidden p-5 sm:p-7 flex flex-col justify-between">
      <img
        src="/showcase/default-wallpaper.jpg"
        alt=""
        aria-hidden="true"
        onError={(e) => { e.currentTarget.style.display = 'none'; }}
        className="absolute inset-0 w-full h-full object-cover opacity-50"
      />
      <div className="relative z-10 flex items-center justify-between">
        <span className="px-2.5 py-1 rounded-full bg-black/35 border border-white/15 backdrop-blur-xl text-[10px] font-mono-meta text-accent flex items-center gap-1.5">
          <Grid2x2 size={11} /> SPLIT & CTRL+TAB CAROUSEL
        </span>
        <span className="px-2 py-0.5 rounded bg-black/40 border border-white/15 text-[10px] font-mono-meta text-white/75">
          Tab Map · ⌘E
        </span>
      </div>

      {/* Real-feeling Split + Hoverable Card Carousel */}
      <div className="relative z-10 flex items-center justify-center gap-2.5 sm:gap-3 my-auto pt-4">
        {[
          { idx: 0, title: 'Docs', url: 'docs.rs/adblock', icon: Columns2, color: '#38bdf8' },
          { idx: 1, title: 'QBrowse UI', url: 'localhost:5173', icon: Sparkles, color: '#d4bc94' },
          { idx: 2, title: 'PR #128', url: 'github.com/Qu-Bi', icon: Layers, color: '#34d399' }
        ].map((card) => {
          const isAct = focused === card.idx;
          const Icon = card.icon;
          return (
            <motion.button
              key={card.title}
              type="button"
              onClick={() => setFocused(card.idx)}
              animate={{
                scale: isAct ? 1.05 : 0.9,
                opacity: isAct ? 1 : 0.65,
                y: isAct ? -4 : 6
              }}
              transition={{ type: 'spring', stiffness: 360, damping: 28 }}
              className="flex-1 min-w-0 aspect-[4/3] rounded-2xl border bg-[#0e1019]/65 backdrop-blur-2xl p-3 sm:p-4 text-left text-white cursor-pointer flex flex-col justify-between shadow-2xl"
              style={{
                borderColor: isAct ? card.color : 'rgba(255,255,255,0.14)',
                boxShadow: isAct ? `0 20px 45px ${card.color}2e, inset 0 1px 0 rgba(255,255,255,0.22)` : undefined
              }}
            >
              <div className="flex items-center justify-between">
                <Icon size={14} style={{ color: card.color }} />
                <span className="text-[9px] font-mono-meta text-white/45">#{card.idx + 1}</span>
              </div>
              <div>
                <div className="text-xs sm:text-sm font-semibold truncate">{card.title}</div>
                <div className="text-[10px] font-mono-meta text-white/45 truncate mt-0.5">{card.url}</div>
              </div>
            </motion.button>
          );
        })}
      </div>
    </div>
  );
}

export function StoryGlassMockup({ lang = 'en' }) {
  const [blurPx, setBlurPx] = useState(24);

  return (
    <div className="relative w-full aspect-[16/10] rounded-[1.15rem] overflow-hidden p-5 sm:p-7 flex flex-col justify-center items-center">
      <img
        src="/showcase/default-wallpaper.jpg"
        alt=""
        aria-hidden="true"
        onError={(e) => { e.currentTarget.style.display = 'none'; }}
        className="absolute inset-0 w-full h-full object-cover"
      />

      {/* Live Refraction Test Card */}
      <div
        className="relative z-10 w-full max-w-sm rounded-3xl border border-white/25 p-5 sm:p-6 text-white shadow-[0_24px_60px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.28)] space-y-4"
        style={{
          backgroundColor: 'rgba(14, 16, 26, 0.36)',
          backdropFilter: `blur(${blurPx}px) saturate(190%)`,
          WebkitBackdropFilter: `blur(${blurPx}px) saturate(190%)`
        }}
      >
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold flex items-center gap-2">
            <Sparkles size={14} className="text-accent" />
            {lang === 'pl' ? 'Silnik Liquid Glass' : 'Liquid Glass Engine'}
          </span>
          <span className="text-[11px] font-mono-meta text-accent tabular-nums">
            {blurPx}px blur
          </span>
        </div>

        <input
          type="range"
          min={4}
          max={40}
          value={blurPx}
          onChange={(e) => setBlurPx(Number(e.target.value))}
          aria-label={lang === 'pl' ? 'Poziom rozmycia Liquid Glass' : 'Liquid Glass blur intensity'}
          className="w-full glass-range"
        />

        <div className="flex items-center justify-between text-[10px] font-mono-meta text-white/70">
          <span>Eco · Balanced · Ultra</span>
          <span className="text-emerald-300">Compositor 60 FPS</span>
        </div>
      </div>
    </div>
  );
}
