'use strict';

module.exports = function initOAuthAndAdMitigation(ctx) {
    const { ipcRenderer, webFrame, isGoogleAuth } = ctx;

    // ==========================================
    // 1. Frameless OAuth / Auth Popup Header & Controls
    // ==========================================
    (function() {
        function getIsOAuth() {
            try {
                if (typeof window !== 'undefined' && window !== window.top) return false;
                return ctx.isOAuthPopup === true;
            } catch (_) {}
            return false;
        }

        let isOAuth = getIsOAuth();

        const activateOAuthPopupMode = () => {
            if (typeof window !== 'undefined' && window !== window.top) return;
            isOAuth = true;
            ctx.isOAuthPopup = true;
            if (typeof injectOAuthControls === 'function') {
                injectOAuthControls();
            }
        };

        ipcRenderer.on('init-oauth-popup-mode', activateOAuthPopupMode);
        ipcRenderer.on('mark-as-oauth', activateOAuthPopupMode);

        if (typeof window !== 'undefined') {
            try {
                window.__qbrowse_inject_oauth_controls = activateOAuthPopupMode;
            } catch (_) {}
        }

        function createSvgIcon(name, size = 12) {
            const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
            svg.setAttribute('width', String(size));
            svg.setAttribute('height', String(size));
            svg.setAttribute('viewBox', '0 0 24 24');
            svg.setAttribute('fill', 'none');
            svg.setAttribute('stroke', 'currentColor');
            svg.setAttribute('stroke-width', '2.2');
            svg.setAttribute('stroke-linecap', 'round');
            svg.setAttribute('stroke-linejoin', 'round');

            if (name === 'lock') {
                const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
                rect.setAttribute('x', '3'); rect.setAttribute('y', '11'); rect.setAttribute('width', '18'); rect.setAttribute('height', '11'); rect.setAttribute('rx', '2'); rect.setAttribute('ry', '2');
                const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
                path.setAttribute('d', 'M7 11V7a5 5 0 0 1 10 0v4');
                svg.appendChild(rect); svg.appendChild(path);
            } else if (name === 'arrow-left' || name === 'chevron-left') {
                const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
                p.setAttribute('d', 'm15 18-6-6 6-6');
                svg.appendChild(p);
            } else if (name === 'arrow-right' || name === 'chevron-right') {
                const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
                p.setAttribute('d', 'm9 18 6-6-6-6');
                svg.appendChild(p);
            } else if (name === 'reload') {
                const p1 = document.createElementNS('http://www.w3.org/2000/svg', 'path');
                p1.setAttribute('d', 'M3 12a9 9 0 0 1 15.54-6.36l2.46 2.46M21 3v6h-6');
                const p2 = document.createElementNS('http://www.w3.org/2000/svg', 'path');
                p2.setAttribute('d', 'M21 12a9 9 0 0 1-15.54 6.36l-2.46-2.46M3 21v-6h6');
                svg.appendChild(p1); svg.appendChild(p2);
            } else if (name === 'search') {
                const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
                circle.setAttribute('cx', '11'); circle.setAttribute('cy', '11'); circle.setAttribute('r', '8');
                const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
                line.setAttribute('x1', '21'); line.setAttribute('y1', '21'); line.setAttribute('x2', '16.65'); line.setAttribute('y2', '16.65');
                svg.appendChild(circle); svg.appendChild(line);
            } else if (name === 'chevron-up') {
                const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
                p.setAttribute('d', 'm18 15-6-6-6 6');
                svg.appendChild(p);
            } else if (name === 'chevron-down') {
                const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
                p.setAttribute('d', 'm6 9 6 6 6-6');
                svg.appendChild(p);
            } else if (name === 'minimize') {
                const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
                line.setAttribute('x1', '5'); line.setAttribute('y1', '12'); line.setAttribute('x2', '19'); line.setAttribute('y2', '12');
                svg.appendChild(line);
            } else if (name === 'maximize') {
                const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
                rect.setAttribute('x', '4'); rect.setAttribute('y', '4'); rect.setAttribute('width', '16'); rect.setAttribute('height', '16'); rect.setAttribute('rx', '2');
                svg.appendChild(rect);
            } else if (name === 'close') {
                const l1 = document.createElementNS('http://www.w3.org/2000/svg', 'line');
                l1.setAttribute('x1', '18'); l1.setAttribute('y1', '6'); l1.setAttribute('x2', '6'); l1.setAttribute('y2', '18');
                const l2 = document.createElementNS('http://www.w3.org/2000/svg', 'line');
                l2.setAttribute('x1', '6'); l2.setAttribute('y1', '6'); l2.setAttribute('x2', '18'); l2.setAttribute('y2', '18');
                svg.appendChild(l1); svg.appendChild(l2);
            } else if (name === 'minus') {
                const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
                line.setAttribute('x1', '5'); line.setAttribute('y1', '12'); line.setAttribute('x2', '19'); line.setAttribute('y2', '12');
                svg.appendChild(line);
            } else if (name === 'plus') {
                const l1 = document.createElementNS('http://www.w3.org/2000/svg', 'line');
                l1.setAttribute('x1', '12'); l1.setAttribute('y1', '5'); l1.setAttribute('x2', '12'); l1.setAttribute('y2', '19');
                const l2 = document.createElementNS('http://www.w3.org/2000/svg', 'line');
                l2.setAttribute('x1', '5'); l2.setAttribute('y1', '12'); l2.setAttribute('x2', '19'); l2.setAttribute('y2', '12');
                svg.appendChild(l1); svg.appendChild(l2);
            } else if (name === 'zoom-in') {
                const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
                circle.setAttribute('cx', '11'); circle.setAttribute('cy', '11'); circle.setAttribute('r', '8');
                const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
                line.setAttribute('x1', '21'); line.setAttribute('y1', '21'); line.setAttribute('x2', '16.65'); line.setAttribute('y2', '16.65');
                const l1 = document.createElementNS('http://www.w3.org/2000/svg', 'line');
                l1.setAttribute('x1', '11'); l1.setAttribute('y1', '8'); l1.setAttribute('x2', '11'); l1.setAttribute('y2', '14');
                const l2 = document.createElementNS('http://www.w3.org/2000/svg', 'line');
                l2.setAttribute('x1', '8'); l2.setAttribute('y1', '11'); l2.setAttribute('x2', '14'); l2.setAttribute('y2', '11');
                svg.appendChild(circle); svg.appendChild(line); svg.appendChild(l1); svg.appendChild(l2);
            } else if (name === 'rotate-ccw') {
                const p1 = document.createElementNS('http://www.w3.org/2000/svg', 'path');
                p1.setAttribute('d', 'M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8');
                const p2 = document.createElementNS('http://www.w3.org/2000/svg', 'path');
                p2.setAttribute('d', 'M3 3v5h5');
                svg.appendChild(p1); svg.appendChild(p2);
            }

            return svg;
        }

        function injectOAuthControls() {
            if (typeof window !== 'undefined' && window !== window.top) return;
            if (!isOAuth && !getIsOAuth()) return;
            if (document.getElementById('qbrowse-oauth-header')) return;
            if (!document.documentElement) {
                if (document.readyState === 'loading') {
                    document.addEventListener('DOMContentLoaded', injectOAuthControls, { once: true });
                }
                return;
            }

            // 1. Inject Custom Minimal Scrollbars & Top Offset
            const style = document.createElement('style');
            style.id = 'qbrowse-oauth-style';
            style.textContent = `
                body {
                    padding-top: 54px !important;
                    box-sizing: border-box !important;
                }
                /* Clean Minimal Overlay Scrollbars */
                ::-webkit-scrollbar {
                    width: 6px !important;
                    height: 6px !important;
                }
                ::-webkit-scrollbar-track {
                    background: transparent !important;
                }
                ::-webkit-scrollbar-thumb {
                    background: rgba(120, 120, 130, 0.40) !important;
                    border-radius: 9999px !important;
                    transition: background-color 0.2s ease !important;
                }
                ::-webkit-scrollbar-thumb:hover {
                    background: rgba(120, 120, 130, 0.70) !important;
                }
                ::-webkit-scrollbar-corner {
                    background: transparent !important;
                }
            `;
            const targetHead = document.head || document.documentElement;
            if (targetHead) targetHead.appendChild(style);

            // 2. Build Top Header Container
            const header = document.createElement('div');
            header.id = 'qbrowse-oauth-header';
            header.style.cssText = [
                'position: fixed !important',
                'top: 8px !important',
                'left: 10px !important',
                'right: 10px !important',
                'height: 42px !important',
                'z-index: 2147483647 !important',
                'display: flex !important',
                'align-items: center !important',
                'justify-content: space-between !important',
                'padding: 0 8px !important',
                'border-radius: 9999px !important',
                'user-select: none !important',
                '-webkit-app-region: drag !important',
                'font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", sans-serif !important',
                'box-sizing: border-box !important',
                'transition: background 0.25s cubic-bezier(0.16, 1, 0.3, 1), border-color 0.25s ease, box-shadow 0.25s ease, color 0.25s ease !important'
            ].join(';');

            // Double-click header to maximize/restore
            header.ondblclick = (e) => {
                if (e.target.closest('button, #qbrowse-oauth-nav-pill, #qbrowse-oauth-close-btn, #qbrowse-oauth-find-bar')) return;
                try { ipcRenderer.send('window-maximize'); } catch (_) {}
            };

            // Close window helper
            const closePopup = () => {
                try { ipcRenderer.send('window-close'); } catch (_) {}
                try { window.close(); } catch (_) {}
            };

            // Window drag engine: Supports both native -webkit-app-region drag and IPC drag
            let isDraggingWindow = false;
            let lastScreenX = 0;
            let lastScreenY = 0;

            header.addEventListener('mousedown', (e) => {
                if (e.button !== 0) return; // Only left click
                // Never initiate window dragging on clickable buttons or the find bar
                if (e.target.closest('button, #qbrowse-oauth-nav-pill, #qbrowse-oauth-close-btn, #qbrowse-oauth-find-bar')) {
                    return;
                }

                isDraggingWindow = true;
                lastScreenX = e.screenX;
                lastScreenY = e.screenY;

                const onMouseMove = (moveEvent) => {
                    if (!isDraggingWindow) return;
                    const deltaX = moveEvent.screenX - lastScreenX;
                    const deltaY = moveEvent.screenY - lastScreenY;
                    if (deltaX !== 0 || deltaY !== 0) {
                        lastScreenX = moveEvent.screenX;
                        lastScreenY = moveEvent.screenY;
                        try {
                            ipcRenderer.send('window-drag-by', { deltaX, deltaY });
                        } catch (_) {}
                    }
                };

                const onMouseUp = () => {
                    isDraggingWindow = false;
                    window.removeEventListener('mousemove', onMouseMove, true);
                    window.removeEventListener('mouseup', onMouseUp, true);
                };

                window.addEventListener('mousemove', onMouseMove, true);
                window.addEventListener('mouseup', onMouseUp, true);
            });

            // --- 3-Section Balanced Structure for Dead-Center Alignment ---
            // Left and Right sections allow window dragging in all empty space around the controls!
            const leftSection = document.createElement('div');
            leftSection.style.cssText = 'display: flex !important; align-items: center !important; justify-content: flex-start !important; flex: 1 !important; min-width: 65px !important; -webkit-app-region: drag !important; cursor: default !important;';

            const centerSection = document.createElement('div');
            centerSection.id = 'centerSection';
            centerSection.style.cssText = 'display: flex !important; align-items: center !important; justify-content: center !important; flex-shrink: 0 !important; -webkit-app-region: drag !important; cursor: default !important;';

            const rightSection = document.createElement('div');
            rightSection.style.cssText = 'display: flex !important; align-items: center !important; justify-content: flex-end !important; flex: 1 !important; min-width: 65px !important; -webkit-app-region: drag !important; cursor: default !important;';

            // --- 1. Left: Compact Segmented Navigation Pill [ < | > ] ---
            const navPill = document.createElement('div');
            navPill.id = 'qbrowse-oauth-nav-pill';
            navPill.style.cssText = [
                'display: inline-flex !important',
                'align-items: center !important',
                'height: 30px !important',
                'padding: 0 3px !important',
                'border-radius: 9999px !important',
                '-webkit-app-region: no-drag !important',
                'flex-shrink: 0 !important',
                'gap: 1px !important',
                'transition: background 0.2s ease, border-color 0.2s ease !important'
            ].join(';');

            let currentIsLight = true;

            function createNavButton(iconName, title, onClick) {
                const btn = document.createElement('button');
                btn.title = title;
                btn.style.cssText = [
                    '-webkit-app-region: no-drag !important',
                    'display: flex !important',
                    'align-items: center !important',
                    'justify-content: center !important',
                    'width: 24px !important',
                    'height: 24px !important',
                    'border-radius: 9999px !important',
                    'background: transparent !important',
                    'border: none !important',
                    'cursor: pointer !important',
                    'transition: all 0.15s ease !important',
                    'outline: none !important',
                    'padding: 0 !important',
                    'flex-shrink: 0 !important'
                ].join(';');

                btn.appendChild(createSvgIcon(iconName, 13));

                btn.onmouseenter = () => {
                    btn.style.background = currentIsLight ? 'rgba(0, 0, 0, 0.08)' : 'rgba(255, 255, 255, 0.16)';
                    btn.style.color = currentIsLight ? '#000000' : '#ffffff';
                };
                btn.onmouseleave = () => {
                    btn.style.background = 'transparent';
                    btn.style.color = currentIsLight ? 'rgba(24, 24, 27, 0.75)' : 'rgba(255, 255, 255, 0.82)';
                };
                btn.onmousedown = () => {
                    btn.style.transform = 'scale(0.90)';
                };
                btn.onmouseup = () => {
                    btn.style.transform = 'none';
                };

                btn.onclick = (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    onClick(e);
                };

                return btn;
            }

            const backBtn = createNavButton('chevron-left', 'Back (Alt+Left)', () => {
                if (window.history.length > 1) window.history.back();
                try { ipcRenderer.send('oauth-navigate-back'); } catch (_) {}
            });

            const navDivider = document.createElement('div');
            navDivider.style.cssText = 'width: 1px !important; height: 12px !important; margin: 0 2px !important; flex-shrink: 0 !important; transition: background 0.2s ease !important;';

            const fwdBtn = createNavButton('chevron-right', 'Forward (Alt+Right)', () => {
                window.history.forward();
                try { ipcRenderer.send('oauth-navigate-forward'); } catch (_) {}
            });

            const reloadDivider = document.createElement('div');
            reloadDivider.style.cssText = 'width: 1px !important; height: 12px !important; margin: 0 2px !important; flex-shrink: 0 !important; transition: background 0.2s ease !important;';

            const reloadBtn = createNavButton('reload', 'Reload (Ctrl+R)', () => {
                try { window.location.reload(); } catch (_) {
                    try { ipcRenderer.send('oauth-reload'); } catch (_) {}
                }
            });

            navPill.appendChild(backBtn);
            navPill.appendChild(navDivider);
            navPill.appendChild(fwdBtn);
            navPill.appendChild(reloadDivider);
            navPill.appendChild(reloadBtn);
            leftSection.appendChild(navPill);

            // --- 2. Center: Sleek Content-Sized Domain Pill [ domain.com ] ---
            const domainPill = document.createElement('div');
            domainPill.id = 'qbrowse-oauth-badge';
            domainPill.style.cssText = [
                'display: inline-flex !important',
                'align-items: center !important',
                'justify-content: center !important',
                'height: 30px !important',
                'padding: 0 14px !important',
                'border-radius: 9999px !important',
                'gap: 6px !important',
                'max-width: 260px !important',
                'overflow: hidden !important',
                'text-overflow: ellipsis !important',
                'white-space: nowrap !important',
                '-webkit-app-region: drag !important',
                'cursor: default !important',
                'user-select: none !important',
                'transition: all 0.2s cubic-bezier(0.16, 1, 0.3, 1) !important',
                'box-sizing: border-box !important'
            ].join(';');

            domainPill.onmouseenter = () => {
                domainPill.style.background = currentIsLight ? 'rgba(0, 0, 0, 0.07)' : 'rgba(255, 255, 255, 0.10)';
                domainPill.style.borderColor = currentIsLight ? 'rgba(0, 0, 0, 0.10)' : 'rgba(255, 255, 255, 0.14)';
            };
            domainPill.onmouseleave = () => {
                domainPill.style.background = currentIsLight ? 'rgba(0, 0, 0, 0.04)' : 'rgba(255, 255, 255, 0.06)';
                domainPill.style.borderColor = currentIsLight ? 'rgba(0, 0, 0, 0.06)' : 'rgba(255, 255, 255, 0.08)';
            };

            const lockIcon = createSvgIcon('lock', 12);
            lockIcon.style.flexShrink = '0';
            lockIcon.style.pointerEvents = 'none';
            lockIcon.style.transition = 'color 0.2s ease';

            const hostSpan = document.createElement('span');
            hostSpan.id = 'qbrowse-oauth-hostname';
            hostSpan.style.cssText = [
                'font-size: 12.5px !important',
                'font-weight: 550 !important',
                'font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif !important',
                'letter-spacing: -0.01em !important',
                'overflow: hidden !important',
                'text-overflow: ellipsis !important',
                'white-space: nowrap !important',
                'line-height: 1 !important',
                'pointer-events: none !important',
                'user-select: none !important',
                '-webkit-app-region: drag !important',
                'transition: color 0.2s ease !important'
            ].join(';');

            const getCleanDomain = () => {
                try {
                    return (window.location.hostname || '').replace(/^www\./, '') || 'Sign in';
                } catch (_) {
                    return 'Sign in';
                }
            };
            hostSpan.textContent = getCleanDomain();

            domainPill.appendChild(lockIcon);
            domainPill.appendChild(hostSpan);
            centerSection.appendChild(domainPill);

            // --- 3. Right: Sleek Window Control Buttons [ - | X ] ---
            rightSection.style.gap = '4px';

            const minBtn = document.createElement('button');
            minBtn.id = 'qbrowse-oauth-min-btn';
            minBtn.title = 'Minimize';
            minBtn.style.cssText = [
                '-webkit-app-region: no-drag !important',
                'display: flex !important',
                'align-items: center !important',
                'justify-content: center !important',
                'width: 30px !important',
                'height: 30px !important',
                'border-radius: 9999px !important',
                'cursor: pointer !important',
                'transition: all 0.2s cubic-bezier(0.16, 1, 0.3, 1) !important',
                'outline: none !important',
                'padding: 0 !important',
                'flex-shrink: 0 !important'
            ].join(';');
            minBtn.appendChild(createSvgIcon('minus', 11));

            minBtn.onmouseenter = () => {
                minBtn.style.background = currentIsLight ? 'rgba(0, 0, 0, 0.08)' : 'rgba(255, 255, 255, 0.15)';
                minBtn.style.color = currentIsLight ? '#000000' : '#ffffff';
                minBtn.style.transform = 'scale(1.06)';
            };
            minBtn.onmouseleave = () => {
                minBtn.style.background = currentIsLight ? 'rgba(0, 0, 0, 0.04)' : 'rgba(255, 255, 255, 0.06)';
                minBtn.style.color = currentIsLight ? 'rgba(24, 24, 27, 0.65)' : 'rgba(255, 255, 255, 0.75)';
                minBtn.style.transform = 'none';
            };
            minBtn.onmousedown = () => { minBtn.style.transform = 'scale(0.92)'; };
            minBtn.onmouseup = () => { minBtn.style.transform = 'scale(1.06)'; };
            minBtn.onclick = (e) => {
                e.preventDefault();
                e.stopPropagation();
                try { ipcRenderer.send('window-minimize'); } catch (_) {}
            };

            const closeBtn = document.createElement('button');
            closeBtn.id = 'qbrowse-oauth-close-btn';
            closeBtn.title = 'Close (Esc)';
            closeBtn.style.cssText = [
                '-webkit-app-region: no-drag !important',
                'display: flex !important',
                'align-items: center !important',
                'justify-content: center !important',
                'width: 30px !important',
                'height: 30px !important',
                'border-radius: 9999px !important',
                'cursor: pointer !important',
                'transition: all 0.2s cubic-bezier(0.16, 1, 0.3, 1) !important',
                'outline: none !important',
                'padding: 0 !important',
                'flex-shrink: 0 !important'
            ].join(';');

            closeBtn.appendChild(createSvgIcon('close', 11));

            closeBtn.onmouseenter = () => {
                closeBtn.style.background = currentIsLight ? 'rgba(239, 68, 68, 0.14)' : 'rgba(239, 68, 68, 0.24)';
                closeBtn.style.borderColor = currentIsLight ? 'rgba(239, 68, 68, 0.28)' : 'rgba(239, 68, 68, 0.45)';
                closeBtn.style.color = currentIsLight ? '#dc2626' : '#f87171';
                closeBtn.style.transform = 'scale(1.06)';
            };
            closeBtn.onmouseleave = () => {
                closeBtn.style.background = currentIsLight ? 'rgba(0, 0, 0, 0.04)' : 'rgba(255, 255, 255, 0.06)';
                closeBtn.style.borderColor = currentIsLight ? 'rgba(0, 0, 0, 0.06)' : 'rgba(255, 255, 255, 0.08)';
                closeBtn.style.color = currentIsLight ? 'rgba(24, 24, 27, 0.65)' : 'rgba(255, 255, 255, 0.75)';
                closeBtn.style.transform = 'none';
            };
            closeBtn.onmousedown = () => {
                closeBtn.style.transform = 'scale(0.92)';
            };
            closeBtn.onmouseup = () => {
                closeBtn.style.transform = 'scale(1.06)';
            };

            closeBtn.onclick = (e) => {
                e.preventDefault();
                e.stopPropagation();
                closePopup();
            };

            rightSection.appendChild(minBtn);
            rightSection.appendChild(closeBtn);

            // Assemble TopBar (Left: Nav Pill, Center: Centered Domain Pill, Right: Close Button)
            header.appendChild(leftSection);
            header.appendChild(centerSection);
            header.appendChild(rightSection);

            document.documentElement.appendChild(header);

            // Zoom & Find In Page engines
            let currentOAuthZoom = 1.0;
            try {
                currentOAuthZoom = webFrame.getZoomFactor() || 1.0;
            } catch (_) {}
            let targetOAuthZoom = currentOAuthZoom;
            let oauthZoomStartFactor = currentOAuthZoom;
            let oauthZoomStartTime = 0;
            const oauthZoomDuration = 200;
            let oauthZoomRaf = null;

            let oauthZoomContainer = null;
            let oauthZoomHud = null;
            let oauthZoomHudTimer = null;
            let oauthZoomPctEl = null;
            let oauthZoomResetBtn = null;
            let oauthZoomMinusBtn = null;
            let oauthZoomPlusBtn = null;
            let oauthZoomDivider = null;

            const applyOAuthZoomHudTheme = (isLight) => {
                if (!oauthZoomHud) return;
                if (isLight) {
                    oauthZoomHud.style.setProperty('background', 'rgba(255, 255, 255, 0.90)', 'important');
                    oauthZoomHud.style.setProperty('backdrop-filter', 'blur(40px) saturate(180%)', 'important');
                    oauthZoomHud.style.setProperty('-webkit-backdrop-filter', 'blur(40px) saturate(180%)', 'important');
                    oauthZoomHud.style.setProperty('border', '1px solid rgba(0, 0, 0, 0.10)', 'important');
                    oauthZoomHud.style.setProperty('box-shadow', '0 15px 35px rgba(0, 0, 0, 0.12)', 'important');
                    oauthZoomHud.style.setProperty('color', '#27272a', 'important');

                    if (oauthZoomDivider) {
                        oauthZoomDivider.style.setProperty('border-left', '1px solid rgba(0, 0, 0, 0.10)', 'important');
                    }
                    if (oauthZoomMinusBtn) {
                        oauthZoomMinusBtn.style.setProperty('color', '#3f3f46', 'important');
                        oauthZoomMinusBtn.onmouseenter = () => {
                            oauthZoomMinusBtn.style.setProperty('background', 'rgba(0, 0, 0, 0.05)', 'important');
                            oauthZoomMinusBtn.style.setProperty('color', '#18181b', 'important');
                        };
                        oauthZoomMinusBtn.onmouseleave = () => {
                            oauthZoomMinusBtn.style.setProperty('background', 'transparent', 'important');
                            oauthZoomMinusBtn.style.setProperty('color', '#3f3f46', 'important');
                        };
                    }
                    if (oauthZoomPlusBtn) {
                        oauthZoomPlusBtn.style.setProperty('color', '#3f3f46', 'important');
                        oauthZoomPlusBtn.onmouseenter = () => {
                            oauthZoomPlusBtn.style.setProperty('background', 'rgba(0, 0, 0, 0.05)', 'important');
                            oauthZoomPlusBtn.style.setProperty('color', '#18181b', 'important');
                        };
                        oauthZoomPlusBtn.onmouseleave = () => {
                            oauthZoomPlusBtn.style.setProperty('background', 'transparent', 'important');
                            oauthZoomPlusBtn.style.setProperty('color', '#3f3f46', 'important');
                        };
                    }
                } else {
                    oauthZoomHud.style.setProperty('background', 'rgba(18, 18, 22, 0.90)', 'important');
                    oauthZoomHud.style.setProperty('backdrop-filter', 'blur(40px) saturate(180%)', 'important');
                    oauthZoomHud.style.setProperty('-webkit-backdrop-filter', 'blur(40px) saturate(180%)', 'important');
                    oauthZoomHud.style.setProperty('border', '1px solid rgba(255, 255, 255, 0.15)', 'important');
                    oauthZoomHud.style.setProperty('box-shadow', '0 15px 35px rgba(0, 0, 0, 0.70)', 'important');
                    oauthZoomHud.style.setProperty('color', '#ffffff', 'important');

                    if (oauthZoomDivider) {
                        oauthZoomDivider.style.setProperty('border-left', '1px solid rgba(255, 255, 255, 0.10)', 'important');
                    }
                    if (oauthZoomMinusBtn) {
                        oauthZoomMinusBtn.style.setProperty('color', '#ffffff', 'important');
                        oauthZoomMinusBtn.onmouseenter = () => {
                            oauthZoomMinusBtn.style.setProperty('background', 'rgba(255, 255, 255, 0.10)', 'important');
                            oauthZoomMinusBtn.style.setProperty('color', '#ffffff', 'important');
                        };
                        oauthZoomMinusBtn.onmouseleave = () => {
                            oauthZoomMinusBtn.style.setProperty('background', 'transparent', 'important');
                            oauthZoomMinusBtn.style.setProperty('color', '#ffffff', 'important');
                        };
                    }
                    if (oauthZoomPlusBtn) {
                        oauthZoomPlusBtn.style.setProperty('color', '#ffffff', 'important');
                        oauthZoomPlusBtn.onmouseenter = () => {
                            oauthZoomPlusBtn.style.setProperty('background', 'rgba(255, 255, 255, 0.10)', 'important');
                            oauthZoomPlusBtn.style.setProperty('color', '#ffffff', 'important');
                        };
                        oauthZoomPlusBtn.onmouseleave = () => {
                            oauthZoomPlusBtn.style.setProperty('background', 'transparent', 'important');
                            oauthZoomPlusBtn.style.setProperty('color', '#ffffff', 'important');
                        };
                    }
                }
            };

            let animateOAuthZoom = null;

            const createOAuthZoomHud = () => {
                if (oauthZoomContainer && document.contains(oauthZoomContainer)) return;

                oauthZoomContainer = document.createElement('div');
                oauthZoomContainer.id = 'qbrowse-oauth-zoom-container';
                oauthZoomContainer.style.cssText = [
                    'position: fixed !important',
                    'z-index: 2147483647 !important',
                    'bottom: 32px !important',
                    'right: 32px !important',
                    'pointer-events: none !important',
                    'transform-origin: bottom right !important',
                    'box-sizing: border-box !important'
                ].join(';');

                oauthZoomHud = document.createElement('div');
                oauthZoomHud.id = 'qbrowse-oauth-zoom-hud';
                oauthZoomHud.style.cssText = [
                    'display: flex !important',
                    'align-items: center !important',
                    'gap: 10px !important',
                    'padding: 8px 14px !important',
                    'border-radius: 16px !important',
                    'user-select: none !important',
                    '-webkit-user-select: none !important',
                    'box-sizing: border-box !important',
                    'transition: opacity 300ms cubic-bezier(0.16, 1, 0.3, 1), transform 300ms cubic-bezier(0.16, 1, 0.3, 1) !important',
                    'opacity: 0 !important',
                    'transform: translateY(12px) scale(0.95) !important',
                    'pointer-events: none !important'
                ].join(';');

                const icon = createSvgIcon('zoom-in', 14);
                icon.style.cssText = [
                    'color: #d4bc94 !important',
                    'flex-shrink: 0 !important',
                    'display: block !important'
                ].join(';');
                oauthZoomHud.appendChild(icon);

                oauthZoomPctEl = document.createElement('span');
                oauthZoomPctEl.id = 'qbrowse-oauth-zoom-pct';
                oauthZoomPctEl.style.cssText = [
                    'font-size: 12px !important',
                    'font-weight: 700 !important',
                    'font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace !important',
                    'letter-spacing: -0.025em !important',
                    'min-width: 42px !important',
                    'text-align: center !important',
                    'user-select: none !important',
                    'line-height: 1 !important',
                    'display: inline-block !important'
                ].join(';');
                oauthZoomPctEl.textContent = '100%';
                oauthZoomHud.appendChild(oauthZoomPctEl);

                const btnGroup = document.createElement('div');
                btnGroup.id = 'qbrowse-oauth-zoom-actions';
                btnGroup.style.cssText = [
                    'display: flex !important',
                    'align-items: center !important',
                    'gap: 4px !important',
                    'padding-left: 8px !important',
                    'border-left: 1px solid rgba(255, 255, 255, 0.10) !important'
                ].join(';');
                oauthZoomDivider = btnGroup;

                oauthZoomMinusBtn = document.createElement('button');
                oauthZoomMinusBtn.id = 'qbrowse-oauth-zoom-out-btn';
                oauthZoomMinusBtn.title = 'Zoom Out (Ctrl -)';
                oauthZoomMinusBtn.textContent = '-';
                oauthZoomMinusBtn.style.cssText = [
                    'width: 24px !important',
                    'height: 24px !important',
                    'border-radius: 8px !important',
                    'display: flex !important',
                    'align-items: center !important',
                    'justify-content: center !important',
                    'font-size: 12px !important',
                    'font-weight: 700 !important',
                    'font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif !important',
                    'cursor: pointer !important',
                    'border: none !important',
                    'outline: none !important',
                    'padding: 0 !important',
                    'background: transparent !important',
                    'transition: all 0.15s ease !important',
                    'line-height: 1 !important'
                ].join(';');
                oauthZoomMinusBtn.onmousedown = () => { oauthZoomMinusBtn.style.transform = 'scale(0.95)'; };
                oauthZoomMinusBtn.onmouseup = () => { oauthZoomMinusBtn.style.transform = 'none'; };
                oauthZoomMinusBtn.onclick = (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (typeof animateOAuthZoom === 'function') animateOAuthZoom(targetOAuthZoom - 0.1);
                };
                btnGroup.appendChild(oauthZoomMinusBtn);

                oauthZoomPlusBtn = document.createElement('button');
                oauthZoomPlusBtn.id = 'qbrowse-oauth-zoom-in-btn';
                oauthZoomPlusBtn.title = 'Zoom In (Ctrl +)';
                oauthZoomPlusBtn.textContent = '+';
                oauthZoomPlusBtn.style.cssText = [
                    'width: 24px !important',
                    'height: 24px !important',
                    'border-radius: 8px !important',
                    'display: flex !important',
                    'align-items: center !important',
                    'justify-content: center !important',
                    'font-size: 12px !important',
                    'font-weight: 700 !important',
                    'font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif !important',
                    'cursor: pointer !important',
                    'border: none !important',
                    'outline: none !important',
                    'padding: 0 !important',
                    'background: transparent !important',
                    'transition: all 0.15s ease !important',
                    'line-height: 1 !important'
                ].join(';');
                oauthZoomPlusBtn.onmousedown = () => { oauthZoomPlusBtn.style.transform = 'scale(0.95)'; };
                oauthZoomPlusBtn.onmouseup = () => { oauthZoomPlusBtn.style.transform = 'none'; };
                oauthZoomPlusBtn.onclick = (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (typeof animateOAuthZoom === 'function') animateOAuthZoom(targetOAuthZoom + 0.1);
                };
                btnGroup.appendChild(oauthZoomPlusBtn);

                oauthZoomResetBtn = document.createElement('button');
                oauthZoomResetBtn.id = 'qbrowse-oauth-zoom-reset-btn';
                oauthZoomResetBtn.title = 'Reset Zoom (Ctrl 0)';
                oauthZoomResetBtn.style.cssText = [
                    'display: none !important',
                    'align-items: center !important',
                    'gap: 4px !important',
                    'padding: 2px 8px !important',
                    'border-radius: 8px !important',
                    'font-size: 10px !important',
                    'font-weight: 700 !important',
                    'font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif !important',
                    'text-transform: uppercase !important',
                    'letter-spacing: 0.05em !important',
                    'background: rgba(212, 188, 148, 0.20) !important',
                    'color: #d4bc94 !important',
                    'border: none !important',
                    'outline: none !important',
                    'cursor: pointer !important',
                    'margin-left: 4px !important',
                    'transition: all 0.15s ease !important',
                    'line-height: 1.2 !important'
                ].join(';');
                oauthZoomResetBtn.appendChild(createSvgIcon('rotate-ccw', 10));
                oauthZoomResetBtn.appendChild(document.createTextNode('Reset'));

                oauthZoomResetBtn.onmouseenter = () => {
                    oauthZoomResetBtn.style.setProperty('background', 'rgba(212, 188, 148, 0.30)', 'important');
                };
                oauthZoomResetBtn.onmouseleave = () => {
                    oauthZoomResetBtn.style.setProperty('background', 'rgba(212, 188, 148, 0.20)', 'important');
                };
                oauthZoomResetBtn.onmousedown = () => { oauthZoomResetBtn.style.transform = 'scale(0.95)'; };
                oauthZoomResetBtn.onmouseup = () => { oauthZoomResetBtn.style.transform = 'none'; };
                oauthZoomResetBtn.onclick = (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (typeof animateOAuthZoom === 'function') animateOAuthZoom(1.0);
                };
                btnGroup.appendChild(oauthZoomResetBtn);

                oauthZoomHud.appendChild(btnGroup);

                oauthZoomHud.onmouseenter = () => {
                    clearTimeout(oauthZoomHudTimer);
                };
                oauthZoomHud.onmouseleave = () => {
                    clearTimeout(oauthZoomHudTimer);
                    oauthZoomHudTimer = setTimeout(() => {
                        hideOAuthZoomHud();
                    }, 1800);
                };

                oauthZoomContainer.appendChild(oauthZoomHud);
                (document.body || document.documentElement).appendChild(oauthZoomContainer);

                applyOAuthZoomHudTheme(currentIsLight);
            };

            const hideOAuthZoomHud = () => {
                if (!oauthZoomHud) return;
                oauthZoomHud.style.setProperty('opacity', '0', 'important');
                oauthZoomHud.style.setProperty('transform', 'translateY(12px) scale(0.95)', 'important');
                oauthZoomHud.style.setProperty('pointer-events', 'none', 'important');
            };

            const showOAuthZoomHud = (factor, invZ) => {
                try {
                    if (!oauthZoomContainer || !document.contains(oauthZoomContainer)) {
                        createOAuthZoomHud();
                    }

                    const pct = Math.round(factor * 100);
                    if (oauthZoomPctEl) {
                        oauthZoomPctEl.textContent = `${pct}%`;
                    }
                    if (oauthZoomResetBtn) {
                        oauthZoomResetBtn.style.setProperty('display', pct !== 100 ? 'flex' : 'none', 'important');
                    }

                    oauthZoomContainer.style.setProperty('bottom', `${32 * invZ}px`, 'important');
                    oauthZoomContainer.style.setProperty('right', `${32 * invZ}px`, 'important');
                    oauthZoomContainer.style.setProperty('transform', `scale(${invZ})`, 'important');

                    oauthZoomHud.style.setProperty('opacity', '1', 'important');
                    oauthZoomHud.style.setProperty('transform', 'translateY(0) scale(1)', 'important');
                    oauthZoomHud.style.setProperty('pointer-events', 'auto', 'important');

                    clearTimeout(oauthZoomHudTimer);
                    oauthZoomHudTimer = setTimeout(() => {
                        hideOAuthZoomHud();
                    }, 1800);
                } catch (_) {}
            };

            const updateOAuthChromeIsolation = (factor, showHud = true) => {
                const safeFactor = Math.max(0.2, factor);
                const invZ = 1 / safeFactor;
                if (header) {
                    header.style.setProperty('transform', `scale(${invZ})`, 'important');
                    header.style.setProperty('transform-origin', '0 0', 'important');
                    header.style.setProperty('width', `calc(100vw * ${factor} - 20px)`, 'important');
                    header.style.setProperty('top', `${8 * invZ}px`, 'important');
                    header.style.setProperty('left', `${10 * invZ}px`, 'important');
                    header.style.setProperty('right', 'auto', 'important');
                }
                if (findBar) {
                    findBar.style.setProperty('transform', `scale(${invZ})`, 'important');
                    findBar.style.setProperty('transform-origin', 'top right', 'important');
                    findBar.style.setProperty('top', `${56 * invZ}px`, 'important');
                    findBar.style.setProperty('right', `${12 * invZ}px`, 'important');
                }
                if (document.body) {
                    document.body.style.setProperty('padding-top', `${54 * invZ}px`, 'important');
                }
                if (showHud) {
                    showOAuthZoomHud(factor, invZ);
                }
            };

            const OAUTH_ZOOM_STEPS = [0.25, 0.33, 0.50, 0.67, 0.75, 0.80, 0.90, 1.00, 1.10, 1.25, 1.50, 1.75, 2.00, 2.50, 3.00, 4.00, 5.00];
            const getNextOAuthZoomStep = (cur, dir) => {
                if (dir > 0) return OAUTH_ZOOM_STEPS.find(s => s > cur + 0.005) || 5.00;
                if (dir < 0) return [...OAUTH_ZOOM_STEPS].reverse().find(s => s < cur - 0.005) || 0.25;
                return 1.00;
            };

            const applyOAuthZoomStep = (direction) => {
                const next = direction === 0 ? 1.00 : getNextOAuthZoomStep(targetOAuthZoom, direction);
                targetOAuthZoom = next;
                currentOAuthZoom = next;
                try { webFrame.setZoomFactor(next); } catch (_) {}
                updateOAuthChromeIsolation(next, true);
            };

            const applyZoom = (newFactor) => {
                const target = Math.min(5.0, Math.max(0.25, newFactor));
                targetOAuthZoom = target;
                currentOAuthZoom = target;
                try { webFrame.setZoomFactor(target); } catch (_) {}
                updateOAuthChromeIsolation(target, true);
            };

            try {
                ipcRenderer.on('oauth-zoom-command', (event, action) => {
                    if (action === 'in') {
                        applyOAuthZoomStep(1);
                    } else if (action === 'out') {
                        applyOAuthZoomStep(-1);
                    } else if (action === 'reset') {
                        applyOAuthZoomStep(0);
                    }
                });
            } catch (_) {}

            let isFindBarOpen = false;
            let findBar = null;
            let findInput = null;
            let findCounter = null;
            let findSearchIcon = null;
            let findButtons = [];

            const toggleFindBar = () => {
                if (!findBar) createFindBar();
                isFindBarOpen = !isFindBarOpen;
                if (isFindBarOpen) {
                    findBar.style.display = 'flex';
                    setTimeout(() => { if (findInput) { findInput.focus(); findInput.select(); } }, 50);
                } else {
                    closeFindBar();
                }
            };

            const closeFindBar = () => {
                isFindBarOpen = false;
                if (findBar) findBar.style.display = 'none';
                try { ipcRenderer.send('oauth-stop-find-in-page', 'clearSelection'); } catch (_) {}
            };

            // 3. Build Floating Find In Page Bar (Floats cleanly below the header)
            function createFindBar() {
                if (findBar) return;
                findBar = document.createElement('div');
                findBar.id = 'qbrowse-oauth-find-bar';
                findBar.style.cssText = [
                    'position: fixed !important',
                    'top: 56px !important',
                    'right: 12px !important',
                    'z-index: 2147483647 !important',
                    'display: none !important',
                    'align-items: center !important',
                    'gap: 4px !important',
                    'padding: 3px 6px !important',
                    'border-radius: 12px !important',
                    'font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif !important',
                    'user-select: none !important',
                    'transition: all 0.25s cubic-bezier(0.16, 1, 0.3, 1) !important'
                ].join(';');

                findSearchIcon = createSvgIcon('search', 12);
                findSearchIcon.style.flexShrink = '0';
                findSearchIcon.style.margin = '0 2px';

                findInput = document.createElement('input');
                findInput.type = 'text';
                findInput.placeholder = 'Find in page...';
                findInput.style.cssText = [
                    'background: transparent !important',
                    'border: none !important',
                    'outline: none !important',
                    'font-size: 11px !important',
                    'width: 125px !important',
                    'padding: 2px 4px !important'
                ].join(';');

                findCounter = document.createElement('span');
                findCounter.textContent = '0/0';
                findCounter.style.cssText = 'font-size: 10px !important; font-family: monospace !important; padding: 0 4px !important; flex-shrink: 0 !important;';

                let debounceTimer = null;
                const performFind = (forward = true, findNext = false) => {
                    const text = findInput.value.trim();
                    if (!text) {
                        findCounter.textContent = '0/0';
                        findCounter.style.color = currentIsLight ? 'rgba(0, 0, 0, 0.50)' : 'rgba(255, 255, 255, 0.45)';
                        try { ipcRenderer.send('oauth-stop-find-in-page', 'clearSelection'); } catch (_) {}
                        return;
                    }
                    try {
                        ipcRenderer.send('oauth-find-in-page', { text, forward, findNext });
                    } catch (_) {}
                };

                findInput.oninput = () => {
                    clearTimeout(debounceTimer);
                    debounceTimer = setTimeout(() => performFind(true, false), 40);
                };

                findInput.onkeydown = (e) => {
                    if (e.key === 'Enter') {
                        e.preventDefault();
                        performFind(!e.shiftKey, true);
                    } else if (e.key === 'Escape') {
                        e.preventDefault();
                        closeFindBar();
                    }
                };

                function createFindBtn(iconName, title, onClick) {
                    const btn = document.createElement('button');
                    btn.title = title;
                    btn.style.cssText = [
                        '-webkit-app-region: no-drag !important',
                        'display: flex !important',
                        'align-items: center !important',
                        'justify-content: center !important',
                        'width: 20px !important',
                        'height: 20px !important',
                        'border-radius: 9999px !important',
                        'background: transparent !important',
                        'border: none !important',
                        'cursor: pointer !important',
                        'transition: all 0.15s ease !important',
                        'outline: none !important',
                        'padding: 0 !important',
                        'flex-shrink: 0 !important'
                    ].join(';');
                    btn.appendChild(createSvgIcon(iconName, 11));
                    btn.onmouseenter = () => {
                        btn.style.background = currentIsLight ? 'rgba(0, 0, 0, 0.08)' : 'rgba(255, 255, 255, 0.15)';
                        btn.style.color = currentIsLight ? '#000000' : '#ffffff';
                    };
                    btn.onmouseleave = () => {
                        btn.style.background = 'transparent';
                        btn.style.color = currentIsLight ? 'rgba(0, 0, 0, 0.65)' : 'rgba(255, 255, 255, 0.70)';
                    };
                    btn.onclick = (e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        onClick(e);
                    };
                    findButtons.push(btn);
                    return btn;
                }

                const prevBtn = createFindBtn('chevron-up', 'Previous match (Shift+Enter)', () => {
                    performFind(false, true);
                });

                const nextBtn = createFindBtn('chevron-down', 'Next match (Enter)', () => {
                    performFind(true, true);
                });

                const closeFindBtn = createFindBtn('close', 'Close (Esc)', () => {
                    closeFindBar();
                });

                findBar.appendChild(findSearchIcon);
                findBar.appendChild(findInput);
                findBar.appendChild(findCounter);
                findBar.appendChild(prevBtn);
                findBar.appendChild(nextBtn);
                findBar.appendChild(closeFindBtn);

                document.documentElement.appendChild(findBar);

                // Listen for native find results from main process
                ipcRenderer.on('oauth-found-in-page-result', (event, data) => {
                    if (!findCounter) return;
                    const matches = data.matches || 0;
                    const active = data.activeMatchOrdinal || 0;
                    findCounter.textContent = `${active}/${matches}`;
                    if (matches === 0 && findInput && findInput.value.trim().length > 0) {
                        findCounter.style.color = '#f87171';
                    } else if (matches > 0) {
                        findCounter.style.color = currentIsLight ? '#059669' : '#34d399';
                    } else {
                        findCounter.style.color = currentIsLight ? 'rgba(0, 0, 0, 0.50)' : 'rgba(255, 255, 255, 0.45)';
                    }
                });

                // Apply current theme to newly created find bar
                applyTheme(currentIsLight);
            }

            // --- 4. Adaptive Frosted Glass Theme Engine ---
            function detectPageIsLight() {
                try {
                    const html = document.documentElement;
                    if (html && html.classList.contains('qbrowse-smart-dark-active')) return false;
                    if (html && (html.classList.contains('dark') || html.getAttribute('data-theme') === 'dark')) return false;
                    if (html && (html.classList.contains('light') || html.getAttribute('data-theme') === 'light')) return true;

                    const elements = [document.body, document.documentElement].filter(Boolean);
                    for (const el of elements) {
                        const bg = window.getComputedStyle(el).backgroundColor;
                        if (bg && bg !== 'transparent' && bg !== 'rgba(0, 0, 0, 0)') {
                            const m = bg.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
                            if (m) {
                                const a = m[4] !== undefined ? parseFloat(m[4]) : 1;
                                if (a > 0.1) {
                                    const lum = 0.299 * parseInt(m[1], 10) + 0.587 * parseInt(m[2], 10) + 0.114 * parseInt(m[3], 10);
                                    return lum > 130;
                                }
                            }
                        }
                    }
                    return true;
                } catch (_) {
                    return true;
                }
            }

            function applyTheme(isLight) {
                currentIsLight = isLight;

                if (isLight) {
                    // LIGHT FROSTED GLASS (Matches ContextMenu isBright & liquid-glass-bright)
                    header.style.background = 'rgba(255, 255, 255, 0.78)';
                    header.style.backdropFilter = 'blur(28px) saturate(180%)';
                    header.style.webkitBackdropFilter = 'blur(28px) saturate(180%)';
                    header.style.border = '1px solid rgba(0, 0, 0, 0.08)';
                    header.style.boxShadow = '0 12px 32px rgba(0, 0, 0, 0.08), 0 2px 6px rgba(0, 0, 0, 0.04), inset 0 1px 0 rgba(255, 255, 255, 0.95)';
                    header.style.color = '#18181b';

                    navPill.style.background = 'rgba(0, 0, 0, 0.04)';
                    navPill.style.border = '1px solid rgba(0, 0, 0, 0.06)';
                    navDivider.style.background = 'rgba(0, 0, 0, 0.08)';
                    if (typeof reloadDivider !== 'undefined' && reloadDivider) reloadDivider.style.background = 'rgba(0, 0, 0, 0.08)';

                    backBtn.style.color = 'rgba(24, 24, 27, 0.75)';
                    fwdBtn.style.color = 'rgba(24, 24, 27, 0.75)';
                    if (typeof reloadBtn !== 'undefined' && reloadBtn) reloadBtn.style.color = 'rgba(24, 24, 27, 0.75)';

                    domainPill.style.background = 'rgba(0, 0, 0, 0.04)';
                    domainPill.style.border = '1px solid rgba(0, 0, 0, 0.06)';
                    lockIcon.style.color = '#059669';
                    hostSpan.style.color = '#18181b';

                    if (typeof minBtn !== 'undefined' && minBtn) {
                        minBtn.style.background = 'rgba(0, 0, 0, 0.04)';
                        minBtn.style.border = '1px solid rgba(0, 0, 0, 0.06)';
                        minBtn.style.color = 'rgba(24, 24, 27, 0.65)';
                    }

                    closeBtn.style.background = 'rgba(0, 0, 0, 0.04)';
                    closeBtn.style.border = '1px solid rgba(0, 0, 0, 0.06)';
                    closeBtn.style.color = 'rgba(24, 24, 27, 0.65)';

                    if (findBar) {
                        findBar.style.background = 'rgba(255, 255, 255, 0.88)';
                        findBar.style.backdropFilter = 'blur(28px) saturate(180%)';
                        findBar.style.webkitBackdropFilter = 'blur(28px) saturate(180%)';
                        findBar.style.border = '1px solid rgba(0, 0, 0, 0.10)';
                        findBar.style.boxShadow = '0 16px 40px rgba(0, 0, 0, 0.12), inset 0 1px 0 rgba(255, 255, 255, 0.95)';
                        if (findInput) findInput.style.color = '#18181b';
                        if (findCounter) findCounter.style.color = 'rgba(0, 0, 0, 0.50)';
                        if (findSearchIcon) findSearchIcon.style.color = 'rgba(0, 0, 0, 0.40)';
                        findButtons.forEach(b => { b.style.color = 'rgba(0, 0, 0, 0.65)'; });
                    }

                    applyOAuthZoomHudTheme(true);
                } else {
                    // DARK FROSTED GLASS (Matches ContextMenu dark & liquid-glass-dark)
                    header.style.background = 'rgba(15, 16, 23, 0.82)';
                    header.style.backdropFilter = 'blur(28px) saturate(160%)';
                    header.style.webkitBackdropFilter = 'blur(28px) saturate(160%)';
                    header.style.border = '1px solid rgba(255, 255, 255, 0.12)';
                    header.style.boxShadow = '0 16px 40px rgba(0, 0, 0, 0.5), inset 0 1px 0 rgba(255, 255, 255, 0.1)';
                    header.style.color = '#ffffff';

                    navPill.style.background = 'rgba(255, 255, 255, 0.06)';
                    navPill.style.border = '1px solid rgba(255, 255, 255, 0.08)';
                    navDivider.style.background = 'rgba(255, 255, 255, 0.12)';
                    if (typeof reloadDivider !== 'undefined' && reloadDivider) reloadDivider.style.background = 'rgba(255, 255, 255, 0.12)';

                    backBtn.style.color = 'rgba(255, 255, 255, 0.82)';
                    fwdBtn.style.color = 'rgba(255, 255, 255, 0.82)';
                    if (typeof reloadBtn !== 'undefined' && reloadBtn) reloadBtn.style.color = 'rgba(255, 255, 255, 0.82)';

                    domainPill.style.background = 'rgba(255, 255, 255, 0.06)';
                    domainPill.style.border = '1px solid rgba(255, 255, 255, 0.08)';
                    lockIcon.style.color = '#34d399';
                    hostSpan.style.color = 'rgba(255, 255, 255, 0.92)';

                    if (typeof minBtn !== 'undefined' && minBtn) {
                        minBtn.style.background = 'rgba(255, 255, 255, 0.06)';
                        minBtn.style.border = '1px solid rgba(255, 255, 255, 0.08)';
                        minBtn.style.color = 'rgba(255, 255, 255, 0.75)';
                    }

                    closeBtn.style.background = 'rgba(255, 255, 255, 0.06)';
                    closeBtn.style.border = '1px solid rgba(255, 255, 255, 0.08)';
                    closeBtn.style.color = 'rgba(255, 255, 255, 0.75)';

                    if (findBar) {
                        findBar.style.background = 'rgba(15, 16, 23, 0.94)';
                        findBar.style.backdropFilter = 'blur(28px) saturate(180%)';
                        findBar.style.webkitBackdropFilter = 'blur(28px) saturate(180%)';
                        findBar.style.border = '1px solid rgba(255, 255, 255, 0.12)';
                        findBar.style.boxShadow = '0 16px 48px rgba(0, 0, 0, 0.8), inset 0 1px 0 rgba(255, 255, 255, 0.08)';
                        if (findInput) findInput.style.color = '#ffffff';
                        if (findCounter) findCounter.style.color = 'rgba(255, 255, 255, 0.45)';
                        if (findSearchIcon) findSearchIcon.style.color = 'rgba(255, 255, 255, 0.40)';
                        findButtons.forEach(b => { b.style.color = 'rgba(255, 255, 255, 0.70)'; });
                    }

                    applyOAuthZoomHudTheme(false);
                }
            }

            const updateTheme = () => {
                const isLight = detectPageIsLight();
                if (isLight !== currentIsLight) {
                    applyTheme(isLight);
                }
            };

            ctx.updateOAuthThemeGlobal = updateTheme;

            // Initialize theme
            applyTheme(detectPageIsLight());
            window.addEventListener('load', updateTheme);

            // Fetch smart dark mode state from main process on startup
            if (ctx.isOAuthPopup) {
                try {
                    ipcRenderer.invoke('get-smart-dark-state', window.location.href)
                        .then(state => {
                            if (state && typeof state.isForceDark === 'boolean') {
                                ctx.checkSmartDark?.(state.isForceDark, state.isExcluded);
                                updateTheme();
                            }
                        })
                        .catch(() => {});
                } catch (_) {}
            }

            let themeDebounce = null;
            const themeObserver = new MutationObserver(() => {
                clearTimeout(themeDebounce);
                themeDebounce = setTimeout(updateTheme, 80);
            });
            if (document.documentElement) {
                themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'style', 'data-theme'] });
            }
            if (document.body) {
                themeObserver.observe(document.body, { attributes: true, attributeFilter: ['class', 'style'] });
            }

            // 5. Update Hostname on Navigation
            const updateHost = () => {
                const h = document.getElementById('qbrowse-oauth-hostname');
                if (h && window.location.hostname) {
                    h.textContent = window.location.hostname.replace(/^www\./, '');
                }
                updateTheme();
            };
            window.addEventListener('popstate', updateHost);
            window.addEventListener('hashchange', updateHost);
            document.addEventListener('DOMContentLoaded', updateHost);

            // 5. Global Keyboard & Mouse Shortcuts inside OAuth Popup
            window.addEventListener('keydown', (e) => {
                // Find in page (Ctrl+F)
                if (e.ctrlKey && (e.key === 'f' || e.key === 'F')) {
                    e.preventDefault();
                    toggleFindBar();
                    return;
                }

                // Zoom In (Ctrl++ / Ctrl+=)
                if (e.ctrlKey && (e.key === '=' || e.key === '+' || e.key === 'Add')) {
                    e.preventDefault();
                    applyOAuthZoomStep(1);
                    return;
                }

                // Zoom Out (Ctrl+-)
                if (e.ctrlKey && (e.key === '-' || e.key === 'Subtract')) {
                    e.preventDefault();
                    applyOAuthZoomStep(-1);
                    return;
                }

                // Zoom Reset (Ctrl+0)
                if (e.ctrlKey && (e.key === '0' || e.key === 'num0')) {
                    e.preventDefault();
                    applyOAuthZoomStep(0);
                    return;
                }

                // Reload (F5 / Ctrl+R)
                if (e.key === 'F5' || (e.ctrlKey && (e.key === 'r' || e.key === 'R'))) {
                    e.preventDefault();
                    try { window.location.reload(); } catch (_) {
                        try { ipcRenderer.send('oauth-reload'); } catch (_) {}
                    }
                    return;
                }

                // Back (Alt+Left)
                if (e.altKey && e.key === 'ArrowLeft') {
                    e.preventDefault();
                    if (window.history.length > 1) window.history.back();
                    try { ipcRenderer.send('oauth-navigate-back'); } catch (_) {}
                    return;
                }

                // Forward (Alt+Right)
                if (e.altKey && e.key === 'ArrowRight') {
                    e.preventDefault();
                    window.history.forward();
                    try { ipcRenderer.send('oauth-navigate-forward'); } catch (_) {}
                    return;
                }

                // Escape
                if (e.key === 'Escape') {
                    if (isFindBarOpen) {
                        e.preventDefault();
                        closeFindBar();
                    } else {
                        e.preventDefault();
                        closePopup();
                    }
                }
            }, true);

            // Zoom via Ctrl + Wheel
            window.addEventListener('wheel', (e) => {
                if (e.ctrlKey) {
                    e.preventDefault();
                    const step = e.deltaY < 0 ? 0.1 : -0.1;
                    animateOAuthZoom(targetOAuthZoom + step);
                }
            }, { passive: false });
        }

        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', injectOAuthControls);
        } else {
            injectOAuthControls();
        }
        window.addEventListener('load', injectOAuthControls);
    })();

    // Link-to-App Redirect & Custom Protocol Click Interceptor
    (function setupAppProtocolInterceptors() {
        const INTERNAL_SCHEMES = new Set([
            'http:', 'https:', 'qbrowse:', 'qbrowse-media:', 'qbrowse-local:', 'qbrowse-thumb:', 'qbrowse-ext-rpc:',
            'about:', 'chrome:', 'chrome-extension:', 'chrome-untrusted:', 'chrome-search:', 'devtools:', 'view-source:',
            'data:', 'blob:', 'javascript:', 'file:', 'ws:', 'wss:'
        ]);
        const DANGEROUS_SCHEMES = new Set([
            'file:', 'javascript:', 'data:', 'vbscript:', 'powershell:', 'cmd:', 'ms-msdt:', 'search-ms:', 'shell:', 'disk:', 'con:', 'prn:', 'aux:', 'nul:'
        ]);

        function isAppProtocol(urlStr) {
            if (!urlStr || typeof urlStr !== 'string' || /[\r\n\0]/.test(urlStr)) return false;
            const match = urlStr.trim().match(/^([a-zA-Z][a-zA-Z0-9+.-]*):/);
            if (!match) return false;
            const proto = match[1].toLowerCase() + ':';
            return !INTERNAL_SCHEMES.has(proto) && !DANGEROUS_SCHEMES.has(proto);
        }

        // Capture clicks on <a href="custom-protocol:..."> before navigation triggers ERR_UNKNOWN_URL_SCHEME
        document.addEventListener('click', (e) => {
            try {
                const anchor = e.target && e.target.closest ? e.target.closest('a') : null;
                if (anchor && anchor.href && isAppProtocol(anchor.href)) {
                    e.preventDefault();
                    e.stopPropagation();
                    ipcRenderer.invoke('open-app-protocol', { protocolUrl: anchor.href });
                }
            } catch (_) {}
        }, true);
    })();



    // Terminal debug logger for social auth buttons (Google, Apple, Facebook, etc.)
    try {
        document.addEventListener('click', (e) => {
            try {
                const btn = e.target && e.target.closest ? e.target.closest('button, [role="button"], a') : null;
                if (!btn) return;
                const text = ((btn.innerText || btn.getAttribute('aria-label') || '') + '').toLowerCase().trim();
                const testId = (btn.getAttribute('data-test-id') || '').toLowerCase();
                if (text.includes('google') || testId.includes('google') || text.includes('kontynuuj przez google')) {
                    ipcRenderer.send('debug-terminal-log', `[WebView Click] Google Auth button clicked on ${window.location.hostname}`, {
                        buttonText: (btn.innerText || btn.getAttribute('aria-label') || '').trim(),
                        testId: btn.getAttribute('data-test-id') || '(none)',
                        tag: btn.tagName
                    });
                }
            } catch (_) {}
        }, true);
    } catch (_) {}

    // Shared helper to query live adblock + per-site whitelist state from main process
    async function queryAdblockPageState() {
        try {
            const pageState = await ipcRenderer.invoke('get-adblock-page-state', window.location.href);
            if (pageState && typeof pageState.effectiveEnabled === 'boolean') {
                return pageState;
            }
        } catch (_) {}

        try {
            const [status, settings] = await Promise.all([
                ipcRenderer.invoke('get-adblock-status').catch(() => null),
                ipcRenderer.invoke('get-settings').catch(() => null)
            ]);
            const enabled = (status ? status.active !== false : true) && (!settings || settings.adblockEnabled !== false);
            const youtubeAds = !settings || settings.adblockYoutubeAds !== false;
            const host = (window.location.hostname || '').toLowerCase().replace(/^www\./, '');
            const allowlist = Array.isArray(settings?.adblockAllowlist) ? settings.adblockAllowlist : [];
            const whitelisted = allowlist.some((raw) => {
                if (typeof raw !== 'string') return false;
                const clean = raw.toLowerCase().trim().replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/^www\./, '');
                return clean && (host === clean || host.endsWith('.' + clean));
            });
            return {
                enabled,
                youtubeAds,
                whitelisted,
                effectiveEnabled: enabled && !whitelisted
            };
        } catch (_) {
            return { enabled: true, youtubeAds: true, whitelisted: false, effectiveEnabled: true };
        }
    }

    // Native Adblocker DOM Placeholder Collapser
    // Eliminates blank/grey empty boxes left by blocked ad scripts and iframes
    (function setupAdPlaceholderCollapser() {
        try {
            if (ctx.isOAuthPopup || isGoogleAuth) return;
            const href = (typeof window !== 'undefined' && window.location && window.location.href) || '';
            const hostname = (typeof window !== 'undefined' && window.location && window.location.hostname) || '';
            if (
                href.startsWith('chrome:') ||
                href.startsWith('qbrowse:') ||
                href.startsWith('about:') ||
                href.includes('docs.google.com') ||
                href.includes('drive.google.com') ||
                href.includes('mail.google.com') ||
                /(^|\.)librus\.pl$/i.test(hostname) ||
                /(^|\.)(youtube\.com|youtu\.be|youtube-nocookie\.com)$/i.test(hostname)
            ) {
                return;
            }

            const AD_SELECTORS = [
                'ins.adsbygoogle',
                '[data-ad-slot]',
                '[data-ad-unit]',
                '[data-ad-client]',
                '[data-ad-format]',
                '[data-google-query-id]',
                'iframe[id*="google_ads"]',
                'iframe[id*="aswift_"]',
                'iframe[src*="doubleclick.net"]',
                'iframe[src*="googlesyndication.com"]',
                'iframe[src*="adnxs.com"]',
                'iframe[src*="criteo."]',
                'div[id^="google_ads_iframe"]',
                'div[id^="aswift_"]',
                'div[id^="gpt-ad"]',
                'div[class*="gpt-ad"]',
                '.ad-container',
                '.ad-placeholder',
                '.ad-wrapper',
                '.advertisement',
                '.ad-banner',
                '[class*="AdSlot"]',
                '[class*="ad-slot"]',
                '[class*="ad_slot"]',
                '[class*="screeningWallpaper"]',
                '[class*="wp-header-panel"]',
                '[class*="bmjdxfegh"]',
                '[id*="veedmo"]',
                '[class*="veedmo"]',
                'iframe[src*="veedmo"]',
                'div[data-veedmo]',
                '[data-player*="veedmo"]',
                '.cnx-main-container',
                '.cnx-ui-ps',
                'cnx-player',
                '#connatix-player',
                '.connatix-player',
                '#primis_playerSekindoSPlayer',
                '.primis-player',
                '.primis-player-container',
                '.teads-inread',
                '.teads-player',
                '.exco-player',
                '[data-exco-player]',
                '.OUTBRAIN',
                '[data-widget-id*="taboola"]',
                '[id^="taboola-"]',
                '.trc_related_container',
                '.vdo_ai_div',
                '#vdo_ai_div',
                '.anyclip-player',
                '#aniview-player',
                '.truvid-player',
                '.showheroes-player'
            ].join(',');

            let isCollapserAllowed = true;

            // Scoped wp.pl interstitial / welcome-screen redirect ad auto-skipper
            if (/(^|\.)wp\.pl$/i.test(hostname)) {
                let wpInterstitialHandled = false;
                const skipWpInterstitial = () => {
                    if (wpInterstitialHandled || !isCollapserAllowed) return;
                    try {
                        const bodyText = (document.body && document.body.innerText) || '';
                        if (!/REKLAMA\s*:\s*Przekierowanie/i.test(bodyText) && !/Przejdź teraz/i.test(bodyText)) {
                            return;
                        }
                        const links = document.querySelectorAll('a, button');
                        for (let i = 0; i < links.length; i++) {
                            const el = links[i];
                            const txt = (el.textContent || '').trim();
                            if (/^Przejdź teraz/i.test(txt)) {
                                wpInterstitialHandled = true;
                                const overlay = el.closest('div[style*="fixed"], div[class*="welcome"], div[class*="interstitial"], div[class*="reklama"]') || document.body;
                                if (overlay && overlay !== document.body) {
                                    overlay.style.setProperty('display', 'none', 'important');
                                }
                                if (el.tagName === 'A' && el.href && /^https?:/i.test(el.href)) {
                                    window.location.replace(el.href);
                                } else {
                                    el.click();
                                }
                                return;
                            }
                        }
                    } catch (_) {}
                };
                if (document.readyState === 'loading') {
                    document.addEventListener('DOMContentLoaded', skipWpInterstitial, { once: true });
                } else {
                    skipWpInterstitial();
                }
                const wpTimer = setInterval(() => {
                    if (wpInterstitialHandled) {
                        clearInterval(wpTimer);
                        return;
                    }
                    skipWpInterstitial();
                }, 150);
                setTimeout(() => clearInterval(wpTimer), 6000);
            }

            function collapseElement(el) {
                if (!isCollapserAllowed || !el || el.dataset.qbCollapsed === 'true') return;
                const tag = el.tagName;
                if (tag === 'BODY' || tag === 'HTML' || tag === 'MAIN' || tag === 'CANVAS') return;
                if (el.id === 'app' || el.id === 'root' || el.id === '__next') return;
                if (el.querySelector && el.querySelector('canvas')) return;
                try {
                    el.style.setProperty('display', 'none', 'important');
                    el.style.setProperty('visibility', 'hidden', 'important');
                    el.style.setProperty('height', '0px', 'important');
                    el.style.setProperty('min-height', '0px', 'important');
                    el.style.setProperty('max-height', '0px', 'important');
                    el.style.setProperty('margin', '0px', 'important');
                    el.style.setProperty('padding', '0px', 'important');
                    el.style.setProperty('border', 'none', 'important');
                    el.style.setProperty('opacity', '0', 'important');
                    el.style.setProperty('pointer-events', 'none', 'important');
                    el.dataset.qbCollapsed = 'true';

                    // Check and safely collapse parent wrapper if it is explicitly an empty ad container
                    const parent = el.parentElement;
                    if (
                        parent &&
                        parent !== document.body &&
                        parent !== document.documentElement &&
                        parent.dataset.qbCollapsed !== 'true' &&
                        !['BODY', 'HTML', 'MAIN', 'NAV', 'HEADER', 'FOOTER', 'ARTICLE', 'SECTION', 'ASIDE', 'FORM', 'UL', 'OL', 'TABLE'].includes(parent.tagName)
                    ) {
                        const parentClass = typeof parent.className === 'string' ? parent.className : (parent.getAttribute('class') || '');
                        const parentId = parent.id || '';
                        const parentClasses = (parentClass + ' ' + parentId).toLowerCase();

                        // Check if parent container is specifically labeled as an ad wrapper
                        const isExplicitAdParent = /(^|\b|_|-)(ad-wrapper|ad-container|ad-box|advert-wrapper|sponsor-wrapper|placement-wrapper|reklama-box)(\b|_|-|$)/i.test(parentClasses);

                        if (isExplicitAdParent) {
                            const externalContent = parent.querySelector('a:not([data-qb-collapsed]), img:not([data-qb-collapsed]), input, button, video');
                            if (!externalContent) {
                                parent.style.setProperty('display', 'none', 'important');
                                parent.style.setProperty('visibility', 'hidden', 'important');
                                parent.style.setProperty('height', '0px', 'important');
                                parent.style.setProperty('min-height', '0px', 'important');
                                parent.style.setProperty('max-height', '0px', 'important');
                                parent.style.setProperty('margin', '0px', 'important');
                                parent.style.setProperty('padding', '0px', 'important');
                                parent.dataset.qbCollapsed = 'true';
                            }
                        }
                    }
                } catch (_) {}
            }

            let collapseScheduled = false;

            function scanAndCollapse() {
                collapseScheduled = false;
                if (!isCollapserAllowed) return;
                try {
                    const matches = document.querySelectorAll(AD_SELECTORS);
                    for (let i = 0; i < matches.length; i++) {
                        collapseElement(matches[i]);
                    }
                } catch (_) {}
            }

            function scheduleCollapse() {
                if (!isCollapserAllowed || collapseScheduled) return;
                collapseScheduled = true;
                if (typeof requestIdleCallback === 'function') {
                    requestIdleCallback(scanAndCollapse, { timeout: 150 });
                } else {
                    setTimeout(scanAndCollapse, 60);
                }
            }

            const observer = new MutationObserver((mutations) => {
                if (!isCollapserAllowed) return;
                let hasAddedNodes = false;
                for (let i = 0; i < mutations.length; i++) {
                    if (mutations[i].addedNodes && mutations[i].addedNodes.length > 0) {
                        hasAddedNodes = true;
                        break;
                    }
                }
                if (hasAddedNodes) {
                    scheduleCollapse();
                }
            });

            queryAdblockPageState().then((state) => {
                if (!state || !state.effectiveEnabled) {
                    isCollapserAllowed = false;
                    observer.disconnect();
                    return;
                }
                isCollapserAllowed = true;
                scheduleCollapse();

                if (document.readyState === 'loading') {
                    document.addEventListener('DOMContentLoaded', scheduleCollapse);
                }
                window.addEventListener('load', scheduleCollapse);

                if (document.body) {
                    observer.observe(document.body, { childList: true, subtree: true });
                } else {
                    document.addEventListener('DOMContentLoaded', () => {
                        if (isCollapserAllowed && document.body) {
                            observer.observe(document.body, { childList: true, subtree: true });
                        }
                        scheduleCollapse();
                    });
                }
            }).catch(() => {});
        } catch (_) {}
    })();

    // YouTube Ad Mitigation Engine (pure auto-mute, staged fast-forward & state restoration)
    (function setupYouTubeAdMitigation() {
        try {
            if (ctx.isOAuthPopup || isGoogleAuth) return;
            const hostname = (typeof window !== 'undefined' && window.location && window.location.hostname) || '';
            if (!/(^|\.)youtube\.com$/i.test(hostname)) return;

            const VIDEO_GUARD_EVENTS = ['timeupdate', 'ratechange', 'loadedmetadata', 'loadeddata', 'durationchange', 'play', 'playing', 'pause'];

            let active = false;
            let observedPlayer = null;
            let playerObserver = null;
            let rootObserver = null;
            let adPollTimer = null;
            let watchTimer = null;
            let mediaListenersAttached = false;
            let isProcessingAdState = false;
            const adMitigationState = {
                savedPlaybackRate: 1,
                wasMutedBeforeAd: false,
                wasInAd: false,
                capturedPreAdState: false
            };

            function stopAdPolling() {
                if (adPollTimer) {
                    clearInterval(adPollTimer);
                    adPollTimer = null;
                }
            }

            function stopWatchTimer() {
                if (watchTimer) {
                    clearInterval(watchTimer);
                    watchTimer = null;
                }
            }

            function isPlayerShowingAd(player) {
                return Boolean(
                    player &&
                    (player.classList.contains('ad-showing') ||
                     player.classList.contains('ad-interrupting'))
                );
            }

            function getSafeUserPlaybackRate() {
                return (
                    Number.isFinite(adMitigationState.savedPlaybackRate) &&
                    adMitigationState.savedPlaybackRate > 0 &&
                    adMitigationState.savedPlaybackRate <= 2
                )
                    ? adMitigationState.savedPlaybackRate
                    : 1;
            }

            function restoreVideoState(fallbackVideo) {
                const targetVideo = fallbackVideo || document.querySelector('video.html5-main-video, video');
                const targetRate = getSafeUserPlaybackRate();
                const wasInAd = adMitigationState.wasInAd;

                if (wasInAd) {
                    adMitigationState.wasInAd = false;
                    adMitigationState.capturedPreAdState = false;
                }

                if (targetVideo) {
                    if (wasInAd || targetVideo.playbackRate > 2) {
                        try {
                            if (targetVideo.playbackRate !== targetRate) {
                                targetVideo.playbackRate = targetRate;
                            }
                        } catch (_) {}
                    } else if (
                        Number.isFinite(targetVideo.playbackRate) &&
                        targetVideo.playbackRate > 0 &&
                        targetVideo.playbackRate <= 2
                    ) {
                        adMitigationState.savedPlaybackRate = targetVideo.playbackRate;
                    }

                    if (wasInAd) {
                        try {
                            const desiredMuted = Boolean(adMitigationState.wasMutedBeforeAd);
                            if (targetVideo.muted !== desiredMuted) {
                                targetVideo.muted = desiredMuted;
                            }
                        } catch (_) {}
                    }
                }
            }

            function processPlayerAdState() {
                if (!active || isProcessingAdState) return;
                isProcessingAdState = true;
                try {
                    const player = document.querySelector('#movie_player') || document.querySelector('.html5-video-player');
                    const video = (player && player.querySelector('video.html5-main-video, video')) ||
                                  document.querySelector('video.html5-main-video, video');

                    const isAdShowing = isPlayerShowingAd(player);

                    if (isAdShowing) {
                        if (!adMitigationState.wasInAd) {
                            adMitigationState.wasInAd = true;
                            adMitigationState.capturedPreAdState = false;
                        }
                        if (!adPollTimer) {
                            adPollTimer = setInterval(processPlayerAdState, 100);
                        }
                        if (video) {
                            if (!adMitigationState.capturedPreAdState) {
                                adMitigationState.wasMutedBeforeAd = Boolean(video.muted);
                                if (
                                    Number.isFinite(video.playbackRate) &&
                                    video.playbackRate > 0 &&
                                    video.playbackRate <= 2
                                ) {
                                    adMitigationState.savedPlaybackRate = video.playbackRate;
                                }
                                adMitigationState.capturedPreAdState = true;
                            }
                            try {
                                if (!video.muted) {
                                    video.muted = true;
                                }
                            } catch (_) {}

                            const hasDuration = Number.isFinite(video.duration) && video.duration > 0;
                            const timeRemaining = hasDuration ? (video.duration - video.currentTime) : Infinity;

                            if (timeRemaining <= 0.8) {
                                const safeRate = getSafeUserPlaybackRate();
                                try {
                                    if (video.playbackRate !== safeRate) {
                                        video.playbackRate = safeRate;
                                    }
                                } catch (_) {}
                            } else if (timeRemaining <= 1.8) {
                                try {
                                    if (video.playbackRate !== 2) {
                                        video.playbackRate = 2;
                                    }
                                } catch (_) {}
                            } else if (!video.paused && !video.seeking && video.readyState >= 2 && video.currentTime >= 0.6) {
                                const targetAdRate = video.readyState >= 3 ? 8 : 3;
                                try {
                                    if (video.playbackRate !== targetAdRate) {
                                        video.playbackRate = targetAdRate;
                                    }
                                } catch (_) {
                                    try {
                                        if (video.playbackRate !== 3) {
                                            video.playbackRate = 3;
                                        }
                                    } catch (_) {}
                                }
                            }
                        }
                    } else {
                        stopAdPolling();
                        restoreVideoState(video);
                    }
                } finally {
                    isProcessingAdState = false;
                }
            }

            function handleVideoGuardEvent(event) {
                if (!active) return;
                const video = event && event.target;
                if (!video || video.tagName !== 'VIDEO') return;

                const player = document.querySelector('#movie_player') || document.querySelector('.html5-video-player');
                const isAdShowing = isPlayerShowingAd(player);

                if (isAdShowing) {
                    if (
                        event.type === 'loadedmetadata' ||
                        event.type === 'loadeddata' ||
                        event.type === 'durationchange' ||
                        event.type === 'play' ||
                        event.type === 'playing' ||
                        event.type === 'timeupdate' ||
                        event.type === 'ratechange'
                    ) {
                        processPlayerAdState();
                    }
                    return;
                }

                if (adMitigationState.wasInAd || video.playbackRate > 2) {
                    restoreVideoState(video);
                } else if (
                    Number.isFinite(video.playbackRate) &&
                    video.playbackRate > 0 &&
                    video.playbackRate <= 2
                ) {
                    adMitigationState.savedPlaybackRate = video.playbackRate;
                }
            }

            function attachMediaGuardListeners() {
                if (mediaListenersAttached) return;
                mediaListenersAttached = true;
                for (let i = 0; i < VIDEO_GUARD_EVENTS.length; i++) {
                    document.addEventListener(VIDEO_GUARD_EVENTS[i], handleVideoGuardEvent, true);
                }
            }

            function detachMediaGuardListeners() {
                if (!mediaListenersAttached) return;
                mediaListenersAttached = false;
                for (let i = 0; i < VIDEO_GUARD_EVENTS.length; i++) {
                    document.removeEventListener(VIDEO_GUARD_EVENTS[i], handleVideoGuardEvent, true);
                }
            }

            let playerAdDebounceTimer = null;
            function schedulePlayerAdCheck() {
                if (!active || playerAdDebounceTimer) return;
                playerAdDebounceTimer = setTimeout(() => {
                    playerAdDebounceTimer = null;
                    if (active) processPlayerAdState();
                }, 120);
            }

            function ensurePlayerObserver() {
                if (!active) return;
                const player = document.querySelector('#movie_player') || document.querySelector('.html5-video-player');
                if (!player || player === observedPlayer) return;

                if (playerObserver) {
                    playerObserver.disconnect();
                }
                observedPlayer = player;
                playerObserver = new MutationObserver(() => {
                    schedulePlayerAdCheck();
                });
                playerObserver.observe(player, {
                    attributes: true,
                    attributeFilter: ['class'],
                    childList: true,
                    subtree: false
                });
                // Once the player is attached, disconnect the expensive full-document rootObserver
                if (rootObserver) {
                    rootObserver.disconnect();
                    rootObserver = null;
                }
                processPlayerAdState();
            }

            function runWatchTick() {
                if (!active) return;
                if (typeof document !== 'undefined' && document.hidden) return;
                if (observedPlayer && !observedPlayer.isConnected) {
                    observedPlayer = null;
                    ensurePlayerObserver();
                }
                processPlayerAdState();
            }

            function activate() {
                if (active) {
                    attachMediaGuardListeners();
                    ensurePlayerObserver();
                    if (!watchTimer) {
                        watchTimer = setInterval(runWatchTick, 1000);
                    }
                    processPlayerAdState();
                    return;
                }
                active = true;
                attachMediaGuardListeners();
                ensurePlayerObserver();
                if (!watchTimer) {
                    watchTimer = setInterval(runWatchTick, 1000);
                }
                processPlayerAdState();

                if (!observedPlayer && !rootObserver) {
                    rootObserver = new MutationObserver(() => {
                        if (!active) return;
                        ensurePlayerObserver();
                    });
                    const observeTarget = document.documentElement || document.body;
                    if (observeTarget) {
                        rootObserver.observe(observeTarget, { childList: true, subtree: true });
                    }
                }
            }

            function teardown() {
                active = false;
                stopAdPolling();
                stopWatchTimer();
                detachMediaGuardListeners();
                restoreVideoState(null);
                if (playerObserver) {
                    playerObserver.disconnect();
                    playerObserver = null;
                }
                observedPlayer = null;
                if (rootObserver) {
                    rootObserver.disconnect();
                    rootObserver = null;
                }
            }

            let stateCheckInFlight = false;
            async function syncYouTubeAdMitigation() {
                if (stateCheckInFlight) return;
                stateCheckInFlight = true;
                try {
                    const state = await queryAdblockPageState();
                    if (state && state.effectiveEnabled && state.youtubeAds !== false) {
                        activate();
                    } else {
                        teardown();
                    }
                } catch (_) {
                } finally {
                    stateCheckInFlight = false;
                }
            }

            function handleYouTubeNavigation() {
                syncYouTubeAdMitigation();
            }

            syncYouTubeAdMitigation();
            if (document.readyState === 'loading') {
                document.addEventListener('DOMContentLoaded', syncYouTubeAdMitigation, { once: true });
            }
            window.addEventListener('yt-navigate-finish', handleYouTubeNavigation);
            window.addEventListener('popstate', handleYouTubeNavigation);
            window.addEventListener('focus', syncYouTubeAdMitigation);
            document.addEventListener('visibilitychange', () => {
                if (document.visibilityState === 'visible') {
                    syncYouTubeAdMitigation();
                }
            });
        } catch (_) {}
    })();

};
