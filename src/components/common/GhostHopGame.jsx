import React, { useEffect, useRef, useState } from 'react';
import { Ghost, Home, RotateCw, Shield, Sparkles, Trophy, Volume2, VolumeX } from 'lucide-react';
import {
    getLiquidGlassCardClasses,
    getLiquidGlassInlineStyle,
    getLiquidGlassSurfaceClasses,
} from '../../utils/liquidGlassStyles';

const BEST_SCORE_KEY = 'qbrowse_ghost_hop_best';
const MUTE_KEY = 'qbrowse_ghost_hop_muted';

const BIOMES = [
    {
        name: 'Starlight',
        skyTopDark: [9, 12, 24],
        skyBotDark: [18, 22, 42],
        skyTopBright: [226, 232, 248],
        skyBotBright: [244, 240, 246],
        aurora: [99, 102, 241],
        auroraAlt: [56, 189, 248],
        mountainFar: [24, 29, 52],
        mountainMid: [17, 21, 38],
        mountainNear: [12, 15, 28],
    },
    {
        name: 'Aurora',
        skyTopDark: [6, 20, 28],
        skyBotDark: [13, 34, 42],
        skyTopBright: [216, 243, 240],
        skyBotBright: [236, 248, 245],
        aurora: [52, 211, 153],
        auroraAlt: [34, 211, 238],
        mountainFar: [16, 46, 52],
        mountainMid: [11, 33, 40],
        mountainNear: [8, 22, 28],
    },
    {
        name: 'Nebula',
        skyTopDark: [22, 10, 28],
        skyBotDark: [36, 16, 42],
        skyTopBright: [245, 226, 244],
        skyBotBright: [250, 238, 246],
        aurora: [244, 114, 182],
        auroraAlt: [168, 85, 247],
        mountainFar: [48, 22, 56],
        mountainMid: [34, 15, 42],
        mountainNear: [22, 10, 30],
    },
    {
        name: 'Eclipse',
        skyTopDark: [24, 16, 10],
        skyBotDark: [38, 24, 14],
        skyTopBright: [250, 238, 220],
        skyBotBright: [252, 244, 232],
        aurora: [251, 191, 36],
        auroraAlt: [249, 115, 22],
        mountainFar: [52, 34, 20],
        mountainMid: [36, 24, 14],
        mountainNear: [24, 16, 10],
    },
];

function lerp(a, b, t) {
    return a + (b - a) * t;
}

function lerpRgb(c1, c2, t) {
    return [
        Math.round(lerp(c1[0], c2[0], t)),
        Math.round(lerp(c1[1], c2[1], t)),
        Math.round(lerp(c1[2], c2[2], t)),
    ];
}

function rgbStr(c, a = 1) {
    return a >= 1 ? `rgb(${c[0]},${c[1]},${c[2]})` : `rgba(${c[0]},${c[1]},${c[2]},${a})`;
}

function readBestScore() {
    try {
        const val = parseInt(localStorage.getItem(BEST_SCORE_KEY) || '0', 10);
        return Number.isFinite(val) && val > 0 ? val : 0;
    } catch (_) {
        return 0;
    }
}

function saveBestScore(score) {
    try {
        localStorage.setItem(BEST_SCORE_KEY, String(score));
    } catch (_) {}
}

function readMuted() {
    try {
        return localStorage.getItem(MUTE_KEY) === '1';
    } catch (_) {
        return false;
    }
}

function readAccentTheme() {
    try {
        const styles = getComputedStyle(document.documentElement);
        const hex = styles.getPropertyValue('--accent').trim() || '#d4bc94';
        const rgb = styles.getPropertyValue('--accent-rgb').trim() || '212, 188, 148';
        return { hex, rgb };
    } catch (_) {
        return { hex: '#d4bc94', rgb: '212, 188, 148' };
    }
}

function playSynthTone(audioRef, muted, type, freqStart, freqEnd, duration, vol = 0.06) {
    if (muted) return;
    try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        if (!audioRef.current) audioRef.current = new AudioCtx();
        const ctx = audioRef.current;
        if (ctx.state === 'suspended') ctx.resume();
        const now = ctx.currentTime;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freqStart, now);
        osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + duration);
        gain.gain.setValueAtTime(vol, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + duration + 0.02);
    } catch (_) {}
}

export default function GhostHopGame({ isBright = false, arcadeMode = false, onNavigateHome }) {
    const containerRef = useRef(null);
    const canvasRef = useRef(null);
    const audioRef = useRef(null);

    const [phase, setPhase] = useState('idle'); // 'idle' | 'playing' | 'gameover'
    const [score, setScore] = useState(0);
    const [bestScore, setBestScore] = useState(() => readBestScore());
    const [combo, setCombo] = useState(1);
    const [hasShield, setHasShield] = useState(false);
    const [biomeName, setBiomeName] = useState('Starlight');
    const [isNewRecord, setIsNewRecord] = useState(false);
    const [muted, setMuted] = useState(() => readMuted());

    const mutedRef = useRef(muted);
    useEffect(() => {
        mutedRef.current = muted;
        try {
            localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
        } catch (_) {}
    }, [muted]);

    const gameRef = useRef({
        phase: 'idle',
        score: 0,
        best: readBestScore(),
        combo: 1,
        comboTimer: 0,
        hasShield: false,
        invulnTimer: 0,
        shake: 0,
        speed: 255,
        elapsed: 0,
        ghostY: 0,
        ghostVy: 0,
        jumpsUsed: 0,
        holdingJump: false,
        fastDrop: false,
        squashX: 1,
        squashY: 1,
        blinkTimer: 2.2,
        isBlinking: false,
        spawnTimer: 0.9,
        sparkSpawnTimer: 1.2,
        shieldSpawnTimer: 9.5,
        shootingTimer: 4.5,
        trail: [],
        rings: [],
        obstacles: [],
        sparks: [],
        shieldOrbs: [],
        particles: [],
        popups: [],
        shootingStars: [],
        stars: Array.from({ length: 48 }, (_, i) => ({
            nx: ((i * 73 + 17) % 100) / 100,
            ny: 0.05 + (((i * 41 + 9) % 58) / 100),
            r: 0.7 + (i % 3) * 0.45,
            twinkle: i * 0.7,
            depth: 0.3 + (i % 4) * 0.2,
        })),
        hillOffset: 0,
        biomeIdx: 0,
        worldW: 600,
        groundY: 208,
        ghostX: 100,
    });

    const triggerJump = () => {
        const g = gameRef.current;
        if (g.phase === 'idle' || g.phase === 'gameover') {
            g.phase = 'playing';
            g.score = 0;
            g.combo = 1;
            g.comboTimer = 0;
            g.hasShield = false;
            g.invulnTimer = 0;
            g.shake = 0;
            g.speed = 260;
            g.ghostY = 0;
            g.ghostVy = -490;
            g.jumpsUsed = 1;
            g.holdingJump = true;
            g.fastDrop = false;
            g.squashX = 0.80;
            g.squashY = 1.24;
            g.obstacles = [];
            g.sparks = [];
            g.shieldOrbs = [];
            g.particles = [];
            g.popups = [];
            g.rings = [{ x: g.ghostX, y: g.groundY || 208, r: 6, maxR: 28, life: 0.35, maxLife: 0.35 }];
            g.trail = [];
            g.spawnTimer = 0.85;
            g.sparkSpawnTimer = 1.1;
            g.shieldSpawnTimer = 10 + Math.random() * 6;
            setScore(0);
            setCombo(1);
            setHasShield(false);
            setIsNewRecord(false);
            setBiomeName(BIOMES[0].name);
            setPhase('playing');
            playSynthTone(audioRef, mutedRef.current, 'sine', 340, 620, 0.14, 0.06);
            return;
        }
        if (g.phase === 'playing' && g.jumpsUsed < 2) {
            const isDouble = g.jumpsUsed === 1;
            g.ghostVy = isDouble ? -445 : -495;
            g.jumpsUsed += 1;
            g.holdingJump = true;
            g.fastDrop = false;
            g.squashX = 0.80;
            g.squashY = 1.22;
            if (isDouble) {
                g.rings.push({ x: g.ghostX, y: (g.groundY || 208) - 16 + g.ghostY, r: 5, maxR: 34, life: 0.40, maxLife: 0.40 });
            }
            playSynthTone(
                audioRef,
                mutedRef.current,
                isDouble ? 'triangle' : 'sine',
                isDouble ? 480 : 340,
                isDouble ? 880 : 620,
                0.15,
                0.055,
            );
            for (let i = 0; i < (isDouble ? 10 : 6); i++) {
                const angle = Math.PI * (0.15 + Math.random() * 0.7);
                const spd = 45 + Math.random() * 85;
                g.particles.push({
                    x: g.ghostX + (Math.random() - 0.5) * 14,
                    y: (g.groundY || 208) - 4 + g.ghostY,
                    vx: Math.cos(angle) * spd * (Math.random() > 0.5 ? 1 : -1),
                    vy: 35 + Math.random() * 70,
                    life: 0.45,
                    maxLife: 0.45,
                    r: 1.8 + Math.random() * 2,
                    tint: isDouble ? 'accent' : 'white',
                });
            }
        }
    };

    useEffect(() => {
        const onKeyDown = (e) => {
            const tag = document.activeElement?.tagName;
            if (tag === 'INPUT' || tag === 'TEXTAREA') return;
            if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
                e.preventDefault();
                if (!e.repeat) triggerJump();
                else gameRef.current.holdingJump = true;
            } else if ((e.code === 'ArrowDown' || e.code === 'KeyS') && gameRef.current.phase === 'playing') {
                e.preventDefault();
                gameRef.current.fastDrop = true;
                gameRef.current.holdingJump = false;
            }
        };
        const onKeyUp = (e) => {
            if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
                gameRef.current.holdingJump = false;
            } else if (e.code === 'ArrowDown' || e.code === 'KeyS') {
                gameRef.current.fastDrop = false;
            }
        };
        window.addEventListener('keydown', onKeyDown);
        window.addEventListener('keyup', onKeyUp);
        return () => {
            window.removeEventListener('keydown', onKeyDown);
            window.removeEventListener('keyup', onKeyUp);
        };
    }, []);

    useEffect(() => {
        const container = containerRef.current;
        const canvas = canvasRef.current;
        if (!container || !canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        let cssW = container.clientWidth || 640;
        let cssH = container.clientHeight || 260;

        const ro = new ResizeObserver((entries) => {
            for (const entry of entries) {
                if (entry.contentRect.width > 0 && entry.contentRect.height > 0) {
                    cssW = entry.contentRect.width;
                    cssH = entry.contentRect.height;
                }
            }
        });
        ro.observe(container);

        let rafId = 0;
        let lastTime = performance.now();

        const GRAVITY = 1380;

        const loop = (now) => {
            const dt = Math.min((now - lastTime) / 1000, 0.04);
            lastTime = now;

            const dpr = Math.min(window.devicePixelRatio || 1, 3);
            const targetPxW = Math.max(1, Math.round(cssW * dpr));
            const targetPxH = Math.max(1, Math.round(cssH * dpr));
            if (canvas.width !== targetPxW || canvas.height !== targetPxH) {
                canvas.width = targetPxW;
                canvas.height = targetPxH;
            }

            const u = Math.max(0.1, Math.min(cssH / 260, cssW / 380));
            const WORLD_W = cssW / u;
            const WORLD_H = cssH / u;
            const GROUND_Y = arcadeMode ? WORLD_H * 0.76 : WORLD_H * 0.80;
            const GHOST_X = Math.max(54, Math.min(138, WORLD_W * 0.16));

            const g = gameRef.current;
            g.worldW = WORLD_W;
            g.groundY = GROUND_Y;
            g.ghostX = GHOST_X;

            const accent = readAccentTheme();
            g.elapsed += dt;

            // Blink logic
            g.blinkTimer -= dt;
            if (g.blinkTimer <= 0) {
                g.isBlinking = !g.isBlinking;
                g.blinkTimer = g.isBlinking ? 0.11 : (2.1 + Math.random() * 2.4);
            }

            if (g.shake > 0) g.shake = Math.max(0, g.shake - dt * 28);
            if (g.invulnTimer > 0) g.invulnTimer = Math.max(0, g.invulnTimer - dt);

            // Shooting stars
            g.shootingTimer -= dt;
            if (g.shootingTimer <= 0) {
                g.shootingStars.push({
                    x: WORLD_W * (0.35 + Math.random() * 0.65),
                    y: 18 + Math.random() * 55,
                    vx: -260 - Math.random() * 140,
                    vy: 95 + Math.random() * 45,
                    life: 0.65,
                    maxLife: 0.65,
                });
                g.shootingTimer = 3.2 + Math.random() * 4.5;
            }
            for (let i = g.shootingStars.length - 1; i >= 0; i--) {
                const ss = g.shootingStars[i];
                ss.x += ss.vx * dt;
                ss.y += ss.vy * dt;
                ss.life -= dt;
                if (ss.life <= 0) g.shootingStars.splice(i, 1);
            }

            if (g.phase === 'playing') {
                g.speed = Math.min(540, 260 + g.score * 0.24);
                g.hillOffset += g.speed * dt;

                if (g.combo > 1) {
                    g.comboTimer -= dt;
                    if (g.comboTimer <= 0) {
                        g.combo = 1;
                        setCombo(1);
                    }
                }

                // Spectral Glide & Fast Drop physics
                const isGliding = g.holdingJump && g.ghostVy > 0 && g.ghostY < -4;
                const effGravity = g.fastDrop ? GRAVITY * 2.4 : (isGliding ? GRAVITY * 0.34 : GRAVITY);
                g.ghostVy += effGravity * dt;
                if (isGliding && g.ghostVy > 85) g.ghostVy = 85;
                g.ghostY += g.ghostVy * dt;

                if (isGliding && Math.random() < 0.45) {
                    g.particles.push({
                        x: GHOST_X - 8 + (Math.random() - 0.5) * 8,
                        y: GROUND_Y - 10 + g.ghostY,
                        vx: -60 - Math.random() * 40,
                        vy: 10 + Math.random() * 25,
                        life: 0.32,
                        maxLife: 0.32,
                        r: 1.6,
                        tint: 'accent',
                    });
                }

                if (g.ghostY >= 0) {
                    if (g.jumpsUsed > 0 && g.ghostVy > 150) {
                        g.squashX = 1.20;
                        g.squashY = 0.82;
                        for (let i = 0; i < 4; i++) {
                            g.particles.push({
                                x: GHOST_X + (Math.random() - 0.5) * 14,
                                y: GROUND_Y - 1,
                                vx: (Math.random() - 0.5) * 70,
                                vy: -15 - Math.random() * 35,
                                life: 0.28,
                                maxLife: 0.28,
                                r: 1.8,
                                tint: 'white',
                            });
                        }
                    }
                    g.ghostY = 0;
                    g.ghostVy = 0;
                    g.jumpsUsed = 0;
                    g.fastDrop = false;
                }

                g.squashX += (1 - g.squashX) * Math.min(1, dt * 14);
                g.squashY += (1 - g.squashY) * Math.min(1, dt * 14);

                // Score & biome progression
                const prevScoreInt = Math.floor(g.score);
                g.score += dt * 18;
                const nextScoreInt = Math.floor(g.score);
                if (nextScoreInt !== prevScoreInt) {
                    setScore(nextScoreInt);
                    const nextBiomeIdx = Math.floor(nextScoreInt / 250) % BIOMES.length;
                    if (nextBiomeIdx !== g.biomeIdx) {
                        g.biomeIdx = nextBiomeIdx;
                        setBiomeName(BIOMES[nextBiomeIdx].name);
                    }
                    if (nextScoreInt > g.best) {
                        g.best = nextScoreInt;
                        setBestScore(nextScoreInt);
                        setIsNewRecord(true);
                    }
                }

                // Spawn faceted crystal clusters & sentinel drones
                g.spawnTimer -= dt;
                if (g.spawnTimer <= 0) {
                    const isDrone = g.score > 75 && Math.random() < 0.35;
                    g.obstacles.push(
                        isDrone
                            ? {
                                kind: 'drone',
                                x: WORLD_W + 36,
                                y: GROUND_Y - 52 - (Math.random() > 0.5 ? 24 : 0),
                                w: 28,
                                h: 20,
                                phase: Math.random() * 6,
                                passed: false,
                            }
                            : {
                                kind: 'crystal',
                                x: WORLD_W + 36,
                                y: GROUND_Y,
                                w: 24 + Math.random() * 14,
                                h: 30 + Math.random() * 20,
                                shards: Math.random() > 0.45 ? 3 : 2,
                                passed: false,
                            },
                    );
                    g.spawnTimer = Math.max(0.66, 1.30 - g.score * 0.00085) + Math.random() * 0.42;
                }

                // Spawn golden Q sparks
                g.sparkSpawnTimer -= dt;
                if (g.sparkSpawnTimer <= 0) {
                    g.sparks.push({
                        x: WORLD_W + 24,
                        y: GROUND_Y - 32 - Math.random() * 68,
                        phase: Math.random() * 6.28,
                    });
                    g.sparkSpawnTimer = 1.45 + Math.random() * 1.45;
                }

                // Spawn Q-Shield bubble
                g.shieldSpawnTimer -= dt;
                if (g.shieldSpawnTimer <= 0 && !g.hasShield) {
                    g.shieldOrbs.push({
                        x: WORLD_W + 24,
                        y: GROUND_Y - 58 - Math.random() * 44,
                        phase: Math.random() * 6.28,
                    });
                    g.shieldSpawnTimer = 13 + Math.random() * 9;
                }

                const ghostCenterY = GROUND_Y - 17 + g.ghostY;
                const gx0 = GHOST_X - 10;
                const gx1 = GHOST_X + 10;
                const gy0 = ghostCenterY - 12;
                const gy1 = ghostCenterY + 12;

                // Obstacles collision + near-miss bonus
                for (let i = g.obstacles.length - 1; i >= 0; i--) {
                    const ob = g.obstacles[i];
                    ob.x -= g.speed * dt;
                    if (ob.kind === 'drone') ob.phase += dt * 5;
                    if (ob.x < -60) {
                        g.obstacles.splice(i, 1);
                        continue;
                    }
                    let ox0, oy0, ox1, oy1;
                    if (ob.kind === 'drone') {
                        const dy = Math.sin(ob.phase) * 5;
                        ox0 = ob.x - ob.w * 0.42;
                        ox1 = ob.x + ob.w * 0.42;
                        oy0 = ob.y + dy - ob.h * 0.42;
                        oy1 = ob.y + dy + ob.h * 0.42;
                    } else {
                        ox0 = ob.x - ob.w * 0.36;
                        ox1 = ob.x + ob.w * 0.36;
                        oy0 = ob.y - ob.h * 0.88;
                        oy1 = ob.y;
                    }

                    // Near-miss check when passing ghost
                    if (!ob.passed && ox1 < gx0) {
                        ob.passed = true;
                        const vGap = ob.kind === 'drone'
                            ? Math.min(Math.abs(gy0 - oy1), Math.abs(oy0 - gy1))
                            : Math.abs(oy0 - gy1);
                        if (vGap < 20) {
                            g.score += 15;
                            g.popups.push({ x: GHOST_X + 8, y: ghostCenterY - 22, text: 'CLOSE +15', life: 0.75 });
                        }
                    }

                    if (g.invulnTimer <= 0 && gx1 > ox0 && gx0 < ox1 && gy1 > oy0 && gy0 < oy1) {
                        if (g.hasShield) {
                            g.hasShield = false;
                            g.invulnTimer = 1.1;
                            g.shake = 7;
                            setHasShield(false);
                            g.rings.push({ x: GHOST_X, y: ghostCenterY, r: 10, maxR: 54, life: 0.45, maxLife: 0.45 });
                            g.popups.push({ x: GHOST_X, y: ghostCenterY - 26, text: 'SHIELD SAVED!', life: 0.85 });
                            playSynthTone(audioRef, mutedRef.current, 'triangle', 420, 140, 0.25, 0.08);
                            for (let p = 0; p < 14; p++) {
                                const a = (p / 14) * Math.PI * 2;
                                g.particles.push({
                                    x: GHOST_X,
                                    y: ghostCenterY,
                                    vx: Math.cos(a) * 115,
                                    vy: Math.sin(a) * 115,
                                    life: 0.45,
                                    maxLife: 0.45,
                                    r: 2.5,
                                    tint: 'emerald',
                                });
                            }
                            g.obstacles.splice(i, 1);
                            continue;
                        }
                        g.phase = 'gameover';
                        g.shake = 10;
                        g.holdingJump = false;
                        playSynthTone(audioRef, mutedRef.current, 'sawtooth', 240, 75, 0.32, 0.06);
                        const finalScore = Math.floor(g.score);
                        if (finalScore >= g.best) {
                            g.best = finalScore;
                            saveBestScore(finalScore);
                            setBestScore(finalScore);
                        }
                        setPhase('gameover');
                        break;
                    }
                }

                // Q sparks
                for (let i = g.sparks.length - 1; i >= 0; i--) {
                    const sp = g.sparks[i];
                    sp.x -= g.speed * dt;
                    sp.phase += dt * 4.5;
                    if (sp.x < -30) {
                        g.sparks.splice(i, 1);
                        continue;
                    }
                    const dx = sp.x - GHOST_X;
                    const dy = sp.y - ghostCenterY;
                    if (dx * dx + dy * dy < 24 * 24) {
                        const pts = 25 * g.combo;
                        g.score += pts;
                        g.combo = Math.min(4, g.combo + 1);
                        g.comboTimer = 4.2;
                        setCombo(g.combo);
                        const sInt = Math.floor(g.score);
                        setScore(sInt);
                        if (sInt > g.best) {
                            g.best = sInt;
                            saveBestScore(sInt);
                            setBestScore(sInt);
                            setIsNewRecord(true);
                        }
                        playSynthTone(audioRef, mutedRef.current, 'sine', 520 + g.combo * 90, 920 + g.combo * 110, 0.16, 0.06);
                        g.popups.push({ x: sp.x, y: sp.y, text: `+${pts}`, life: 0.75 });
                        for (let p = 0; p < 10; p++) {
                            const a = (p / 10) * Math.PI * 2;
                            g.particles.push({
                                x: sp.x,
                                y: sp.y,
                                vx: Math.cos(a) * 85,
                                vy: Math.sin(a) * 85,
                                life: 0.42,
                                maxLife: 0.42,
                                r: 2.2,
                                tint: 'accent',
                            });
                        }
                        g.sparks.splice(i, 1);
                    }
                }

                // Q-Shield orbs
                for (let i = g.shieldOrbs.length - 1; i >= 0; i--) {
                    const orb = g.shieldOrbs[i];
                    orb.x -= g.speed * dt;
                    orb.phase += dt * 4;
                    if (orb.x < -30) {
                        g.shieldOrbs.splice(i, 1);
                        continue;
                    }
                    const dx = orb.x - GHOST_X;
                    const dy = orb.y - ghostCenterY;
                    if (dx * dx + dy * dy < 26 * 26) {
                        g.hasShield = true;
                        setHasShield(true);
                        g.popups.push({ x: orb.x, y: orb.y, text: 'SHIELD!', life: 0.85 });
                        playSynthTone(audioRef, mutedRef.current, 'sine', 440, 880, 0.22, 0.065);
                        g.shieldOrbs.splice(i, 1);
                    }
                }
            } else {
                g.hillOffset += 42 * dt;
                g.squashX += (1 - g.squashX) * Math.min(1, dt * 10);
                g.squashY += (1 - g.squashY) * Math.min(1, dt * 10);
            }

            // Update trail
            const idleBob = g.phase === 'idle' ? Math.sin(g.elapsed * 4.0) * 4 : 0;
            const ghostCenterY = GROUND_Y - 17 + g.ghostY + idleBob;
            const trailSpeed = g.phase === 'playing' ? g.speed : 70;
            g.trail.unshift({ x: GHOST_X - 8, y: ghostCenterY + 2 });
            for (let i = 1; i < g.trail.length; i++) {
                g.trail[i].x -= trailSpeed * dt;
            }
            if (g.trail.length > 14) g.trail.pop();

            // Update particles, rings & popups
            for (let i = g.particles.length - 1; i >= 0; i--) {
                const p = g.particles[i];
                p.x += p.vx * dt;
                p.y += p.vy * dt;
                p.life -= dt;
                if (p.life <= 0) g.particles.splice(i, 1);
            }
            for (let i = g.rings.length - 1; i >= 0; i--) {
                const rg = g.rings[i];
                rg.life -= dt;
                if (rg.life <= 0) g.rings.splice(i, 1);
            }
            for (let i = g.popups.length - 1; i >= 0; i--) {
                const pop = g.popups[i];
                pop.y -= 34 * dt;
                pop.life -= dt;
                if (pop.life <= 0) g.popups.splice(i, 1);
            }

            // --- Render Frame (1:1 uniform scaling!) ---
            ctx.save();
            ctx.setTransform(dpr * u, 0, 0, dpr * u, 0, 0);
            if (g.shake > 0.2) {
                ctx.translate((Math.random() - 0.5) * g.shake, (Math.random() - 0.5) * g.shake);
            }

            // Biome palette interpolation
            const biomeProgress = Math.floor(g.score / 250);
            const curB = BIOMES[biomeProgress % BIOMES.length];
            const nextB = BIOMES[(biomeProgress + 1) % BIOMES.length];
            const localT = (g.score % 250) / 250;
            const blend = localT > 0.82 ? (localT - 0.82) / 0.18 : 0;

            const skyTop = lerpRgb(isBright ? curB.skyTopBright : curB.skyTopDark, isBright ? nextB.skyTopBright : nextB.skyTopDark, blend);
            const skyBot = lerpRgb(isBright ? curB.skyBotBright : curB.skyBotDark, isBright ? nextB.skyBotBright : nextB.skyBotDark, blend);
            const auroraCol = lerpRgb(curB.aurora, nextB.aurora, blend);
            const auroraAltCol = lerpRgb(curB.auroraAlt, nextB.auroraAlt, blend);

            // Sky gradient
            const skyGrad = ctx.createLinearGradient(0, 0, 0, WORLD_H);
            skyGrad.addColorStop(0, rgbStr(skyTop));
            skyGrad.addColorStop(1, rgbStr(skyBot));
            ctx.fillStyle = skyGrad;
            ctx.fillRect(-16, -16, WORLD_W + 32, WORLD_H + 32);

            // Celestial Crescent Moon + Halo
            const moonX = WORLD_W * 0.78;
            const moonY = Math.max(48, Math.min(125, GROUND_Y * 0.26));
            const moonHalo = ctx.createRadialGradient(moonX, moonY, 6, moonX, moonY, 58);
            moonHalo.addColorStop(0, `rgba(${accent.rgb}, ${isBright ? 0.25 : 0.30})`);
            moonHalo.addColorStop(0.5, rgbStr(auroraCol, isBright ? 0.10 : 0.12));
            moonHalo.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = moonHalo;
            ctx.beginPath();
            ctx.arc(moonX, moonY, 58, 0, Math.PI * 2);
            ctx.fill();

            ctx.fillStyle = isBright ? 'rgba(255,255,255,0.85)' : accent.hex;
            ctx.beginPath();
            ctx.arc(moonX, moonY, 15, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = rgbStr(skyTop);
            ctx.beginPath();
            ctx.arc(moonX + 6, moonY - 4, 13, 0, Math.PI * 2);
            ctx.fill();

            // Twinkling multi-depth stars
            g.stars.forEach((st) => {
                const px = ((st.nx * WORLD_W - g.hillOffset * 0.03 * st.depth) % WORLD_W + WORLD_W) % WORLD_W;
                const py = st.ny * GROUND_Y;
                const alpha = 0.25 + 0.65 * (0.5 + 0.5 * Math.sin(g.elapsed * 2.4 + st.twinkle));
                ctx.fillStyle = isBright
                    ? `rgba(71, 85, 105, ${alpha * 0.35})`
                    : `rgba(255, 255, 255, ${alpha * 0.78})`;
                ctx.beginPath();
                ctx.arc(px, py, st.r, 0, Math.PI * 2);
                ctx.fill();
            });

            // Shooting stars
            g.shootingStars.forEach((ss) => {
                const a = Math.max(0, ss.life / ss.maxLife);
                ctx.strokeStyle = isBright ? `rgba(100,116,139,${a * 0.45})` : `rgba(255,255,255,${a * 0.75})`;
                ctx.lineWidth = 1.4;
                ctx.beginPath();
                ctx.moveTo(ss.x, ss.y);
                ctx.lineTo(ss.x - ss.vx * 0.08, ss.y - ss.vy * 0.08);
                ctx.stroke();
            });

            // Animated Aurora Ribbons
            for (let layer = 0; layer < 2; layer++) {
                const col = layer === 0 ? auroraCol : auroraAltCol;
                const aurGrad = ctx.createLinearGradient(0, Math.max(10, GROUND_Y - 175), 0, GROUND_Y - 10);
                aurGrad.addColorStop(0, rgbStr(col, 0));
                aurGrad.addColorStop(0.5, rgbStr(col, isBright ? 0.14 : 0.17));
                aurGrad.addColorStop(1, rgbStr(col, 0));
                ctx.fillStyle = aurGrad;
                ctx.beginPath();
                ctx.moveTo(0, GROUND_Y);
                for (let x = 0; x <= WORLD_W + 24; x += 22) {
                    const y = (GROUND_Y - 130) + layer * 24 + Math.sin(x * 0.012 + g.elapsed * (0.9 + layer * 0.35) + layer) * 16;
                    ctx.lineTo(x, y);
                }
                ctx.lineTo(WORLD_W + 24, GROUND_Y);
                ctx.closePath();
                ctx.fill();
            }

            // 3 Parallax Mountain Layers
            const drawMountains = (speedFactor, baseH, amp1, amp2, darkCol, brightAlpha) => {
                const off = g.hillOffset * speedFactor;
                ctx.fillStyle = isBright ? rgbStr(auroraCol, brightAlpha) : rgbStr(darkCol, 0.92);
                ctx.beginPath();
                ctx.moveTo(0, GROUND_Y);
                for (let x = 0; x <= WORLD_W + 20; x += 18) {
                    const h = Math.sin((x + off) * 0.011) * amp1 + Math.cos((x + off) * 0.025) * amp2;
                    ctx.lineTo(x, GROUND_Y - baseH - Math.abs(h));
                }
                ctx.lineTo(WORLD_W + 20, GROUND_Y);
                ctx.closePath();
                ctx.fill();
            };
            drawMountains(0.10, 44, 24, 10, lerpRgb(curB.mountainFar, nextB.mountainFar, blend), 0.12);
            drawMountains(0.24, 26, 18, 9, lerpRgb(curB.mountainMid, nextB.mountainMid, blend), 0.18);
            drawMountains(0.46, 12, 12, 6, lerpRgb(curB.mountainNear, nextB.mountainNear, blend), 0.24);

            // Reflective Ground Plane
            const groundGrad = ctx.createLinearGradient(0, GROUND_Y, 0, WORLD_H);
            if (isBright) {
                groundGrad.addColorStop(0, 'rgba(203, 213, 225, 0.95)');
                groundGrad.addColorStop(1, 'rgba(226, 232, 240, 1)');
            } else {
                groundGrad.addColorStop(0, 'rgba(10, 13, 22, 0.96)');
                groundGrad.addColorStop(1, 'rgba(5, 7, 12, 1)');
            }
            ctx.fillStyle = groundGrad;
            ctx.fillRect(-16, GROUND_Y, WORLD_W + 32, WORLD_H - GROUND_Y + 16);

            // Ground glowing horizon line
            ctx.strokeStyle = `rgba(${accent.rgb}, ${isBright ? 0.65 : 0.55})`;
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.moveTo(0, GROUND_Y);
            ctx.lineTo(WORLD_W, GROUND_Y);
            ctx.stroke();

            // Subtle ground reflection mist
            const reflGrad = ctx.createLinearGradient(0, GROUND_Y, 0, WORLD_H);
            reflGrad.addColorStop(0, `rgba(${accent.rgb}, 0.14)`);
            reflGrad.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = reflGrad;
            ctx.fillRect(0, GROUND_Y, WORLD_W, 24);

            // Speed lines when fast
            if (g.phase === 'playing' && g.score > 240) {
                ctx.strokeStyle = isBright ? 'rgba(100,116,139,0.12)' : 'rgba(255,255,255,0.09)';
                ctx.lineWidth = 1;
                for (let k = 0; k < 5; k++) {
                    const lx = ((WORLD_W - ((g.elapsed * 520 + k * 190) % (WORLD_W + 120))));
                    const ly = 45 + (k * 33) % (GROUND_Y - 55);
                    ctx.beginPath();
                    ctx.moveTo(lx, ly);
                    ctx.lineTo(lx + 42, ly);
                    ctx.stroke();
                }
            }

            // Expanding jump / shield rings
            g.rings.forEach((rg) => {
                const p = 1 - rg.life / rg.maxLife;
                const rad = lerp(rg.r, rg.maxR, p);
                ctx.strokeStyle = `rgba(${accent.rgb}, ${(1 - p) * 0.65})`;
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.arc(rg.x, rg.y, rad, 0, Math.PI * 2);
                ctx.stroke();
            });

            // Golden Q Sparks
            g.sparks.forEach((sp) => {
                const sy = sp.y + Math.sin(sp.phase) * 3.5;
                ctx.save();
                ctx.translate(sp.x, sy);
                const halo = ctx.createRadialGradient(0, 0, 2, 0, 0, 16);
                halo.addColorStop(0, `rgba(${accent.rgb}, 0.45)`);
                halo.addColorStop(1, 'rgba(0,0,0,0)');
                ctx.fillStyle = halo;
                ctx.beginPath();
                ctx.arc(0, 0, 16, 0, Math.PI * 2);
                ctx.fill();

                ctx.rotate(sp.phase * 0.5);
                ctx.fillStyle = accent.hex;
                ctx.beginPath();
                for (let k = 0; k < 4; k++) {
                    const a = (k * Math.PI) / 2;
                    ctx.lineTo(Math.cos(a) * 8.5, Math.sin(a) * 8.5);
                    ctx.lineTo(Math.cos(a + Math.PI / 4) * 3.2, Math.sin(a + Math.PI / 4) * 3.2);
                }
                ctx.closePath();
                ctx.fill();
                ctx.restore();
            });

            // Q-Shield Orbs
            g.shieldOrbs.forEach((orb) => {
                const oy = orb.y + Math.sin(orb.phase) * 4;
                ctx.save();
                ctx.translate(orb.x, oy);
                ctx.fillStyle = 'rgba(52, 211, 153, 0.20)';
                ctx.beginPath();
                ctx.arc(0, 0, 14, 0, Math.PI * 2);
                ctx.fill();
                ctx.strokeStyle = '#34d399';
                ctx.lineWidth = 1.8;
                ctx.beginPath();
                ctx.arc(0, 0, 9.5, 0, Math.PI * 2);
                ctx.stroke();
                ctx.fillStyle = '#34d399';
                ctx.beginPath();
                ctx.arc(0, 0, 3.5, 0, Math.PI * 2);
                ctx.fill();
                ctx.restore();
            });

            // Faceted Crystal Spire Clusters & Orbital Sentinel Drones
            g.obstacles.forEach((ob) => {
                if (ob.kind === 'drone') {
                    const dy = Math.sin(ob.phase) * 5;
                    ctx.save();
                    ctx.translate(ob.x, ob.y + dy);
                    // Drone outer glow
                    const dGlow = ctx.createRadialGradient(0, 0, 2, 0, 0, 22);
                    dGlow.addColorStop(0, 'rgba(251, 113, 133, 0.35)');
                    dGlow.addColorStop(1, 'rgba(0,0,0,0)');
                    ctx.fillStyle = dGlow;
                    ctx.beginPath();
                    ctx.arc(0, 0, 22, 0, Math.PI * 2);
                    ctx.fill();

                    // Rotating orbital ring
                    ctx.strokeStyle = 'rgba(251, 113, 133, 0.55)';
                    ctx.lineWidth = 1.2;
                    ctx.beginPath();
                    ctx.ellipse(0, 0, ob.w * 0.64, ob.h * 0.34, Math.sin(ob.phase) * 0.25, 0, Math.PI * 2);
                    ctx.stroke();

                    // Hex chassis
                    ctx.fillStyle = isBright ? '#be123c' : '#fb7185';
                    ctx.beginPath();
                    ctx.moveTo(-ob.w * 0.48, 0);
                    ctx.lineTo(-ob.w * 0.24, -ob.h * 0.45);
                    ctx.lineTo(ob.w * 0.24, -ob.h * 0.45);
                    ctx.lineTo(ob.w * 0.48, 0);
                    ctx.lineTo(ob.w * 0.24, ob.h * 0.45);
                    ctx.lineTo(-ob.w * 0.24, ob.h * 0.45);
                    ctx.closePath();
                    ctx.fill();

                    // Scanner eye
                    ctx.fillStyle = '#fff1f2';
                    ctx.beginPath();
                    ctx.arc(-3, 0, 3.2, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.restore();
                } else {
                    ctx.save();
                    // Base glow on ground
                    const cGlow = ctx.createRadialGradient(ob.x, ob.y, 2, ob.x, ob.y, ob.w * 0.9);
                    cGlow.addColorStop(0, 'rgba(251, 113, 133, 0.28)');
                    cGlow.addColorStop(1, 'rgba(0,0,0,0)');
                    ctx.fillStyle = cGlow;
                    ctx.fillRect(ob.x - ob.w, ob.y - 8, ob.w * 2, 16);

                    const drawCrystal = (cx, baseW, height, lean) => {
                        const tipX = cx + lean;
                        const tipY = ob.y - height;
                        // Left lit facet
                        ctx.fillStyle = isBright ? '#f43f5e' : '#fda4af';
                        ctx.beginPath();
                        ctx.moveTo(tipX, tipY);
                        ctx.lineTo(cx, ob.y);
                        ctx.lineTo(cx - baseW * 0.5, ob.y);
                        ctx.closePath();
                        ctx.fill();
                        // Right shadow facet
                        ctx.fillStyle = isBright ? '#be123c' : '#e11d48';
                        ctx.beginPath();
                        ctx.moveTo(tipX, tipY);
                        ctx.lineTo(cx + baseW * 0.5, ob.y);
                        ctx.lineTo(cx, ob.y);
                        ctx.closePath();
                        ctx.fill();
                    };

                    drawCrystal(ob.x - ob.w * 0.26, ob.w * 0.48, ob.h * 0.64, -3);
                    if (ob.shards >= 3) {
                        drawCrystal(ob.x + ob.w * 0.28, ob.w * 0.44, ob.h * 0.54, 3);
                    }
                    drawCrystal(ob.x, ob.w * 0.58, ob.h, 0);
                    ctx.restore();
                }
            });

            // Spectral Ribbon Trail behind Ghost
            if (g.trail.length > 2) {
                for (let i = 0; i < g.trail.length - 1; i++) {
                    const p0 = g.trail[i];
                    const p1 = g.trail[i + 1];
                    const tAlpha = (1 - i / g.trail.length) * 0.34;
                    const tWidth = (1 - i / g.trail.length) * 14;
                    ctx.strokeStyle = `rgba(${accent.rgb}, ${tAlpha})`;
                    ctx.lineWidth = Math.max(1, tWidth);
                    ctx.lineCap = 'round';
                    ctx.beginPath();
                    ctx.moveTo(p0.x, p0.y);
                    ctx.lineTo(p1.x, p1.y);
                    ctx.stroke();
                }
            }

            // Particles
            g.particles.forEach((p) => {
                const a = Math.max(0, p.life / p.maxLife);
                ctx.fillStyle = p.tint === 'emerald'
                    ? `rgba(52, 211, 153, ${a})`
                    : (p.tint === 'white'
                        ? (isBright ? `rgba(30,41,59,${a * 0.6})` : `rgba(255,255,255,${a * 0.85})`)
                        : `rgba(${accent.rgb}, ${a})`);
                ctx.beginPath();
                ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
                ctx.fill();
            });

            // Cute Q-Ghost Mascot
            const tilt = Math.max(-0.22, Math.min(0.24, g.ghostVy * 0.00045));
            ctx.save();
            ctx.translate(GHOST_X, ghostCenterY);
            ctx.rotate(tilt);
            ctx.scale(g.squashX, g.squashY);

            // Blink on invulnerability
            if (g.invulnTimer <= 0 || Math.floor(g.invulnTimer * 18) % 2 === 0) {
                const aura = ctx.createRadialGradient(0, 0, 4, 0, 0, 32);
                aura.addColorStop(0, `rgba(${accent.rgb}, 0.34)`);
                aura.addColorStop(1, 'rgba(0,0,0,0)');
                ctx.fillStyle = aura;
                ctx.beginPath();
                ctx.arc(0, 0, 32, 0, Math.PI * 2);
                ctx.fill();

                const wave = Math.sin(g.elapsed * 12) * 1.8;
                ctx.fillStyle = isBright ? '#1e293b' : '#f8fafc';
                ctx.beginPath();
                ctx.arc(0, -4, 13.5, Math.PI, 0, false);
                ctx.lineTo(13.5, 12 + wave);
                ctx.quadraticCurveTo(9, 17 - wave, 4.5, 12 + wave);
                ctx.quadraticCurveTo(0, 17 - wave, -4.5, 12 + wave);
                ctx.quadraticCurveTo(-9, 17 - wave, -13.5, 12 + wave);
                ctx.closePath();
                ctx.fill();

                // Crown when beating record
                if (g.best > 0 && g.score >= g.best && g.phase === 'playing') {
                    ctx.fillStyle = accent.hex;
                    ctx.beginPath();
                    ctx.moveTo(-6, -18);
                    ctx.lineTo(-7, -25);
                    ctx.lineTo(-2, -21);
                    ctx.lineTo(0, -27);
                    ctx.lineTo(2, -21);
                    ctx.lineTo(7, -25);
                    ctx.lineTo(6, -18);
                    ctx.closePath();
                    ctx.fill();
                }

                // Rosy cheeks
                ctx.fillStyle = 'rgba(251, 113, 133, 0.50)';
                ctx.beginPath();
                ctx.arc(-7, 2.5, 2.4, 0, Math.PI * 2);
                ctx.arc(8, 2.5, 2.4, 0, Math.PI * 2);
                ctx.fill();

                // Expressive eyes
                ctx.fillStyle = isBright ? '#f8fafc' : '#0f172a';
                if (g.isBlinking) {
                    ctx.fillRect(-6, -3, 4, 1.5);
                    ctx.fillRect(3, -3, 4, 1.5);
                } else {
                    const lookY = Math.max(-1.6, Math.min(1.4, g.ghostVy * 0.003));
                    ctx.beginPath();
                    ctx.arc(-3.5, -2.5 + lookY, 2.3, 0, Math.PI * 2);
                    ctx.arc(5, -2.5 + lookY, 2.3, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.fillStyle = isBright ? '#0f172a' : '#ffffff';
                    ctx.beginPath();
                    ctx.arc(-2.8, -3.2 + lookY, 0.85, 0, Math.PI * 2);
                    ctx.arc(5.7, -3.2 + lookY, 0.85, 0, Math.PI * 2);
                    ctx.fill();
                }
            }

            // Active Q-Shield Bubble
            if (g.hasShield) {
                ctx.strokeStyle = 'rgba(52, 211, 153, 0.85)';
                ctx.fillStyle = 'rgba(52, 211, 153, 0.12)';
                ctx.lineWidth = 1.6;
                ctx.beginPath();
                ctx.arc(0, -1, 22, 0, Math.PI * 2);
                ctx.fill();
                ctx.stroke();
            }
            ctx.restore();

            // Floating score popups
            g.popups.forEach((pop) => {
                ctx.fillStyle = accent.hex;
                ctx.font = 'bold 11px ui-monospace, SFMono-Regular, Menlo, monospace';
                ctx.textAlign = 'center';
                ctx.fillText(pop.text, pop.x, pop.y);
            });

            ctx.restore();
            rafId = requestAnimationFrame(loop);
        };

        rafId = requestAnimationFrame(loop);
        return () => {
            cancelAnimationFrame(rafId);
            ro.disconnect();
        };
    }, [isBright]);

    const handlePointerDown = (e) => {
        e.preventDefault();
        triggerJump();
    };
    const handlePointerUp = () => {
        gameRef.current.holdingJump = false;
    };

    if (arcadeMode) {
        return (
            <div
                ref={containerRef}
                onPointerDown={handlePointerDown}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                className="relative w-full h-full overflow-hidden select-none cursor-pointer outline-none"
            >
                <canvas ref={canvasRef} className="w-full h-full block" />

                {/* Floating Liquid Glass Top HUD */}
                <div
                    onPointerDown={(e) => e.stopPropagation()}
                    className="absolute top-4 left-4 right-4 z-20 flex flex-wrap items-center justify-between gap-2 pointer-events-none"
                >
                    <div
                        className={`pointer-events-auto inline-flex items-center gap-2 px-3.5 py-2 rounded-full border text-xs ${getLiquidGlassSurfaceClasses(isBright)}`}
                        style={getLiquidGlassInlineStyle(isBright)}
                    >
                        <Ghost size={15} className="text-accent" />
                        <span className="font-bold tracking-tight">Ghost Hop</span>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-medium border ${
                            isBright ? 'bg-black/[0.04] border-black/[0.08] text-zinc-600' : 'bg-white/[0.06] border-white/[0.10] text-white/70'
                        }`}>
                            {biomeName}
                        </span>
                        {hasShield && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/20 text-emerald-300 border border-emerald-400/40">
                                <Shield size={10} /> Shield
                            </span>
                        )}
                    </div>

                    <div
                        className={`pointer-events-auto inline-flex items-center gap-3.5 px-4 py-2 rounded-full border font-mono text-xs ${getLiquidGlassSurfaceClasses(isBright)}`}
                        style={getLiquidGlassInlineStyle(isBright)}
                    >
                        <span className="font-bold text-sm tracking-wider">{String(score).padStart(4, '0')}</span>
                        {combo > 1 && (
                            <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-accent/20 text-accent border border-accent/40">
                                x{combo}
                            </span>
                        )}
                        <span className={`inline-flex items-center gap-1 ${isBright ? 'text-zinc-600' : 'text-white/60'}`}>
                            <Trophy size={12} className="text-accent" />
                            {String(bestScore).padStart(4, '0')}
                        </span>
                    </div>

                    <div className="pointer-events-auto inline-flex items-center gap-2">
                        <button
                            type="button"
                            onClick={() => setMuted((m) => !m)}
                            title={muted ? 'Unmute audio' : 'Mute audio'}
                            className={`p-2.5 rounded-full border cursor-pointer transition-transform active:scale-95 ${getLiquidGlassSurfaceClasses(isBright)}`}
                            style={getLiquidGlassInlineStyle(isBright)}
                        >
                            {muted ? <VolumeX size={15} /> : <Volume2 size={15} className="text-accent" />}
                        </button>
                        {typeof onNavigateHome === 'function' && (
                            <button
                                type="button"
                                onClick={onNavigateHome}
                                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border text-xs font-semibold cursor-pointer transition-transform active:scale-95 ${getLiquidGlassSurfaceClasses(isBright)}`}
                                style={getLiquidGlassInlineStyle(isBright)}
                            >
                                <Home size={14} />
                                <span>Home</span>
                            </button>
                        )}
                    </div>
                </div>

                {/* Centered Floating Liquid Glass Start / Game Over Overlay */}
                {phase !== 'playing' && (
                    <div className="absolute inset-0 z-10 flex items-center justify-center p-4 pointer-events-none">
                        <div
                            onPointerDown={(e) => {
                                e.stopPropagation();
                                triggerJump();
                            }}
                            className={`pointer-events-auto max-w-sm w-full rounded-3xl border p-6 text-center cursor-pointer animate-modal-spring ${getLiquidGlassSurfaceClasses(isBright)}`}
                            style={getLiquidGlassInlineStyle(isBright)}
                        >
                            <div className="w-12 h-12 mx-auto mb-3 rounded-2xl bg-accent/15 border border-accent/35 flex items-center justify-center text-accent">
                                <Ghost size={24} />
                            </div>
                            <h2 className="text-xl font-bold tracking-tight">
                                {phase === 'gameover' ? 'Run Complete' : 'Ghost Hop'}
                            </h2>
                            {phase === 'gameover' ? (
                                <div className="mt-1.5 flex items-center justify-center gap-2 text-sm font-mono">
                                    <span>Score <strong className="text-accent">{score}</strong></span>
                                    {isNewRecord && (
                                        <span className="px-2 py-0.5 rounded-full text-[10px] font-sans font-bold bg-accent/20 text-accent border border-accent/40">
                                            NEW BEST
                                        </span>
                                    )}
                                </div>
                            ) : (
                                <p className={`text-xs mt-1 ${isBright ? 'text-zinc-600' : 'text-white/65'}`}>
                                    Double-jump, hold mid-air to glide, and collect golden Q sparks.
                                </p>
                            )}
                            <div className="mt-4 inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-accent/20 border border-accent/45 text-accent text-xs font-bold">
                                <RotateCw size={13} />
                                <span>{phase === 'gameover' ? 'Play Again (Space)' : 'Start Run (Space)'}</span>
                            </div>
                            <p className={`text-[11px] mt-3 ${isBright ? 'text-zinc-500' : 'text-white/45'}`}>
                                Space / Click: Jump &amp; Hold Glide • ↓: Fast Drop
                            </p>
                        </div>
                    </div>
                )}
            </div>
        );
    }

    // Compact embedded card for WebviewErrorOverlay
    return (
        <div className={`rounded-xl border overflow-hidden select-none ${getLiquidGlassCardClasses(isBright)}`}>
            <div className={`flex items-center justify-between px-3 py-1.5 border-b text-[11px] font-mono ${
                isBright ? 'border-black/[0.06] text-zinc-700' : 'border-white/[0.06] text-white/75'
            }`}>
                <div className="flex items-center gap-1.5">
                    <Sparkles size={12} className="text-accent" />
                    <span className="font-semibold tracking-tight">Ghost Hop</span>
                    {combo > 1 && <span className="text-accent font-bold">x{combo}</span>}
                </div>
                <div className="flex items-center gap-3">
                    <span>{String(score).padStart(4, '0')}</span>
                    <span className={`flex items-center gap-1 ${isBright ? 'text-zinc-500' : 'text-white/45'}`}>
                        <Trophy size={10} />
                        {String(bestScore).padStart(4, '0')}
                    </span>
                </div>
            </div>

            <div
                ref={containerRef}
                onPointerDown={handlePointerDown}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                        e.preventDefault();
                        triggerJump();
                    }
                }}
                className="relative w-full h-[180px] cursor-pointer outline-none"
            >
                <canvas ref={canvasRef} className="w-full h-full block" />
                {phase !== 'playing' && (
                    <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                        <div className={`px-3.5 py-1.5 rounded-full border backdrop-blur-md text-[11px] font-medium flex items-center gap-1.5 ${
                            isBright
                                ? 'bg-white/75 border-black/10 text-zinc-800 shadow-sm'
                                : 'bg-black/55 border-white/15 text-white/90'
                        }`}>
                            {phase === 'gameover' ? (
                                <>
                                    <RotateCw size={11} className="text-accent" />
                                    <span>Score {score} • Tap or Space to retry</span>
                                </>
                            ) : (
                                <span>Tap or press Space to hop</span>
                            )}
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}
