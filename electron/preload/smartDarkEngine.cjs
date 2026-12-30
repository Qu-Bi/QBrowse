'use strict';

module.exports = function initSmartDarkEngine(ctx) {
    const { ipcRenderer, isExtensionPage, isChallengeFrame } = ctx;
    if (isExtensionPage || isChallengeFrame) return;

    // --- SMART DARK MODE ---
    let smartDarkObserver = null;
    let currentSmartDarkConfig = {
        isForceDark: false,
        isExcluded: false,
        excludeMedia: true
    };
    let smartDarkTimer = null;
    let smartDarkSettlingTimers = [];
    let isApplyingSmartDark = false;
    let observedDocEl = false;
    let observedBody = false;
    let observedHead = false;
    let observedSpaRoots = new WeakSet();
    let lastSmartDarkStatusKey = '';

    function emitSmartDarkStatus({ isForceDark, isExcluded, isNativelyDark, isInverted }) {
        try {
            if (typeof window === 'undefined' || window !== window.top) return;
            const url = window.location ? window.location.href : '';
            const payload = {
                isForceDark: Boolean(isForceDark),
                isExcluded: Boolean(isExcluded),
                isNativelyDark: Boolean(isNativelyDark),
                isInverted: Boolean(isInverted),
                url
            };
            const key = JSON.stringify(payload);
            if (key === lastSmartDarkStatusKey) return;
            lastSmartDarkStatusKey = key;
            ipcRenderer.sendToHost('smart-dark-status', payload);
        } catch (_) {}
    }

    function isInternalSmartDarkScheme(protocol) {
        const p = String(protocol || '').toLowerCase();
        return p === 'about:' || p === 'qbrowse:' || p === 'chrome:' || p === 'chrome-extension:' || p === 'devtools:' || p === 'data:' || p === 'blob:' || p === 'view-source:';
    }

    function isAppShellWindow() {
        try {
            if (typeof window === 'undefined') return false;
            if (window.electronAPI) return true;
            const loc = window.location;
            if (!loc) return false;
            if (loc.protocol === 'file:' && /index\.html$/i.test(loc.pathname || '')) return true;
            if (loc.hostname === 'localhost' && (loc.port === '1420' || loc.port === '5173')) return true;
            return false;
        } catch (_) {
            return false;
        }
    }

    let smartDarkDomObserver = null;
    let smartDarkRafId = null;
    let smartDarkProcessedNodes = new WeakSet();
    let smartDarkPendingQueue = [];
    let smartDarkAppliedUrl = '';

    function clearSmartDarkSettlingTimers() {
        for (let i = 0; i < smartDarkSettlingTimers.length; i++) {
            clearTimeout(smartDarkSettlingTimers[i]);
        }
        smartDarkSettlingTimers = [];
    }

    function scheduleSmartDarkSettlingChecks() {
        clearSmartDarkSettlingTimers();
        if (!currentSmartDarkConfig.isForceDark || currentSmartDarkConfig.isExcluded) return;
        const delays = [180, 500, 1200, 2500];
        for (let i = 0; i < delays.length; i++) {
            const id = setTimeout(() => {
                if (currentSmartDarkConfig.isForceDark && !currentSmartDarkConfig.isExcluded) {
                    runSmartDark();
                }
            }, delays[i]);
            smartDarkSettlingTimers.push(id);
        }
    }

    function teardownSmartDark(docEl) {
        clearSmartDarkSettlingTimers();
        smartDarkAppliedUrl = '';
        if (smartDarkTimer) {
            clearTimeout(smartDarkTimer);
            smartDarkTimer = null;
        }
        if (smartDarkRafId) {
            cancelAnimationFrame(smartDarkRafId);
            smartDarkRafId = null;
        }
        smartDarkPendingQueue = [];
        smartDarkProcessedNodes = new WeakSet();
        if (smartDarkObserver) {
            smartDarkObserver.disconnect();
            smartDarkObserver = null;
            observedDocEl = false;
            observedBody = false;
            observedHead = false;
            observedSpaRoots = new WeakSet();
        }
        if (smartDarkDomObserver) {
            smartDarkDomObserver.disconnect();
            smartDarkDomObserver = null;
        }
        const styleEl = document.getElementById('qbrowse-smart-dark-style');
        if (styleEl) styleEl.remove();
        const dynStyleEl = document.getElementById('qbrowse-smart-dark-dynamic');
        if (dynStyleEl) dynStyleEl.remove();

        try {
            const modified = document.querySelectorAll('[data-qbrowse-dk]');
            isApplyingSmartDark = true;
            for (let i = 0; i < modified.length; i++) {
                const el = modified[i];
                const orig = el.getAttribute('data-qbrowse-orig-style');
                if (orig === '__none__') {
                    el.removeAttribute('style');
                } else if (orig !== null) {
                    el.setAttribute('style', orig);
                }
                el.removeAttribute('data-qbrowse-orig-style');
                el.removeAttribute('data-qbrowse-dk');
            }
            const tagged = document.querySelectorAll('.qbrowse-counter-invert');
            for (let i = 0; i < tagged.length; i++) {
                tagged[i].classList.remove('qbrowse-counter-invert');
            }
        } catch (_) {}

        if (docEl) {
            if (docEl.classList.contains('qbrowse-smart-dark-active') || docEl.classList.contains('qbrowse-smart-dark-exclude-media')) {
                isApplyingSmartDark = true;
                docEl.classList.remove('qbrowse-smart-dark-active');
                docEl.classList.remove('qbrowse-smart-dark-exclude-media');
            }
        }
        setTimeout(() => { isApplyingSmartDark = false; }, 50);
    }

    const SMART_DARK_NAMED_COLORS = {
        white: [255, 255, 255],
        black: [0, 0, 0],
        whitesmoke: [245, 245, 245],
        ivory: [255, 255, 240],
        aliceblue: [240, 248, 255],
        ghostwhite: [248, 248, 255],
        snow: [255, 250, 250],
        linen: [250, 240, 230],
        beige: [245, 245, 220],
        lightgray: [211, 211, 211],
        lightgrey: [211, 211, 211],
        gainsboro: [220, 220, 220],
        silver: [192, 192, 192],
        seashell: [255, 245, 238],
        oldlace: [253, 245, 230],
        mintcream: [245, 255, 250],
        azure: [240, 255, 255]
    };

    function parseSmartDarkCssColor(str, minAlpha = 0.05) {
        if (!str || typeof str !== 'string') return null;
        const trimmed = str.trim().toLowerCase();
        if (!trimmed || trimmed === 'transparent' || trimmed === 'none' || trimmed === 'inherit' || trimmed === 'initial' || trimmed === 'currentcolor') return null;

        if (SMART_DARK_NAMED_COLORS[trimmed]) {
            const [r, g, b] = SMART_DARK_NAMED_COLORS[trimmed];
            return { r, g, b, a: 1 };
        }

        if (trimmed[0] === '#') {
            const hex = trimmed.slice(1);
            if (hex.length === 3 || hex.length === 4) {
                const r = parseInt(hex[0] + hex[0], 16);
                const g = parseInt(hex[1] + hex[1], 16);
                const b = parseInt(hex[2] + hex[2], 16);
                const a = hex.length === 4 ? parseInt(hex[3] + hex[3], 16) / 255 : 1;
                if (![r, g, b, a].every(Number.isFinite) || a < minAlpha) return null;
                return { r, g, b, a };
            }
            if (hex.length === 6 || hex.length === 8) {
                const r = parseInt(hex.slice(0, 2), 16);
                const g = parseInt(hex.slice(2, 4), 16);
                const b = parseInt(hex.slice(4, 6), 16);
                const a = hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1;
                if (![r, g, b, a].every(Number.isFinite) || a < minAlpha) return null;
                return { r, g, b, a };
            }
            return null;
        }

        // CSS Color 4: color(srgb r g b [/ a])
        const srgbMatch = trimmed.match(/^color\(\s*srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+%?))?\s*\)$/);
        if (srgbMatch) {
            let a = 1;
            if (srgbMatch[4] !== undefined) {
                a = srgbMatch[4].endsWith('%') ? parseFloat(srgbMatch[4]) / 100 : parseFloat(srgbMatch[4]);
            }
            if (!Number.isFinite(a) || a < minAlpha) return null;
            return {
                r: Math.max(0, Math.min(255, parseFloat(srgbMatch[1]) * 255)),
                g: Math.max(0, Math.min(255, parseFloat(srgbMatch[2]) * 255)),
                b: Math.max(0, Math.min(255, parseFloat(srgbMatch[3]) * 255)),
                a: Math.max(0, Math.min(1, a))
            };
        }

        // Standard rgb(...) / rgba(...) / space+slash syntax
        if (trimmed.startsWith('rgb')) {
            const nums = trimmed.match(/[\d.]+%?/g);
            if (!nums || nums.length < 3) return null;
            const parseChannel = (token) => token.endsWith('%') ? (parseFloat(token) / 100) * 255 : parseFloat(token);
            let a = 1;
            if (nums.length >= 4) {
                a = nums[3].endsWith('%') ? parseFloat(nums[3]) / 100 : parseFloat(nums[3]);
            }
            if (!Number.isFinite(a) || a < minAlpha) return null;
            const r = parseChannel(nums[0]);
            const g = parseChannel(nums[1]);
            const b = parseChannel(nums[2]);
            if (![r, g, b].every(Number.isFinite)) return null;
            return {
                r: Math.max(0, Math.min(255, r)),
                g: Math.max(0, Math.min(255, g)),
                b: Math.max(0, Math.min(255, b)),
                a: Math.max(0, Math.min(1, a))
            };
        }
        return null;
    }

    function rgbToHsl(r, g, b) {
        r /= 255; g /= 255; b /= 255;
        const max = Math.max(r, g, b);
        const min = Math.min(r, g, b);
        let h = 0, s = 0;
        const l = (max + min) / 2;
        if (max !== min) {
            const d = max - min;
            s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
            if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
            else if (max === g) h = ((b - r) / d + 2) / 6;
            else h = ((r - g) / d + 4) / 6;
        }
        return [h, s, l];
    }

    function hslToRgb(h, s, l) {
        if (s === 0) {
            const v = Math.round(l * 255);
            return [v, v, v];
        }
        const hue2rgb = (p, q, t) => {
            if (t < 0) t += 1;
            if (t > 1) t -= 1;
            if (t < 1 / 6) return p + (q - p) * 6 * t;
            if (t < 1 / 2) return q;
            if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
            return p;
        };
        const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
        const p = 2 * l - q;
        return [
            Math.round(hue2rgb(p, q, h + 1 / 3) * 255),
            Math.round(hue2rgb(p, q, h) * 255),
            Math.round(hue2rgb(p, q, h - 1 / 3) * 255)
        ];
    }

    function formatRgba(r, g, b, a) {
        return a >= 0.995 ? `rgb(${r}, ${g}, ${b})` : `rgba(${r}, ${g}, ${b}, ${Number(a.toFixed(3))})`;
    }

    function transformDarkColor(color, role) {
        if (!color) return null;
        const [h, s, l] = rgbToHsl(color.r, color.g, color.b);
        if (role === 'bg') {
            if (l <= 0.52) return null;
            const nextL = 0.08 + (1 - l) * 0.22;
            const nextS = Math.min(s, 0.42);
            const [r, g, b] = hslToRgb(h, nextS, nextL);
            return formatRgba(r, g, b, color.a);
        }
        if (role === 'text') {
            if (l >= 0.48) return null;
            const nextL = 0.78 + (0.48 - l) * 0.30;
            const nextS = s > 0.12 ? Math.min(0.85, s * 0.92) : s;
            const [r, g, b] = hslToRgb(h, nextS, nextL);
            return formatRgba(r, g, b, color.a);
        }
        if (role === 'border') {
            if (l <= 0.55) return null;
            const nextL = 0.18 + (1 - l) * 0.18;
            const nextS = Math.min(s, 0.32);
            const [r, g, b] = hslToRgb(h, nextS, nextL);
            return formatRgba(r, g, b, color.a);
        }
        return null;
    }

    function getSmartDarkLuminance(color, backdrop = 255) {
        if (!color) return 1;
        const a = typeof color.a === 'number' ? color.a : 1;
        const r = color.r * a + backdrop * (1 - a);
        const g = color.g * a + backdrop * (1 - a);
        const b = color.b * a + backdrop * (1 - a);
        return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    }

    function buildDynamicStylesheetOverrides() {
        const varOverrides = [];
        const seenVars = new Set();
        try {
            const sheets = document.styleSheets;
            for (let i = 0; i < sheets.length && varOverrides.length < 180; i++) {
                const sheet = sheets[i];
                if (!sheet || (sheet.ownerNode && (sheet.ownerNode.id === 'qbrowse-smart-dark-style' || sheet.ownerNode.id === 'qbrowse-smart-dark-dynamic'))) continue;
                let rules = null;
                try {
                    rules = sheet.cssRules;
                } catch (_) {
                    continue;
                }
                if (!rules) continue;
                for (let j = 0; j < rules.length && varOverrides.length < 180; j++) {
                    const rule = rules[j];
                    if (!rule || rule.type !== 1 || !rule.style) continue;
                    const sel = (rule.selectorText || '').trim();
                    if (!/^(:root|html|body)(\s*,\s*(:root|html|body))*$/i.test(sel)) continue;
                    for (let k = 0; k < rule.style.length; k++) {
                        const prop = rule.style[k];
                        if (!prop || !prop.startsWith('--') || seenVars.has(prop)) continue;
                        const val = rule.style.getPropertyValue(prop).trim();
                        const parsed = parseSmartDarkCssColor(val, 0.1);
                        if (!parsed) continue;
                        const lowerProp = prop.toLowerCase();
                        let role = null;
                        if (/(bg|background|surface|canvas|card|paper|fill|layer)/.test(lowerProp)) role = 'bg';
                        else if (/(text|fg|foreground|ink|font|title|heading|label)/.test(lowerProp)) role = 'text';
                        else if (/(border|divider|line|stroke|outline)/.test(lowerProp)) role = 'border';
                        if (!role) {
                            const [, , l] = rgbToHsl(parsed.r, parsed.g, parsed.b);
                            role = l > 0.72 ? 'bg' : (l < 0.30 ? 'text' : null);
                        }
                        if (!role) continue;
                        const nextColor = transformDarkColor(parsed, role);
                        if (nextColor) {
                            seenVars.add(prop);
                            varOverrides.push(`${prop}: ${nextColor} !important;`);
                        }
                    }
                }
            }
        } catch (_) {}
        if (varOverrides.length === 0) return '';
        return `html.qbrowse-smart-dark-active, html.qbrowse-smart-dark-active body {\n${varOverrides.join('\n')}\n}`;
    }

    function isSmartDarkSkippedElement(el) {
        if (!el || el.nodeType !== 1) return true;
        const tag = el.tagName;
        if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'LINK' || tag === 'META' || tag === 'HEAD' ||
            tag === 'TITLE' || tag === 'NOSCRIPT' || tag === 'IMG' || tag === 'VIDEO' || tag === 'PICTURE' ||
            tag === 'CANVAS' || tag === 'IFRAME' || tag === 'AUDIO' || tag === 'SOURCE') {
            return true;
        }
        if (el.id === 'qbrowse-passkey-popup-modal' || el.id === 'qbrowse-oauth-header' || el.id === 'qbrowse-oauth-find-bar') return true;
        if (el.classList && (el.classList.contains('qbrowse-note-badge') || el.classList.contains('qvault-autofill-dropdown') || el.classList.contains('qvault-inline-key-btn'))) return true;
        return false;
    }

    function applyDynamicDarkToElement(el) {
        if (!el || el.nodeType !== 1 || isSmartDarkSkippedElement(el)) return;
        try {
            if (el.tagName === 'SVG') {
                const rect = el.getBoundingClientRect();
                if (rect.width > 0 && rect.width <= 48 && rect.height > 0 && rect.height <= 48) {
                    const st = window.getComputedStyle(el);
                    const fill = parseSmartDarkCssColor(st.fill, 0.3);
                    if (fill && rgbToHsl(fill.r, fill.g, fill.b)[2] < 0.25) {
                        if (!el.hasAttribute('data-qbrowse-dk')) {
                            el.setAttribute('data-qbrowse-orig-style', el.getAttribute('style') || '__none__');
                            el.setAttribute('data-qbrowse-dk', '1');
                        }
                        el.style.setProperty('fill', '#d4d8e0', 'important');
                    }
                }
                return;
            }
            if (el.closest && el.closest('svg')) return;

            const st = window.getComputedStyle(el);
            const bg = parseSmartDarkCssColor(st.backgroundColor, 0.08);
            const fg = parseSmartDarkCssColor(st.color, 0.1);
            const borderTop = parseSmartDarkCssColor(st.borderTopColor, 0.1);
            const hasPhotoBg = st.backgroundImage && st.backgroundImage !== 'none' && st.backgroundImage.includes('url(');

            const nextBg = (!hasPhotoBg && bg) ? transformDarkColor(bg, 'bg') : null;
            const nextFg = fg ? transformDarkColor(fg, 'text') : null;
            const nextBorder = (borderTop && (parseFloat(st.borderTopWidth) > 0 || parseFloat(st.borderBottomWidth) > 0 || parseFloat(st.borderLeftWidth) > 0 || parseFloat(st.borderRightWidth) > 0))
                ? transformDarkColor(borderTop, 'border')
                : null;

            let nextGradient = null;
            if (!hasPhotoBg && st.backgroundImage && st.backgroundImage.includes('linear-gradient')) {
                const replaced = st.backgroundImage.replace(/rgba?\([^)]+\)|#[0-9a-fA-F]{3,8}/g, (tok) => {
                    const p = parseSmartDarkCssColor(tok, 0.05);
                    const t = p ? transformDarkColor(p, 'bg') : null;
                    return t || tok;
                });
                if (replaced !== st.backgroundImage) {
                    nextGradient = replaced;
                }
            }

            if (nextBg || nextFg || nextBorder || nextGradient) {
                if (!el.hasAttribute('data-qbrowse-dk')) {
                    el.setAttribute('data-qbrowse-orig-style', el.getAttribute('style') || '__none__');
                    el.setAttribute('data-qbrowse-dk', '1');
                }
                isApplyingSmartDark = true;
                if (nextBg) el.style.setProperty('background-color', nextBg, 'important');
                if (nextGradient) el.style.setProperty('background-image', nextGradient, 'important');
                if (nextFg) el.style.setProperty('color', nextFg, 'important');
                if (nextBorder) el.style.setProperty('border-color', nextBorder, 'important');
            }
        } catch (_) {}
    }

    function flushSmartDarkDomQueue() {
        smartDarkRafId = null;
        if (!currentSmartDarkConfig.isForceDark || currentSmartDarkConfig.isExcluded) {
            smartDarkPendingQueue = [];
            return;
        }
        const BATCH = 120;
        let count = 0;
        isApplyingSmartDark = true;
        try {
            while (smartDarkPendingQueue.length > 0 && count < BATCH) {
                const el = smartDarkPendingQueue.shift();
                if (!el || smartDarkProcessedNodes.has(el)) continue;
                smartDarkProcessedNodes.add(el);
                applyDynamicDarkToElement(el);
                count++;
            }
        } finally {
            setTimeout(() => { isApplyingSmartDark = false; }, 30);
        }
        if (smartDarkPendingQueue.length > 0) {
            smartDarkRafId = requestAnimationFrame(flushSmartDarkDomQueue);
        }
    }

    function enqueueSmartDarkSubtree(root) {
        if (!root || root.nodeType !== 1) return;
        if (!smartDarkProcessedNodes.has(root)) {
            smartDarkPendingQueue.push(root);
        }
        try {
            const descendants = root.querySelectorAll('*');
            for (let i = 0; i < descendants.length; i++) {
                const node = descendants[i];
                if (!smartDarkProcessedNodes.has(node) && !isSmartDarkSkippedElement(node)) {
                    smartDarkPendingQueue.push(node);
                }
            }
        } catch (_) {}
        if (!smartDarkRafId && smartDarkPendingQueue.length > 0) {
            smartDarkRafId = requestAnimationFrame(flushSmartDarkDomQueue);
        }
    }

    function runSmartDark() {
        const { isForceDark, isExcluded, excludeMedia } = currentSmartDarkConfig;
        const shouldExcludeMedia = excludeMedia !== false;
        try {
            const docEl = document.documentElement;
            if (!docEl) return;

            if (isAppShellWindow()) {
                docEl.classList.remove('qbrowse-smart-dark-active');
                docEl.classList.remove('qbrowse-smart-dark-exclude-media');
                teardownSmartDark(docEl);
                return;
            }

            const isInternalPage = isInternalSmartDarkScheme(window.location && window.location.protocol);

            if (!isForceDark || isExcluded || isInternalPage) {
                teardownSmartDark(docEl);
                emitSmartDarkStatus({
                    isForceDark,
                    isExcluded,
                    isNativelyDark: false,
                    isInverted: false
                });
                return;
            }

            const body = document.body;
            const isCurrentlyActive = docEl.classList.contains('qbrowse-smart-dark-active');
            const currentHref = (window.location && window.location.href) || '';

            if (isCurrentlyActive && smartDarkAppliedUrl === currentHref) {
                const siteFlippedToNativeDark = checkDarkAttrs(docEl) || checkDarkAttrs(body) || checkDarkClasses(docEl) || checkDarkClasses(body);
                if (!siteFlippedToNativeDark) {
                    const isMediaClassActive = docEl.classList.contains('qbrowse-smart-dark-exclude-media');
                    if (shouldExcludeMedia !== isMediaClassActive) {
                        isApplyingSmartDark = true;
                        if (shouldExcludeMedia) docEl.classList.add('qbrowse-smart-dark-exclude-media');
                        else docEl.classList.remove('qbrowse-smart-dark-exclude-media');
                        setTimeout(() => { isApplyingSmartDark = false; }, 50);
                    }
                    if (body) enqueueSmartDarkSubtree(body);
                    emitSmartDarkStatus({
                        isForceDark,
                        isExcluded,
                        isNativelyDark: false,
                        isInverted: true
                    });
                    return;
                }
            } else if (isCurrentlyActive && smartDarkAppliedUrl !== currentHref) {
                teardownSmartDark(docEl);
                requestAnimationFrame(() => runSmartDark());
                return;
            }

            const ensureSmartDarkBaseStyle = () => {
                let styleEl = document.getElementById('qbrowse-smart-dark-style');
                if (!styleEl) {
                    styleEl = document.createElement('style');
                    styleEl.id = 'qbrowse-smart-dark-style';
                    styleEl.textContent = `
                        @media screen {
                            html.qbrowse-smart-dark-active {
                                color-scheme: dark !important;
                                scrollbar-color: #4b5263 #14171d;
                                background-color: #121418 !important;
                                color: #e4e6eb !important;
                            }
                            html.qbrowse-smart-dark-active body {
                                background-color: #121418;
                                color: #e4e6eb;
                            }
                            html.qbrowse-smart-dark-active a:link {
                                color: #7cb7ff;
                            }
                            html.qbrowse-smart-dark-active a:visited {
                                color: #b594ff;
                            }
                            html.qbrowse-smart-dark-active input,
                            html.qbrowse-smart-dark-active textarea,
                            html.qbrowse-smart-dark-active select,
                            html.qbrowse-smart-dark-active button {
                                background-color: #1c2028;
                                color: #e4e6eb;
                                border-color: #2e3440;
                            }
                            html.qbrowse-smart-dark-active pre,
                            html.qbrowse-smart-dark-active code {
                                background-color: #1b1f27;
                                color: #e4e6eb;
                            }
                            html.qbrowse-smart-dark-active hr {
                                border-color: #2a2f3a;
                            }
                            html.qbrowse-smart-dark-active:not(.qbrowse-smart-dark-exclude-media) img,
                            html.qbrowse-smart-dark-active:not(.qbrowse-smart-dark-exclude-media) picture {
                                filter: brightness(0.88) contrast(1.03);
                            }
                        }
                        @media print {
                            html.qbrowse-smart-dark-active {
                                color-scheme: light !important;
                                background-color: #ffffff !important;
                                color: #000000 !important;
                            }
                        }
                    `;
                    (document.head || docEl).appendChild(styleEl);
                }
            };

            // 1. Check explicit theme attributes on html and body (data-theme="dark", dark, etc.)
            const checkDarkAttrs = (el) => {
                if (!el || !el.attributes) return false;
                for (let i = 0; i < el.attributes.length; i++) {
                    const attr = el.attributes[i];
                    const name = (attr.name || '').toLowerCase();
                    if (name === 'class' || name === 'id' || name === 'style') continue;
                    const val = (attr.value || '').toLowerCase().trim();

                    // YouTube / similar: <html dark>, <html dark="true">
                    if ((name === 'dark' || name === 'night') && val !== 'false' && val !== '0') return true;

                    // Theme attributes: data-theme="dark", data-color-mode="dark", data-bs-theme="dark", etc.
                    if (name.includes('theme') || name.includes('color-mode') || name.includes('mode') || name.includes('scheme') || name.includes('palette')) {
                        if (/\b(light|day|white)\b/.test(val)) continue;
                        if (/(^|[-_\s])(dark|night|black|dim|obsidian|midnight)([-_\s]|$)/.test(val)) return true;
                    }
                }
                return false;
            };

            // 2. Check classes on html and body (ignore any qbrowse-* class)
            const checkDarkClasses = (el) => {
                if (!el || !el.classList) return false;
                for (let i = 0; i < el.classList.length; i++) {
                    const cls = el.classList[i].toLowerCase();
                    if (cls.startsWith('qbrowse-')) continue; // CRITICAL: NEVER match our own classes!
                    if (cls === 'dark' || cls === 'dark-mode' || cls === 'dark-theme' || cls === 'theme-dark' ||
                        cls === 'mode-dark' || cls === 'is-dark' || cls === 'night' || cls === 'night-mode' ||
                        cls === 'black-theme' || cls === '_1nfixzc0') {
                        return true;
                    }
                    if (/(^|[-_])(dark|night|black)([-_]|$)/i.test(cls)) {
                        return true;
                    }
                }
                return false;
            };

            let isNativelyDark = false;

            // 3. Check <meta name="color-scheme"> and computed CSS color-scheme
            const metaSchemeEl = document.querySelector('meta[name="color-scheme"]');
            const metaScheme = metaSchemeEl ? (metaSchemeEl.content || '').toLowerCase().trim() : '';
            let computedScheme = '';
            try {
                computedScheme = (window.getComputedStyle(docEl).colorScheme || '').toLowerCase().trim();
            } catch (_) {}

            if (
                metaScheme === 'dark' || metaScheme === 'only dark' ||
                (!isCurrentlyActive && (computedScheme === 'dark' || computedScheme === 'only dark'))
            ) {
                isNativelyDark = true;
            }

            if (!isNativelyDark && (checkDarkAttrs(docEl) || checkDarkAttrs(body) || checkDarkClasses(docEl) || checkDarkClasses(body))) {
                isNativelyDark = true;
            }

            // 4. Inspect actual painted background luminance in visual top-to-bottom paint order
            // (SPA root / main -> body -> html), plus viewport paint-stack sampling for full-bleed dark wrappers.
            let foundExplicitBackground = false;
            if (!isNativelyDark) {
                const spaRoots = [
                    document.getElementById('__next'),
                    document.getElementById('root'),
                    document.getElementById('app'),
                    document.querySelector('[data-reactroot]'),
                    document.querySelector('main')
                ].filter((el) => {
                    if (!el) return false;
                    try {
                        const rect = el.getBoundingClientRect();
                        return rect.width >= 200 && rect.height >= 200;
                    } catch (_) {
                        return true;
                    }
                });

                const orderedLayers = [...spaRoots, body, docEl].filter(Boolean);
                for (const el of orderedLayers) {
                    try {
                        if (isCurrentlyActive && el.hasAttribute && el.hasAttribute('data-qbrowse-dk')) {
                            continue;
                        }
                        const st = window.getComputedStyle(el);
                        const bg = parseSmartDarkCssColor(st.backgroundColor);
                        if (!bg) continue;
                        // Ignore QBrowse's own injected #121418 canvas on html/body while active
                        if (isCurrentlyActive && (el === docEl || el === body) && bg.r === 18 && bg.g === 20 && bg.b === 24 && bg.a >= 0.99) {
                            continue;
                        }
                        foundExplicitBackground = true;
                        const lum = getSmartDarkLuminance(bg, 255);
                        if (lum < 0.38) {
                            isNativelyDark = true;
                        }
                        break;
                    } catch (_) {}
                }

                // Paint-stack sampling via elementsFromPoint to catch dark full-viewport wrappers over white/transparent body
                if (!isNativelyDark && typeof document.elementsFromPoint === 'function') {
                    try {
                        const vw = window.innerWidth || docEl.clientWidth || 0;
                        const vh = window.innerHeight || docEl.clientHeight || 0;
                        if (vw >= 200 && vh >= 200) {
                            const points = [
                                [Math.round(vw * 0.5), Math.round(vh * 0.5)],
                                [Math.round(vw * 0.18), Math.round(vh * 0.3)],
                                [Math.round(vw * 0.82), Math.round(vh * 0.7)]
                            ];
                            const skipTags = new Set(['IMG', 'VIDEO', 'CANVAS', 'SVG', 'IFRAME', 'BUTTON', 'A', 'INPUT', 'SELECT', 'TEXTAREA', 'PATH', 'PICTURE']);
                            let darkPoints = 0;
                            let fullBleedDark = false;
                            for (let p = 0; p < points.length; p++) {
                                const stack = document.elementsFromPoint(points[p][0], points[p][1]) || [];
                                for (let j = 0; j < stack.length; j++) {
                                    const el = stack[j];
                                    if (!el || skipTags.has(el.tagName)) continue;
                                    const st = window.getComputedStyle(el);
                                    const bg = parseSmartDarkCssColor(st.backgroundColor);
                                    if (!bg || bg.a < 0.5) continue;
                                    if (isCurrentlyActive && el.hasAttribute && el.hasAttribute('data-qbrowse-dk')) {
                                        continue;
                                    }
                                    if (isCurrentlyActive && (el === docEl || el === body) && bg.r === 18 && bg.g === 20 && bg.b === 24 && bg.a >= 0.99) {
                                        continue;
                                    }
                                    const rect = el.getBoundingClientRect();
                                    if (rect.width < vw * 0.3 || rect.height < vh * 0.3) continue;
                                    foundExplicitBackground = true;
                                    const lum = getSmartDarkLuminance(bg, 255);
                                    if (lum < 0.38) {
                                        darkPoints++;
                                        if (rect.width >= vw * 0.6 && rect.height >= vh * 0.6) {
                                            fullBleedDark = true;
                                        }
                                    }
                                    break;
                                }
                            }
                            if (fullBleedDark || darkPoints >= 2) {
                                isNativelyDark = true;
                            }
                        }
                    } catch (_) {}
                }
            }

            // 5. Dual color-scheme ("light dark" / "dark light") + prefers-color-scheme: dark + no explicit bg
            // When a page declares dark support and leaves html/body transparent, Chromium paints native dark Canvas.
            if (!isNativelyDark && !foundExplicitBackground) {
                const declaresDarkSupport = /\bdark\b/.test(metaScheme) || (!isCurrentlyActive && /\bdark\b/.test(computedScheme));
                let prefersDark = false;
                try {
                    prefersDark = Boolean(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
                } catch (_) {}
                if (declaresDarkSupport && prefersDark) {
                    isNativelyDark = true;
                }
            }

            // 6. Fallback: If all root backgrounds are transparent, light foreground text implies dark canvas
            if (!isNativelyDark && !foundExplicitBackground && body) {
                try {
                    const bodyFg = parseSmartDarkCssColor(window.getComputedStyle(body).color);
                    if (bodyFg && getSmartDarkLuminance(bodyFg, 0) > 0.72) {
                        isNativelyDark = true;
                    }
                } catch (_) {}
            }

            // Hydration grace delay: if the document is still loading and hasn't shown native dark yet,
            // wait for DOMContentLoaded + settling checks before applying inversion so SPAs don't flash-lock.
            const isStillLoading = document.readyState === 'loading';
            const shouldBeActive = isNativelyDark ? false : !isStillLoading;
            const isMediaClassActive = docEl.classList.contains('qbrowse-smart-dark-exclude-media');
            const desiredMediaClass = shouldBeActive && shouldExcludeMedia;

            if (shouldBeActive !== isCurrentlyActive || desiredMediaClass !== isMediaClassActive) {
                isApplyingSmartDark = true;
                try {
                    if (shouldBeActive) {
                        smartDarkAppliedUrl = currentHref;
                        ensureSmartDarkBaseStyle();
                        docEl.classList.add('qbrowse-smart-dark-active');
                        if (desiredMediaClass) {
                            docEl.classList.add('qbrowse-smart-dark-exclude-media');
                        } else {
                            docEl.classList.remove('qbrowse-smart-dark-exclude-media');
                        }
                        const dynCss = buildDynamicStylesheetOverrides();
                        let dynEl = document.getElementById('qbrowse-smart-dark-dynamic');
                        if (dynCss) {
                            if (!dynEl) {
                                dynEl = document.createElement('style');
                                dynEl.id = 'qbrowse-smart-dark-dynamic';
                                (document.head || docEl).appendChild(dynEl);
                            }
                            dynEl.textContent = dynCss;
                        } else if (dynEl) {
                            dynEl.remove();
                        }
                        if (body) {
                            enqueueSmartDarkSubtree(body);
                            if (!smartDarkDomObserver) {
                                smartDarkDomObserver = new MutationObserver((muts) => {
                                    if (isApplyingSmartDark || !currentSmartDarkConfig.isForceDark || currentSmartDarkConfig.isExcluded) return;
                                    for (let i = 0; i < muts.length; i++) {
                                        const m = muts[i];
                                        if (m.type === 'childList' && m.addedNodes) {
                                            for (let j = 0; j < m.addedNodes.length; j++) {
                                                const n = m.addedNodes[j];
                                                if (n && n.nodeType === 1 && n.id !== 'qbrowse-smart-dark-style' && n.id !== 'qbrowse-smart-dark-dynamic') {
                                                    enqueueSmartDarkSubtree(n);
                                                }
                                            }
                                        }
                                    }
                                });
                                smartDarkDomObserver.observe(body, { childList: true, subtree: true });
                            }
                        }
                    } else {
                        teardownSmartDark(docEl);
                    }
                    if (typeof ctx.updateOAuthThemeGlobal === 'function') {
                        ctx.updateOAuthThemeGlobal();
                    }
                } finally {
                    setTimeout(() => {
                        isApplyingSmartDark = false;
                    }, 50);
                }
            } else if (shouldBeActive && body) {
                // Re-sweep newly settled elements on SPA transitions
                enqueueSmartDarkSubtree(body);
            }

            emitSmartDarkStatus({
                isForceDark,
                isExcluded,
                isNativelyDark,
                isInverted: shouldBeActive
            });

            // Setup MutationObserver with loop-prevention and dynamic attachment (html, body, head stylesheets, SPA roots)
            if (!smartDarkObserver) {
                smartDarkObserver = new MutationObserver((mutations) => {
                    if (isApplyingSmartDark) return;

                    let isRelevant = false;
                    for (const m of mutations) {
                        if (m.type === 'attributes') {
                            if (m.attributeName === 'style' && m.target && m.target.hasAttribute && m.target.hasAttribute('data-qbrowse-dk')) {
                                continue;
                            }
                            if (m.attributeName === 'class') {
                                const oldVal = (m.oldValue || '').replace(/\bqbrowse-[^\s]+/g, '').trim();
                                const currentVal = ((m.target && m.target.className) || '').replace(/\bqbrowse-[^\s]+/g, '').trim();
                                if (oldVal !== currentVal) {
                                    isRelevant = true;
                                    break;
                                }
                            } else {
                                isRelevant = true;
                                break;
                            }
                        } else if (m.type === 'childList' && m.addedNodes && m.addedNodes.length > 0) {
                            for (let i = 0; i < m.addedNodes.length; i++) {
                                const node = m.addedNodes[i];
                                if (!node || node.nodeType !== 1) continue;
                                if (node.id === 'qbrowse-smart-dark-style' || node.id === 'qbrowse-smart-dark-dynamic') continue;
                                const tag = node.tagName;
                                if (tag === 'STYLE') {
                                    isRelevant = true;
                                } else if (tag === 'LINK' && String(node.rel || '').toLowerCase().includes('stylesheet')) {
                                    isRelevant = true;
                                    node.addEventListener('load', () => {
                                        if (smartDarkTimer) clearTimeout(smartDarkTimer);
                                        smartDarkTimer = setTimeout(runSmartDark, 120);
                                    }, { once: true });
                                }
                            }
                            if (isRelevant) break;
                        }
                    }
                    if (!isRelevant) return;

                    if (smartDarkTimer) clearTimeout(smartDarkTimer);
                    smartDarkTimer = setTimeout(runSmartDark, 180);
                });
            }

            const attrFilter = ['class', 'style', 'data-theme', 'data-duet-theme', 'data-color-mode', 'data-bs-theme', 'theme', 'dark'];
            if (docEl && !observedDocEl) {
                smartDarkObserver.observe(docEl, {
                    attributes: true,
                    attributeFilter: attrFilter,
                    attributeOldValue: true,
                    childList: false,
                    subtree: false
                });
                observedDocEl = true;
            }

            if (body && !observedBody) {
                smartDarkObserver.observe(body, {
                    attributes: true,
                    attributeFilter: attrFilter,
                    attributeOldValue: true,
                    childList: false,
                    subtree: false
                });
                observedBody = true;
            }

            if (document.head && !observedHead) {
                smartDarkObserver.observe(document.head, {
                    childList: true,
                    subtree: false
                });
                observedHead = true;
            }

            const spaCandidates = [
                document.getElementById('__next'),
                document.getElementById('root'),
                document.getElementById('app'),
                document.querySelector('[data-reactroot]'),
                document.querySelector('main')
            ];
            for (let i = 0; i < spaCandidates.length; i++) {
                const rootEl = spaCandidates[i];
                if (rootEl && !observedSpaRoots.has(rootEl)) {
                    smartDarkObserver.observe(rootEl, {
                        attributes: true,
                        attributeFilter: attrFilter,
                        attributeOldValue: true,
                        childList: false,
                        subtree: false
                    });
                    observedSpaRoots.add(rootEl);
                }
            }
        } catch (e) {}
    }

    function checkSmartDark(isForceDark, isExcluded, excludeMedia = true) {
        currentSmartDarkConfig = {
            isForceDark: Boolean(isForceDark),
            isExcluded: Boolean(isExcluded),
            excludeMedia: typeof excludeMedia === 'boolean' ? excludeMedia : true
        };
        runSmartDark();
        scheduleSmartDarkSettlingChecks();
        if (typeof ctx.updateOAuthThemeGlobal === 'function') {
            ctx.updateOAuthThemeGlobal();
        }
    }

    window.addEventListener('DOMContentLoaded', () => {
        runSmartDark();
        scheduleSmartDarkSettlingChecks();
    });
    window.addEventListener('load', () => {
        runSmartDark();
        scheduleSmartDarkSettlingChecks();
    });
    window.addEventListener('popstate', () => {
        runSmartDark();
        scheduleSmartDarkSettlingChecks();
    });
    window.addEventListener('hashchange', () => {
        runSmartDark();
        scheduleSmartDarkSettlingChecks();
    });

    ipcRenderer.on('apply-smart-dark', (event, { isForceDark, isExcluded, excludeMedia } = {}) => {
        if (isExtensionPage || isAppShellWindow()) {
            if (document.documentElement) {
                document.documentElement.classList.remove('qbrowse-smart-dark-active');
                document.documentElement.classList.remove('qbrowse-smart-dark-exclude-media');
            }
            return;
        }
        checkSmartDark(isForceDark, isExcluded, excludeMedia);
        if (typeof ctx.updateOAuthThemeGlobal === 'function') {
            ctx.updateOAuthThemeGlobal();
        }
    });

    // Immediately query main process on preload startup for top-level frames so state is ready before DOM ready
    if (typeof window !== 'undefined' && window === window.top && !isExtensionPage && !isAppShellWindow()) {
        try {
            ipcRenderer.invoke('get-smart-dark-state', window.location.href)
                .then(state => {
                    if (state && typeof state.isForceDark === 'boolean') {
                        checkSmartDark(state.isForceDark, state.isExcluded, state.excludeMedia);
                    }
                })
                .catch(() => {});
        } catch (_) {}
    }

    // --- CUSTOM TEXT HIGHLIGHT COLOR & STYLE ---
    function applyWebTextHighlight(cfg = {}) {
        try {
            const styleElId = 'qbrowse-text-highlight-style';
            const existing = document.getElementById(styleElId);
            const styleMode = cfg.style || 'tinted';
            const applyToWeb = cfg.applyToWeb !== false;
            const isInternal = isInternalSmartDarkScheme(window.location && window.location.protocol);
            if (!applyToWeb || styleMode === 'system' || isInternal) {
                if (existing) existing.remove();
                return;
            }
            const rawColor = (cfg.color && cfg.color !== 'accent') ? cfg.color : (cfg.accentColor || '#d4bc94');
            const cleaned = String(rawColor).trim();
            let hex = /^#[0-9a-fA-F]{6}$/.test(cleaned) ? cleaned : '#d4bc94';
            if (/^#[0-9a-fA-F]{3}$/.test(cleaned)) {
                hex = `#${cleaned[1]}${cleaned[1]}${cleaned[2]}${cleaned[2]}${cleaned[3]}${cleaned[3]}`;
            }
            const r = parseInt(hex.slice(1, 3), 16);
            const g = parseInt(hex.slice(3, 5), 16);
            const b = parseInt(hex.slice(5, 7), 16);
            const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;

            let bg = `rgba(${r}, ${g}, ${b}, 0.32)`;
            let fg = 'inherit';
            let shadow = 'none';
            let deco = 'none';
            if (styleMode === 'vibrant') {
                bg = `rgb(${r}, ${g}, ${b})`;
                fg = lum > 0.56 ? '#09090b' : '#ffffff';
            } else if (styleMode === 'glow') {
                bg = `rgba(${r}, ${g}, ${b}, 0.24)`;
                shadow = `0 0 8px rgba(${r}, ${g}, ${b}, 0.55)`;
            } else if (styleMode === 'underline') {
                bg = `rgba(${r}, ${g}, ${b}, 0.16)`;
                deco = `underline solid rgb(${r}, ${g}, ${b})`;
            }

            const cssText = `::selection { background-color: ${bg} !important; color: ${fg} !important; text-shadow: ${shadow} !important; text-decoration: ${deco} !important; }\n::-moz-selection { background-color: ${bg} !important; color: ${fg} !important; text-shadow: ${shadow} !important; text-decoration: ${deco} !important; }`;
            const el = existing || document.createElement('style');
            el.id = styleElId;
            el.textContent = cssText;
            if (!el.isConnected) {
                (document.head || document.documentElement)?.appendChild(el);
            }
        } catch (_) {}
    }

    ipcRenderer.on('apply-text-highlight', (event, cfg) => {
        applyWebTextHighlight(cfg);
    });

    if (typeof window !== 'undefined' && window === window.top) {
        try {
            ipcRenderer.invoke('get-text-highlight-state')
                .then(state => { if (state) applyWebTextHighlight(state); })
                .catch(() => {});
        } catch (_) {}
    }


    ctx.checkSmartDark = checkSmartDark;
};
