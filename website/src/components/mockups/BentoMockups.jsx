import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ShieldCheck, Fingerprint, Lock, Puzzle, Volume2, Sun, Moon,
  Smartphone, Layers, Search, Shield
} from 'lucide-react';

export function VaultMockup() {
  const [sec, setSec] = useState(22);

  useEffect(() => {
    const id = setInterval(() => setSec((s) => (s <= 1 ? 30 : s - 1)), 1000);
    return () => clearInterval(id);
  }, []);

  const radius = 14;
  const circ = 2 * Math.PI * radius;
  const offset = circ * (1 - sec / 30);

  return (
    <div className="w-full h-full min-h-[190px] rounded-2xl border border-[var(--border-strong)] bg-[#0c0e16]/75 backdrop-blur-2xl p-4 sm:p-5 text-[#f5f3ee] flex flex-col justify-between gap-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="w-7 h-7 rounded-lg bg-amber-400/15 border border-amber-300/40 flex items-center justify-center text-[#d4bc94]">
            <Lock size={13} />
          </span>
          <div>
            <div className="text-xs font-semibold">github.com</div>
            <div className="text-[10px] font-mono-meta text-white/45">qu@qubi.uk</div>
          </div>
        </div>
        <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/35 text-[9px] font-mono-meta text-emerald-300 flex items-center gap-1">
          <ShieldCheck size={10} /> AES-256-GCM
        </span>
      </div>

      {/* Live TOTP countdown ring */}
      <div className="rounded-xl border border-white/10 bg-white/[0.05] px-3.5 py-2.5 flex items-center justify-between">
        <div>
          <div className="text-[9px] font-mono-meta uppercase tracking-widest text-white/45">TOTP 2FA</div>
          <div className="text-lg font-mono-meta font-semibold tracking-[0.18em] text-[#d4bc94] tabular-nums">
            482 190
          </div>
        </div>
        <svg width="36" height="36" className="-rotate-90">
          <circle cx="18" cy="18" r={radius} stroke="rgba(255,255,255,0.12)" strokeWidth="3" fill="none" />
          <circle
            cx="18"
            cy="18"
            r={radius}
            stroke="#d4bc94"
            strokeWidth="3"
            fill="none"
            strokeDasharray={circ}
            strokeDashoffset={offset}
            strokeLinecap="round"
            style={{ transition: 'stroke-dashoffset 0.9s linear' }}
          />
        </svg>
      </div>

      <div className="flex items-center justify-between text-[10px] font-mono-meta text-white/55">
        <span className="flex items-center gap-1.5">
          <Fingerprint size={12} className="text-[#d4bc94]" /> Windows Hello · Passkey
        </span>
        <span className="text-emerald-300">Brotli Sync</span>
      </div>
    </div>
  );
}

export function TorrentMockup() {
  return (
    <div className="w-full h-full min-h-[190px] rounded-2xl border border-[var(--border-strong)] bg-[#0c0e16]/75 backdrop-blur-2xl p-4 sm:p-5 text-[#f5f3ee] flex flex-col justify-between gap-3">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-xs font-semibold truncate">ubuntu-24.04.2-desktop-amd64.iso</div>
          <div className="text-[10px] font-mono-meta text-white/45">5.8 GB · 46 peers · DHT</div>
        </div>
        <span className="text-xs font-mono-meta font-semibold text-[#34d399] shrink-0">24.8 MB/s</span>
      </div>

      {/* Throughput sparkline curve */}
      <div className="relative h-16 w-full overflow-hidden rounded-xl bg-white/[0.03] border border-white/10">
        <svg viewBox="0 0 320 64" preserveAspectRatio="none" className="w-full h-full">
          <defs>
            <linearGradient id="qb-spark" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#34d399" stopOpacity="0.45" />
              <stop offset="100%" stopColor="#34d399" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path
            d="M0,52 L28,44 L56,48 L88,30 L118,34 L148,18 L178,24 L210,12 L242,20 L274,10 L320,14 L320,64 L0,64 Z"
            fill="url(#qb-spark)"
          />
          <path
            d="M0,52 L28,44 L56,48 L88,30 L118,34 L148,18 L178,24 L210,12 L242,20 L274,10 L320,14"
            fill="none"
            stroke="#34d399"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>

      <div className="space-y-1.5">
        <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
          <div className="h-full w-[82%] rounded-full bg-gradient-to-r from-[#34d399] to-[#38bdf8]" />
        </div>
        <div className="flex justify-between text-[10px] font-mono-meta text-white/50">
          <span>librqbit native</span>
          <span>82% · ETA 38s</span>
        </div>
      </div>
    </div>
  );
}

export function ExtensionsMockup() {
  const [items, setItems] = useState([
    { name: 'uBlock Origin Lite', type: 'MV3', on: true, color: '#34d399' },
    { name: 'SponsorBlock.user.js', type: 'GM_*', on: true, color: '#d4bc94' },
    { name: 'Custom Dark Tweaks', type: 'CSS', on: false, color: '#a78bfa' }
  ]);

  const toggle = (idx) => {
    setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, on: !it.on } : it)));
  };

  return (
    <div className="w-full h-full min-h-[190px] rounded-2xl border border-[var(--border-strong)] bg-[#0c0e16]/75 backdrop-blur-2xl p-4 sm:p-5 text-[#f5f3ee] flex flex-col justify-between gap-2">
      <div className="flex items-center justify-between mb-1">
        <span className="text-[10px] font-mono-meta uppercase tracking-widest text-white/50 flex items-center gap-1.5">
          <Puzzle size={11} className="text-[#d4bc94]" /> Chrome Web Store + Native
        </span>
        <span className="text-[9px] font-mono-meta text-emerald-300">
          {items.filter((i) => i.on).length} active
        </span>
      </div>

      {items.map((item, idx) => (
        <button
          key={item.name}
          type="button"
          onClick={() => toggle(idx)}
          className="w-full rounded-xl border border-white/10 bg-white/[0.04] hover:bg-white/[0.08] px-3 py-2.5 flex items-center justify-between gap-3 cursor-pointer transition-colors"
        >
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: item.on ? item.color : 'rgba(255,255,255,0.2)' }} />
            <span className="text-xs font-medium truncate">{item.name}</span>
            <span className="text-[9px] font-mono-meta px-1.5 py-0.5 rounded bg-white/10 text-white/60 shrink-0">
              {item.type}
            </span>
          </div>

          <span
            className="w-9 h-5 rounded-full p-0.5 flex items-center transition-colors shrink-0"
            style={{ backgroundColor: item.on ? item.color : 'rgba(255,255,255,0.16)' }}
          >
            <motion.span
              layout
              transition={{ type: 'spring', stiffness: 520, damping: 32 }}
              className={`w-4 h-4 rounded-full bg-white shadow ${item.on ? 'ml-auto' : 'mr-auto'}`}
            />
          </span>
        </button>
      ))}
    </div>
  );
}

export function SmartDarkMockup() {
  const [split, setSplit] = useState(50);

  return (
    <div className="relative w-full h-full min-h-[210px] rounded-2xl border border-[var(--border-strong)] overflow-hidden select-none shadow-lg">
      {/* Bright Original Website */}
      <div className="absolute inset-0 bg-[#f7f7f5] text-[#18181b] p-4 flex flex-col justify-between gap-2.5">
        <div className="flex items-center justify-between text-[10px] font-mono-meta text-zinc-500 border-b border-zinc-200 pb-2">
          <span className="flex items-center gap-1.5 font-semibold text-zinc-700">
            <Sun size={11} className="text-amber-500" /> Original
          </span>
          <span className="px-2 py-0.5 rounded bg-zinc-200/70 text-[9px]">article.dev</span>
        </div>

        <div className="grid grid-cols-12 gap-3 items-center my-auto">
          <div className="col-span-7 space-y-1.5">
            <div className="font-serif-display text-lg sm:text-xl leading-tight text-zinc-900">
              Quiet software endures
            </div>
            <p className="text-[10.5px] text-zinc-600 leading-snug">
              Smart Dark detects native dark sites and protects images from harsh inversion.
            </p>
            <div className="inline-block mt-1 px-2 py-0.5 rounded bg-zinc-900/5 border border-zinc-200 text-[9px] font-mono-meta text-zinc-700">
              prefers-color-scheme
            </div>
          </div>
          <div className="col-span-5 aspect-[4/3] rounded-xl overflow-hidden border border-zinc-200 shadow-xs">
            <img
              src="/showcase/default-wallpaper.jpg"
              alt="Preserved media artwork"
              className="w-full h-full object-cover"
            />
          </div>
        </div>
      </div>

      {/* Clipped Smart Dark Reader View */}
      <div
        className="absolute inset-0 bg-[#0d1018] text-[#f5f3ee] p-4 flex flex-col justify-between gap-2.5 pointer-events-none"
        style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }}
      >
        <div className="flex items-center justify-between text-[10px] font-mono-meta text-[#d4bc94] border-b border-white/10 pb-2">
          <span className="flex items-center gap-1.5 font-semibold">
            <Moon size={11} /> Smart Dark
          </span>
          <span className="px-2 py-0.5 rounded bg-white/10 text-[9px] text-white/75">article.dev</span>
        </div>

        <div className="grid grid-cols-12 gap-3 items-center my-auto">
          <div className="col-span-7 space-y-1.5">
            <div className="font-serif-display text-lg sm:text-xl leading-tight text-white">
              Quiet software endures
            </div>
            <p className="text-[10.5px] text-white/70 leading-snug">
              Smart Dark detects native dark sites and protects images from harsh inversion.
            </p>
            <div className="inline-block mt-1 px-2 py-0.5 rounded bg-[#d4bc94]/15 border border-[#d4bc94]/35 text-[9px] font-mono-meta text-[#d4bc94]">
              prefers-color-scheme
            </div>
          </div>
          <div className="col-span-5 aspect-[4/3] rounded-xl overflow-hidden border border-white/15 shadow-xs">
            <img
              src="/showcase/default-wallpaper.jpg"
              alt="Preserved media artwork"
              className="w-full h-full object-cover"
            />
          </div>
        </div>
      </div>

      {/* Tactile Liquid Glass Wipe Handle */}
      <div
        className="absolute inset-y-0 w-0.5 bg-[#d4bc94] shadow-[0_0_16px_rgba(212,188,148,0.85)] pointer-events-none flex items-center justify-center"
        style={{ left: `${split}%` }}
      >
        <div className="w-7 h-7 rounded-full bg-[#0e1019]/85 border border-[#d4bc94] text-[#d4bc94] shadow-lg flex items-center justify-center text-[10px] font-bold">
          ↔
        </div>
      </div>

      <input
        type="range"
        min={10}
        max={90}
        value={split}
        onChange={(e) => setSplit(Number(e.target.value))}
        aria-label="Compare Original and Smart Dark mode"
        className="absolute inset-0 w-full h-full opacity-0 cursor-ew-resize"
      />
    </div>
  );
}

export function ReaderMockup() {
  return (
    <div className="w-full h-full min-h-[190px] rounded-2xl border border-[var(--border-strong)] bg-[#0c0e16]/75 backdrop-blur-2xl p-4 sm:p-5 text-[#f5f3ee] flex flex-col justify-between gap-3">
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-mono-meta uppercase tracking-widest text-white/45">
          Reader · 4 min read
        </span>
        <div className="flex items-center gap-1 px-2 py-1 rounded-full bg-white/10 border border-white/10 text-[10px] font-mono-meta text-[#d4bc94]">
          <Volume2 size={10} />
          {[0, 0.15, 0.3, 0.45].map((delay, i) => (
            <span
              key={i}
              className="wave-bar w-0.5 h-2.5 rounded-full bg-[#d4bc94]"
              style={{ animationDelay: `${delay}s` }}
            />
          ))}
        </div>
      </div>

      <p className="font-serif-display text-lg sm:text-xl leading-snug text-white/90">
        “A calm browser removes noise so{' '}
        <mark className="bg-[#d4bc94]/30 text-[#f5f3ee] px-1 rounded">
          only the words worth keeping
        </mark>{' '}
        stay on screen.”
      </p>

      <div className="rounded-xl border border-[#d4bc94]/40 bg-[#d4bc94]/10 px-3 py-2 text-[11px] text-white/80 flex items-center justify-between">
        <span className="truncate">Sticky note: Great line for launch post</span>
        <span className="text-[9px] font-mono-meta text-[#d4bc94] shrink-0 ml-2">SAVED</span>
      </div>
    </div>
  );
}

export function AndroidMockup() {
  return (
    <div className="w-full h-full min-h-[190px] flex items-end justify-center pt-2 overflow-hidden">
      <div className="relative w-44 sm:w-48 h-48 rounded-t-[2rem] border-2 border-b-0 border-white/25 bg-[#0a0c14] overflow-hidden shadow-[0_-10px_40px_rgba(0,0,0,0.5)] flex flex-col justify-between p-3">
        <img
          src="/showcase/default-wallpaper.jpg"
          alt=""
          aria-hidden="true"
          className="absolute inset-0 w-full h-full object-cover opacity-80"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#090a0f]/85 via-transparent to-[#090a0f]/35" />

        {/* Speaker notch */}
        <div className="relative z-10 w-12 h-1 rounded-full bg-white/30 mx-auto" />

        {/* Floating Haze glass card */}
        <div className="relative z-10 text-center my-auto text-white">
          <div className="font-serif-display text-3xl leading-none">12:04</div>
          <div className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-black/40 border border-white/15 backdrop-blur-md text-[8px] font-mono-meta text-emerald-300">
            <Shield size={8} /> QSync · Rust JNI
          </div>
        </div>

        {/* Liquid Glass bottom omnibox pill */}
        <div className="relative z-10 rounded-full border border-white/20 bg-white/[0.12] backdrop-blur-xl px-2.5 py-1.5 flex items-center justify-between text-[9px] text-white/85">
          <span className="flex items-center gap-1"><Search size={9} className="text-[#d4bc94]" /> Search</span>
          <span className="flex items-center gap-1 text-[#d4bc94]"><Layers size={9} /> 4</span>
        </div>
      </div>
    </div>
  );
}
