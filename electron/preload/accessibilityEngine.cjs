'use strict';

module.exports = function initAccessibilityEngine(ctx) {
    const { ipcRenderer } = ctx;

    // ==============================================================================
    // --- ACCESSIBILITY (EU EAA / EN 301 549 & WCAG 2.1 AA) WEB ENGINE ---
    // ==============================================================================
    let currentA11yConfig = {
        a11yHighContrast: false,
        a11yDyslexiaFont: false,
        a11yMinFontSize: 'default',
        a11yReducedMotion: false,
        a11ySuppressAutoplay: false,
        a11yCaretBrowsing: false,
        a11yFocusRings: false,
        a11yVideoCaptions: false,
        a11yMonoAudio: false
    };

    function applyWebviewA11yStyles(config) {
        if (!config) return;
        currentA11yConfig = { ...currentA11yConfig, ...config };

        const styleId = 'qbrowse-webview-a11y-styles';
        let styleEl = document.getElementById(styleId);
        if (!styleEl) {
            styleEl = document.createElement('style');
            styleEl.id = styleId;
            (document.head || document.documentElement).appendChild(styleEl);
        }

        let css = '';

        // 1. High Contrast Mode (Amplified text readability and solid focus)
        if (currentA11yConfig.a11yHighContrast) {
            css += `
                html {
                    filter: contrast(120%) !important;
                }
                body, p, span, h1, h2, h3, h4, h5, h6, li, td, th {
                    text-shadow: none !important;
                }
                a:focus, button:focus, input:focus, [tabindex]:focus {
                    outline: 3px solid #e5c483 !important;
                    outline-offset: 2px !important;
                }
            `;
        }

        // 2. Dyslexia-Friendly Font (uses locally available high-legibility fonts + clean fallback without violating third-party site CSP)
        if (currentA11yConfig.a11yDyslexiaFont) {
            css += `
                html, body, body *:not(code):not(pre):not(kbd):not([class*="icon"]):not([class*="fa-"]):not(.material-icons):not(.material-symbols-outlined) {
                    font-family: 'OpenDyslexic', 'Comic Sans MS', 'Trebuchet MS', Verdana, sans-serif !important;
                    letter-spacing: 0.03em !important;
                    word-spacing: 0.08em !important;
                    line-height: 1.65 !important;
                }
            `;
        }

        // 3. Minimum Font Size
        if (currentA11yConfig.a11yMinFontSize && currentA11yConfig.a11yMinFontSize !== 'default') {
            const sizePx = parseInt(currentA11yConfig.a11yMinFontSize, 10);
            if (sizePx && sizePx >= 12) {
                css += `
                    body, p, span, a, li, input, textarea, select, div {
                        font-size: max(${sizePx}px, 1em) !important;
                    }
                `;
            }
        }

        // 4. Force Reduced Motion (only when explicitly enabled in QBrowse Accessibility settings)
        // Use near-zero durations instead of `none`/`0s` so `transitionend` and `animationend` still fire
        // and SPAs like Google Login never hang waiting for transition completion events.
        const isMotionReduced = Boolean(currentA11yConfig.a11yReducedMotion);
        if (isMotionReduced) {
            css += `
                *, *::before, *::after {
                    animation-duration: 0.001ms !important;
                    animation-delay: 0s !important;
                    animation-iteration-count: 1 !important;
                    transition-duration: 0.001ms !important;
                    transition-delay: 0s !important;
                    scroll-behavior: auto !important;
                }
                .qbrowse-highlight-pulse {
                    animation-duration: 0.001ms !important;
                }
            `;
        }

        // 5. High-Visibility Keyboard Focus Rings
        if (currentA11yConfig.a11yFocusRings) {
            css += `
                *:focus-visible {
                    outline: 3px solid #d4bc94 !important;
                    outline-offset: 2px !important;
                    box-shadow: 0 0 10px rgba(212, 188, 148, 0.75) !important;
                }
            `;
        }

        styleEl.textContent = css;

        // 6. Caret Browsing Toggle
        try {
            if (typeof document.designMode !== 'undefined') {
                document.body?.setAttribute('contenteditable', currentA11yConfig.a11yCaretBrowsing ? 'false' : 'false');
            }
        } catch (_) {}

        // 7. Video Captions Default (Ensure HTML5 video subtitles are showing)
        if (currentA11yConfig.a11yVideoCaptions) {
            try {
                const videos = document.querySelectorAll('video');
                videos.forEach(v => {
                    if (v.textTracks && v.textTracks.length > 0) {
                        for (let i = 0; i < v.textTracks.length; i++) {
                            if (v.textTracks[i].kind === 'subtitles' || v.textTracks[i].kind === 'captions') {
                                v.textTracks[i].mode = 'showing';
                            }
                        }
                    }
                });
            } catch (_) {}
        }

        // 8. Suppress Video / Media Autoplay
        if (currentA11yConfig.a11ySuppressAutoplay) {
            try {
                const media = document.querySelectorAll('video, audio');
                media.forEach(m => {
                    m.autoplay = false;
                    if (!m.paused && m.currentTime < 1) {
                        m.pause();
                    }
                });
            } catch (_) {}
        }
    }

    window.addEventListener('DOMContentLoaded', () => applyWebviewA11yStyles(currentA11yConfig));
    window.addEventListener('load', () => applyWebviewA11yStyles(currentA11yConfig));

    ipcRenderer.on('apply-a11y-settings', (event, config) => {
        applyWebviewA11yStyles(config);
    });

    // Read Aloud Text Extractor IPC Handlers
    ipcRenderer.on('extract-read-aloud-text', (event) => {
        try {
            const selection = window.getSelection()?.toString()?.trim();
            if (selection && selection.length > 10) {
                const data = {
                    paragraphs: [selection],
                    title: document.title || 'Selected Text'
                };
                ipcRenderer.sendToHost('extracted-read-aloud-text', data);
                if (event && event.sender && typeof event.sender.send === 'function') {
                    event.sender.send('extracted-read-aloud-text', data);
                }
                return;
            }

            const candidates = Array.from(document.querySelectorAll('article p, main p, [role="main"] p, .content p, p'));
            const paragraphs = candidates
                .map(p => p.innerText?.trim())
                .filter(t => t && t.length > 20 && !/^(cookie|privacy policy|terms|sign in|copyright)/i.test(t))
                .slice(0, 80);

            const payload = {
                paragraphs: paragraphs.length > 0 ? paragraphs : [document.body?.innerText?.slice(0, 2000) || ''],
                title: document.title || 'Page Content'
            };
            ipcRenderer.sendToHost('extracted-read-aloud-text', payload);
            if (event && event.sender && typeof event.sender.send === 'function') {
                event.sender.send('extracted-read-aloud-text', payload);
            }
        } catch (err) {
            const fallback = {
                paragraphs: [document.body?.innerText?.slice(0, 1000) || ''],
                title: document.title || 'Page Content'
            };
            ipcRenderer.sendToHost('extracted-read-aloud-text', fallback);
            if (event && event.sender && typeof event.sender.send === 'function') {
                event.sender.send('extracted-read-aloud-text', fallback);
            }
        }
    });

};
