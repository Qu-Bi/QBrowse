'use strict';

module.exports = function initSiteRecolorEngine(ctx) {
    const { ipcRenderer, isGoogleAuthTarget } = ctx;

    // ============================================================================
    // Site Recolor Studio (Persistent Per-Domain Auto-Theme + Element Color Picker)
    // ============================================================================
    (function initQBrowseSiteRecolor() {
        try {
            if (typeof window === 'undefined' || window !== window.top) return;
            if (globalThis.__qbrowseSiteRecolorInstalled) return;
            globalThis.__qbrowseSiteRecolorInstalled = true;

            if (ctx.isOAuthPopup || (isGoogleAuthTarget(window.location?.hostname) && String(window.location?.hostname || '').toLowerCase().startsWith('accounts.google.'))) {
                return;
            }

            const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'LINK', 'META', 'TITLE', 'NOSCRIPT', 'IMG', 'VIDEO', 'CANVAS', 'PICTURE', 'SOURCE', 'AUDIO', 'IFRAME', 'FRAME', 'OBJECT', 'EMBED']);

            let activeConfig = null;
            let isPickerActive = false;
            let hoveredEl = null;
            let lastRawHovered = null;
            let childStack = [];
            let overlayHost = null;
            let highlightBox = null;
            let labelPill = null;
            let bucketStyleEl = null;
            let manualStyleEl = null;
            let mutationObserver = null;
            let pendingMutRoots = new Set();
            let mutRafPending = false;
            let tagRafId = null;
            let tagQueue = [];
            let tagIdx = 0;
            let hasTaggedDocument = false;
            let suppressClickUntil = 0;

            // Deduplicated color-bucket registries: slider/color drags regenerate 1 small <style> in <0.1ms (0 DOM walks!)
            let nextBucketId = 1;
            const bgBucketMap = new Map();
            const fgBucketMap = new Map();
            const bdBucketMap = new Map();
            const flBucketMap = new Map();
            const stBucketMap = new Map();
            const gradientElements = new Map(); // el -> original gradient string
            const origColorsMap = new WeakMap(); // el -> { bg, text, border }
            let taggedElements = new WeakSet();

            function pruneDisconnectedGradientElements() {
                if (gradientElements.size === 0) return;
                for (const el of gradientElements.keys()) {
                    if (!el || !el.isConnected) {
                        gradientElements.delete(el);
                    }
                }
            }

            function clamp(v, lo, hi) {
                return Math.min(hi, Math.max(lo, v));
            }

            function parseCssColor(str) {
                if (!str || typeof str !== 'string') return null;
                const s = str.trim().toLowerCase();
                if (!s || s === 'transparent' || s === 'none' || s === 'inherit' || s === 'initial') return null;

                const hexMatch = s.match(/^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/);
                if (hexMatch) {
                    let h = hexMatch[1];
                    if (h.length === 3 || h.length === 4) {
                        h = h.split('').map(c => c + c).join('');
                    }
                    const r = parseInt(h.slice(0, 2), 16);
                    const g = parseInt(h.slice(2, 4), 16);
                    const b = parseInt(h.slice(4, 6), 16);
                    const a = h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1;
                    return { r, g, b, a };
                }

                const rgbMatch = s.match(/^rgba?\(\s*([0-9.]+)[,\s]+([0-9.]+)[,\s]+([0-9.]+)(?:\s*[,/]\s*([0-9.%]+))?\s*\)$/);
                if (rgbMatch) {
                    const r = clamp(Math.round(parseFloat(rgbMatch[1])), 0, 255);
                    const g = clamp(Math.round(parseFloat(rgbMatch[2])), 0, 255);
                    const b = clamp(Math.round(parseFloat(rgbMatch[3])), 0, 255);
                    let a = 1;
                    if (rgbMatch[4] !== undefined) {
                        a = rgbMatch[4].endsWith('%') ? parseFloat(rgbMatch[4]) / 100 : parseFloat(rgbMatch[4]);
                    }
                    return { r, g, b, a: clamp(isNaN(a) ? 1 : a, 0, 1) };
                }

                const srgbMatch = s.match(/^color\(\s*srgb\s+([0-9.]+)\s+([0-9.]+)\s+([0-9.]+)(?:\s*\/\s*([0-9.%]+))?\s*\)$/);
                if (srgbMatch) {
                    const r = clamp(Math.round(parseFloat(srgbMatch[1]) * 255), 0, 255);
                    const g = clamp(Math.round(parseFloat(srgbMatch[2]) * 255), 0, 255);
                    const b = clamp(Math.round(parseFloat(srgbMatch[3]) * 255), 0, 255);
                    let a = 1;
                    if (srgbMatch[4] !== undefined) {
                        a = srgbMatch[4].endsWith('%') ? parseFloat(srgbMatch[4]) / 100 : parseFloat(srgbMatch[4]);
                    }
                    return { r, g, b, a: clamp(isNaN(a) ? 1 : a, 0, 1) };
                }

                return null;
            }

            function rgbToHex(rgba) {
                if (!rgba) return '#000000';
                const hex = (n) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0');
                return `#${hex(rgba.r)}${hex(rgba.g)}${hex(rgba.b)}`;
            }

            function formatRgba(r, g, b, a) {
                const rr = clamp(Math.round(r), 0, 255);
                const gg = clamp(Math.round(g), 0, 255);
                const bb = clamp(Math.round(b), 0, 255);
                if (a >= 0.995) return `rgb(${rr}, ${gg}, ${bb})`;
                return `rgba(${rr}, ${gg}, ${bb}, ${Number(clamp(a, 0, 1).toFixed(3))})`;
            }

            function rgbToHsl(r, g, b) {
                const rn = r / 255;
                const gn = g / 255;
                const bn = b / 255;
                const max = Math.max(rn, gn, bn);
                const min = Math.min(rn, gn, bn);
                const l = (max + min) / 2;
                let h = 0;
                let s = 0;
                if (max !== min) {
                    const d = max - min;
                    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
                    if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
                    else if (max === gn) h = (bn - rn) / d + 2;
                    else h = (rn - gn) / d + 4;
                    h /= 6;
                }
                return { h, s, l };
            }

            function hslToRgb(h, s, l) {
                const hn = ((h % 1) + 1) % 1;
                const sn = clamp(s, 0, 1);
                const ln = clamp(l, 0, 1);
                if (sn === 0) {
                    const v = Math.round(ln * 255);
                    return { r: v, g: v, b: v };
                }
                const hue2rgb = (p, q, t) => {
                    let tn = t;
                    if (tn < 0) tn += 1;
                    if (tn > 1) tn -= 1;
                    if (tn < 1 / 6) return p + (q - p) * 6 * tn;
                    if (tn < 1 / 2) return q;
                    if (tn < 2 / 3) return p + (q - p) * (2 / 3 - tn) * 6;
                    return p;
                };
                const q = ln < 0.5 ? ln * (1 + sn) : ln + sn - ln * sn;
                const p = 2 * ln - q;
                return {
                    r: Math.round(hue2rgb(p, q, hn + 1 / 3) * 255),
                    g: Math.round(hue2rgb(p, q, hn) * 255),
                    b: Math.round(hue2rgb(p, q, hn - 1 / 3) * 255)
                };
            }

            function circularHueLerp(h1, h2, t) {
                let diff = h2 - h1;
                if (diff > 0.5) diff -= 1;
                if (diff < -0.5) diff += 1;
                return (h1 + diff * t + 1) % 1;
            }

            function remapColor(rgba, role, isInteractive, targetHsl, surfaceTint, accentStrength) {
                if (!rgba || rgba.a <= 0.01) return null;
                const hsl = rgbToHsl(rgba.r, rgba.g, rgba.b);
                const tint = clamp(Number(surfaceTint ?? 0.45), 0, 1);
                const strength = clamp(Number(accentStrength ?? 1.0), 0, 1);
                const isChromatic = hsl.s >= 0.16;

                let outH = hsl.h;
                let outS = hsl.s;
                let outL = hsl.l;

                if (role === 'accent' || (role === 'background' && isInteractive)) {
                    if (strength <= 0.005) return rgba;
                    if (isChromatic) {
                        outH = circularHueLerp(hsl.h, targetHsl.h, strength);
                        outS = clamp(hsl.s * (1 - strength) + Math.max(hsl.s, targetHsl.s * 0.94) * strength, 0, 1);
                    } else {
                        outH = targetHsl.h;
                        outS = clamp(targetHsl.s * (0.90 * strength), 0, 0.88);
                        if (hsl.l < 0.16) {
                            outL = clamp(hsl.l + 0.11 * strength, 0.04, 0.28);
                        } else if (hsl.l > 0.85) {
                            outL = clamp(hsl.l - 0.13 * strength, 0.72, 0.99);
                        }
                    }
                } else if (role === 'background') {
                    if (tint <= 0.005) return rgba;
                    if (hsl.s >= 0.22) {
                        outH = circularHueLerp(hsl.h, targetHsl.h, tint);
                        outS = clamp(hsl.s * (1 - tint * 0.35) + Math.max(hsl.s, targetHsl.s * 0.86) * (tint * 0.35), 0, 0.92);
                    } else {
                        outH = targetHsl.h;
                        outS = clamp(hsl.s + (targetHsl.s * 0.86 - hsl.s) * (tint * 0.92), 0, 0.84);
                        if (hsl.l < 0.14) {
                            outL = clamp(hsl.l + (0.14 * tint) * (1 - hsl.l * 2), 0.02, 0.24);
                        } else if (hsl.l > 0.84) {
                            outL = clamp(hsl.l - 0.14 * tint, 0.72, 0.995);
                        }
                    }
                } else if (role === 'border') {
                    const eff = isInteractive ? strength : Math.max(strength * 0.78, tint * 0.85);
                    if (eff <= 0.005) return rgba;
                    outH = isChromatic ? circularHueLerp(hsl.h, targetHsl.h, eff) : targetHsl.h;
                    outS = isChromatic
                        ? clamp(hsl.s * (1 - eff) + Math.max(hsl.s, targetHsl.s * 0.82) * eff, 0, 1)
                        : clamp(targetHsl.s * (0.82 * eff), 0, 0.85);
                } else if (role === 'text') {
                    if (hsl.s >= 0.20) {
                        if (strength <= 0.005) return rgba;
                        outH = circularHueLerp(hsl.h, targetHsl.h, strength);
                        outS = clamp(hsl.s * (1 - strength) + Math.max(hsl.s, targetHsl.s * 0.88) * strength, 0, 1);
                    } else if (isInteractive) {
                        outH = targetHsl.h;
                        outS = clamp(targetHsl.s * (0.28 * strength), 0, 0.32);
                    } else {
                        outH = targetHsl.h;
                        outS = clamp(targetHsl.s * (0.18 * tint), 0, 0.20);
                    }
                }

                const rgb = hslToRgb(outH, outS, outL);
                return { r: rgb.r, g: rgb.g, b: rgb.b, a: rgba.a };
            }

            function registerBucket(map, rgba, isInteractive) {
                const qr = clamp(Math.round(rgba.r / 2) * 2, 0, 255);
                const qg = clamp(Math.round(rgba.g / 2) * 2, 0, 255);
                const qb = clamp(Math.round(rgba.b / 2) * 2, 0, 255);
                const qa = Math.round(clamp(rgba.a, 0, 1) * 20);
                const key = `${qr},${qg},${qb},${qa},${isInteractive ? 1 : 0}`;
                let entry = map.get(key);
                if (!entry) {
                    entry = {
                        id: String(nextBucketId++),
                        rgba: { r: rgba.r, g: rgba.g, b: rgba.b, a: rgba.a },
                        isInteractive: Boolean(isInteractive),
                        isNew: true
                    };
                    map.set(key, entry);
                }
                return entry.id;
            }

            function shouldSkipSubtree(el) {
                if (!el || el.nodeType !== 1) return true;
                const tag = el.tagName;
                if (tag === 'PRE' || tag === 'CODE' || SKIP_TAGS.has(tag)) return true;
                if (el.id === 'qbrowse-eraser-overlay' || el.id === 'qbrowse-recolor-overlay') return true;
                return false;
            }

            function isSmallSvgIcon(svgEl) {
                try {
                    const wAttr = parseFloat(svgEl.getAttribute('width'));
                    const hAttr = parseFloat(svgEl.getAttribute('height'));
                    if (!isNaN(wAttr) && !isNaN(hAttr)) return wAttr <= 44 && hAttr <= 44;
                    const vb = svgEl.viewBox && svgEl.viewBox.baseVal;
                    if (vb && vb.width > 0 && vb.height > 0) return vb.width <= 48 && vb.height <= 48;
                } catch (_) {}
                return false;
            }

            function isInteractiveNode(el) {
                const tag = el.tagName;
                if (tag === 'BUTTON' || tag === 'A' || tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return true;
                const role = el.getAttribute('role');
                if (role === 'button' || role === 'tab' || role === 'menuitem' || role === 'link' || role === 'switch') return true;
                const cls = typeof el.className === 'string' ? el.className : '';
                if (cls && /\b(btn|button|chip|pill|tab)\b|mdc-button|mat-mdc-button|mat-mdc-icon-button/i.test(cls)) return true;
                return false;
            }

            function ensureBucketStyleEl() {
                const parent = document.head || document.documentElement;
                if (!parent) return null;
                if (!bucketStyleEl || !bucketStyleEl.isConnected) {
                    bucketStyleEl = document.getElementById('qbrowse-recolor-buckets');
                    if (!bucketStyleEl) {
                        bucketStyleEl = document.createElement('style');
                        bucketStyleEl.id = 'qbrowse-recolor-buckets';
                        parent.appendChild(bucketStyleEl);
                    }
                }
                return bucketStyleEl;
            }

            function remapGradientString(gradStr, targetHsl, surfaceTint, accentStrength) {
                if (!gradStr) return null;
                return gradStr.replace(/rgba?\([^)]+\)|color\(srgb[^)]+\)|#[0-9a-fA-F]{3,8}/gi, (token) => {
                    const parsed = parseCssColor(token);
                    if (!parsed || parsed.a <= 0.01) return token;
                    const out = remapColor(parsed, 'accent', true, targetHsl, surfaceTint, accentStrength);
                    return out ? formatRgba(out.r, out.g, out.b, out.a) : token;
                });
            }

            function rebuildBucketStylesheet(autoCfg) {
                const styleEl = ensureBucketStyleEl();
                if (!styleEl) return;
                if (!autoCfg || !autoCfg.enabled || !autoCfg.color) {
                    styleEl.textContent = '';
                    return;
                }
                const parsed = parseCssColor(autoCfg.color);
                if (!parsed) {
                    styleEl.textContent = '';
                    return;
                }
                const targetHsl = rgbToHsl(parsed.r, parsed.g, parsed.b);
                const surfaceTint = autoCfg.surfaceTint ?? 0.45;
                const accentStrength = autoCfg.accentStrength ?? 1.0;

                const css = [];
                bgBucketMap.forEach((b) => {
                    b.isNew = false;
                    const rem = remapColor(b.rgba, 'background', b.isInteractive, targetHsl, surfaceTint, accentStrength);
                    if (rem) css.push(`[data-qb-bg="${b.id}"]{background-color:${formatRgba(rem.r, rem.g, rem.b, rem.a)} !important;}`);
                });
                fgBucketMap.forEach((b) => {
                    b.isNew = false;
                    const rem = remapColor(b.rgba, 'text', b.isInteractive, targetHsl, surfaceTint, accentStrength);
                    if (rem) css.push(`[data-qb-fg="${b.id}"]{color:${formatRgba(rem.r, rem.g, rem.b, rem.a)} !important;}`);
                });
                bdBucketMap.forEach((b) => {
                    b.isNew = false;
                    const rem = remapColor(b.rgba, 'border', b.isInteractive, targetHsl, surfaceTint, accentStrength);
                    if (rem) {
                        const col = formatRgba(rem.r, rem.g, rem.b, rem.a);
                        css.push(`[data-qb-bd="${b.id}"]{border-color:${col} !important;outline-color:${col} !important;}`);
                    }
                });
                flBucketMap.forEach((b) => {
                    b.isNew = false;
                    const rem = remapColor(b.rgba, 'accent', true, targetHsl, surfaceTint, accentStrength);
                    if (rem) css.push(`[data-qb-fl="${b.id}"]{fill:${formatRgba(rem.r, rem.g, rem.b, rem.a)} !important;}`);
                });
                stBucketMap.forEach((b) => {
                    b.isNew = false;
                    const rem = remapColor(b.rgba, 'accent', true, targetHsl, surfaceTint, accentStrength);
                    if (rem) css.push(`[data-qb-st="${b.id}"]{stroke:${formatRgba(rem.r, rem.g, rem.b, rem.a)} !important;}`);
                });

                // Also tint native caret, accent-color, and text selection to match
                if (accentStrength > 0.05) {
                    const accentCol = formatRgba(parsed.r, parsed.g, parsed.b, 1);
                    const selCol = formatRgba(parsed.r, parsed.g, parsed.b, 0.34);
                    css.push(`:root{accent-color:${accentCol};caret-color:${accentCol};}`);
                    css.push(`::selection{background-color:${selCol} !important;}`);
                }

                styleEl.textContent = css.join('\n');

                // Update the small handful of gradient elements if any
                if (gradientElements.size > 0) {
                    gradientElements.forEach((origGrad, el) => {
                        try {
                            if (!el.isConnected) {
                                gradientElements.delete(el);
                                return;
                            }
                            const remGrad = remapGradientString(origGrad, targetHsl, surfaceTint, accentStrength);
                            if (remGrad) {
                                el.style.setProperty('background-image', remGrad, 'important');
                            }
                        } catch (_) {}
                    });
                }
            }

            // Strict Batch-READ -> Batch-WRITE frame worker so Gemini never experiences forced style flushes
            function runTaggingFrame() {
                tagRafId = null;
                if (!activeConfig || activeConfig.enabled === false || !activeConfig.autoTheme?.enabled) {
                    tagQueue = [];
                    tagIdx = 0;
                    return;
                }

                const startTs = performance.now();
                const reads = [];
                let count = 0;

                // Phase 1: Batch READS only
                while (tagIdx < tagQueue.length) {
                    const item = tagQueue[tagIdx++];
                    const el = item[0];
                    if (!el || !el.isConnected || shouldSkipSubtree(el)) continue;

                    const inInteractive = item[1] || isInteractiveNode(el);
                    const parentFgStr = item[2];
                    let rawFgStr = parentFgStr;

                    if (!taggedElements.has(el)) {
                        const isSvg = el instanceof SVGElement;
                        if (!isSvg || isSmallSvgIcon(el) || inInteractive) {
                            try {
                                const cs = window.getComputedStyle(el);
                                rawFgStr = cs.color || parentFgStr;
                                const bg = parseCssColor(cs.backgroundColor);
                                const hasBg = Boolean(bg && bg.a > 0.01);
                                const fgDiffers = !parentFgStr || rawFgStr !== parentFgStr || inInteractive || isSvg;
                                const text = fgDiffers ? parseCssColor(rawFgStr) : null;
                                const hasText = Boolean(text && text.a > 0.01);

                                let bd = null;
                                const bt = parseCssColor(cs.borderTopColor);
                                if (bt && bt.a > 0.01 && parseFloat(cs.borderTopWidth) > 0) {
                                    bd = bt;
                                } else {
                                    const ol = parseCssColor(cs.outlineColor);
                                    if (ol && ol.a > 0.01 && cs.outlineStyle !== 'none') bd = ol;
                                }

                                let fill = null;
                                let stroke = null;
                                if (isSvg) {
                                    const f = cs.fill;
                                    const st = cs.stroke;
                                    if (f && f !== 'none' && !f.startsWith('url(')) fill = parseCssColor(f);
                                    if (st && st !== 'none' && !st.startsWith('url(')) stroke = parseCssColor(st);
                                }

                                const bgImgRaw = cs.backgroundImage;
                                const bgImg = bgImgRaw && bgImgRaw !== 'none' && !bgImgRaw.includes('url(') && bgImgRaw.includes('gradient(')
                                    ? bgImgRaw
                                    : null;

                                reads.push({
                                    el,
                                    interactive: inInteractive,
                                    bg: hasBg ? bg : null,
                                    text: hasText ? text : null,
                                    bd,
                                    fill: fill && fill.a > 0.01 ? fill : null,
                                    stroke: stroke && stroke.a > 0.01 ? stroke : null,
                                    bgImg
                                });
                            } catch (_) {}
                        }
                    }

                    const children = el.children;
                    if (children && children.length > 0) {
                        for (let c = 0; c < children.length; c++) {
                            const ch = children[c];
                            if (!shouldSkipSubtree(ch)) {
                                tagQueue.push([ch, inInteractive, rawFgStr]);
                            }
                        }
                    }

                    count++;
                    if ((count & 31) === 0 && (performance.now() - startTs) > 3.2) {
                        break;
                    }
                }

                // Phase 2: Batch WRITES only
                let newBuckets = false;
                const prevNextId = nextBucketId;
                for (let i = 0; i < reads.length; i++) {
                    const r = reads[i];
                    const el = r.el;
                    taggedElements.add(el);
                    if (r.bg || r.text || r.bd) {
                        origColorsMap.set(el, { bg: r.bg, text: r.text, border: r.bd });
                    }
                    if (r.bg) el.setAttribute('data-qb-bg', registerBucket(bgBucketMap, r.bg, r.interactive));
                    if (r.text) el.setAttribute('data-qb-fg', registerBucket(fgBucketMap, r.text, r.interactive));
                    if (r.bd) el.setAttribute('data-qb-bd', registerBucket(bdBucketMap, r.bd, r.interactive));
                    if (r.fill) el.setAttribute('data-qb-fl', registerBucket(flBucketMap, r.fill, true));
                    if (r.stroke) el.setAttribute('data-qb-st', registerBucket(stBucketMap, r.stroke, true));
                    if (r.bgImg && !gradientElements.has(el)) {
                        gradientElements.set(el, r.bgImg);
                        newBuckets = true;
                    }
                }
                if (nextBucketId !== prevNextId) newBuckets = true;

                if (newBuckets || !bucketStyleEl || !bucketStyleEl.textContent) {
                    rebuildBucketStylesheet(activeConfig.autoTheme);
                }

                if (tagIdx < tagQueue.length) {
                    tagRafId = requestAnimationFrame(runTaggingFrame);
                } else {
                    tagQueue = [];
                    tagIdx = 0;
                }
            }

            function enqueueForTagging(roots) {
                if (!roots || roots.length === 0) return;
                for (let i = 0; i < roots.length; i++) {
                    const root = roots[i];
                    if (root && root.nodeType === 1 && !shouldSkipSubtree(root)) {
                        tagQueue.push([root, false, '']);
                    }
                }
                if (tagIdx < tagQueue.length && !tagRafId) {
                    tagRafId = requestAnimationFrame(runTaggingFrame);
                }
            }

            function restoreAllAutoRecolor(clearTags) {
                if (tagRafId) {
                    cancelAnimationFrame(tagRafId);
                    tagRafId = null;
                }
                tagQueue = [];
                tagIdx = 0;

                if (bucketStyleEl) {
                    bucketStyleEl.textContent = '';
                }
                if (gradientElements.size > 0) {
                    gradientElements.forEach((_orig, el) => {
                        try {
                            if (el.isConnected) el.style.removeProperty('background-image');
                        } catch (_) {}
                    });
                }

                if (clearTags) {
                    gradientElements.clear();
                    bgBucketMap.clear();
                    fgBucketMap.clear();
                    bdBucketMap.clear();
                    flBucketMap.clear();
                    stBucketMap.clear();
                    nextBucketId = 1;
                    taggedElements = new WeakSet();
                    hasTaggedDocument = false;
                    try {
                        document.querySelectorAll('[data-qb-bg],[data-qb-fg],[data-qb-bd],[data-qb-fl],[data-qb-st]').forEach((el) => {
                            el.removeAttribute('data-qb-bg');
                            el.removeAttribute('data-qb-fg');
                            el.removeAttribute('data-qb-bd');
                            el.removeAttribute('data-qb-fl');
                            el.removeAttribute('data-qb-st');
                        });
                    } catch (_) {}
                }
            }

            function applyManualElementRules(elementRules) {
                const parent = document.head || document.documentElement;
                if (!parent) return [];
                if (!manualStyleEl || !manualStyleEl.isConnected) {
                    manualStyleEl = document.getElementById('qbrowse-recolor-manual-rules');
                    if (!manualStyleEl) {
                        manualStyleEl = document.createElement('style');
                        manualStyleEl.id = 'qbrowse-recolor-manual-rules';
                        parent.appendChild(manualStyleEl);
                    }
                }

                const rules = Array.isArray(elementRules) ? elementRules : [];
                const cssChunks = [];

                for (let i = 0; i < rules.length; i++) {
                    const r = rules[i];
                    if (!r) continue;
                    const sel = r.applyToSimilar && r.similarSelector ? r.similarSelector : r.selector;
                    if (!sel) continue;
                    const boostSel = `${sel}:not(#_qb_none)`;
                    const decls = [];
                    if (r.bgColor) {
                        decls.push(`background-color: ${r.bgColor} !important;`);
                        if (r.bgColor !== 'transparent') {
                            decls.push(`background-image: none !important;`);
                        }
                    }
                    if (r.textColor) {
                        decls.push(`color: ${r.textColor} !important;`);
                        decls.push(`fill: ${r.textColor} !important;`);
                    }
                    if (r.borderColor) {
                        decls.push(`border-color: ${r.borderColor} !important;`);
                        decls.push(`outline-color: ${r.borderColor} !important;`);
                    }
                    if (decls.length > 0) {
                        cssChunks.push(`${boostSel} {\n  ${decls.join('\n  ')}\n}`);
                        if (r.textColor) {
                            cssChunks.push(`${boostSel} * {\n  color: ${r.textColor} !important;\n}`);
                        }
                    }
                }

                manualStyleEl.textContent = cssChunks.join('\n');
                if (manualStyleEl.parentNode) {
                    manualStyleEl.parentNode.appendChild(manualStyleEl);
                }
            }

            function startObserver() {
                if (mutationObserver) return;
                const target = document.documentElement || document.body;
                if (!target) return;
                mutationObserver = new MutationObserver((mutations) => {
                    if (!activeConfig || !activeConfig.enabled || !activeConfig.autoTheme?.enabled) return;
                    for (let i = 0; i < mutations.length; i++) {
                        const added = mutations[i].addedNodes;
                        if (!added) continue;
                        for (let j = 0; j < added.length; j++) {
                            const n = added[j];
                            if (n && n.nodeType === 1 && !shouldSkipSubtree(n)) {
                                pendingMutRoots.add(n);
                            }
                        }
                    }
                    if (pendingMutRoots.size > 0 && !mutRafPending) {
                        mutRafPending = true;
                        requestAnimationFrame(() => {
                            mutRafPending = false;
                            if (!activeConfig || !activeConfig.enabled || !activeConfig.autoTheme?.enabled) {
                                pendingMutRoots.clear();
                                return;
                            }
                            const roots = Array.from(pendingMutRoots).filter(n => n.isConnected);
                            pendingMutRoots.clear();
                            pruneDisconnectedGradientElements();
                            if (roots.length > 0) {
                                enqueueForTagging(roots);
                            }
                        });
                    }
                });
                mutationObserver.observe(target, { childList: true, subtree: true });
            }

            function stopObserver() {
                if (mutationObserver) {
                    mutationObserver.disconnect();
                    mutationObserver = null;
                }
                pendingMutRoots.clear();
            }

            function applyRecolorConfig(config) {
                const nextCfg = config && typeof config === 'object' ? config : null;
                activeConfig = nextCfg;

                if (!activeConfig) {
                    stopObserver();
                    restoreAllAutoRecolor(true);
                    if (manualStyleEl) manualStyleEl.textContent = '';
                    return;
                }

                if (activeConfig.enabled === false) {
                    stopObserver();
                    restoreAllAutoRecolor(false);
                    if (manualStyleEl) manualStyleEl.textContent = '';
                    return;
                }

                applyManualElementRules(activeConfig.elementRules);
                const autoCfg = activeConfig.autoTheme;

                if (autoCfg && autoCfg.enabled && autoCfg.color) {
                    // Slider/color drags regenerate ONLY the small bucket stylesheet (<0.1ms) without touching the DOM!
                    rebuildBucketStylesheet(autoCfg);
                    if (manualStyleEl && manualStyleEl.parentNode) {
                        manualStyleEl.parentNode.appendChild(manualStyleEl);
                    }
                    if (!hasTaggedDocument && document.documentElement) {
                        hasTaggedDocument = true;
                        enqueueForTagging([document.documentElement]);
                    }
                    startObserver();
                    return;
                }

                stopObserver();
                restoreAllAutoRecolor(false);
            }

            // ---- Interactive Element Color Picker Overlay ----
            function isDynToken(str) {
                if (!str) return true;
                if (/^[:_]/.test(str)) return true;
                if (/[0-9]{6,}/.test(str)) return true;
                if (/^(css|sc|jsx|styled|emotion|ng-|_ng)[a-z0-9-]+$/i.test(str)) return true;
                return false;
            }

            function buildUniqueRecolorSelector(el) {
                if (!el || el.nodeType !== 1) return '';
                const tag = el.tagName.toLowerCase();
                if (tag === 'html' || tag === 'body') return tag;

                if (el.id && !isDynToken(el.id)) {
                    const idSel = `#${CSS.escape(el.id)}`;
                    try {
                        if (document.querySelectorAll(idSel).length === 1) return idSel;
                    } catch (_) {}
                }

                for (const attr of ['data-testid', 'data-test', 'data-qa', 'aria-label', 'name']) {
                    const val = el.getAttribute(attr);
                    if (val && val.length > 0 && val.length <= 64 && !isDynToken(val)) {
                        const attrSel = `${tag}[${attr}="${CSS.escape(val)}"]`;
                        try {
                            if (document.querySelectorAll(attrSel).length === 1) return attrSel;
                        } catch (_) {}
                    }
                }

                const parts = [];
                let cur = el;
                let depth = 0;
                while (cur && cur.nodeType === 1 && cur.tagName.toLowerCase() !== 'html' && depth < 6) {
                    const cTag = cur.tagName.toLowerCase();
                    if (cTag === 'body') {
                        parts.unshift('body');
                        break;
                    }
                    if (cur.id && !isDynToken(cur.id)) {
                        parts.unshift(`#${CSS.escape(cur.id)}`);
                        const cand = parts.join(' > ');
                        try {
                            if (document.querySelectorAll(cand).length === 1) return cand;
                        } catch (_) {}
                        break;
                    }
                    const stableClasses = Array.from(cur.classList || [])
                        .filter(c => c.length > 1 && c.length < 40 && !isDynToken(c))
                        .slice(0, 2)
                        .map(c => `.${CSS.escape(c)}`)
                        .join('');
                    let nth = '';
                    const parent = cur.parentElement;
                    if (parent) {
                        const sameTagSiblings = Array.from(parent.children).filter(s => s.tagName === cur.tagName);
                        if (sameTagSiblings.length > 1) {
                            nth = `:nth-of-type(${sameTagSiblings.indexOf(cur) + 1})`;
                        }
                    }
                    parts.unshift(`${cTag}${stableClasses}${nth}`);
                    const cand = parts.join(' > ');
                    try {
                        if (document.querySelectorAll(cand).length === 1) return cand;
                    } catch (_) {}
                    cur = cur.parentElement;
                    depth++;
                }
                return parts.join(' > ');
            }

            function buildSimilarRecolorSelector(el, fallbackSelector) {
                if (!el || el.nodeType !== 1) return fallbackSelector;
                const tag = el.tagName.toLowerCase();
                if (tag === 'html' || tag === 'body') return tag;

                const stableClasses = Array.from(el.classList || [])
                    .filter(c => c.length > 1 && c.length < 40 && !isDynToken(c))
                    .slice(0, 2)
                    .map(c => `.${CSS.escape(c)}`)
                    .join('');
                if (stableClasses) {
                    const cand = `${tag}${stableClasses}`;
                    try {
                        const count = document.querySelectorAll(cand).length;
                        if (count >= 1 && count <= 150) return cand;
                    } catch (_) {}
                }

                const role = el.getAttribute('role');
                if (role && !isDynToken(role)) {
                    const parentClasses = el.parentElement
                        ? Array.from(el.parentElement.classList || []).filter(c => c.length > 1 && c.length < 40 && !isDynToken(c)).slice(0, 1).map(c => `.${CSS.escape(c)}`).join('')
                        : '';
                    const cand = parentClasses ? `${el.parentElement.tagName.toLowerCase()}${parentClasses} > ${tag}[role="${CSS.escape(role)}"]` : `${tag}[role="${CSS.escape(role)}"]`;
                    try {
                        const count = document.querySelectorAll(cand).length;
                        if (count >= 1 && count <= 80) return cand;
                    } catch (_) {}
                }

                return fallbackSelector;
            }

            function formatRecolorLabel(el) {
                if (!el) return '';
                const tag = el.tagName.toLowerCase();
                const idPart = el.id && !isDynToken(el.id) ? `#${el.id.slice(0, 20)}` : '';
                const cls = Array.from(el.classList || []).find(c => !isDynToken(c));
                const clsPart = cls ? `.${cls.slice(0, 22)}` : '';
                return `${tag}${idPart}${clsPart}`;
            }

            function ensurePickerOverlay() {
                if (overlayHost && overlayHost.isConnected) return;
                const root = document.documentElement || document.body;
                if (!root) return;
                document.querySelectorAll('#qbrowse-recolor-overlay').forEach((n) => n.remove());
                overlayHost = document.createElement('div');
                overlayHost.id = 'qbrowse-recolor-overlay';
                overlayHost.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none !important;z-index:2147483647;';
                const shadow = overlayHost.attachShadow({ mode: 'closed' });
                shadow.innerHTML = `
                    <style>
                        * { box-sizing: border-box; }
                        .box {
                            position: fixed;
                            top: 0;
                            left: 0;
                            border-radius: 10px;
                            border: 2px solid rgba(212, 188, 148, 0.95);
                            background: rgba(212, 188, 148, 0.14);
                            box-shadow: 0 4px 24px rgba(0, 0, 0, 0.28), inset 0 0 12px rgba(212, 188, 148, 0.12);
                            transition: transform 80ms cubic-bezier(0.22, 1, 0.36, 1), width 80ms cubic-bezier(0.22, 1, 0.36, 1), height 80ms cubic-bezier(0.22, 1, 0.36, 1), opacity 100ms ease;
                            opacity: 0;
                            pointer-events: none;
                        }
                        .pill {
                            position: fixed;
                            top: 0;
                            left: 0;
                            padding: 3px 10px;
                            border-radius: 9999px;
                            background: rgba(12, 13, 18, 0.92);
                            color: rgba(255, 255, 255, 0.94);
                            border: 1px solid rgba(255, 255, 255, 0.16);
                            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
                            font-size: 10.5px;
                            font-weight: 600;
                            white-space: nowrap;
                            box-shadow: 0 4px 14px rgba(0, 0, 0, 0.42);
                            opacity: 0;
                            pointer-events: none;
                            transition: opacity 100ms ease;
                        }
                    </style>
                    <div class="box"></div>
                    <div class="pill"></div>
                `;
                highlightBox = shadow.querySelector('.box');
                labelPill = shadow.querySelector('.pill');
                root.appendChild(overlayHost);
            }

            function updateHighlight(el) {
                if (!isPickerActive) return;
                ensurePickerOverlay();
                if (!highlightBox || !labelPill) return;
                if (!el || el === document.documentElement || el === overlayHost || overlayHost.contains(el)) {
                    highlightBox.style.opacity = '0';
                    labelPill.style.opacity = '0';
                    return;
                }
                const rect = el.getBoundingClientRect();
                if (rect.width < 4 || rect.height < 4) {
                    highlightBox.style.opacity = '0';
                    labelPill.style.opacity = '0';
                    return;
                }
                highlightBox.style.opacity = '1';
                highlightBox.style.transform = `translate3d(${Math.round(rect.left)}px, ${Math.round(rect.top)}px, 0)`;
                highlightBox.style.width = `${Math.round(rect.width)}px`;
                highlightBox.style.height = `${Math.round(rect.height)}px`;

                labelPill.textContent = `${formatRecolorLabel(el)} • ${Math.round(rect.width)}×${Math.round(rect.height)}`;
                const pillY = rect.top > 30 ? rect.top - 26 : Math.min(window.innerHeight - 28, rect.bottom + 6);
                const pillX = Math.max(8, Math.min(window.innerWidth - 220, rect.left));
                labelPill.style.transform = `translate3d(${Math.round(pillX)}px, ${Math.round(pillY)}px, 0)`;
                labelPill.style.opacity = '1';
            }

            function pickTarget(x, y) {
                const stack = typeof document.elementsFromPoint === 'function' ? document.elementsFromPoint(x, y) : [];
                let raw = null;
                for (const candidate of stack) {
                    if (!candidate || candidate === overlayHost || overlayHost?.contains(candidate) || candidate.id === 'qbrowse-recolor-overlay' || candidate.id === 'qbrowse-eraser-overlay') continue;
                    if (candidate === document.documentElement) continue;
                    // Skip Angular Material / generic invisible ripple & touch-target overlays
                    const clsStr = typeof candidate.className === 'string' ? candidate.className : '';
                    if (/mat-mdc-button-touch-target|mat-ripple|mdc-button__ripple/i.test(clsStr)) continue;
                    raw = candidate;
                    break;
                }
                if (!raw) return null;
                try {
                    let guard = 0;
                    while (raw.parentElement && guard++ < 5 && raw.parentElement !== document.body && raw.parentElement !== document.documentElement) {
                        const rr = raw.getBoundingClientRect();
                        const disp = window.getComputedStyle(raw).display;
                        const clsStr = typeof raw.className === 'string' ? raw.className : '';
                        if (/mat-mdc-button-touch-target|mat-ripple|mdc-button__ripple/i.test(clsStr) || disp === 'inline' || (raw.namespaceURI === 'http://www.w3.org/2000/svg' && raw.tagName.toLowerCase() !== 'svg') || rr.width < 12 || rr.height < 12) {
                            raw = raw.parentElement;
                        } else break;
                    }
                } catch (_) {}
                return raw;
            }

            function onMouseMove(e) {
                if (!isPickerActive) return;
                const target = pickTarget(e.clientX, e.clientY);
                if (!target) return;
                if (target !== lastRawHovered) {
                    lastRawHovered = target;
                    hoveredEl = target;
                    childStack = [];
                    updateHighlight(hoveredEl);
                }
            }

            function onWheel(e) {
                if (!isPickerActive || !hoveredEl || !e.altKey) return;
                e.preventDefault();
                e.stopPropagation();
                if (e.deltaY < 0 && hoveredEl.parentElement && hoveredEl.parentElement !== document.documentElement) {
                    childStack.push(hoveredEl);
                    hoveredEl = hoveredEl.parentElement;
                    updateHighlight(hoveredEl);
                } else if (e.deltaY > 0 && childStack.length > 0) {
                    hoveredEl = childStack.pop();
                    updateHighlight(hoveredEl);
                }
            }

            function onKeyDown(e) {
                if (!isPickerActive) return;
                if (e.key === 'Escape') {
                    e.preventDefault();
                    e.stopPropagation();
                    ipcRenderer.sendToHost('qbrowse-recolor-exit-picker');
                    return;
                }
                if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
                    e.preventDefault();
                    e.stopPropagation();
                    ipcRenderer.sendToHost('qbrowse-recolor-undo-request');
                    return;
                }
                if (e.key === 'ArrowUp' && hoveredEl && hoveredEl.parentElement && hoveredEl.parentElement !== document.documentElement) {
                    e.preventDefault();
                    e.stopPropagation();
                    childStack.push(hoveredEl);
                    hoveredEl = hoveredEl.parentElement;
                    updateHighlight(hoveredEl);
                } else if (e.key === 'ArrowDown' && childStack.length > 0) {
                    e.preventDefault();
                    e.stopPropagation();
                    hoveredEl = childStack.pop();
                    updateHighlight(hoveredEl);
                }
            }

            function commitPickedElement(target) {
                if (!target || target === document.documentElement) return;
                const selector = buildUniqueRecolorSelector(target);
                if (!selector) return;
                const similarSelector = buildSimilarRecolorSelector(target, selector);
                let similarCount = 1;
                try {
                    similarCount = Math.max(1, document.querySelectorAll(similarSelector).length);
                } catch (_) {}

                const origSnap = origColorsMap.get(target);
                let cs = null;
                try { cs = window.getComputedStyle(target); } catch (_) {}
                const bgParsed = origSnap?.bg || parseCssColor(cs?.backgroundColor);
                const textParsed = origSnap?.text || parseCssColor(cs?.color);
                const borderParsed = origSnap?.border || parseCssColor(cs?.borderTopColor);

                const rect = target.getBoundingClientRect();
                ipcRenderer.sendToHost('qbrowse-recolor-element-picked', {
                    selector,
                    similarSelector,
                    similarCount,
                    label: formatRecolorLabel(target),
                    currentColors: {
                        bg: bgParsed && bgParsed.a > 0.01 ? rgbToHex(bgParsed) : null,
                        text: textParsed && textParsed.a > 0.01 ? rgbToHex(textParsed) : null,
                        border: borderParsed && borderParsed.a > 0.01 ? rgbToHex(borderParsed) : null
                    },
                    rect: {
                        x: Math.round(rect.left),
                        y: Math.round(rect.top),
                        width: Math.round(rect.width),
                        height: Math.round(rect.height)
                    }
                });
            }

            function onPointerDown(e) {
                if (!isPickerActive) return;
                if (e.button !== 0) return;
                e.preventDefault();
                e.stopPropagation();
                e.stopImmediatePropagation();
                suppressClickUntil = Date.now() + 450;

                const target = hoveredEl || pickTarget(e.clientX, e.clientY);
                commitPickedElement(target);
            }

            function onSuppressClick(e) {
                if (!isPickerActive && Date.now() > suppressClickUntil) return;
                e.preventDefault();
                e.stopPropagation();
                e.stopImmediatePropagation();
            }

            function setPickerActive(active) {
                isPickerActive = Boolean(active);
                let pickStyle = document.getElementById('qbrowse-recolor-picker-style');
                if (isPickerActive) {
                    if (!pickStyle) {
                        pickStyle = document.createElement('style');
                        pickStyle.id = 'qbrowse-recolor-picker-style';
                        pickStyle.textContent = 'html, body, body * { cursor: crosshair !important; } iframe, frame, embed, object { pointer-events: none !important; }';
                        (document.head || document.documentElement).appendChild(pickStyle);
                    }
                    ensurePickerOverlay();
                    window.addEventListener('mousemove', onMouseMove, true);
                    window.addEventListener('pointerdown', onPointerDown, true);
                    window.addEventListener('mousedown', onSuppressClick, true);
                    window.addEventListener('mouseup', onSuppressClick, true);
                    window.addEventListener('click', onSuppressClick, true);
                    window.addEventListener('wheel', onWheel, { capture: true, passive: false });
                    window.addEventListener('keydown', onKeyDown, true);
                } else {
                    if (pickStyle) pickStyle.remove();
                    hoveredEl = null;
                    lastRawHovered = null;
                    childStack = [];
                    if (highlightBox) highlightBox.style.opacity = '0';
                    if (labelPill) labelPill.style.opacity = '0';
                    if (overlayHost) {
                        overlayHost.remove();
                        overlayHost = null;
                        highlightBox = null;
                        labelPill = null;
                    }
                    window.removeEventListener('mousemove', onMouseMove, true);
                    window.removeEventListener('pointerdown', onPointerDown, true);
                    window.removeEventListener('mousedown', onSuppressClick, true);
                    window.removeEventListener('mouseup', onSuppressClick, true);
                    window.removeEventListener('wheel', onWheel, true);
                    window.removeEventListener('keydown', onKeyDown, true);
                    // Keep click suppression briefly so trailing click after pointerdown never navigates
                    setTimeout(() => {
                        if (!isPickerActive) {
                            window.removeEventListener('click', onSuppressClick, true);
                        }
                    }, 460);
                }
            }

            ipcRenderer.on('qbrowse-recolor-toggle-picker', (_event, { active } = {}) => {
                setPickerActive(Boolean(active));
            });

            ipcRenderer.on('qbrowse-recolor-apply-config', (_event, { config } = {}) => {
                applyRecolorConfig(config || null);
            });
        } catch (_) {}
    })();

};
