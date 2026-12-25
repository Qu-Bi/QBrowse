'use strict';

module.exports = function initHighlighterNotes(ctx) {
    const { ipcRenderer } = ctx;

    // ==============================================================================
    // --- WEBPAGE HIGHLIGHTER & PERSISTENT STICKY NOTES ---
    // ==============================================================================
    (function() {
        if (typeof window === 'undefined' || typeof document === 'undefined') return;
        if (window !== window.top) return;

        const QB_HIGHLIGHT_COLORS = {
            accent: { id: 'accent', label: 'Accent', bg: 'rgba(212, 188, 148, 0.42)', border: '#d4bc94', text: '#d4bc94', dot: '#d4bc94' },
            yellow: { id: 'yellow', label: 'Yellow', bg: 'rgba(253, 224, 71, 0.42)', border: '#fde047', text: '#eab308', dot: '#fde047' },
            green:  { id: 'green',  label: 'Green',  bg: 'rgba(134, 239, 172, 0.42)', border: '#86efac', text: '#22c55e', dot: '#86efac' },
            blue:   { id: 'blue',   label: 'Blue',   bg: 'rgba(147, 197, 253, 0.42)', border: '#93c5fd', text: '#3b82f6', dot: '#93c5fd' },
            pink:   { id: 'pink',   label: 'Pink',   bg: 'rgba(244, 114, 182, 0.42)', border: '#f472b6', text: '#ec4899', dot: '#f472b6' }
        };

        let activeCardEl = null;
        let currentAnnotations = [];
        let lastRightClickSelection = null;
        let currentSelectionState = null;

        // Inject styles once DOM is ready
        function injectHighlighterStyles() {
            if (document.getElementById('qbrowse-highlighter-styles')) return;
            const style = document.createElement('style');
            style.id = 'qbrowse-highlighter-styles';
            style.textContent = `
                .qbrowse-highlight {
                    transition: background-color 0.2s ease, box-shadow 0.2s ease;
                    box-decoration-break: clone;
                    -webkit-box-decoration-break: clone;
                }
                .qbrowse-highlight:hover {
                    filter: brightness(1.12);
                }
                .qbrowse-highlight-pulse {
                    animation: qbrowsePulseAnim 1.8s ease-in-out !important;
                }
                @keyframes qbrowsePulseAnim {
                    0% { outline: 4px solid var(--qb-pulse-color, #d4bc94); box-shadow: 0 0 25px var(--qb-pulse-color, #d4bc94); }
                    50% { outline: 6px solid var(--qb-pulse-color, #d4bc94); box-shadow: 0 0 35px var(--qb-pulse-color, #d4bc94); }
                    100% { outline: 0px solid transparent; box-shadow: none; }
                }
                .qbrowse-note-badge {
                    display: inline-flex;
                    align-items: center;
                    justify-content: center;
                    margin-left: 3px;
                    vertical-align: 1px;
                    cursor: pointer;
                    background: rgba(12, 13, 20, 0.78);
                    backdrop-filter: blur(64px);
                    -webkit-backdrop-filter: blur(64px);
                    border: 1px solid rgba(255, 255, 255, 0.08);
                    border-radius: 6px;
                    padding: 1px 4px;
                    font-size: 11px;
                    line-height: 14px;
                    box-shadow: 0 4px 14px rgba(0,0,0,0.6);
                    transition: transform 0.15s ease, background 0.15s ease, border-color 0.15s ease;
                    user-select: none;
                }
                .qbrowse-note-badge:hover {
                    transform: scale(1.18);
                    background: rgba(12, 13, 20, 0.95);
                    border-color: #d4bc94;
                }
                html.qbrowse-smart-dark-active .qbrowse-note-badge,
                html.qbrowse-smart-dark-active #qbrowse-passkey-popup-modal,
                html.qbrowse-smart-dark-active .qvault-autofill-dropdown,
                html.qbrowse-smart-dark-active .qvault-inline-key-btn {
                    filter: invert(1) hue-rotate(180deg) !important;
                }
            `;
            (document.head || document.documentElement).appendChild(style);
        }

        if (document.readyState === 'loading') {
            window.addEventListener('DOMContentLoaded', injectHighlighterStyles);
        } else {
            injectHighlighterStyles();
        }

        function removeCard() {
            const legacyCard = document.getElementById('qbrowse-note-card');
            if (legacyCard) legacyCard.remove();
            if (activeCardEl) {
                activeCardEl.remove();
                activeCardEl = null;
            }
        }

        function extractPrefixAndSuffix(range) {
            let prefix = '';
            let suffix = '';
            try {
                const startNode = range.startContainer;
                if (startNode && startNode.nodeValue) {
                    prefix = startNode.nodeValue.substring(Math.max(0, range.startOffset - 32), range.startOffset);
                }
                const endNode = range.endContainer;
                if (endNode && endNode.nodeValue) {
                    suffix = endNode.nodeValue.substring(range.endOffset, Math.min(endNode.nodeValue.length, range.endOffset + 32));
                }
            } catch (_) {}
            return { prefix, suffix };
        }

        function wrapRangeWithHighlight(range, id, colorKey, noteText = '') {
            const color = QB_HIGHLIGHT_COLORS[colorKey] || QB_HIGHLIGHT_COLORS.accent;
            const marks = [];

            try {
                if (range.startContainer === range.endContainer && range.startContainer.nodeType === Node.TEXT_NODE) {
                    const textNode = range.startContainer;
                    const selectedText = textNode.textContent.substring(range.startOffset, range.endOffset);
                    
                    const mark = document.createElement('mark');
                    mark.className = 'qbrowse-highlight';
                    mark.setAttribute('data-qbrowse-id', id);
                    mark.setAttribute('data-color', colorKey);
                    mark.style.cssText = `background-color: ${color.bg} !important; border-bottom: 2px solid ${color.border} !important; color: inherit !important; border-radius: 3px; padding: 1px 1px; cursor: pointer; text-decoration: none;`;
                    mark.textContent = selectedText;

                    const afterText = textNode.splitText(range.startOffset);
                    afterText.deleteData(0, range.endOffset - range.startOffset);
                    afterText.parentNode.insertBefore(mark, afterText);
                    marks.push(mark);
                } else {
                    const mark = document.createElement('mark');
                    mark.className = 'qbrowse-highlight';
                    mark.setAttribute('data-qbrowse-id', id);
                    mark.setAttribute('data-color', colorKey);
                    mark.style.cssText = `background-color: ${color.bg} !important; border-bottom: 2px solid ${color.border} !important; color: inherit !important; border-radius: 3px; padding: 1px 1px; cursor: pointer; text-decoration: none;`;
                    
                    const fragment = range.extractContents();
                    mark.appendChild(fragment);
                    range.insertNode(mark);
                    marks.push(mark);
                }
            } catch (e) {
                console.warn('[QBrowse Annotations] wrapRangeWithHighlight error:', e);
            }

            if (marks.length > 0 && noteText) {
                attachNoteBadge(marks[marks.length - 1], id);
            }

            return marks;
        }

        function attachNoteBadge(targetEl, id) {
            let existing = document.querySelector(`.qbrowse-note-badge[data-qbrowse-id="${id}"]`);
            if (existing) return existing;

            const badge = document.createElement('span');
            badge.className = 'qbrowse-note-badge';
            badge.setAttribute('data-qbrowse-id', id);
            badge.title = 'Click to view note';
            badge.innerHTML = `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="#d4bc94" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align: middle; display: inline-block;"><path d="M15.5 3H5a2 2 0 0 0-2 2v14c0 1.1.9 2 2 2h14a2 2 0 0 0 2-2V8.5L15.5 3Z"/><path d="M15 3v6h6"/></svg>`;
            badge.onclick = (e) => {
                e.preventDefault();
                e.stopPropagation();
                openNoteCard(id, badge);
            };

            if (targetEl.nextSibling) {
                targetEl.parentNode.insertBefore(badge, targetEl.nextSibling);
            } else {
                targetEl.parentNode.appendChild(badge);
            }
            return badge;
        }

        function findTextRangeInDocument(targetText, prefix = '', suffix = '') {
            if (!targetText || !document.body) return null;
            const cleanTarget = targetText.trim();
            if (!cleanTarget) return null;

            const walker = document.createTreeWalker(
                document.body,
                NodeFilter.SHOW_TEXT,
                {
                    acceptNode: (node) => {
                        if (!node.nodeValue || !node.nodeValue.trim()) return NodeFilter.FILTER_SKIP;
                        const parent = node.parentElement;
                        if (!parent) return NodeFilter.FILTER_SKIP;
                        const tag = parent.tagName.toUpperCase();
                        if (['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEXTAREA', 'INPUT', 'MARK'].includes(tag)) {
                            return NodeFilter.FILTER_SKIP;
                        }
                        return NodeFilter.FILTER_ACCEPT;
                    }
                }
            );

            const textNodes = [];
            let node;
            let fullText = '';
            while ((node = walker.nextNode())) {
                const start = fullText.length;
                const val = node.nodeValue;
                fullText += val;
                textNodes.push({ node, start, end: start + val.length });
            }

            let bestIndex = -1;
            let bestScore = -1;
            let searchIdx = -1;

            while ((searchIdx = fullText.indexOf(cleanTarget, searchIdx + 1)) !== -1) {
                let score = 0;
                if (prefix) {
                    const actualPrefix = fullText.slice(Math.max(0, searchIdx - prefix.length), searchIdx);
                    if (actualPrefix.includes(prefix) || prefix.includes(actualPrefix)) score += 2;
                }
                if (suffix) {
                    const actualSuffix = fullText.slice(searchIdx + cleanTarget.length, searchIdx + cleanTarget.length + suffix.length);
                    if (actualSuffix.includes(suffix) || suffix.includes(actualSuffix)) score += 2;
                }
                if (score > bestScore) {
                    bestScore = score;
                    bestIndex = searchIdx;
                }
                if (!prefix && !suffix) {
                    bestIndex = searchIdx;
                    break;
                }
            }

            let matchLength = cleanTarget.length;
            if (bestIndex === -1) {
                const lowerFull = fullText.toLowerCase();
                const lowerTarget = cleanTarget.toLowerCase();
                bestIndex = lowerFull.indexOf(lowerTarget);
            }

            // Whitespace-normalized fallback (collapses multiple spaces, newlines, tabs)
            if (bestIndex === -1) {
                const normClean = cleanTarget.replace(/\s+/g, ' ').toLowerCase();
                const normFull = fullText.replace(/\s+/g, ' ').toLowerCase();
                const normFound = normFull.indexOf(normClean);
                if (normFound !== -1) {
                    // Approximate original index in raw fullText
                    const leadWords = normClean.split(' ').slice(0, 3).join(' ');
                    const leadIdx = fullText.toLowerCase().indexOf(leadWords);
                    if (leadIdx !== -1) {
                        bestIndex = leadIdx;
                        matchLength = Math.min(cleanTarget.length, fullText.length - bestIndex);
                    }
                }
            }

            if (bestIndex === -1) return null;

            const matchEnd = bestIndex + matchLength;
            let startContainer = null, startOffset = 0;
            let endContainer = null, endOffset = 0;

            for (const item of textNodes) {
                if (!startContainer && item.start <= bestIndex && bestIndex <= item.end) {
                    startContainer = item.node;
                    startOffset = bestIndex - item.start;
                }
                if (item.start <= matchEnd && matchEnd <= item.end) {
                    endContainer = item.node;
                    endOffset = matchEnd - item.start;
                    break;
                }
            }

            if (startContainer && endContainer) {
                try {
                    const range = document.createRange();
                    range.setStart(startContainer, startOffset);
                    range.setEnd(endContainer, endOffset);
                    return range;
                } catch (e) {
                    return null;
                }
            }
            return null;
        }

        function createHighlightFromRange(range, colorKey = 'accent', initialNote = '') {
            if (!range) return null;
            const text = range.toString().trim();
            if (!text) return null;

            // a) Check if the selection range is already inside an existing .qbrowse-highlight
            const container = range.commonAncestorContainer;
            const containerEl = container?.nodeType === 1 ? container : container?.parentElement;
            const existingMark = containerEl ? containerEl.closest('.qbrowse-highlight') : null;
            if (existingMark) {
                const existingId = existingMark.getAttribute('data-qbrowse-id');
                if (existingId) {
                    let updated = false;
                    const ann = currentAnnotations.find(a => a.id === existingId);

                    // Update color styling if colorKey is given
                    if (colorKey) {
                        const colorConfig = QB_HIGHLIGHT_COLORS[colorKey] || QB_HIGHLIGHT_COLORS.accent;
                        document.querySelectorAll(`.qbrowse-highlight[data-qbrowse-id="${existingId}"]`).forEach(m => {
                            m.setAttribute('data-color', colorKey);
                            m.style.backgroundColor = `${colorConfig.bg} !important`;
                            m.style.borderBottom = `2px solid ${colorConfig.border} !important`;
                        });
                        if (ann && ann.color !== colorKey) {
                            ann.color = colorKey;
                            updated = true;
                        }
                    }

                    if (initialNote) {
                        if (ann && ann.note !== initialNote) {
                            ann.note = initialNote;
                            updated = true;
                        }
                        attachNoteBadge(existingMark, existingId);
                    }

                    // Send qbrowse-annotation-update if color or note is updated
                    if (updated || initialNote) {
                        ipcRenderer.sendToHost('qbrowse-annotation-update', {
                            id: existingId,
                            color: colorKey || (ann ? ann.color : 'accent'),
                            note: ann ? ann.note : (initialNote || '')
                        });
                    }

                    // Clear currentSelectionState and lastRightClickSelection, clear window selection
                    currentSelectionState = null;
                    lastRightClickSelection = null;
                    if (window.getSelection) {
                        try { window.getSelection().removeAllRanges(); } catch (_) {}
                    }

                    return { id: existingId, marks: [existingMark] };
                }
            }

            // b) Check if currentAnnotations.some(a => (a.text || '').trim() === text)
            const existingAnnotation = currentAnnotations.find(a => (a.text || '').trim() === text);
            const id = existingAnnotation ? existingAnnotation.id : `ann-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

            const marks = wrapRangeWithHighlight(range, id, colorKey, initialNote || (existingAnnotation ? existingAnnotation.note : ''));
            if (marks.length === 0) return null;

            if (existingAnnotation) {
                // Reuse its ID, clear currentSelectionState and lastRightClickSelection, and do not send qbrowse-annotation-create
                if (initialNote && existingAnnotation.note !== initialNote) {
                    existingAnnotation.note = initialNote;
                    ipcRenderer.sendToHost('qbrowse-annotation-update', {
                        id: existingAnnotation.id,
                        color: colorKey || existingAnnotation.color,
                        note: initialNote
                    });
                }
                currentSelectionState = null;
                lastRightClickSelection = null;
                if (window.getSelection) {
                    try { window.getSelection().removeAllRanges(); } catch (_) {}
                }
                return { id, marks, annotation: existingAnnotation };
            }

            // c) When creating a new highlight, always clear BOTH currentSelectionState = null; and lastRightClickSelection = null;
            const { prefix, suffix } = extractPrefixAndSuffix(range);
            const annotation = {
                id,
                url: window.location.href,
                title: document.title || window.location.href,
                text,
                prefix,
                suffix,
                color: colorKey,
                note: initialNote
            };

            currentAnnotations.push(annotation);
            ipcRenderer.sendToHost('qbrowse-annotation-create', annotation);

            currentSelectionState = null;
            lastRightClickSelection = null;

            if (window.getSelection) {
                try { window.getSelection().removeAllRanges(); } catch (_) {}
            }

            return { id, marks, annotation };
        }

        let activeAnchorId = null;
        let anchorRaf = null;
        let selectionPillVisible = false;

        function openNoteCard(id, anchorEl) {
            removeCard();
            if (selectionPillVisible) {
                selectionPillVisible = false;
                ipcRenderer.sendToHost('qbrowse-hide-selection-pill');
            }

            const ann = currentAnnotations.find(a => a.id === id) || { id, note: '', color: 'accent' };
            const rect = anchorEl ? anchorEl.getBoundingClientRect() : { top: 100, bottom: 120, left: 100, right: 120, width: 20, height: 20 };
            activeAnchorId = id;

            ipcRenderer.sendToHost('qbrowse-open-note-card', {
                id,
                rect: {
                    top: rect.top,
                    bottom: rect.bottom,
                    left: rect.left,
                    right: rect.right,
                    width: rect.width,
                    height: rect.height
                },
                note: ann.note || '',
                color: ann.color || 'accent',
                text: ann.text || ''
            });
        }

        window.addEventListener('scroll', () => {
            if (selectionPillVisible) {
                selectionPillVisible = false;
                ipcRenderer.sendToHost('qbrowse-hide-selection-pill');
            }
            if (activeAnchorId) {
                if (!anchorRaf) {
                    anchorRaf = requestAnimationFrame(() => {
                        anchorRaf = null;
                        if (!activeAnchorId) return;
                        const anchor = document.querySelector(`.qbrowse-note-badge[data-qbrowse-id="${activeAnchorId}"]`) || document.querySelector(`.qbrowse-highlight[data-qbrowse-id="${activeAnchorId}"]`);
                        if (anchor) {
                            const rect = anchor.getBoundingClientRect();
                            ipcRenderer.sendToHost('qbrowse-update-note-anchor', {
                                id: activeAnchorId,
                                rect: {
                                    top: rect.top,
                                    bottom: rect.bottom,
                                    left: rect.left,
                                    right: rect.right,
                                    width: rect.width,
                                    height: rect.height
                                }
                            });
                        }
                    });
                }
            }
        }, { passive: true });

        window.addEventListener('mousedown', (e) => {
            const isBadge = e.target && e.target.closest && e.target.closest('.qbrowse-note-badge');
            if (activeAnchorId && !isBadge) {
                ipcRenderer.sendToHost('qbrowse-close-note-card');
                activeAnchorId = null;
            }
            if (!isBadge) {
                if (selectionPillVisible) {
                    selectionPillVisible = false;
                    ipcRenderer.sendToHost('qbrowse-hide-selection-pill');
                }
            }
        });

        ipcRenderer.on('qbrowse-annotation-update', (event, { id, note, color }) => {
            const ann = currentAnnotations.find(a => a.id === id);
            if (ann) {
                if (note !== undefined) ann.note = note;
                if (color !== undefined) ann.color = color;
            }

            if (color) {
                const colorConfig = QB_HIGHLIGHT_COLORS[color] || QB_HIGHLIGHT_COLORS.accent;
                document.querySelectorAll(`.qbrowse-highlight[data-qbrowse-id="${id}"]`).forEach(m => {
                    m.setAttribute('data-color', color);
                    m.style.backgroundColor = `${colorConfig.bg} !important`;
                    m.style.borderBottom = `2px solid ${colorConfig.border} !important`;
                });
            }

            if (note !== undefined) {
                const targetMarks = document.querySelectorAll(`.qbrowse-highlight[data-qbrowse-id="${id}"]`);
                const hasNote = note && (typeof note === 'string' ? note.trim() : note);
                if (targetMarks.length > 0) {
                    if (hasNote) {
                        attachNoteBadge(targetMarks[targetMarks.length - 1], id);
                    } else {
                        const existingBadge = document.querySelector(`.qbrowse-note-badge[data-qbrowse-id="${id}"]`);
                        if (existingBadge) existingBadge.remove();
                    }
                } else {
                    if (!hasNote) {
                        const existingBadge = document.querySelector(`.qbrowse-note-badge[data-qbrowse-id="${id}"]`);
                        if (existingBadge) existingBadge.remove();
                    }
                }
            }
        });

        ipcRenderer.on('qbrowse-annotation-delete', (event, id) => {
            document.querySelectorAll(`.qbrowse-highlight[data-qbrowse-id="${id}"]`).forEach(m => {
                const parent = m.parentNode;
                if (parent) {
                    while (m.firstChild) parent.insertBefore(m.firstChild, m);
                    m.remove();
                }
            });
            const badge = document.querySelector(`.qbrowse-note-badge[data-qbrowse-id="${id}"]`);
            if (badge) badge.remove();

            currentAnnotations = currentAnnotations.filter(a => a.id !== id);
            if (activeAnchorId === id) {
                ipcRenderer.sendToHost('qbrowse-close-note-card');
                activeAnchorId = null;
            }
        });

        ipcRenderer.on('qbrowse-close-note-card', () => {
            activeAnchorId = null;
        });

        function handleSelectionCheck() {
            const sel = window.getSelection();
            if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
                currentSelectionState = null;
                if (selectionPillVisible) {
                    selectionPillVisible = false;
                    ipcRenderer.sendToHost('qbrowse-hide-selection-pill');
                }
                return;
            }

            const text = sel.toString().trim();
            if (text.length < 2) {
                currentSelectionState = null;
                if (selectionPillVisible) {
                    selectionPillVisible = false;
                    ipcRenderer.sendToHost('qbrowse-hide-selection-pill');
                }
                return;
            }

            const anchor = sel.anchorNode;
            const focus = sel.focusNode;
            const anchorEl = anchor?.nodeType === 1 ? anchor : anchor?.parentElement;
            const focusEl = focus?.nodeType === 1 ? focus : focus?.parentElement;
            if (anchorEl?.closest('input, textarea, [contenteditable="true"]') ||
                focusEl?.closest('input, textarea, [contenteditable="true"]')) {
                currentSelectionState = null;
                if (selectionPillVisible) {
                    selectionPillVisible = false;
                    ipcRenderer.sendToHost('qbrowse-hide-selection-pill');
                }
                return;
            }

            const range = sel.getRangeAt(0);
            const rect = range.getBoundingClientRect();
            if (rect.width === 0 && rect.height === 0) {
                currentSelectionState = null;
                if (selectionPillVisible) {
                    selectionPillVisible = false;
                    ipcRenderer.sendToHost('qbrowse-hide-selection-pill');
                }
                return;
            }

            const { prefix, suffix } = extractPrefixAndSuffix(range);
            currentSelectionState = {
                range: range.cloneRange(),
                text,
                prefix,
                suffix
            };
            lastRightClickSelection = currentSelectionState;

            selectionPillVisible = true;
            ipcRenderer.sendToHost('qbrowse-show-selection-pill', {
                rect: {
                    top: rect.top,
                    bottom: rect.bottom,
                    left: rect.left,
                    right: rect.right,
                    width: rect.width,
                    height: rect.height
                },
                text
            });
        }

        window.addEventListener('mousedown', (e) => {
            // Do not send webview-page-clicked on right-click — it races with context-menu and can freeze guest input
            if (e.button === 2) return;

            // Send page clicked to dismiss any context menus, popovers, or active popups on host
            ipcRenderer.sendToHost('webview-page-clicked');

            // Hide selection pill immediately on mouse press
            if (selectionPillVisible) {
                selectionPillVisible = false;
                ipcRenderer.sendToHost('qbrowse-hide-selection-pill');
            }
        }, true);

        let lastPaneInteractSentAt = 0;
        const notifyPaneInteract = (immediate = false) => {
            const now = Date.now();
            if (!immediate && now - lastPaneInteractSentAt < 120) return;
            lastPaneInteractSentAt = now;
            try { ipcRenderer.sendToHost('webview-pane-interact'); } catch (_) {}
        };
        window.addEventListener('pointerdown', () => notifyPaneInteract(true), true);
        window.addEventListener('focusin', () => notifyPaneInteract(true), true);
        window.addEventListener('wheel', () => notifyPaneInteract(false), { capture: true, passive: true });
        window.addEventListener('keydown', () => notifyPaneInteract(false), true);

        document.addEventListener('selectionchange', () => {
            // Fast-path: do not inspect or stringify selection during normal typing unless selection pill is active
            if (!selectionPillVisible) return;
            const sel = window.getSelection();
            if (!sel || sel.isCollapsed || !sel.toString().trim()) {
                selectionPillVisible = false;
                ipcRenderer.sendToHost('qbrowse-hide-selection-pill');
            }
        });

        window.addEventListener('scroll', () => {
            if (selectionPillVisible) {
                selectionPillVisible = false;
                ipcRenderer.sendToHost('qbrowse-hide-selection-pill');
            }
        }, { passive: true });

        window.addEventListener('mouseup', () => {
            if (activeCardEl) return;
            setTimeout(handleSelectionCheck, 20);
        });

        window.addEventListener('keyup', (e) => {
            if (['Shift', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
                setTimeout(handleSelectionCheck, 20);
            }
        });

        // Right-click context menu tracking for annotations
        window.addEventListener('contextmenu', (e) => {
            if (selectionPillVisible) {
                selectionPillVisible = false;
                ipcRenderer.sendToHost('qbrowse-hide-selection-pill');
            }
            const sel = window.getSelection();
            if (sel && !sel.isCollapsed && sel.toString().trim().length >= 1) {
                try {
                    const range = sel.getRangeAt(0);
                    if (range && (range.intersectsNode ? range.intersectsNode(e.target) : true)) {
                        const text = sel.toString().trim();
                        const { prefix, suffix } = extractPrefixAndSuffix(range);
                        lastRightClickSelection = {
                            range: range.cloneRange(),
                            text,
                            prefix,
                            suffix
                        };
                        return;
                    }
                } catch (_) {}
            }
            lastRightClickSelection = null;
        });

        // IPC: Create highlight triggered from host floating pill
        ipcRenderer.on('qbrowse-pill-create-highlight', (event, { color = 'accent' } = {}) => {
            selectionPillVisible = false;
            const targetRange = currentSelectionState?.range || lastRightClickSelection?.range || (window.getSelection()?.rangeCount > 0 ? window.getSelection().getRangeAt(0) : null);
            if (targetRange) {
                createHighlightFromRange(targetRange, color);
                try { window.getSelection().removeAllRanges(); } catch (_) {}
            }
            currentSelectionState = null;
            lastRightClickSelection = null;
        });

        // IPC: Add note triggered from host floating pill
        ipcRenderer.on('qbrowse-pill-add-note', () => {
            selectionPillVisible = false;
            const targetRange = currentSelectionState?.range || lastRightClickSelection?.range || (window.getSelection()?.rangeCount > 0 ? window.getSelection().getRangeAt(0) : null);
            let res = null;
            if (targetRange) {
                res = createHighlightFromRange(targetRange, 'accent');
                try { window.getSelection().removeAllRanges(); } catch (_) {}
            }
            currentSelectionState = null;
            lastRightClickSelection = null;
            if (res && res.marks && res.marks.length > 0) {
                openNoteCard(res.id, res.marks[res.marks.length - 1]);
            }
        });

        // Global click listener for existing highlights
        document.addEventListener('click', (e) => {
            const mark = e.target.closest('.qbrowse-highlight');
            if (mark) {
                const id = mark.getAttribute('data-qbrowse-id');
                if (id) {
                    e.preventDefault();
                    e.stopPropagation();
                    openNoteCard(id, mark);
                }
            }
        }, true);

        // IPC: Apply annotations from host
        ipcRenderer.on('qbrowse-apply-annotations', (event, annotations) => {
            if (!Array.isArray(annotations)) return;
            const newIdSet = new Set(annotations.map(a => a.id));

            // 1. Remove highlights from DOM that are no longer in annotations
            document.querySelectorAll('.qbrowse-highlight').forEach(m => {
                const id = m.getAttribute('data-qbrowse-id');
                if (id && !newIdSet.has(id)) {
                    const parent = m.parentNode;
                    if (parent) {
                        while (m.firstChild) parent.insertBefore(m.firstChild, m);
                        m.remove();
                    }
                }
            });

            // 2. Remove note badges from DOM that are no longer in annotations
            document.querySelectorAll('.qbrowse-note-badge').forEach(badge => {
                const id = badge.getAttribute('data-qbrowse-id');
                if (id && !newIdSet.has(id)) {
                    badge.remove();
                }
            });

            // 3. Close open note card modal if its annotation was deleted
            if (activeAnchorId && !newIdSet.has(activeAnchorId)) {
                ipcRenderer.sendToHost('qbrowse-close-note-card');
                activeAnchorId = null;
            }

            currentAnnotations = annotations;

            annotations.forEach(ann => {
                // If already rendered in DOM, update color & note badge
                const existingMarks = document.querySelectorAll(`.qbrowse-highlight[data-qbrowse-id="${ann.id}"]`);
                if (existingMarks.length > 0) {
                    const colorConfig = QB_HIGHLIGHT_COLORS[ann.color] || QB_HIGHLIGHT_COLORS.accent;
                    existingMarks.forEach(m => {
                        m.style.backgroundColor = colorConfig.bg;
                        m.style.borderBottomColor = colorConfig.border;
                    });
                    if (ann.note && (typeof ann.note === 'string' ? ann.note.trim() : ann.note)) {
                        attachNoteBadge(existingMarks[existingMarks.length - 1], ann.id);
                    } else {
                        const badge = document.querySelector(`.qbrowse-note-badge[data-qbrowse-id="${ann.id}"]`);
                        if (badge) badge.remove();
                    }
                    return;
                }

                // Not yet rendered: locate range and render
                const range = findTextRangeInDocument(ann.text, ann.prefix, ann.suffix);
                if (range) {
                    wrapRangeWithHighlight(range, ann.id, ann.color || 'accent', ann.note || '');
                }
            });
        });

        // IPC: Scroll to annotation and pulse it
        ipcRenderer.on('qbrowse-scroll-to-annotation', (event, data) => {
            const id = typeof data === 'string' ? data : (data?.id || '');
            if (!id) return;
            
            const directAnn = (typeof data === 'object' && data?.annotation) ? data.annotation : null;
            if (directAnn && !currentAnnotations.some(a => a.id === id)) {
                currentAnnotations.push(directAnn);
            }

            function attemptScrollAndReveal() {
                let marks = document.querySelectorAll(`.qbrowse-highlight[data-qbrowse-id="${id}"]`);
                if (marks.length === 0) {
                    // If not yet wrapped in DOM, wrap immediately from direct payload or currentAnnotations
                    const targetAnn = directAnn || currentAnnotations.find(a => a.id === id);
                    if (targetAnn && targetAnn.text) {
                        const range = findTextRangeInDocument(targetAnn.text, targetAnn.prefix, targetAnn.suffix);
                        if (range) {
                            wrapRangeWithHighlight(range, targetAnn.id, targetAnn.color || 'accent', targetAnn.note || '');
                            marks = document.querySelectorAll(`.qbrowse-highlight[data-qbrowse-id="${id}"]`);
                        }
                    }
                }

                if (marks.length > 0) {
                    const firstMark = marks[0];
                    const lastMark = marks[marks.length - 1];

                    // 1. Smooth element scroll
                    try {
                        firstMark.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
                    } catch (_) {
                        firstMark.scrollIntoView();
                    }

                    // 2. Ensure parent scrollable containers or window adjust correctly
                    setTimeout(() => {
                        try {
                            const rect = firstMark.getBoundingClientRect();
                            if (rect.top < 60 || rect.bottom > (window.innerHeight - 60)) {
                                const targetY = window.pageYOffset + rect.top - (window.innerHeight / 2);
                                window.scrollTo({ top: Math.max(0, targetY), behavior: 'smooth' });
                            }

                            // Scroll internal overflow container if applicable
                            let parent = firstMark.parentElement;
                            while (parent && parent !== document.body && parent !== document.documentElement) {
                                const style = window.getComputedStyle(parent);
                                if (style.overflowY === 'auto' || style.overflowY === 'scroll') {
                                    const pRect = parent.getBoundingClientRect();
                                    const mRect = firstMark.getBoundingClientRect();
                                    const pOffset = mRect.top - pRect.top - (parent.clientHeight / 2);
                                    parent.scrollBy({ top: pOffset, behavior: 'smooth' });
                                    break;
                                }
                                parent = parent.parentElement;
                            }
                        } catch (_) {}
                    }, 100);

                    // 3. Bright pulse animation
                    marks.forEach(m => {
                        m.classList.remove('qbrowse-highlight-pulse');
                        void m.offsetWidth; // Force reflow
                        m.classList.add('qbrowse-highlight-pulse');
                    });
                    setTimeout(() => {
                        marks.forEach(m => m.classList.remove('qbrowse-highlight-pulse'));
                    }, 2800);

                    // 4. Reveal Note Card or Pill
                    const annObj = directAnn || currentAnnotations.find(a => a.id === id);
                    if (annObj && annObj.note) {
                        setTimeout(() => {
                            openNoteCard(id, lastMark);
                        }, 350);
                    }
                    return true;
                }
                return false;
            }

            if (!attemptScrollAndReveal()) {
                let retries = 0;
                const maxRetries = 15;
                const interval = setInterval(() => {
                    retries++;
                    if (attemptScrollAndReveal() || retries >= maxRetries) {
                        clearInterval(interval);
                    }
                }, 150);
            }
        });

        // IPC: Context menu actions
        ipcRenderer.on('qbrowse-context-highlight', (event, { color = 'accent' } = {}) => {
            if (lastRightClickSelection && lastRightClickSelection.range) {
                createHighlightFromRange(lastRightClickSelection.range, color);
            }
            currentSelectionState = null;
            lastRightClickSelection = null;
        });

        ipcRenderer.on('qbrowse-context-add-note', () => {
            let res = null;
            if (lastRightClickSelection && lastRightClickSelection.range) {
                res = createHighlightFromRange(lastRightClickSelection.range, 'accent');
            }
            currentSelectionState = null;
            lastRightClickSelection = null;
            if (res && res.marks && res.marks.length > 0) {
                openNoteCard(res.id, res.marks[res.marks.length - 1]);
            }
        });
    })();

};
