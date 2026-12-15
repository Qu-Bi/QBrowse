'use strict';

module.exports = function initElementEraser(ctx) {
    const { ipcRenderer } = ctx;

    // ============================================================================
    // Safari-Style "Hide Distracting Items" (Element Eraser & Scroll Recovery)
    // ============================================================================
    (function initQBrowseElementEraser() {
        try {
            if (typeof window === 'undefined' || window !== window.top) return;

            let isPickerActive = false;
            let activeRules = []; // Array<{ selector, unlockScroll }>
            let manualErasedHistory = []; // Array<{ elements: Element[], selector: string }>
            let hoveredEl = null;
            let childStack = [];
            let overlayHost = null;
            let highlightBox = null;
            let labelPill = null;
            let rulesStyleEl = null;
            let scrollStyleEl = null;
            let mutationObserver = null;
            let mutationTimer = null;

            function ensureRulesStyleTag() {
                if (rulesStyleEl && rulesStyleEl.isConnected) return rulesStyleEl;
                const parent = document.head || document.documentElement;
                if (!parent) return null;
                rulesStyleEl = document.getElementById('qbrowse-eraser-rules');
                if (!rulesStyleEl) {
                    rulesStyleEl = document.createElement('style');
                    rulesStyleEl.id = 'qbrowse-eraser-rules';
                    parent.appendChild(rulesStyleEl);
                }
                return rulesStyleEl;
            }

            function unlockPageScrollAndBlur() {
                const parent = document.head || document.documentElement;
                if (parent) {
                    scrollStyleEl = document.getElementById('qbrowse-eraser-scroll-unlock') || document.createElement('style');
                    scrollStyleEl.id = 'qbrowse-eraser-scroll-unlock';
                    scrollStyleEl.textContent = `
                        html, body {
                            overflow: auto !important;
                            overflow-y: auto !important;
                            height: auto !important;
                            max-height: none !important;
                            position: static !important;
                            touch-action: auto !important;
                            filter: none !important;
                            -webkit-filter: none !important;
                            pointer-events: auto !important;
                            user-select: auto !important;
                        }
                        body > *:not(#qbrowse-eraser-overlay):not([data-qbrowse-erased="true"]) {
                            filter: none !important;
                            -webkit-filter: none !important;
                            pointer-events: auto !important;
                            user-select: auto !important;
                        }
                    `;
                    if (!scrollStyleEl.isConnected) parent.appendChild(scrollStyleEl);
                }
                try {
                    for (const node of [document.documentElement, document.body]) {
                        if (!node) continue;
                        node.style.setProperty('overflow', 'auto', 'important');
                        node.style.setProperty('overflow-y', 'auto', 'important');
                        node.style.setProperty('position', 'static', 'important');
                        node.style.removeProperty('height');
                        node.style.removeProperty('max-height');
                        node.style.removeProperty('filter');
                        node.classList.forEach(cls => {
                            if (/lock|noscroll|no-scroll|modal-open|overflow-hidden|blur/i.test(cls)) {
                                node.classList.remove(cls);
                            }
                        });
                    }
                } catch (_) {}
            }

            function ensureScrollUnlockTag(enable) {
                if (!enable) {
                    const existing = document.getElementById('qbrowse-eraser-scroll-unlock');
                    if (existing) existing.remove();
                    scrollStyleEl = null;
                    return;
                }
                unlockPageScrollAndBlur();
            }

            function hideDomElementHard(el) {
                if (!el || el.nodeType !== 1 || el === document.documentElement || el === document.body) return;
                try {
                    if (!el.hasAttribute('data-qbrowse-orig-style')) {
                        el.setAttribute('data-qbrowse-orig-style', el.getAttribute('style') || '');
                    }
                    el.setAttribute('data-qbrowse-erased', 'true');
                    el.style.setProperty('display', 'none', 'important');
                    el.style.setProperty('visibility', 'hidden', 'important');
                    el.style.setProperty('opacity', '0', 'important');
                    el.style.setProperty('pointer-events', 'none', 'important');
                    el.style.setProperty('clip-path', 'inset(100%)', 'important');
                    el.style.setProperty('-webkit-clip-path', 'inset(100%)', 'important');
                    el.style.setProperty('height', '0px', 'important');
                    el.style.setProperty('max-height', '0px', 'important');
                    el.style.setProperty('overflow', 'hidden', 'important');
                    el.style.setProperty('z-index', '-9999', 'important');

                    // If the element has an open shadowRoot (common on CMP/adblock walls), hide everything inside it too
                    if (el.shadowRoot) {
                        let shStyle = el.shadowRoot.getElementById?.('qbrowse-shadow-erased');
                        if (!shStyle) {
                            shStyle = document.createElement('style');
                            shStyle.id = 'qbrowse-shadow-erased';
                            el.shadowRoot.appendChild(shStyle);
                        }
                        shStyle.textContent = `:host { display: none !important; visibility: hidden !important; opacity: 0 !important; pointer-events: none !important; clip-path: inset(100%) !important; } * { display: none !important; visibility: hidden !important; pointer-events: none !important; }`;
                    }
                } catch (_) {}
            }

            function restoreDomElementHard(el) {
                if (!el || el.nodeType !== 1) return;
                try {
                    el.removeAttribute('data-qbrowse-erased');
                    const orig = el.getAttribute('data-qbrowse-orig-style');
                    el.removeAttribute('data-qbrowse-orig-style');
                    if (orig) {
                        el.setAttribute('style', orig);
                    } else {
                        el.removeAttribute('style');
                    }
                    if (el.shadowRoot) {
                        const shStyle = el.shadowRoot.getElementById?.('qbrowse-shadow-erased');
                        if (shStyle) shStyle.remove();
                    }
                } catch (_) {}
            }

            function applyEraserRules(rules) {
                const nextRules = Array.isArray(rules) ? rules : [];
                const nextSelectors = new Set(nextRules.map(r => (typeof r === 'string' ? r : r?.selector)).filter(Boolean));

                // Restore any manually erased elements whose selector was removed (Undo / Show All)
                manualErasedHistory = manualErasedHistory.filter(entry => {
                    if (nextSelectors.size === 0 || (entry.selector && !nextSelectors.has(entry.selector))) {
                        (entry.elements || []).forEach(restoreDomElementHard);
                        return false;
                    }
                    return true;
                });
                if (nextSelectors.size === 0) {
                    try {
                        document.querySelectorAll('[data-qbrowse-erased="true"]').forEach(restoreDomElementHard);
                    } catch (_) {}
                }

                activeRules = nextRules;
                const selectors = Array.from(nextSelectors);
                const shouldUnlockScroll = activeRules.some(r => typeof r === 'object' && r?.unlockScroll);

                const styleEl = ensureRulesStyleTag();
                if (styleEl) {
                    const baseRule = `[data-qbrowse-erased="true"] { display: none !important; visibility: hidden !important; opacity: 0 !important; pointer-events: none !important; clip-path: inset(100%) !important; -webkit-clip-path: inset(100%) !important; height: 0 !important; max-height: 0 !important; overflow: hidden !important; z-index: -9999 !important; }`;
                    if (selectors.length === 0) {
                        styleEl.textContent = baseRule;
                    } else {
                        const validCss = selectors.map(sel => `
                            ${sel} {
                                display: none !important;
                                visibility: hidden !important;
                                opacity: 0 !important;
                                pointer-events: none !important;
                                clip-path: inset(100%) !important;
                                -webkit-clip-path: inset(100%) !important;
                                height: 0 !important;
                                min-height: 0 !important;
                                max-height: 0 !important;
                                overflow: hidden !important;
                                z-index: -9999 !important;
                            }
                        `).join('\n');
                        styleEl.textContent = baseRule + '\n' + validCss;
                    }
                }

                // Also apply inline !important styles to matching elements so inline style="display: flex !important" on blocker walls loses
                selectors.forEach(sel => {
                    try {
                        document.querySelectorAll(sel).forEach(hideDomElementHard);
                    } catch (_) {}
                });

                ensureScrollUnlockTag(shouldUnlockScroll);
                if (selectors.length > 0) {
                    startRuleObserver();
                } else if (mutationObserver) {
                    mutationObserver.disconnect();
                    mutationObserver = null;
                }
            }

            function startRuleObserver() {
                if (mutationObserver) return;
                const target = document.documentElement || document.body;
                if (!target) return;
                mutationObserver = new MutationObserver(() => {
                    if (activeRules.length === 0) return;
                    if (mutationTimer) return;
                    mutationTimer = setTimeout(() => {
                        mutationTimer = null;
                        applyEraserRules(activeRules);
                    }, 250);
                });
                mutationObserver.observe(target, { childList: true, subtree: true });
            }

            function isDynamicToken(str) {
                if (!str) return true;
                if (/^[:_]/.test(str)) return true;
                if (/[0-9]{6,}/.test(str)) return true;
                if (/^(css|sc|jsx|styled|emotion)-[a-z0-9]+$/i.test(str)) return true;
                return false;
            }

            function buildUniqueSelector(el) {
                if (!el || el.nodeType !== 1) return '';
                const tag = el.tagName.toLowerCase();
                if (tag === 'html' || tag === 'body') return tag;

                // 1. Any non-empty ID (even with numbers if unique in document, common on CMP/blocker wrappers like #cmpbox, #sp_message_container_12345)
                if (el.id) {
                    if (!isDynamicToken(el.id)) {
                        const idSel = `#${CSS.escape(el.id)}`;
                        try {
                            if (document.querySelectorAll(idSel).length === 1) return idSel;
                        } catch (_) {}
                    }
                    const prefixMatch = el.id.match(/^([a-zA-Z][a-zA-Z0-9_-]{3,}?)[-_]?[0-9]{3,}$/);
                    if (prefixMatch) {
                        const prefixSel = `${tag}[id^="${CSS.escape(prefixMatch[1])}"]`;
                        try {
                            if (document.querySelectorAll(prefixSel).length === 1) return prefixSel;
                        } catch (_) {}
                    }
                    const rawIdSel = `#${CSS.escape(el.id)}`;
                    try {
                        if (document.querySelectorAll(rawIdSel).length === 1) return rawIdSel;
                    } catch (_) {}
                }

                // 2. Semantic / CMP attributes
                for (const attr of ['data-testid', 'data-test', 'data-qa', 'aria-label', 'role', 'aria-modal']) {
                    const val = el.getAttribute(attr);
                    if (val && val.length > 0 && val.length <= 64 && !isDynamicToken(val)) {
                        const attrSel = `${tag}[${attr}="${CSS.escape(val)}"]`;
                        try {
                            if (document.querySelectorAll(attrSel).length === 1) return attrSel;
                        } catch (_) {}
                    }
                }

                // 3. Structural path up to 6 levels
                const parts = [];
                let cur = el;
                let depth = 0;
                while (cur && cur.nodeType === 1 && cur.tagName.toLowerCase() !== 'html' && depth < 6) {
                    const cTag = cur.tagName.toLowerCase();
                    if (cTag === 'body') {
                        parts.unshift('body');
                        break;
                    }
                    if (cur.id) {
                        const idPart = `#${CSS.escape(cur.id)}`;
                        parts.unshift(idPart);
                        const candidate = parts.join(' > ');
                        try {
                            if (document.querySelectorAll(candidate).length === 1) return candidate;
                        } catch (_) {}
                        break;
                    } else {
                        const stableClasses = Array.from(cur.classList || [])
                            .filter(c => c.length > 1 && c.length < 40 && !isDynamicToken(c))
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
                        const candidate = parts.join(' > ');
                        try {
                            if (document.querySelectorAll(candidate).length === 1) return candidate;
                        } catch (_) {}
                    }
                    cur = cur.parentElement;
                    depth++;
                }

                return parts.join(' > ');
            }

            function formatElementLabel(el) {
                if (!el) return '';
                const tag = el.tagName.toLowerCase();
                const idPart = el.id ? `#${el.id.slice(0, 22)}` : '';
                const cls = Array.from(el.classList || []).find(c => !isDynamicToken(c));
                const clsPart = cls ? `.${cls.slice(0, 22)}` : '';
                return `${tag}${idPart}${clsPart}`;
            }

            function isMainPageWrapper(el) {
                if (!el || el === document.body || el === document.documentElement) return true;
                const tag = el.tagName.toLowerCase();
                if (tag === 'main') return true;
                try {
                    const cs = window.getComputedStyle(el);
                    if (cs.position !== 'fixed' && cs.position !== 'sticky' && cs.position !== 'absolute') {
                        if (el.scrollHeight > window.innerHeight * 1.6 && el.clientWidth > window.innerWidth * 0.8) {
                            return true;
                        }
                    }
                } catch (_) {}
                return false;
            }

            function getEffectiveElementRect(el) {
                if (!el || typeof el.getBoundingClientRect !== 'function') {
                    return { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 };
                }
                const base = el.getBoundingClientRect();
                if (base.width >= 8 && base.height >= 8) return base;

                // If wrapper div or Shadow Host has 0x0 box because children are position:fixed, compute union of visible child rects
                let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
                const roots = [el];
                if (el.shadowRoot) roots.push(el.shadowRoot);
                for (const root of roots) {
                    const children = root.querySelectorAll ? root.querySelectorAll('*') : [];
                    for (let i = 0; i < Math.min(children.length, 40); i++) {
                        const r = children[i].getBoundingClientRect();
                        if (r.width >= 8 && r.height >= 8) {
                            if (r.left < minX) minX = r.left;
                            if (r.top < minY) minY = r.top;
                            if (r.right > maxX) maxX = r.right;
                            if (r.bottom > maxY) maxY = r.bottom;
                        }
                    }
                }
                if (minX < maxX && minY < maxY) {
                    return { left: minX, top: minY, right: maxX, bottom: maxY, width: maxX - minX, height: maxY - minY };
                }
                return base;
            }

            // If the user hovers inside a fixed/sticky modal, consent wall, or anti-adblock overlay (like onet.pl),
            // snap to the top-level floating overlay container so one click removes the whole blocker & backdrop.
            function findFloatingBlockerRoot(el) {
                if (!el || el.nodeType !== 1) return el;
                let cur = el;
                let bestOverlay = null;
                const viewportArea = Math.max(1, window.innerWidth * window.innerHeight);

                while (cur && cur.nodeType === 1 && cur !== document.body && cur !== document.documentElement) {
                    try {
                        const cs = window.getComputedStyle(cur);
                        const rect = getEffectiveElementRect(cur);
                        const area = Math.max(0, rect.width * rect.height);
                        const z = parseInt(cs.zIndex, 10) || 0;
                        const idCls = `${cur.id || ''} ${typeof cur.className === 'string' ? cur.className : ''}`;
                        const isHeaderOrNav = cur.tagName === 'HEADER' || cur.tagName === 'NAV' || (rect.height < 95 && rect.top <= 10 && rect.width > window.innerWidth * 0.7);

                        const holdsPageContent = Boolean(cur.querySelector('main, article')) || (cur.innerText || '').length > 1500;
                        const tooTall = rect.height > window.innerHeight * 1.2;
                        if (!isHeaderOrNav && !holdsPageContent && !tooTall && cur.id !== 'qbrowse-eraser-overlay' && !isMainPageWrapper(cur)) {
                            const isFixedModal = cs.position === 'fixed' && z >= 50;
                            const isDialog = cur.getAttribute('role') === 'dialog' || cur.getAttribute('aria-modal') === 'true';
                            const isBlockerNamed = /(cmp|consent|didomi|sp_message|onetrust|paywall|adblock|adb-|fc-consent|rodo|cookie)/i.test(idCls) && (cs.position === 'fixed' || z >= 50 || Boolean(cur.shadowRoot));

                            if (isFixedModal || isDialog || isBlockerNamed) {
                                bestOverlay = cur;
                            }
                        }
                    } catch (_) {}
                    cur = cur.parentElement;
                }
                return bestOverlay || el;
            }

            function isOverlayElement(el) {
                if (!el) return false;
                try {
                    const cs = window.getComputedStyle(el);
                    const rect = getEffectiveElementRect(el);
                    const viewportArea = Math.max(1, window.innerWidth * window.innerHeight);
                    const elArea = Math.max(0, rect.width * rect.height);
                    const isFixedOrSticky = cs.position === 'fixed' || cs.position === 'sticky' || cs.position === 'absolute';
                    const highZ = (parseInt(cs.zIndex, 10) || 0) >= 20;
                    return (isFixedOrSticky && elArea >= viewportArea * 0.12) || (highZ && elArea >= viewportArea * 0.2) || Boolean(el.shadowRoot);
                } catch (_) {
                    return false;
                }
            }

            function findAccompanyingBackdrops(targetEl) {
                const extras = [];
                if (!targetEl) return extras;
                try {
                    const viewportArea = Math.max(1, window.innerWidth * window.innerHeight);
                    const candidates = Array.from(document.body?.children || []);
                    for (const node of candidates) {
                        if (!node || node === targetEl || node === overlayHost || node.tagName === 'SCRIPT' || node.tagName === 'STYLE') continue;
                        if (isMainPageWrapper(node)) continue;
                        const cs = window.getComputedStyle(node);
                        const rect = node.getBoundingClientRect();
                        const area = Math.max(0, rect.width * rect.height);
                        const z = parseInt(cs.zIndex, 10) || 0;
                        if ((cs.position === 'fixed' || cs.position === 'absolute') && z >= 20 && area >= viewportArea * 0.65) {
                            const textLen = (node.innerText || '').trim().length;
                            if (textLen < 400 || node.contains(targetEl)) {
                                extras.push(node);
                            }
                        }
                    }
                } catch (_) {}
                return extras;
            }

            function ensureOverlay() {
                if (overlayHost && overlayHost.isConnected) return;
                const root = document.documentElement || document.body;
                if (!root) return;
                document.querySelectorAll('#qbrowse-eraser-overlay').forEach((n) => n.remove());
                overlayHost = document.createElement('div');
                overlayHost.id = 'qbrowse-eraser-overlay';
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
                            border: 1.5px solid rgba(212, 188, 148, 0.9);
                            background: rgba(212, 188, 148, 0.1);
                            box-shadow: 0 4px 24px rgba(0, 0, 0, 0.28), inset 0 0 12px rgba(212, 188, 148, 0.12);
                            transition: transform 80ms cubic-bezier(0.22, 1, 0.36, 1), width 80ms cubic-bezier(0.22, 1, 0.36, 1), height 80ms cubic-bezier(0.22, 1, 0.36, 1), opacity 100ms ease;
                            opacity: 0;
                            pointer-events: none;
                        }
                        .pill {
                            position: fixed;
                            top: 0;
                            left: 0;
                            padding: 3px 9px;
                            border-radius: 9999px;
                            background: rgba(12, 13, 18, 0.88);
                            color: rgba(255, 255, 255, 0.9);
                            border: 1px solid rgba(255, 255, 255, 0.12);
                            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
                            font-size: 10.5px;
                            font-weight: 600;
                            white-space: nowrap;
                            box-shadow: 0 4px 14px rgba(0, 0, 0, 0.4);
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
                ensureOverlay();
                if (!highlightBox || !labelPill) return;

                if (!el || el === document.documentElement || el === document.body || el === overlayHost || overlayHost.contains(el)) {
                    highlightBox.style.opacity = '0';
                    labelPill.style.opacity = '0';
                    return;
                }

                const rect = getEffectiveElementRect(el);
                if (rect.width < 4 || rect.height < 4) {
                    highlightBox.style.opacity = '0';
                    labelPill.style.opacity = '0';
                    return;
                }

                highlightBox.style.opacity = '1';
                highlightBox.style.transform = `translate3d(${Math.round(rect.left)}px, ${Math.round(rect.top)}px, 0)`;
                highlightBox.style.width = `${Math.round(rect.width)}px`;
                highlightBox.style.height = `${Math.round(rect.height)}px`;

                labelPill.textContent = `${formatElementLabel(el)} • ${Math.round(rect.width)}×${Math.round(rect.height)}`;
                const pillY = rect.top > 30 ? rect.top - 26 : Math.min(window.innerHeight - 28, rect.bottom + 6);
                const pillX = Math.max(8, Math.min(window.innerWidth - 220, rect.left));
                labelPill.style.transform = `translate3d(${Math.round(pillX)}px, ${Math.round(pillY)}px, 0)`;
                labelPill.style.opacity = '1';
            }

            function hideHighlight() {
                if (highlightBox) highlightBox.style.opacity = '0';
                if (labelPill) labelPill.style.opacity = '0';
            }

            function pickValidTarget(x, y) {
                // iframes are click-through while picking (so mouse events keep reaching us), which also hides them
                // from hit-testing. Briefly re-enable the ones under the cursor so they can be picked like any element.
                const touched = [];
                try {
                    document.querySelectorAll('iframe').forEach((f) => {
                        const r = f.getBoundingClientRect();
                        if (r.width > 20 && r.height > 20 && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) {
                            touched.push([f, f.style.getPropertyValue('pointer-events'), f.style.getPropertyPriority('pointer-events')]);
                            f.style.setProperty('pointer-events', 'auto', 'important');
                        }
                    });
                } catch (_) {}
                const stack = typeof document.elementsFromPoint === 'function'
                    ? document.elementsFromPoint(x, y)
                    : [];
                touched.forEach(([f, v, p]) => {
                    if (v) f.style.setProperty('pointer-events', v, p); else f.style.removeProperty('pointer-events');
                });
                let raw = null;
                for (const candidate of stack) {
                    if (!candidate || candidate === overlayHost || overlayHost?.contains(candidate) || candidate.id === 'qbrowse-eraser-overlay') continue;
                    if (candidate === document.documentElement || candidate === document.body) continue;
                    if (candidate.getAttribute?.('data-qbrowse-erased') === 'true') continue;
                    raw = candidate;
                    break;
                }
                if (!raw) return null;

                // Don't settle on tiny inline/SVG internals (text spans, icon paths): climb to a sensible block.
                try {
                    let guard = 0;
                    while (raw.parentElement && guard++ < 6 && raw.parentElement !== document.body && raw.parentElement !== document.documentElement) {
                        const rr = raw.getBoundingClientRect();
                        const disp = window.getComputedStyle(raw).display;
                        const inlineLike = disp === 'inline' || raw.namespaceURI === 'http://www.w3.org/2000/svg' && raw.tagName.toLowerCase() !== 'svg';
                        if (inlineLike || rr.width < 14 || rr.height < 14) raw = raw.parentElement; else break;
                    }
                } catch (_) {}

                const blockerRoot = findFloatingBlockerRoot(raw);
                if (blockerRoot && blockerRoot !== raw) {
                    // Seed childStack with path from raw up to blockerRoot so user can still ArrowDown / Alt+Scroll inward if desired
                    const chain = [];
                    let ptr = raw;
                    while (ptr && ptr !== blockerRoot && ptr !== document.body) {
                        chain.unshift(ptr);
                        ptr = ptr.parentElement;
                    }
                    return { target: blockerRoot, chain };
                }
                return { target: raw, chain: [] };
            }

            let lastRawUnderCursor = null;
            function onMouseMove(e) {
                if (!isPickerActive) return;
                const picked = pickValidTarget(e.clientX, e.clientY);
                if (!picked || !picked.target) return;
                if (picked.target !== hoveredEl && picked.target !== lastRawUnderCursor) {
                    lastRawUnderCursor = picked.target;
                    hoveredEl = picked.target;
                    childStack = picked.chain || [];
                    updateHighlight(hoveredEl);
                }
            }

            function onWheel(e) {
                if (!isPickerActive || !hoveredEl) return;
                if (!e.altKey) return;
                e.preventDefault();
                e.stopPropagation();
                if (e.deltaY < 0 && hoveredEl.parentElement && hoveredEl.parentElement !== document.body && hoveredEl.parentElement !== document.documentElement) {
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
                    ipcRenderer.sendToHost('qbrowse-eraser-exit-request');
                    return;
                }
                if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
                    e.preventDefault();
                    e.stopPropagation();
                    ipcRenderer.sendToHost('qbrowse-eraser-undo-request');
                    return;
                }
                if (e.key === 'ArrowUp' && hoveredEl && hoveredEl.parentElement && hoveredEl.parentElement !== document.body && hoveredEl.parentElement !== document.documentElement) {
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

            function onClick(e) {
                if (!isPickerActive) return;
                e.preventDefault();
                e.stopPropagation();
                e.stopImmediatePropagation();
                if (pendingCommit) return; // a removal is already in flight; ignore extra clicks

                const target = hoveredEl || pickValidTarget(e.clientX, e.clientY)?.target;
                if (!target || target === document.documentElement || target === document.body) return;

                const selector = buildUniqueSelector(target);
                if (!selector) return;

                const rawRect = getEffectiveElementRect(target);
                const x = Math.max(0, Math.round(rawRect.left));
                const y = Math.max(0, Math.round(rawRect.top));
                const right = Math.min(window.innerWidth, Math.round(rawRect.right));
                const bottom = Math.min(window.innerHeight, Math.round(rawRect.bottom));
                const clippedRect = {
                    x,
                    y,
                    width: Math.max(1, right - x),
                    height: Math.max(1, bottom - y)
                };

                let bg = '';
                let color = '';
                try {
                    const cs = window.getComputedStyle(target);
                    bg = cs.backgroundColor;
                    color = cs.color;
                } catch (_) {}

                const unlockScroll = isOverlayElement(target);
                const label = formatElementLabel(target);

                // Hide reticle immediately so it never appears in capturePage snapshot
                hideHighlight();
                hoveredEl = null;
                lastRawUnderCursor = null;
                childStack = [];

                // Give compositor one frame to clear reticle, send snapshot rect to host, then hard-hide target + any accompanying backdrop
                requestAnimationFrame(() => {
                    ipcRenderer.sendToHost('qbrowse-eraser-element-picked', {
                        selector,
                        label,
                        rect: clippedRect,
                        clickPoint: { x: e.clientX, y: e.clientY },
                        fallbackColors: { bg, color },
                        unlockScroll
                    });

                    // Hide only after the host confirms the snapshot was captured (or after a safety timeout)
                    let committed = false;
                    const commit = () => {
                        if (committed) return;
                        committed = true;
                        pendingCommit = null;
                        const erasedNodes = [target];
                        if (unlockScroll) {
                            const backdrops = findAccompanyingBackdrops(target);
                            backdrops.forEach(b => {
                                hideDomElementHard(b);
                                erasedNodes.push(b);
                            });
                            unlockPageScrollAndBlur();
                        }
                        hideDomElementHard(target);
                        manualErasedHistory.push({ selector, elements: erasedNodes });
                    };
                    pendingCommit = commit;
                    setTimeout(commit, 1500);
                });
            }

            let pendingCommit = null;
            ipcRenderer.on('qbrowse-eraser-commit', () => {
                if (pendingCommit) pendingCommit();
            });

            function setPickerActive(active) {
                isPickerActive = Boolean(active);
                let pickStyle = document.getElementById('qbrowse-eraser-picker-style');
                if (isPickerActive) {
                    if (!pickStyle) {
                        pickStyle = document.createElement('style');
                        pickStyle.id = 'qbrowse-eraser-picker-style';
                        pickStyle.textContent = 'html, body, body * { cursor: crosshair !important; } iframe, frame, embed, object { pointer-events: none !important; }';
                        (document.head || document.documentElement).appendChild(pickStyle);
                    }
                } else if (pickStyle) {
                    pickStyle.remove();
                }
                if (isPickerActive) {
                    ensureOverlay();
                    window.addEventListener('mousemove', onMouseMove, true);
                    window.addEventListener('click', onClick, true);
                    window.addEventListener('mousedown', onBlockMouseDown, true);
                    window.addEventListener('mouseup', onBlockMouseDown, true);
                    window.addEventListener('pointerdown', onBlockMouseDown, true);
                    window.addEventListener('wheel', onWheel, { capture: true, passive: false });
                    window.addEventListener('keydown', onKeyDown, true);
                } else {
                    hoveredEl = null;
                    lastRawUnderCursor = null;
                    childStack = [];
                    hideHighlight();
                    if (overlayHost) {
                        overlayHost.remove();
                        overlayHost = null;
                        highlightBox = null;
                        labelPill = null;
                    }
                    window.removeEventListener('mousemove', onMouseMove, true);
                    window.removeEventListener('click', onClick, true);
                    window.removeEventListener('mousedown', onBlockMouseDown, true);
                    window.removeEventListener('mouseup', onBlockMouseDown, true);
                    window.removeEventListener('pointerdown', onBlockMouseDown, true);
                    window.removeEventListener('wheel', onWheel, true);
                    window.removeEventListener('keydown', onKeyDown, true);
                }
            }

            function onBlockMouseDown(e) {
                if (!isPickerActive) return;
                e.preventDefault();
                e.stopPropagation();
                e.stopImmediatePropagation();
            }

            ipcRenderer.on('qbrowse-eraser-toggle', (event, { active } = {}) => {
                setPickerActive(Boolean(active));
            });

            ipcRenderer.on('qbrowse-eraser-apply-rules', (event, { rules } = {}) => {
                applyEraserRules(rules || []);
            });
        } catch (_) {}
    })();

};
