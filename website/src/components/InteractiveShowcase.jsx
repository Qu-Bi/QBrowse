import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Layers, Shield, Sparkles, RefreshCw, ArrowRight, Columns2, Grid2x2, Square,
  GitPullRequest, CheckCircle2, FileCode2, Lock, Volume2, BookOpen, Globe
} from 'lucide-react';
import SpacePillSwitcher from './SpacePillSwitcher.jsx';
import { useAnimatedCounter, useRevealOnScroll } from '../hooks/useRevealOnScroll.js';

const TOR_CIRCUITS = [
  ['Frankfurt (DE)', 'Zurich (CH)', 'Reykjavik (IS)'],
  ['Amsterdam (NL)', 'Stockholm (SE)', 'Helsinki (FI)'],
  ['Vienna (AT)', 'Warsaw (PL)', 'Oslo (NO)']
];

function SpacePaneContent({ space, paneIndex, accent }) {
  if (space === 'personal') {
    if (paneIndex === 1) {
      return (
        <div className="space-y-2 mt-3">
          <div className="flex items-center gap-1.5 text-[10px] font-mono-meta text-white/55">
            <BookOpen size={11} style={{ color: accent }} />
            <span>Reader · qbrowse.app</span>
          </div>
          <div className="font-serif-display text-lg leading-tight">The Architecture of Quiet Tools</div>
          <div className="space-y-1.5 pt-1">
            <div className="h-1.5 w-11/12 rounded-full bg-white/15" />
            <div className="h-1.5 w-4/5 rounded-full" style={{ backgroundColor: `${accent}55` }} />
            <div className="h-1.5 w-2/3 rounded-full bg-white/10" />
          </div>
        </div>
      );
    }
    if (paneIndex === 2) {
      return (
        <div className="space-y-2.5 mt-3">
          <div className="flex items-center justify-between text-[10px] font-mono-meta text-white/55">
            <span className="flex items-center gap-1.5">
              <Volume2 size={11} style={{ color: accent }} /> Focus Tape
            </span>
            <span>2:14 / 4:02</span>
          </div>
          <div className="flex items-end gap-1 h-8">
            {[0.4, 0.75, 0.55, 0.9, 0.45, 0.85, 0.6, 0.95, 0.5, 0.7].map((h, i) => (
              <span
                key={i}
                className="wave-bar flex-1 rounded-full"
                style={{
                  height: `${h * 100}%`,
                  backgroundColor: i < 6 ? accent : 'rgba(255,255,255,0.18)',
                  animationDelay: `${i * 0.08}s`
                }}
              />
            ))}
          </div>
        </div>
      );
    }
    if (paneIndex === 3) {
      return (
        <div className="space-y-1.5 mt-3">
          <div className="text-[10px] font-mono-meta" style={{ color: accent }}>Quick Notes</div>
          <div className="text-xs text-white/80 leading-snug">• Weekend trip checklist</div>
          <div className="text-xs text-white/60 leading-snug">• Sync reading list to Android</div>
        </div>
      );
    }
    return (
      <div className="space-y-1.5 mt-3">
        <div className="text-[10px] font-mono-meta text-white/50">Reading List</div>
        <div className="text-xs text-white/80 truncate">Designing calm software</div>
        <div className="text-[10px] font-mono-meta" style={{ color: accent }}>Saved · Offline</div>
      </div>
    );
  }

  if (space === 'work') {
    if (paneIndex === 1) {
      return (
        <div className="space-y-2 mt-3">
          <div className="flex items-center justify-between text-[10px] font-mono-meta">
            <span className="flex items-center gap-1.5 text-white/75">
              <GitPullRequest size={11} style={{ color: accent }} /> PR #128 · Shield Nags
            </span>
            <span className="text-emerald-400">Open</span>
          </div>
          <div className="flex items-center gap-2 text-[10px] font-mono-meta">
            <span className="text-emerald-400">+142</span>
            <span className="text-rose-400">-18</span>
            <div className="flex-1 h-1.5 rounded-full bg-white/10 overflow-hidden flex">
              <span className="h-full w-4/5 bg-emerald-400" />
              <span className="h-full w-1/5 bg-rose-400" />
            </div>
          </div>
          <div className="text-[11px] text-white/65">Ready to review · browserNagRules.cjs</div>
        </div>
      );
    }
    if (paneIndex === 2) {
      return (
        <div className="space-y-2 mt-3">
          <div className="flex items-center justify-between text-[10px] font-mono-meta">
            <span className="flex items-center gap-1.5 text-emerald-400">
              <CheckCircle2 size={11} /> CI · test:unit
            </span>
            <span className="text-white/50">2.1s</span>
          </div>
          <div className="text-xs font-semibold text-white/90">13 / 13 suites passed</div>
          <div className="text-[10px] font-mono-meta text-white/50 truncate">i18n · shield · sync · perf</div>
        </div>
      );
    }
    if (paneIndex === 3) {
      return (
        <div className="space-y-1.5 mt-3">
          <div className="flex items-center gap-1.5 text-[10px] font-mono-meta" style={{ color: accent }}>
            <FileCode2 size={11} /> docs.rs
          </div>
          <div className="text-xs font-mono-meta text-white/85 truncate">qbrowse_shield::Engine</div>
          <div className="text-[10px] text-white/55">DFA matching · CNAME resolver</div>
        </div>
      );
    }
    return (
      <div className="space-y-1.5 mt-3">
        <div className="text-[10px] font-mono-meta text-white/50">Linear Sprint</div>
        <div className="text-xs font-semibold text-white/85">QBrowse v1.7 Launch</div>
        <div className="h-1.5 rounded-full bg-white/10 overflow-hidden mt-1">
          <div className="h-full w-3/4 rounded-full" style={{ backgroundColor: accent }} />
        </div>
      </div>
    );
  }

  if (space === 'ghost') {
    if (paneIndex === 1) {
      return (
        <div className="space-y-2 mt-3">
          <div className="flex items-center gap-1.5 text-[10px] font-mono-meta" style={{ color: accent }}>
            <Lock size={11} /> Ephemeral Search
          </div>
          <div className="rounded-lg border border-white/10 bg-white/[0.05] px-2.5 py-1.5 text-[11px] font-mono-meta text-white/75 truncate">
            privacy-first browser rust
          </div>
          <div className="text-[10px] font-mono-meta text-white/50">0 cookies · 0 history saved</div>
        </div>
      );
    }
    return (
      <div className="space-y-2 mt-3">
        <div className="text-[10px] font-mono-meta text-white/55">Session Monitor</div>
        <div className="text-xs font-semibold" style={{ color: accent }}>RAM-Only Partition</div>
        <div className="text-[10px] text-white/60">Auto-wiped immediately when you close the tab.</div>
      </div>
    );
  }

  // Tor space
  if (paneIndex === 1) {
    return (
      <div className="space-y-2 mt-3">
        <div className="flex items-center gap-1.5 text-[10px] font-mono-meta" style={{ color: accent }}>
          <Shield size={11} /> Live 3-Hop Circuit
        </div>
        <div className="flex items-center justify-between text-[10px] font-mono-meta text-white/80">
          <span>DE</span>
          <span className="h-px flex-1 mx-2 bg-emerald-400/40" />
          <span>CH</span>
          <span className="h-px flex-1 mx-2 bg-emerald-400/40" />
          <span className="text-emerald-300 font-semibold">IS</span>
        </div>
        <div className="text-[10px] font-mono-meta text-white/50">SOCKS5h · DNS over Tor</div>
      </div>
    );
  }
  return (
    <div className="space-y-2 mt-3">
      <div className="flex items-center gap-1.5 text-[10px] font-mono-meta text-white/55">
        <Globe size={11} style={{ color: accent }} /> Exit Verify
      </div>
      <div className="text-xs font-semibold text-emerald-300">Tor Network Verified</div>
      <div className="text-[10px] font-mono-meta text-white/50">No WebRTC or DNS leaks</div>
    </div>
  );
}

export default function InteractiveShowcase({ t }) {
  const [activeTab, setActiveTab] = useState('spaces');
  const [selectedSpace, setSelectedSpace] = useState('personal');
  const [splitMode, setSplitMode] = useState('split2');
  const [circuitIdx, setCircuitIdx] = useState(0);
  const [selectedModel, setSelectedModel] = useState('gemma');
  const [streamedLen, setStreamedLen] = useState(999);

  const [sectionRef, visible] = useRevealOnScroll({ threshold: 0.16 });
  const blockedCount = useAnimatedCounter(14820, visible && activeTab === 'shield', 950);
  const nagsCount = useAnimatedCounter(319, visible && activeTab === 'shield', 850);
  const cnameCount = useAnimatedCounter(84, visible && activeTab === 'shield', 800);

  const fullResponse = t.interactive.ai.responses[selectedModel] || '';

  useEffect(() => {
    if (activeTab !== 'ai') return;
    setStreamedLen(0);
    const id = setInterval(() => {
      setStreamedLen((len) => {
        if (len >= fullResponse.length) {
          clearInterval(id);
          return fullResponse.length;
        }
        return len + 5;
      });
    }, 18);
    return () => clearInterval(id);
  }, [activeTab, selectedModel, fullResponse]);

  const spacePalette = {
    personal: { color: '#d4bc94', label: t.interactive.spaces.personal },
    work: { color: '#38bdf8', label: t.interactive.spaces.work },
    ghost: { color: '#a78bfa', label: t.interactive.spaces.ghost },
    tor: { color: '#34d399', label: t.interactive.spaces.tor }
  };

  const activeSpaceMeta = spacePalette[selectedSpace];
  const currentCircuit = TOR_CIRCUITS[circuitIdx % TOR_CIRCUITS.length];

  return (
    <section
      id="interactive"
      ref={sectionRef}
      className="relative z-10 max-w-6xl mx-auto px-4 sm:px-6 py-16 md:py-24"
    >
      <motion.div
        initial={{ opacity: 0, y: 24 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: false, amount: 0.2 }}
        transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
        className="flex flex-col lg:flex-row lg:items-end justify-between gap-5 mb-8"
      >
        <div>
          <p className="font-mono-meta text-[11px] uppercase tracking-[0.2em] text-accent mb-3">
            {t.interactive.eyebrow}
          </p>
          <h2 className="font-serif-display text-4xl sm:text-5xl leading-tight">
            {t.interactive.heading}
          </h2>
        </div>

        <div className="w-full lg:w-auto max-w-full">
          <SpacePillSwitcher
            idPrefix="interactive-main-tabs"
            size="sm"
            fullWidth
            className="w-full lg:w-auto"
            value={activeTab}
            onChange={setActiveTab}
            options={[
              { id: 'spaces', label: t.interactive.tabs.spaces, shortLabel: t.interactive.tabs.spacesShort, icon: Layers },
              { id: 'shield', label: t.interactive.tabs.shield, shortLabel: t.interactive.tabs.shieldShort, icon: Shield },
              { id: 'ai', label: t.interactive.tabs.ai, shortLabel: t.interactive.tabs.aiShort, icon: Sparkles }
            ]}
          />
        </div>
      </motion.div>

      <div className="glass-frame rounded-[1.75rem] p-5 sm:p-8 md:p-10 min-h-[360px] overflow-hidden">
        <AnimatePresence mode="wait">
          {activeTab === 'spaces' && (
            <motion.div
              key="tab-spaces"
              initial={{ opacity: 0, y: 16, filter: 'blur(6px)' }}
              animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
              exit={{ opacity: 0, y: -16, filter: 'blur(6px)' }}
              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
              className="space-y-5"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3">
                <div className="w-full sm:w-auto">
                  <SpacePillSwitcher
                    idPrefix="interactive-space-select"
                    size="sm"
                    fullWidth
                    className="w-full sm:w-auto"
                    value={selectedSpace}
                    onChange={setSelectedSpace}
                    options={Object.entries(spacePalette).map(([id, meta]) => ({
                      id,
                      label: meta.label,
                      color: meta.color,
                      dot: true
                    }))}
                  />
                </div>

                <div className="w-full sm:w-auto self-start sm:self-auto">
                  <SpacePillSwitcher
                    idPrefix="interactive-split-mode"
                    size="xs"
                    fullWidth
                    className="w-full sm:w-auto"
                    value={splitMode}
                    onChange={setSplitMode}
                    options={[
                      { id: 'single', label: t.interactive.spaces.single, shortLabel: t.interactive.spaces.singleShort, icon: Square },
                      { id: 'split2', label: t.interactive.spaces.split2, shortLabel: t.interactive.spaces.split2Short, icon: Columns2 },
                      { id: 'quad', label: t.interactive.spaces.quad, shortLabel: t.interactive.spaces.quadShort, icon: Grid2x2 }
                    ]}
                  />
                </div>
              </div>

              <motion.div
                layout
                className={`grid gap-3 min-h-[220px] sm:min-h-[250px] ${
                  splitMode === 'single'
                    ? 'grid-cols-1'
                    : splitMode === 'split2'
                      ? 'grid-cols-1 sm:grid-cols-2'
                      : 'grid-cols-1 sm:grid-cols-2'
                }`}
              >
                <AnimatePresence mode="popLayout">
                  {(splitMode === 'single' ? [1] : splitMode === 'split2' ? [1, 2] : [1, 2, 3, 4]).map((n) => (
                    <motion.div
                      key={`${selectedSpace}-${splitMode}-${n}`}
                      layout
                      initial={{ opacity: 0, scale: 0.94 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.94 }}
                      transition={{ type: 'spring', stiffness: 360, damping: 28 }}
                      className="rounded-2xl border p-4 flex flex-col justify-between text-[#f5f3ee] backdrop-blur-xl shadow-lg"
                      style={{
                        borderColor: n === 1 ? activeSpaceMeta.color : 'rgba(255,255,255,0.12)',
                        background:
                          n === 1
                            ? `linear-gradient(135deg, ${activeSpaceMeta.color}24, rgba(14,16,26,0.72))`
                            : 'rgba(14,16,26,0.62)'
                      }}
                    >
                      <div className="flex items-center justify-between text-[10px] font-mono-meta text-white/45">
                        <span>{activeSpaceMeta.label} · Pane {n}</span>
                        <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: activeSpaceMeta.color }} />
                      </div>
                      <SpacePaneContent space={selectedSpace} paneIndex={n} accent={activeSpaceMeta.color} />
                    </motion.div>
                  ))}
                </AnimatePresence>
              </motion.div>

              <p className="text-xs text-[var(--ink-muted)] font-mono-meta">
                {t.interactive.spaces.caption}
              </p>
            </motion.div>
          )}

          {activeTab === 'shield' && (
            <motion.div
              key="tab-shield"
              initial={{ opacity: 0, y: 16, filter: 'blur(6px)' }}
              animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
              exit={{ opacity: 0, y: -16, filter: 'blur(6px)' }}
              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
              className="space-y-6"
            >
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {[
                  { val: blockedCount.toLocaleString(), label: t.interactive.shield.blockedLabel },
                  { val: nagsCount.toLocaleString(), label: t.interactive.shield.nagsLabel },
                  { val: cnameCount.toLocaleString(), label: t.interactive.shield.cnameLabel }
                ].map((m) => (
                  <div key={m.label} className="glass-card rounded-2xl p-5">
                    <div className="font-serif-display text-5xl sm:text-6xl leading-none text-accent tabular-nums">
                      {m.val}
                    </div>
                    <div className="text-xs text-[var(--ink-muted)] mt-2">{m.label}</div>
                  </div>
                ))}
              </div>

              <div className="glass-card rounded-2xl p-5 flex flex-col gap-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-xs font-mono-meta text-emerald-400">
                    <span className="w-2 h-2 rounded-full bg-emerald-400 soft-pulse" />
                    TOR ONION CIRCUIT #{circuitIdx + 1}
                  </div>
                  <button
                    type="button"
                    onClick={() => setCircuitIdx((i) => i + 1)}
                    className="glass-pill rounded-full px-3.5 py-1.5 text-xs font-medium inline-flex items-center gap-1.5 hover:border-accent transition-colors cursor-pointer active:scale-95"
                  >
                    <RefreshCw size={12} className="text-accent" />
                    {t.interactive.shield.rotateBtn}
                  </button>
                </div>

                <AnimatePresence mode="wait">
                  <motion.div
                    key={circuitIdx}
                    initial={{ opacity: 0, x: 18, filter: 'blur(4px)' }}
                    animate={{ opacity: 1, x: 0, filter: 'blur(0px)' }}
                    exit={{ opacity: 0, x: -18, filter: 'blur(4px)' }}
                    transition={{ duration: 0.28 }}
                    className="grid grid-cols-1 md:grid-cols-5 items-center gap-3"
                  >
                    <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3.5 py-3 text-center">
                      <div className="text-[10px] font-mono-meta text-[var(--ink-subtle)]">{t.interactive.shield.guard}</div>
                      <div className="text-xs font-semibold mt-0.5">{currentCircuit[0]}</div>
                    </div>
                    <div className="hidden md:flex items-center justify-center">
                      <div className="packet-runner h-0.5 w-full rounded-full bg-[var(--border-strong)]" />
                    </div>
                    <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3.5 py-3 text-center">
                      <div className="text-[10px] font-mono-meta text-[var(--ink-subtle)]">{t.interactive.shield.middle}</div>
                      <div className="text-xs font-semibold mt-0.5">{currentCircuit[1]}</div>
                    </div>
                    <div className="hidden md:flex items-center justify-center">
                      <div className="packet-runner h-0.5 w-full rounded-full bg-[var(--border-strong)]" />
                    </div>
                    <div className="rounded-xl border border-accent bg-[var(--bg-elevated)] px-3.5 py-3 text-center">
                      <div className="text-[10px] font-mono-meta text-accent">{t.interactive.shield.exit}</div>
                      <div className="text-xs font-semibold mt-0.5">{currentCircuit[2]}</div>
                    </div>
                  </motion.div>
                </AnimatePresence>
              </div>

              <p className="text-xs text-[var(--ink-muted)] font-mono-meta">
                {t.interactive.shield.caption}
              </p>
            </motion.div>
          )}

          {activeTab === 'ai' && (
            <motion.div
              key="tab-ai"
              initial={{ opacity: 0, y: 16, filter: 'blur(6px)' }}
              animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
              exit={{ opacity: 0, y: -16, filter: 'blur(6px)' }}
              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
              className="space-y-5"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-[11px] font-mono-meta text-emerald-400">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 soft-pulse" />
                  {t.interactive.ai.promptLabel}
                </div>

                <div className="w-full sm:w-auto">
                  <SpacePillSwitcher
                    idPrefix="interactive-ai-model"
                    size="xs"
                    fullWidth
                    className="w-full sm:w-auto"
                    value={selectedModel}
                    onChange={setSelectedModel}
                    options={Object.entries(t.interactive.ai.models).map(([id, label]) => ({
                      id,
                      label
                    }))}
                  />
                </div>
              </div>

              <div className="glass-card rounded-2xl p-4 text-sm font-medium">
                “{t.interactive.ai.promptText}”
              </div>

              <AnimatePresence mode="wait">
                <motion.div
                  key={selectedModel}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.22 }}
                  className="rounded-2xl border border-accent bg-[var(--bg-elevated)] backdrop-blur-2xl p-5 text-sm leading-relaxed whitespace-pre-line min-h-[130px]"
                >
                  <div className="text-[10px] font-mono-meta uppercase tracking-widest text-accent mb-2.5 flex items-center gap-2">
                    <ArrowRight size={11} />
                    llama.cpp · {t.interactive.ai.models[selectedModel]}
                  </div>
                  {fullResponse.slice(0, streamedLen)}
                  {streamedLen < fullResponse.length && (
                    <span className="inline-block w-1.5 h-4 ml-0.5 bg-accent align-middle soft-pulse" />
                  )}
                </motion.div>
              </AnimatePresence>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </section>
  );
}
