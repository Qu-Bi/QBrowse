import React, { useState, useEffect, useLayoutEffect, useMemo, useRef, useCallback } from 'react';
import {
    X, ArrowRight, ArrowLeft, Check, Layers, Shield,
    KeyRound, StickyNote, Command, CheckCircle2,
    MousePointerClick, Columns, ShieldCheck, Moon
} from 'lucide-react';
import useUIStore from '../../store/useUIStore';
import useTabStore from '../../store/useTabStore';
import { useTranslation } from '../../i18n/index';
import { getLiquidGlassInlineStyle, getLiquidGlassSurfaceClasses } from '../../utils/liquidGlassStyles';

const getOsKey = () => {
    const osPlatform = (typeof window !== 'undefined' && window.electronAPI?.platform) || (typeof navigator !== 'undefined' && navigator.platform?.toLowerCase().includes('linux') ? 'linux' : typeof navigator !== 'undefined' && navigator.platform?.toLowerCase().includes('mac') ? 'darwin' : 'win32');
    return osPlatform === 'darwin' ? 'darwin' : osPlatform === 'linux' ? 'linux' : 'win32';
};

const getBiometricLabel = () => {
    const osKey = getOsKey();
    return osKey === 'darwin' ? 'Touch ID' : osKey === 'linux' ? 'System Biometrics' : 'Windows Hello';
};
const supportsBiometrics = getOsKey() !== 'linux';

const TOUR_STEPS = [
    {
        id: 'spaces',
        targetId: 'tour-spaces-container',
        featureSelector: null,
        title: 'Multi-Space Isolation',
        icon: Layers,
        badge: 'Workspaces',
        description: 'Keep your workflows cleanly separated. Each workspace (Personal, Work, Ghost, Tor) maintains its own isolated logins, cookies, and tabs so work never bleeds into personal browsing.',
        missionInstruction: 'Click the "Work" workspace in the sidebar switcher or press Ctrl+2',
        missionSuccess: 'Workspace switched! Notice how your tabs, logins, and session cookies are now cleanly isolated.',
        shortcut: 'Ctrl+1, 2, 3'
    },
    {
        id: 'splitview',
        targetId: 'tour-splitview-trigger',
        featureSelector: '#tour-splitview-rightpane',
        title: 'Native Split-Screen View',
        icon: Columns,
        badge: 'Multitasking',
        description: 'Browse two websites simultaneously side-by-side without opening separate windows. Ideal for research, coding beside documentation, or comparing pages.',
        missionInstruction: 'Click the Split View icon on the top bar or press Ctrl+\\ to toggle dual-pane browsing',
        missionSuccess: 'Split view toggled! Notice the secondary browser pane that just opened alongside your tab.',
        shortcut: 'Ctrl+\\'
    },
    {
        id: 'tor',
        targetId: 'tour-tor-trigger',
        featureSelector: '#popover-tor-container',
        title: 'Built-in Tor Onion Network',
        icon: Shield,
        badge: 'Privacy & Onion',
        description: 'Browse the decentralized web with built-in multi-hop circuit encryption. QBrowse routes traffic through encrypted Tor relays to reach .onion domains without third-party proxies.',
        missionInstruction: 'Click the Tor Network icon on the top bar to inspect your active relay circuit',
        missionSuccess: 'Tor circuit open! You can view your multi-hop relay nodes and toggle onion routing anytime.',
        shortcut: 'Top Bar'
    },
    {
        id: 'vault',
        targetId: 'tour-vault-trigger',
        featureSelector: '#popover-vault-container, #qvault-popover',
        title: 'Zero-Knowledge QVault',
        icon: KeyRound,
        badge: 'Hardware Security',
        description: supportsBiometrics
            ? `Your passwords, passkeys, and autofills are encrypted locally on your device using hardware keys and ${getBiometricLabel()} biometric security. Zero plain text ever leaves your PC.`
            : 'Your passwords, passkeys, and autofills are encrypted locally on your device. Zero plain text ever leaves your PC.',
        missionInstruction: 'Click the QVault icon on the top bar to open your local QVault',
        missionSuccess: supportsBiometrics
            ? 'QVault opened! All stored credentials are encrypted locally on your hardware with biometric protection.'
            : 'QVault opened! All stored credentials are encrypted locally on your device.',
        shortcut: 'Top Bar'
    },
    {
        id: 'shield',
        targetId: 'tour-shield-trigger',
        featureSelector: '#popover-adblock-container',
        title: 'Native Ad & Tracker Interceptor',
        icon: ShieldCheck,
        badge: 'Protection',
        description: 'Native network filtering stops third-party telemetry, crypto-miners, fingerprinting scripts, and intrusive ads before requests leave your machine.',
        missionInstruction: 'Click the Shield icon on the top bar to inspect blocked trackers and protection rules',
        missionSuccess: 'QShield inspector open! You can view live blocked telemetry domains and toggle protection rules.',
        shortcut: 'Top Bar'
    },
    {
        id: 'darkmode',
        targetId: 'tour-darkmode-trigger',
        featureSelector: '#popover-darkmode-container',
        title: 'Smart Dark Mode & Themes',
        icon: Moon,
        badge: 'Appearance',
        description: 'Tailor your visual aesthetic effortlessly. Switch between dark, light, or Smart Invert to adapt bright websites without harsh glare.',
        missionInstruction: 'Click the Theme icon on the top bar to inspect appearance options',
        missionSuccess: 'Theme panel opened! You can switch between dark, light, and smart invert modes.',
        shortcut: 'Top Bar'
    },
    {
        id: 'toolhub',
        targetId: 'tour-toolhub-trigger',
        featureSelector: '#toolhub-container, #toolhub-drawer-panel',
        title: 'ToolHub & Sticky Notes',
        icon: StickyNote,
        badge: 'Research & Tools',
        description: 'Highlight text on any webpage to pin persistent notes that survive reloads and restarts, alongside a local AI assistant, clean PDF exports, and clipboard history.',
        missionInstruction: 'Click the ToolHub edge handle or press Ctrl+J to open the drawer',
        missionSuccess: 'ToolHub is open! Attach notes to any site, browse clips, or chat with your local AI assistant.',
        shortcut: 'Ctrl+J'
    },
    {
        id: 'omnibox',
        targetId: 'tour-omnibox-trigger',
        featureSelector: '#omnibox-palette, #omnibox-card',
        title: 'Smart Omnibox & Command Palette',
        icon: Command,
        badge: 'Universal Command',
        description: 'A universal launchpad for everything. Search with bang shortcuts (!yt, @github), run power commands (>pdf, >clear), compute math, or query local AI.',
        missionInstruction: 'Press Ctrl+K or click the address bar to command QBrowse',
        missionSuccess: 'Omnibox activated! Type !yt for YouTube, @github for repos, or > for browser commands.',
        shortcut: 'Ctrl+K'
    }
];

function lerpVal(a, b, alpha) {
    return a + (b - a) * alpha;
}

function rectsClose(r1, r2, eps = 0.5) {
    if (!r1 && !r2) return true;
    if (!r1 || !r2) return false;
    return (
        Math.abs(r1.top - r2.top) <= eps &&
        Math.abs(r1.left - r2.left) <= eps &&
        Math.abs(r1.width - r2.width) <= eps &&
        Math.abs(r1.height - r2.height) <= eps &&
        Math.abs((r1.cornerRadius || 0) - (r2.cornerRadius || 0)) <= eps
    );
}

function measureElementRect(el, { isTrigger = false, frameCurvature = 'default' } = {}) {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return null;
    const cs = window.getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) {
        return null;
    }

    const isSmallButton = isTrigger && r.width <= 48 && r.height <= 48;
    const pad = isSmallButton ? 4 : 5;
    const top = Math.max(0, r.top - pad);
    const left = Math.max(0, r.left - pad);
    const width = r.width + pad * 2;
    const height = r.height + pad * 2;
    const maxRadius = Math.min(width, height) / 2;

    // Resolve radius accurately without forcing rounded pills onto sharp split panes
    let cornerRadius = 0;
    const rawBr = parseFloat(cs.borderRadius);
    const hasNumericBr = Number.isFinite(rawBr) && rawBr > 0;
    const isFullPill = el.classList.contains('rounded-full') || cs.borderRadius.includes('9999px') || (hasNumericBr && rawBr >= Math.min(r.width, r.height) / 2 - 1);

    if (isTrigger) {
        if (isFullPill || isSmallButton) {
            cornerRadius = frameCurvature === 'square' ? Math.min(6, maxRadius) : maxRadius;
        } else {
            cornerRadius = hasNumericBr ? Math.min(rawBr + pad, maxRadius) : (frameCurvature === 'square' ? 0 : 12);
        }
    } else {
        // Feature panel / drawer / omnibox / split pane: preserve exact CSS radius (0 for sharp panes!)
        if (!hasNumericBr) {
            // Check first child card if wrapper itself has no radius (e.g. #omnibox-palette -> #omnibox-card)
            const firstChild = el.firstElementChild;
            const childBr = firstChild ? parseFloat(window.getComputedStyle(firstChild).borderRadius) : 0;
            cornerRadius = Number.isFinite(childBr) && childBr > 0 ? Math.min(childBr + pad, maxRadius) : 0;
        } else {
            cornerRadius = Math.min(rawBr + pad, Math.min(34, maxRadius));
        }
    }

    return { top, left, width, height, cornerRadius };
}

function computeAnchoredPlacement(anchorRect, cardWidth, cardHeight, vw, vh) {
    const margin = 16;
    const gap = 14;
    const safeW = Math.min(cardWidth, vw - margin * 2);
    const safeH = Math.min(cardHeight, vh - margin * 2);

    if (!anchorRect || (anchorRect.width > vw * 0.65 && anchorRect.height > vh * 0.65)) {
        return {
            left: Math.round((vw - safeW) / 2),
            top: Math.max(margin, vh - safeH - 24),
            placement: 'center',
            caretOffset: null
        };
    }

    const anchorCenterX = anchorRect.left + anchorRect.width / 2;
    const anchorCenterY = anchorRect.top + anchorRect.height / 2;
    const anchorBottom = anchorRect.top + anchorRect.height;
    const anchorRight = anchorRect.left + anchorRect.width;

    const spaceBelow = vh - anchorBottom - margin;
    const spaceAbove = anchorRect.top - margin;
    const spaceRight = vw - anchorRight - margin;
    const spaceLeft = anchorRect.left - margin;

    const clampX = (x) => Math.max(margin, Math.min(vw - safeW - margin, x));
    const clampY = (y) => Math.max(margin, Math.min(vh - safeH - margin, y));

    // Prefer side placement for tall vertical panels (Sidebar / ToolHub / Split-screen pane)
    const isTallPanel = anchorRect.height > vh * 0.45 && anchorRect.width < vw * 0.58;
    if (isTallPanel) {
        if (spaceRight >= safeW + gap) {
            const left = Math.round(anchorRight + gap);
            const top = Math.round(clampY(anchorCenterY - safeH / 2));
            return { left, top, placement: 'right', caretOffset: Math.max(24, Math.min(safeH - 24, anchorCenterY - top)) };
        }
        if (spaceLeft >= safeW + gap) {
            const left = Math.round(anchorRect.left - safeW - gap);
            const top = Math.round(clampY(anchorCenterY - safeH / 2));
            return { left, top, placement: 'left', caretOffset: Math.max(24, Math.min(safeH - 24, anchorCenterY - top)) };
        }
    }

    // Prefer below for top-half elements, above for bottom-half elements
    if (anchorCenterY <= vh * 0.52 && spaceBelow >= safeH + gap) {
        const left = Math.round(clampX(anchorCenterX - safeW / 2));
        const top = Math.round(anchorBottom + gap);
        return { left, top, placement: 'bottom', caretOffset: Math.max(24, Math.min(safeW - 24, anchorCenterX - left)) };
    }
    if (spaceAbove >= safeH + gap) {
        const left = Math.round(clampX(anchorCenterX - safeW / 2));
        const top = Math.round(anchorRect.top - safeH - gap);
        return { left, top, placement: 'top', caretOffset: Math.max(24, Math.min(safeW - 24, anchorCenterX - left)) };
    }
    if (spaceBelow >= safeH + gap) {
        const left = Math.round(clampX(anchorCenterX - safeW / 2));
        const top = Math.round(anchorBottom + gap);
        return { left, top, placement: 'bottom', caretOffset: Math.max(24, Math.min(safeW - 24, anchorCenterX - left)) };
    }
    if (spaceRight >= safeW + gap) {
        const left = Math.round(anchorRight + gap);
        const top = Math.round(clampY(anchorCenterY - safeH / 2));
        return { left, top, placement: 'right', caretOffset: Math.max(24, Math.min(safeH - 24, anchorCenterY - top)) };
    }
    if (spaceLeft >= safeW + gap) {
        const left = Math.round(anchorRect.left - safeW - gap);
        const top = Math.round(clampY(anchorCenterY - safeH / 2));
        return { left, top, placement: 'left', caretOffset: Math.max(24, Math.min(safeH - 24, anchorCenterY - top)) };
    }

    return {
        left: Math.round((vw - safeW) / 2),
        top: Math.max(margin, vh - safeH - 24),
        placement: 'center',
        caretOffset: null
    };
}

export default function LivingTour({ onExit }) {
    const { t } = useTranslation();
    const [tourMode, setTourMode] = useState('advanced'); // 'advanced' | 'quick'
    const [currentStep, setCurrentStep] = useState(0);
    const [slideDirection, setSlideDirection] = useState('next');

    const [targetRect, setTargetRect] = useState(null);
    const [featureRect, setFeatureRect] = useState(null);
    const [cardSize, setCardSize] = useState({ width: 416, height: 280 });
    const [viewportSize, setViewportSize] = useState(() => ({
        width: typeof window !== 'undefined' ? window.innerWidth : 1280,
        height: typeof window !== 'undefined' ? window.innerHeight : 800
    }));

    const cardRef = useRef(null);
    const goalTargetRef = useRef(null);
    const goalFeatureRef = useRef(null);
    const animTargetRef = useRef(null);
    const animFeatureRef = useRef(null);

    // Live App State Hooks
    const theme = useUIStore(state => state.theme);
    const activeSpace = useTabStore(state => state.activeSpace);
    const isSplitView = useUIStore(state => state.isSplitView);
    const activePopover = useUIStore(state => state.activePopover);
    const isRightPanelOpen = useUIStore(state => state.isRightPanelOpen);
    const isOmniboxOpen = useUIStore(state => state.isOmniboxOpen);
    const showToast = useUIStore(state => state.showToast);
    const isModalClosing = useUIStore(state => state.isModalClosing);
    const closingModal = useUIStore(state => state.closingModal);
    const settings = useUIStore(state => state.settings);
    const isSystemReducedMotion = useUIStore(state => state.isSystemReducedMotion);

    const isBright = theme === 'light' && activeSpace !== 'ghost' && activeSpace !== 'tor';
    const isReducedMotion = Boolean(settings?.a11yReducedMotion || isSystemReducedMotion);
    const isClosing = isModalClosing && (closingModal === 'tutorial' || closingModal === 'tour');
    const toolHubPosition = settings?.toolHubPosition || 'right';
    const frameCurvature = settings?.frameCurvature || 'default';
    const hasWorkSpace = (settings?.customSpaces || []).some(s => s.id === 'work');

    const localizedSteps = useMemo(() => {
        const osKey = getOsKey();
        const biometric = t(`tools.passkey.biometrics.${osKey}`, null, getBiometricLabel());
        const edgeSide = toolHubPosition === 'left'
            ? t('tools.tour.leftEdge', null, 'left screen edge')
            : t('tools.tour.rightEdge', null, 'right screen edge');

        return TOUR_STEPS.map(s => {
            let missionInstruction = t(`tools.tour.steps.${s.id}.missionInstruction`, null, s.missionInstruction);
            if (s.id === 'spaces' && !hasWorkSpace) {
                missionInstruction = t('tools.tour.steps.spaces.missionInstructionFallback', null, 'Click Ghost / Tor in the sidebar switcher or press Ctrl+2');
            } else if (s.id === 'toolhub') {
                missionInstruction = t(
                    'tools.tour.steps.toolhub.missionInstructionSide',
                    { side: edgeSide },
                    `Click the ToolHub handle on the ${edgeSide} or press Ctrl+J to open the drawer`
                );
            }

            return {
                ...s,
                title: t(`tools.tour.steps.${s.id}.title`, null, s.title),
                badge: t(`tools.tour.steps.${s.id}.badge`, null, s.badge),
                description: s.id === 'vault'
                    ? t('tools.tour.steps.vault.description', { biometric }, s.description)
                    : t(`tools.tour.steps.${s.id}.description`, null, s.description),
                missionInstruction,
                missionSuccess: t(`tools.tour.steps.${s.id}.missionSuccess`, null, s.missionSuccess),
                shortcut: s.shortcut === 'Top Bar' ? t('tools.tour.topBarShortcut', null, 'Top Bar') : s.shortcut
            };
        });
    }, [t, toolHubPosition, hasWorkSpace]);

    const step = localizedSteps[currentStep] || localizedSteps[0];

    const dismissOpenOverlays = useCallback(() => {
        const ui = useUIStore.getState();
        ui.closePopover();
        ui.closeOmnibox();
        ui.setIsRightPanelOpen(false);
        ui.closeTabMap();
        if (ui.isSplitView) {
            ui.toggleSplitView();
        }
    }, []);

    const handleExitTour = useCallback(() => {
        dismissOpenOverlays();
        localStorage.setItem('qbrowse_tutorial_done', 'true');
        showToast(t('tools.tour.exitToast', null, 'Tour closed. Press Ctrl+K anytime to explore QBrowse!'));
        if (onExit) {
            onExit();
        } else {
            useUIStore.getState().setTutorialDone(true);
            useUIStore.getState().closeModal();
        }
    }, [dismissOpenOverlays, onExit, showToast, t]);

    const handleNext = useCallback(() => {
        dismissOpenOverlays();
        setSlideDirection('next');
        if (currentStep < TOUR_STEPS.length - 1) {
            setCurrentStep(prev => prev + 1);
        } else {
            handleExitTour();
        }
    }, [currentStep, dismissOpenOverlays, handleExitTour]);

    const handleBack = useCallback(() => {
        dismissOpenOverlays();
        setSlideDirection('back');
        if (currentStep > 0) {
            setCurrentStep(prev => prev - 1);
        }
    }, [currentStep, dismissOpenOverlays]);

    const handleStepJump = useCallback((idx) => {
        dismissOpenOverlays();
        setSlideDirection(idx >= currentStep ? 'next' : 'back');
        setCurrentStep(idx);
    }, [currentStep, dismissOpenOverlays]);

    const isMissionCompleted = useMemo(() => {
        switch (currentStep) {
            case 0:
                return activeSpace === 'work' || activeSpace === 'ghost' || activeSpace === 'tor';
            case 1:
                return isSplitView;
            case 2:
                return activePopover === 'tor' || activeSpace === 'tor';
            case 3:
                return activePopover === 'vault';
            case 4:
                return activePopover === 'adblock';
            case 5:
                return activePopover === 'darkmode';
            case 6:
                return isRightPanelOpen;
            case 7:
                return isOmniboxOpen;
            default:
                return false;
        }
    }, [currentStep, activeSpace, isSplitView, activePopover, isRightPanelOpen, isOmniboxOpen]);

    // Track card size for smart anchored placement
    useLayoutEffect(() => {
        const el = cardRef.current;
        if (!el || typeof ResizeObserver === 'undefined') return;
        const update = () => {
            const rect = el.getBoundingClientRect();
            if (rect.width > 0 && rect.height > 0) {
                setCardSize(prev => (
                    Math.abs(prev.width - rect.width) > 2 || Math.abs(prev.height - rect.height) > 2
                        ? { width: rect.width, height: rect.height }
                        : prev
                ));
            }
        };
        update();
        const ro = new ResizeObserver(update);
        ro.observe(el);
        return () => ro.disconnect();
    }, [currentStep, tourMode, isMissionCompleted]);

    // Synchronized 60fps rAF measurement & interpolation loop:
    // Both SVG <mask> cutouts and focus rings read the exact same interpolated rects -> zero desync.
    useEffect(() => {
        let rafId = null;

        const updateMeasurements = () => {
            const vw = window.innerWidth;
            const vh = window.innerHeight;
            setViewportSize(prev => (prev.width !== vw || prev.height !== vh ? { width: vw, height: vh } : prev));

            const shouldHideTargetForFeature =
                (step.id === 'omnibox' && isOmniboxOpen) ||
                (step.id === 'toolhub' && isRightPanelOpen);

            const triggerEl = shouldHideTargetForFeature ? null : document.getElementById(step.targetId);
            goalTargetRef.current = measureElementRect(triggerEl, { isTrigger: true, frameCurvature });

            let featEl = null;
            if (step.featureSelector) {
                const candidates = step.featureSelector.split(',').map(s => s.trim()).filter(Boolean);
                for (const sel of candidates) {
                    const found = document.querySelector(sel);
                    if (found) {
                        const m = measureElementRect(found, { isTrigger: false, frameCurvature });
                        if (m && m.width > 30 && m.height > 30) {
                            featEl = m;
                            break;
                        }
                    }
                }
            }
            goalFeatureRef.current = featEl;
        };

        const tick = () => {
            updateMeasurements();

            const stepRect = (animRef, goalRef, setter) => {
                const goal = goalRef.current;
                const cur = animRef.current;

                if (!goal) {
                    if (cur !== null) {
                        animRef.current = null;
                        setter(null);
                    }
                    return;
                }

                if (!cur || isReducedMotion) {
                    animRef.current = goal;
                    setter(goal);
                    return;
                }

                if (rectsClose(cur, goal, 0.4)) {
                    if (!rectsClose(cur, goal, 0.05)) {
                        animRef.current = goal;
                        setter(goal);
                    }
                    return;
                }

                const alpha = 0.26;
                const next = {
                    top: lerpVal(cur.top, goal.top, alpha),
                    left: lerpVal(cur.left, goal.left, alpha),
                    width: lerpVal(cur.width, goal.width, alpha),
                    height: lerpVal(cur.height, goal.height, alpha),
                    cornerRadius: lerpVal(cur.cornerRadius, goal.cornerRadius, alpha)
                };
                animRef.current = next;
                setter(next);
            };

            stepRect(animTargetRef, goalTargetRef, setTargetRect);
            stepRect(animFeatureRef, goalFeatureRef, setFeatureRect);

            rafId = requestAnimationFrame(tick);
        };

        rafId = requestAnimationFrame(tick);
        return () => {
            if (rafId) cancelAnimationFrame(rafId);
        };
    }, [step.id, step.targetId, step.featureSelector, isOmniboxOpen, isRightPanelOpen, activePopover, isSplitView, activeSpace, frameCurvature, isReducedMotion]);

    // Capture-phase keyboard handling so Escape dismisses open sub-overlays first without double-exiting the tour
    useEffect(() => {
        const handleKeyDown = (e) => {
            if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                if (typeof e.stopImmediatePropagation === 'function') e.stopImmediatePropagation();

                const ui = useUIStore.getState();
                if (ui.activePopover) {
                    ui.closePopover();
                    return;
                }
                if (ui.isOmniboxOpen) {
                    ui.closeOmnibox();
                    return;
                }
                if (ui.isRightPanelOpen) {
                    ui.setIsRightPanelOpen(false);
                    return;
                }
                if (ui.isTabMapOpen) {
                    ui.closeTabMap();
                    return;
                }
                handleExitTour();
                return;
            }

            if (e.key === 'ArrowRight') {
                e.preventDefault();
                handleNext();
            } else if (e.key === 'ArrowLeft' && currentStep > 0) {
                e.preventDefault();
                handleBack();
            }
        };

        window.addEventListener('keydown', handleKeyDown, true);
        return () => window.removeEventListener('keydown', handleKeyDown, true);
    }, [currentStep, handleBack, handleExitTour, handleNext]);

    const StepIcon = step.icon;
    const anchorGoal = goalFeatureRef.current || goalTargetRef.current || featureRect || targetRect;
    const cardPos = useMemo(
        () => computeAnchoredPlacement(anchorGoal, cardSize.width, cardSize.height, viewportSize.width, viewportSize.height),
        [anchorGoal, cardSize.width, cardSize.height, viewportSize.width, viewportSize.height]
    );

    const scrimFill = isBright ? 'rgba(15, 23, 42, 0.34)' : 'rgba(6, 8, 14, 0.58)';
    const accentGlow = '0 0 0 4px rgba(var(--accent-rgb, 212, 188, 148), 0.16), 0 12px 32px rgba(0, 0, 0, 0.28)';

    return (
        <div
            className={`fixed inset-0 z-[600000] pointer-events-none select-none font-sans transition-opacity duration-200 ${
                isClosing ? 'opacity-0' : 'opacity-100'
            }`}
        >
            <style>{`
                @keyframes hudSlideNext {
                    0% { opacity: 0; transform: translateX(18px); }
                    100% { opacity: 1; transform: translateX(0); }
                }
                @keyframes hudSlideBack {
                    0% { opacity: 0; transform: translateX(-18px); }
                    100% { opacity: 1; transform: translateX(0); }
                }
                .animate-hud-slide-next {
                    animation: hudSlideNext 0.28s cubic-bezier(0.16, 1, 0.3, 1) both;
                }
                .animate-hud-slide-back {
                    animation: hudSlideBack 0.28s cubic-bezier(0.16, 1, 0.3, 1) both;
                }
            `}</style>

            {/* Synchronized SVG Mask Overlay (cutouts share exact rAF coordinates with focus rings) */}
            <svg className="fixed inset-0 w-full h-full pointer-events-none z-[600000]">
                <defs>
                    <mask id="qbrowse-spotlight-mask">
                        <rect x="0" y="0" width="100%" height="100%" fill="white" />
                        {targetRect && (
                            <rect
                                x={targetRect.left}
                                y={targetRect.top}
                                width={targetRect.width}
                                height={targetRect.height}
                                rx={targetRect.cornerRadius}
                                ry={targetRect.cornerRadius}
                                fill="black"
                            />
                        )}
                        {featureRect && (
                            <rect
                                x={featureRect.left}
                                y={featureRect.top}
                                width={featureRect.width}
                                height={featureRect.height}
                                rx={featureRect.cornerRadius}
                                ry={featureRect.cornerRadius}
                                fill="black"
                            />
                        )}
                    </mask>
                </defs>
                <rect
                    x="0"
                    y="0"
                    width="100%"
                    height="100%"
                    fill={scrimFill}
                    mask="url(#qbrowse-spotlight-mask)"
                />
            </svg>

            {/* Single VisionOS Specular Halo: Trigger */}
            {targetRect && (
                <div
                    className="fixed pointer-events-none z-[600005]"
                    style={{
                        top: targetRect.top,
                        left: targetRect.left,
                        width: targetRect.width,
                        height: targetRect.height,
                        borderRadius: `${targetRect.cornerRadius}px`,
                        border: '1.5px solid var(--accent, #d4bc94)',
                        boxShadow: accentGlow
                    }}
                />
            )}

            {/* Single VisionOS Specular Halo: Activated Feature */}
            {featureRect && (
                <div
                    className="fixed pointer-events-none z-[600005]"
                    style={{
                        top: featureRect.top,
                        left: featureRect.left,
                        width: featureRect.width,
                        height: featureRect.height,
                        borderRadius: `${featureRect.cornerRadius}px`,
                        border: '1.5px solid var(--accent, #d4bc94)',
                        boxShadow: accentGlow
                    }}
                />
            )}

            {/* Contextually Anchored Liquid Glass Spatial Popover Card */}
            <div
                ref={cardRef}
                id="tour-hud-card"
                style={{
                    position: 'fixed',
                    left: `${cardPos.left}px`,
                    top: `${cardPos.top}px`,
                    width: '416px',
                    maxWidth: 'calc(100vw - 32px)',
                    transition: isReducedMotion
                        ? 'opacity 180ms ease-out'
                        : 'left 360ms cubic-bezier(0.22, 1, 0.36, 1), top 360ms cubic-bezier(0.22, 1, 0.36, 1), opacity 220ms ease-out, transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
                    transform: isClosing ? 'scale(0.96)' : 'scale(1)',
                    ...getLiquidGlassInlineStyle(isBright)
                }}
                className={`z-[600010] pointer-events-auto rounded-[1.5rem] p-5 flex flex-col gap-3.5 relative ${getLiquidGlassSurfaceClasses(isBright)}`}
            >
                {/* Directional Glass Caret */}
                {cardPos.caretOffset !== null && cardPos.placement === 'bottom' && (
                    <div
                        style={{ left: `${cardPos.caretOffset}px` }}
                        className={`absolute -top-[6px] -translate-x-1/2 w-3 h-3 rotate-45 border-l border-t pointer-events-none ${
                            isBright
                                ? 'bg-white/90 border-black/[0.08]'
                                : 'bg-[#181a28]/95 border-white/[0.12]'
                        }`}
                    />
                )}
                {cardPos.caretOffset !== null && cardPos.placement === 'top' && (
                    <div
                        style={{ left: `${cardPos.caretOffset}px` }}
                        className={`absolute -bottom-[6px] -translate-x-1/2 w-3 h-3 rotate-45 border-r border-b pointer-events-none ${
                            isBright
                                ? 'bg-white/90 border-black/[0.08]'
                                : 'bg-[#181a28]/95 border-white/[0.12]'
                        }`}
                    />
                )}
                {cardPos.caretOffset !== null && cardPos.placement === 'right' && (
                    <div
                        style={{ top: `${cardPos.caretOffset}px` }}
                        className={`absolute -left-[6px] -translate-y-1/2 w-3 h-3 rotate-45 border-l border-b pointer-events-none ${
                            isBright
                                ? 'bg-white/90 border-black/[0.08]'
                                : 'bg-[#181a28]/95 border-white/[0.12]'
                        }`}
                    />
                )}
                {cardPos.caretOffset !== null && cardPos.placement === 'left' && (
                    <div
                        style={{ top: `${cardPos.caretOffset}px` }}
                        className={`absolute -right-[6px] -translate-y-1/2 w-3 h-3 rotate-45 border-r border-t pointer-events-none ${
                            isBright
                                ? 'bg-white/90 border-black/[0.08]'
                                : 'bg-[#181a28]/95 border-white/[0.12]'
                        }`}
                    />
                )}

                {/* Top Specular Rim Reflection */}
                <div
                    className={`absolute top-0 inset-x-6 h-px bg-gradient-to-r from-transparent ${
                        isBright ? 'via-black/10' : 'via-white/30'
                    } to-transparent pointer-events-none`}
                />

                {/* Header Row: Icon, Category Badge, Inline Guided/Quick Switcher, Close */}
                <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                        <div className="w-7 h-7 rounded-xl bg-accent/15 border border-accent/25 flex items-center justify-center text-accent shrink-0">
                            <StepIcon size={14} />
                        </div>
                        <span className="text-[10px] font-bold uppercase tracking-wider text-accent bg-accent/12 px-2 py-0.5 rounded-full border border-accent/20 truncate">
                            {step.badge}
                        </span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                        <div
                            className={`flex items-center p-0.5 rounded-lg border text-[10px] font-semibold ${
                                isBright
                                    ? 'bg-black/[0.04] border-black/[0.08]'
                                    : 'bg-white/[0.05] border-white/[0.08]'
                            }`}
                        >
                            <button
                                type="button"
                                onClick={() => setTourMode('advanced')}
                                className={`px-2 py-0.5 rounded-md transition cursor-pointer ${
                                    tourMode === 'advanced'
                                        ? 'bg-accent text-zinc-950 font-bold shadow-sm'
                                        : (isBright ? 'text-zinc-600 hover:text-zinc-900' : 'text-white/55 hover:text-white')
                                }`}
                            >
                                {t('tools.tour.interactiveBadge', null, 'Guided')}
                            </button>
                            <button
                                type="button"
                                onClick={() => setTourMode('quick')}
                                className={`px-2 py-0.5 rounded-md transition cursor-pointer ${
                                    tourMode === 'quick'
                                        ? 'bg-accent text-zinc-950 font-bold shadow-sm'
                                        : (isBright ? 'text-zinc-600 hover:text-zinc-900' : 'text-white/55 hover:text-white')
                                }`}
                            >
                                {t('tools.tour.overviewBadge', null, 'Quick')}
                            </button>
                        </div>

                        <button
                            type="button"
                            onClick={handleExitTour}
                            className={`p-1 rounded-lg transition cursor-pointer ${
                                isBright
                                    ? 'text-zinc-500 hover:text-zinc-900 hover:bg-black/[0.06]'
                                    : 'text-white/45 hover:text-white hover:bg-white/10'
                            }`}
                            title={t('tools.tour.closeTitle', null, 'Close Tour (Esc)')}
                        >
                            <X size={14} />
                        </button>
                    </div>
                </div>

                {/* Animated Step Body */}
                <div
                    key={currentStep}
                    className={`flex flex-col gap-2.5 ${
                        isReducedMotion
                            ? ''
                            : (slideDirection === 'next' ? 'animate-hud-slide-next' : 'animate-hud-slide-back')
                    }`}
                >
                    <div className="flex items-center justify-between gap-2">
                        <h3 className={`text-[15px] font-bold tracking-tight ${isBright ? 'text-zinc-900' : 'text-white'}`}>
                            {step.title}
                        </h3>
                        {step.shortcut && (
                            <kbd
                                className={`px-2 py-0.5 rounded-md border font-mono text-[10px] font-semibold shrink-0 ${
                                    isBright
                                        ? 'bg-black/[0.04] border-black/[0.10] text-zinc-700'
                                        : 'bg-white/[0.07] border-white/[0.12] text-white/75'
                                }`}
                            >
                                {step.shortcut}
                            </kbd>
                        )}
                    </div>

                    <p className={`text-xs leading-relaxed ${isBright ? 'text-zinc-600' : 'text-white/75'}`}>
                        {step.description}
                    </p>

                    {tourMode === 'advanced' && (
                        <div
                            className={`px-3 py-2.5 rounded-xl border flex items-start gap-2.5 transition-colors duration-200 ${
                                isMissionCompleted
                                    ? (isBright
                                        ? 'bg-emerald-500/12 border-emerald-600/25 text-emerald-900'
                                        : 'bg-emerald-500/12 border-emerald-500/30 text-emerald-200')
                                    : (isBright
                                        ? 'bg-black/[0.03] border-black/[0.07] text-zinc-800'
                                        : 'bg-white/[0.04] border-white/[0.08] text-white/90')
                            }`}
                        >
                            <div className="shrink-0 mt-0.5">
                                {isMissionCompleted ? (
                                    <CheckCircle2
                                        size={15}
                                        className={`${isBright ? 'text-emerald-600' : 'text-emerald-400'} ${isReducedMotion ? '' : 'animate-checkmark-bloom'}`}
                                    />
                                ) : (
                                    <MousePointerClick size={15} className="text-accent" />
                                )}
                            </div>
                            <p className="text-[11.5px] font-medium leading-snug">
                                {isMissionCompleted ? step.missionSuccess : step.missionInstruction}
                            </p>
                        </div>
                    )}
                </div>

                {/* Footer Controls: Skip / Back / Step Pills / Next */}
                <div
                    className={`flex items-center justify-between pt-2 border-t ${
                        isBright ? 'border-black/[0.07]' : 'border-white/[0.08]'
                    }`}
                >
                    <div className="flex items-center gap-1.5">
                        <button
                            type="button"
                            onClick={handleExitTour}
                            className={`text-[11px] font-medium px-2 py-1 rounded-lg transition cursor-pointer ${
                                isBright
                                    ? 'text-zinc-500 hover:text-zinc-900 hover:bg-black/[0.05]'
                                    : 'text-white/45 hover:text-white hover:bg-white/[0.06]'
                            }`}
                        >
                            {t('tools.tour.skipTour', null, 'Skip')}
                        </button>

                        {currentStep > 0 && (
                            <button
                                type="button"
                                onClick={handleBack}
                                className={`px-2.5 py-1.5 font-semibold text-[11px] rounded-xl transition flex items-center gap-1 cursor-pointer border ${
                                    isBright
                                        ? 'bg-black/[0.04] hover:bg-black/[0.08] border-black/[0.08] text-zinc-800'
                                        : 'bg-white/[0.05] hover:bg-white/[0.10] border-white/[0.08] text-white/85'
                                }`}
                            >
                                <ArrowLeft size={12} />
                                <span>{t('tools.tour.back', null, 'Back')}</span>
                            </button>
                        )}
                    </div>

                    {/* Step Progress Pills */}
                    <div className="flex items-center gap-1" title={`${currentStep + 1} / ${localizedSteps.length}`}>
                        {localizedSteps.map((_, idx) => (
                            <button
                                key={idx}
                                type="button"
                                onClick={() => handleStepJump(idx)}
                                aria-label={`Step ${idx + 1}`}
                                className={`h-1.5 rounded-full transition-all duration-200 cursor-pointer ${
                                    currentStep === idx
                                        ? 'w-5 bg-accent'
                                        : idx < currentStep
                                            ? 'w-1.5 bg-emerald-400/80 hover:bg-emerald-400'
                                            : (isBright ? 'w-1.5 bg-black/15 hover:bg-black/30' : 'w-1.5 bg-white/20 hover:bg-white/40')
                                }`}
                            />
                        ))}
                    </div>

                    <button
                        type="button"
                        onClick={handleNext}
                        className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer active:scale-95 ${
                            tourMode === 'advanced' && isMissionCompleted
                                ? 'bg-emerald-400 text-zinc-950 shadow-md shadow-emerald-500/20 hover:brightness-105'
                                : 'bg-accent text-zinc-950 shadow-md shadow-accent/20 hover:brightness-105'
                        }`}
                    >
                        <span>
                            {currentStep === localizedSteps.length - 1
                                ? t('tools.tour.finishTour', null, 'Finish')
                                : t('tools.tour.nextStep', null, 'Next')}
                        </span>
                        {currentStep === localizedSteps.length - 1 ? <Check size={13} strokeWidth={3} /> : <ArrowRight size={13} />}
                    </button>
                </div>
            </div>
        </div>
    );
}
