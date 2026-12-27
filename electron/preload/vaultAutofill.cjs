'use strict';

module.exports = function initVaultAutofill(ctx) {
    const { ipcRenderer, debugLog, isExtensionPage } = ctx;

    // ============================================================================
    // --- QVAULT INLINE AUTOFILL & CREDENTIAL SUBMISSION ENGINE ---
    // ============================================================================
    (function initQVaultEngine() {
        if (typeof window === 'undefined' || typeof document === 'undefined' || isExtensionPage) return;

        let qvaultMatches = [];
        const activeBadgeMap = new Map(); // input element -> badge DOM element
        let activeDropdownEl = null;
        let lastSubmissionTime = 0;

        function setNativeInputValue(el, val) {
            if (!el) return;
            try {
                const previousValue = el.value;
                try { el.focus(); } catch (_) {}

                const proto = window.HTMLInputElement ? window.HTMLInputElement.prototype : Object.getPrototypeOf(el);
                const descriptor = Object.getOwnPropertyDescriptor(proto, 'value') || Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value');
                if (descriptor && descriptor.set) {
                    descriptor.set.call(el, val);
                } else {
                    el.value = val;
                }

                // Update React 16-19 internal _valueTracker so controlled inputs register the change
                if (el._valueTracker && typeof el._valueTracker.setValue === 'function') {
                    try { el._valueTracker.setValue(previousValue); } catch (_) {}
                }

                try {
                    el.dispatchEvent(new InputEvent('input', {
                        bubbles: true,
                        cancelable: true,
                        inputType: 'insertReplacementText',
                        data: val
                    }));
                } catch (_) {
                    el.dispatchEvent(new Event('input', { bubbles: true }));
                }
                el.dispatchEvent(new Event('change', { bubbles: true }));
                try {
                    el.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true, key: 'Unidentified' }));
                } catch (_) {}
            } catch (_) {
                el.value = val;
            }
        }

        function flashAutofillHighlight(el) {
            if (!el) return;
            const prevTransition = el.style.transition;
            const prevShadow = el.style.boxShadow;
            el.style.transition = 'box-shadow 0.25s ease';
            el.style.boxShadow = '0 0 0 2px rgba(212, 188, 148, 0.7), 0 0 12px rgba(212, 188, 148, 0.4)';
            setTimeout(() => {
                el.style.boxShadow = prevShadow;
                setTimeout(() => { el.style.transition = prevTransition; }, 300);
            }, 800);
        }

        function isLikelyUsernameInput(inp) {
            if (!inp || inp.tagName !== 'INPUT') return false;
            if (inp.disabled || inp.readOnly) return false;
            const type = (inp.getAttribute('type') || inp.type || 'text').toLowerCase();
            if (['hidden', 'password', 'submit', 'button', 'checkbox', 'radio', 'file', 'image', 'reset', 'range', 'color', 'date', 'number', 'search'].includes(type)) {
                return false;
            }
            const auto = (inp.getAttribute('autocomplete') || '').toLowerCase();
            const name = (inp.name || '').toLowerCase();
            const id = (inp.id || '').toLowerCase();
            const placeholder = (inp.getAttribute('placeholder') || '').toLowerCase();
            const ariaLabel = (inp.getAttribute('aria-label') || '').toLowerCase();
            const combined = `${auto} ${name} ${id} ${placeholder} ${ariaLabel}`;

            if (/search|query|filter|coupon|promo|zip|postal|otp|totp|verification|code|pin|cvv|cvc|card/i.test(combined)) {
                return false;
            }
            if (type === 'email') return true;
            if (auto.includes('username') || auto.includes('email')) return true;
            return /user|login|email|e-mail|account|identifier|handle|phone|mobile|member/i.test(combined);
        }

        function isElementVisiblyRendered(el) {
            if (!el) return false;
            try {
                const rect = el.getBoundingClientRect();
                if (rect.width <= 20 || rect.height <= 15) return false;
                const st = window.getComputedStyle(el);
                return st.visibility !== 'hidden' && st.display !== 'none' && parseFloat(st.opacity || '1') > 0.05;
            } catch (_) {
                return false;
            }
        }

        function findAssociatedFields(targetField) {
            let passwordField = null;
            let usernameField = null;

            const form = targetField ? (targetField.form || (targetField.closest ? targetField.closest('form') : null)) : null;
            if (form) {
                const formPasswords = Array.from(form.querySelectorAll('input[type="password"]'));
                passwordField = formPasswords.find(isElementVisiblyRendered) || formPasswords[0] || null;

                const candidates = Array.from(form.querySelectorAll('input:not([type="hidden"]):not([type="password"]):not([type="submit"]):not([type="button"]):not([type="checkbox"]):not([type="radio"])'))
                    .filter(c => !c.disabled && !c.readOnly);
                usernameField = candidates.find(c => isLikelyUsernameInput(c) && isElementVisiblyRendered(c)) ||
                                candidates.find(isLikelyUsernameInput) ||
                                candidates.find(isElementVisiblyRendered) ||
                                candidates[0] || null;
            } else if (targetField) {
                if (targetField.type === 'password') {
                    passwordField = targetField;
                    const allInputs = Array.from(document.querySelectorAll('input:not([type="hidden"]):not([type="submit"]):not([type="button"]):not([type="checkbox"]):not([type="radio"])'));
                    const passIdx = allInputs.indexOf(targetField);
                    for (let i = passIdx - 1; i >= 0; i--) {
                        const inp = allInputs[i];
                        if (inp.type !== 'password' && !inp.disabled && !inp.readOnly && isElementVisiblyRendered(inp)) {
                            usernameField = inp;
                            break;
                        }
                    }
                } else {
                    usernameField = targetField;
                    const allPasswords = Array.from(document.querySelectorAll('input[type="password"]'));
                    passwordField = allPasswords.find(isElementVisiblyRendered) || null;
                }
            }

            return { passwordField, usernameField };
        }

        async function fillAccountCredentials(cred, sourceInput) {
            if (!cred) return;

            if (cred.locked || !cred.password) {
                closeAutofillDropdown();
                const verifyRes = await ipcRenderer.invoke('vault-verify-passkey-usage', {
                    hostname: window.location.hostname,
                    rpId: window.location.hostname,
                    username: cred.username || cred.title || 'Saved Login',
                    credentialId: String(cred.id || ''),
                    mode: 'autofill'
                });
                if (!verifyRes || !verifyRes.verified) return;

                const freshMatches = await ipcRenderer.invoke('vault-get-matching', window.location.hostname);
                const unlockedLogins = (freshMatches || []).filter(m => m.itemType !== 'passkey' && !m.passkeyData && m.password);
                qvaultMatches = unlockedLogins;
                const unlockedCred = unlockedLogins.find(m => (cred.id && String(m.id) === String(cred.id)) || (cred.username && m.username === cred.username)) || unlockedLogins[0];
                if (!unlockedCred) return;
                cred = unlockedCred;
            }

            const { passwordField, usernameField } = findAssociatedFields(sourceInput);

            if (usernameField && cred.username) {
                setNativeInputValue(usernameField, cred.username);
                flashAutofillHighlight(usernameField);
            }
            if (passwordField && cred.password) {
                setNativeInputValue(passwordField, cred.password);
                flashAutofillHighlight(passwordField);
            }
            closeAutofillDropdown();
        }

        function closeAutofillDropdown() {
            if (activeDropdownEl) {
                activeDropdownEl.remove();
                activeDropdownEl = null;
            }
        }

        function ensureQVaultStyles() {
            if (document.getElementById('qvault-autofill-isolation-styles')) return;
            const style = document.createElement('style');
            style.id = 'qvault-autofill-isolation-styles';
            style.textContent = `
                .qvault-autofill-dropdown,
                .qvault-autofill-dropdown *,
                .qvault-inline-key-btn,
                .qvault-inline-key-btn * {
                    box-sizing: border-box !important;
                    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif !important;
                    text-transform: none !important;
                    letter-spacing: normal !important;
                    text-shadow: none !important;
                    -webkit-font-smoothing: antialiased !important;
                }
                .qvault-autofill-dropdown {
                    background: rgba(18, 20, 32, 0.62) !important;
                    backdrop-filter: blur(32px) saturate(190%) brightness(0.75) !important;
                    -webkit-backdrop-filter: blur(32px) saturate(190%) brightness(0.75) !important;
                    border: 1px solid rgba(255, 255, 255, 0.10) !important;
                    border-radius: 16px !important;
                    box-shadow: 0 20px 50px rgba(0, 0, 0, 0.55), inset 0 1px 1px rgba(255, 255, 255, 0.14) !important;
                    padding: 6px !important;
                    color: rgba(255, 255, 255, 0.95) !important;
                    color-scheme: dark !important;
                }
                .qvault-autofill-dropdown .qvault-dropdown-header,
                .qvault-autofill-dropdown .qvault-dropdown-header span,
                .qvault-autofill-dropdown .qvault-dropdown-header svg {
                    color: #d4bc94 !important;
                }
                .qvault-autofill-dropdown .qvault-dropdown-user {
                    color: rgba(255, 255, 255, 0.95) !important;
                    font-weight: 500 !important;
                    font-size: 12px !important;
                    line-height: 1.35 !important;
                }
                .qvault-autofill-dropdown .qvault-dropdown-sub {
                    color: #d4bc94 !important;
                    font-size: 10px !important;
                    line-height: 1.3 !important;
                }
                .qvault-inline-key-btn {
                    position: fixed !important;
                    width: 22px !important;
                    height: 22px !important;
                    min-width: 22px !important;
                    min-height: 22px !important;
                    max-width: 22px !important;
                    max-height: 22px !important;
                    margin: 0 !important;
                    padding: 0 !important;
                    transform: none !important;
                    color: #d4bc94 !important;
                    color-scheme: dark !important;
                }
                .qvault-inline-key-btn:hover {
                    transform: none !important;
                    margin: 0 !important;
                    padding: 0 !important;
                }
                .qvault-inline-key-btn svg {
                    color: #d4bc94 !important;
                    stroke: currentColor !important;
                    fill: none !important;
                }
                html.qbrowse-smart-dark-active .qvault-autofill-dropdown,
                html.qbrowse-smart-dark-active .qvault-inline-key-btn {
                    filter: invert(1) hue-rotate(180deg) !important;
                }
            `;
            (document.head || document.documentElement).appendChild(style);
        }

        function showAutofillDropdown(btnEl, targetInput, matches) {
            closeAutofillDropdown();
            if (!matches || matches.length === 0) return;
            ensureQVaultStyles();

            const rect = targetInput.getBoundingClientRect();
            const dropdown = document.createElement('div');
            dropdown.className = 'qvault-autofill-dropdown';
            dropdown.style.position = 'fixed';
            dropdown.style.zIndex = '2147483647';
            dropdown.style.top = `${Math.min(window.innerHeight - 200, rect.bottom + 6)}px`;
            
            const dropdownWidth = 240;
            const idealLeft = rect.right - dropdownWidth;
            dropdown.style.left = `${Math.max(12, Math.min(idealLeft, window.innerWidth - dropdownWidth - 12))}px`;
            dropdown.style.width = `${dropdownWidth}px`;
            dropdown.style.background = 'rgba(18, 20, 32, 0.62)';
            dropdown.style.backdropFilter = 'blur(32px) saturate(190%) brightness(0.75)';
            dropdown.style.webkitBackdropFilter = 'blur(32px) saturate(190%) brightness(0.75)';
            dropdown.style.border = '1px solid rgba(255, 255, 255, 0.10)';
            dropdown.style.borderRadius = '16px';
            dropdown.style.boxShadow = '0 20px 50px rgba(0, 0, 0, 0.55), inset 0 1px 1px rgba(255, 255, 255, 0.14)';
            dropdown.style.padding = '6px';
            dropdown.style.color = 'rgba(255, 255, 255, 0.95)';
            dropdown.style.fontFamily = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
            dropdown.style.fontSize = '12px';
            dropdown.style.textAlign = 'left';
            dropdown.style.userSelect = 'none';

            // Header
            const header = document.createElement('div');
            header.className = 'qvault-dropdown-header';
            header.style.display = 'flex';
            header.style.alignItems = 'center';
            header.style.gap = '6px';
            header.style.padding = '6px 10px 6px';
            header.style.borderBottom = '1px solid rgba(255, 255, 255, 0.08)';
            header.style.marginBottom = '4px';
            header.style.color = '#d4bc94';
            header.style.fontWeight = '600';
            header.style.fontSize = '11px';
            header.style.letterSpacing = '0.02em';
            header.innerHTML = `
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink: 0; color: #d4bc94 !important;">
                    <circle cx="7.5" cy="15.5" r="5.5"></circle>
                    <path d="m21 2-9.6 9.6"></path>
                    <path d="m15.5 7.5 3 3L22 7l-3-3"></path>
                </svg>
                <span style="color: #d4bc94 !important; font-weight: 600 !important;">QVault Suggestions (${matches.length})</span>
            `;
            dropdown.appendChild(header);

            // Account Items
            matches.forEach(item => {
                const row = document.createElement('div');
                row.className = 'qvault-dropdown-row';
                row.style.padding = '8px 10px';
                row.style.borderRadius = '12px';
                row.style.cursor = 'pointer';
                row.style.transition = 'background-color 0.15s ease';
                row.style.display = 'flex';
                row.style.flexDirection = 'column';
                row.style.gap = '2px';
                row.style.backgroundColor = 'transparent';

                const userText = item.username || item.title || 'Saved Account';
                const secondLine = (item.locked || !item.password)
                    ? `<div class="qvault-dropdown-sub" style="font-size: 10px; color: #d4bc94 !important; display: flex; align-items: center; gap: 4px;"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block; vertical-align:middle;"><rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg> Locked - Click to verify & autofill</div>`
                    : `<div class="qvault-dropdown-sub" style="font-size: 10px; font-family: monospace !important; color: #d4bc94 !important; letter-spacing: 0.1em !important;">••••••••</div>`;
                row.innerHTML = `
                    <div class="qvault-dropdown-user" style="font-weight: 500; color: rgba(255, 255, 255, 0.95) !important; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${escapeHtml(userText)}</div>
                    ${secondLine}
                `;

                row.onmouseenter = () => { row.style.backgroundColor = 'rgba(255, 255, 255, 0.10)'; };
                row.onmouseleave = () => { row.style.backgroundColor = 'transparent'; };
                row.onmousedown = (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    fillAccountCredentials(item, targetInput);
                };

                dropdown.appendChild(row);
            });

            document.body.appendChild(dropdown);
            activeDropdownEl = dropdown;

            const onOutsideClick = (e) => {
                if (activeDropdownEl && !activeDropdownEl.contains(e.target) && !btnEl.contains(e.target)) {
                    closeAutofillDropdown();
                    document.removeEventListener('mousedown', onOutsideClick);
                }
            };
            setTimeout(() => document.addEventListener('mousedown', onOutsideClick), 10);
        }

        function escapeHtml(str) {
            return String(str || '').replace(/[&<>'"]/g, tag => ({
                '&': '&amp;',
                '<': '&lt;',
                '>': '&gt;',
                "'": '&#39;',
                '"': '&quot;'
            }[tag] || tag));
        }

        function createKeyBadge(inputEl) {
            ensureQVaultStyles();
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.tabIndex = -1;
            btn.className = 'qvault-inline-key-btn';
            btn.title = qvaultMatches.some(m => m.locked) ? 'Unlock & Autofill with QVault' : 'Autofill with QVault';
            btn.style.position = 'fixed';
            btn.style.zIndex = '2147483640';
            btn.style.width = '22px';
            btn.style.height = '22px';
            btn.style.borderRadius = '6px';
            btn.style.border = '1px solid rgba(255, 255, 255, 0.12)';
            btn.style.background = 'rgba(18, 19, 26, 0.88)';
            btn.style.backdropFilter = 'blur(12px)';
            btn.style.webkitBackdropFilter = 'blur(12px)';
            btn.style.color = '#d4bc94';
            btn.style.display = 'flex';
            btn.style.alignItems = 'center';
            btn.style.justifyContent = 'center';
            btn.style.cursor = 'pointer';
            btn.style.padding = '0';
            btn.style.margin = '0';
            btn.style.outline = 'none';
            btn.style.boxShadow = '0 4px 12px rgba(0, 0, 0, 0.35)';
            btn.style.transition = 'background-color 0.15s ease, border-color 0.15s ease, box-shadow 0.15s ease';

            btn.innerHTML = `
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="pointer-events: none;">
                    <circle cx="7.5" cy="15.5" r="5.5"></circle>
                    <path d="m21 2-9.6 9.6"></path>
                    <path d="m15.5 7.5 3 3L22 7l-3-3"></path>
                </svg>
            `;

            btn.onmouseenter = () => {
                btn.style.background = 'rgba(28, 30, 42, 0.96)';
                btn.style.borderColor = 'rgba(212, 188, 148, 0.75)';
                btn.style.boxShadow = '0 0 0 2px rgba(212, 188, 148, 0.18), 0 6px 16px rgba(0, 0, 0, 0.45)';
            };
            btn.onmouseleave = () => {
                btn.style.background = 'rgba(18, 19, 26, 0.88)';
                btn.style.borderColor = 'rgba(255, 255, 255, 0.12)';
                btn.style.boxShadow = '0 4px 12px rgba(0, 0, 0, 0.35)';
            };
            btn.onmousedown = (e) => {
                e.preventDefault();
                e.stopPropagation();
            };
            btn.onclick = (e) => {
                e.preventDefault();
                e.stopPropagation();
                if (qvaultMatches.length === 1) {
                    fillAccountCredentials(qvaultMatches[0], inputEl);
                } else if (qvaultMatches.length > 1) {
                    if (activeDropdownEl) {
                        closeAutofillDropdown();
                    } else {
                        showAutofillDropdown(btn, inputEl, qvaultMatches);
                    }
                }
            };

            document.body.appendChild(btn);
            return btn;
        }

        function discoverCandidateLoginInputs() {
            const passwordInputs = Array.from(document.querySelectorAll('input[type="password"]'));
            const relevantInputs = new Set(passwordInputs);

            // Add associated username inputs for every password field
            passwordInputs.forEach(pass => {
                const { usernameField } = findAssociatedFields(pass);
                if (usernameField) relevantInputs.add(usernameField);
            });

            // Also support 2-step login pages (Google, Microsoft, GitHub, Clerk, etc.) where Step 1 only has an email/username input
            const allTextInputs = Array.from(document.querySelectorAll('input:not([type="hidden"]):not([type="password"]):not([type="submit"]):not([type="button"]):not([type="checkbox"]):not([type="radio"])'));
            allTextInputs.forEach(inp => {
                if (isLikelyUsernameInput(inp)) {
                    relevantInputs.add(inp);
                }
            });

            return relevantInputs;
        }

        function pruneDisconnectedBadges() {
            for (const [inputEl, badge] of activeBadgeMap.entries()) {
                if (!inputEl || !inputEl.isConnected) {
                    try { badge?.remove(); } catch (_) {}
                    activeBadgeMap.delete(inputEl);
                }
            }
        }

        function updateBadgePositions() {
            pruneDisconnectedBadges();
            if (qvaultMatches.length === 0) {
                cleanUpBadges();
                return;
            }

            const relevantInputs = discoverCandidateLoginInputs();

            // Remove badges for elements no longer in document
            for (const [inputEl, badge] of activeBadgeMap.entries()) {
                if (!document.body.contains(inputEl) || !relevantInputs.has(inputEl)) {
                    badge.remove();
                    activeBadgeMap.delete(inputEl);
                }
            }

            // Add or reposition badges
            relevantInputs.forEach(input => {
                const rect = input.getBoundingClientRect();
                const isVisible = rect.width > 20 && rect.height > 15 &&
                                  rect.bottom > 0 && rect.top < window.innerHeight &&
                                  rect.right > 0 && rect.left < window.innerWidth &&
                                  window.getComputedStyle(input).visibility !== 'hidden' &&
                                  window.getComputedStyle(input).display !== 'none';

                let badge = activeBadgeMap.get(input);
                if (!isVisible) {
                    if (badge) badge.style.display = 'none';
                    return;
                }

                if (!badge) {
                    badge = createKeyBadge(input);
                    activeBadgeMap.set(input, badge);
                }

                badge.title = qvaultMatches.some(m => m.locked) ? 'Unlock & Autofill with QVault' : 'Autofill with QVault';
                badge.style.display = 'flex';
                const top = rect.top + (rect.height - 22) / 2;
                const left = rect.right - 22 - 6;
                badge.style.top = `${top}px`;
                badge.style.left = `${left}px`;
            });
        }

        function cleanUpBadges() {
            for (const badge of activeBadgeMap.values()) {
                badge.remove();
            }
            activeBadgeMap.clear();
            closeAutofillDropdown();
        }

        // --- CREDENTIAL SUBMISSION DETECTION ---
        function captureAndSubmitCredentials(formOrInput) {
            const now = Date.now();
            if (now - lastSubmissionTime < 1500) return;

            let passwordField = null;
            let usernameField = null;

            if (formOrInput) {
                const fields = findAssociatedFields(formOrInput);
                passwordField = fields.passwordField;
                usernameField = fields.usernameField;
            }

            if (!passwordField) {
                const allPass = Array.from(document.querySelectorAll('input[type="password"]'));
                passwordField = allPass.find(p => (p.value || '').trim().length > 0) || allPass[0];
                if (passwordField) {
                    usernameField = findAssociatedFields(passwordField).usernameField;
                }
            }

            // Support 2-step login flows: cache Step 1 username in sessionStorage if password isn't visible yet
            const enteredUsername = (usernameField?.value || '').trim();
            if (!passwordField && enteredUsername) {
                try { sessionStorage.setItem('__qvault_step1_username', enteredUsername); } catch (_) {}
                return;
            }

            const password = (passwordField?.value || '').trim();
            if (!password) return; // Must have entered a password to prompt save

            let username = enteredUsername;
            if (!username) {
                try { username = (sessionStorage.getItem('__qvault_step1_username') || '').trim(); } catch (_) {}
            }
            lastSubmissionTime = now;

            const payload = {
                url: window.location.href,
                domain: window.location.hostname,
                username,
                password
            };

            debugLog('[QVault webview_preload] Captured credential submission:', payload.domain, payload.username ? `(${payload.username})` : '(no username)');
            ipcRenderer.sendToHost('qvault-credentials-submitted', payload);
        }

        // 1. Form submit listener
        document.addEventListener('submit', (e) => {
            captureAndSubmitCredentials(e.target);
        }, true);

        // 2. Enter keydown on password or username fields
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                const target = e.target;
                if (target && target.tagName === 'INPUT' && (target.type === 'password' || isLikelyUsernameInput(target))) {
                    setTimeout(() => captureAndSubmitCredentials(target), 50);
                }
            }
        }, true);

        // 3. Submit button clicks (excluding forgot/reset password links)
        document.addEventListener('click', (e) => {
            const btn = e.target && e.target.closest ? e.target.closest('button, input[type="submit"], [role="button"], a') : null;
            if (!btn) return;
            if (btn.classList && (btn.classList.contains('qvault-inline-key-btn') || btn.closest('.qvault-autofill-dropdown'))) return;

            const type = (btn.getAttribute('type') || '').toLowerCase();
            const text = (btn.innerText || btn.value || '').toLowerCase();
            if (text.includes('forgot') || text.includes('reset') || text.includes('trouble') || text.includes('help')) {
                return;
            }

            const isSubmitType = type === 'submit';
            const isLoginText = text.includes('log in') || text.includes('login') ||
                                text.includes('sign in') || text.includes('signin') ||
                                text.includes('submit') || text.includes('continue') || text.includes('next');

            if (isSubmitType || isLoginText) {
                setTimeout(() => captureAndSubmitCredentials(btn), 50);
            }
        }, true);

        let isQVaultObserving = false;

        function hasLoginCandidateField() {
            if (typeof document === 'undefined') return false;
            if (document.querySelector('input[type="password"], input[type="email"], input[autocomplete*="username"], input[autocomplete*="email"]')) {
                return true;
            }
            return false;
        }

        function shouldObserveQVault() {
            return (Array.isArray(qvaultMatches) && qvaultMatches.length > 0) || hasLoginCandidateField();
        }

        let badgeUpdateRaf = null;
        let badgeUpdateTimer = null;

        function scheduleBadgePositionsUpdate(delay = 100) {
            if (qvaultMatches.length === 0) {
                cleanUpBadges();
                return;
            }
            if (badgeUpdateTimer) clearTimeout(badgeUpdateTimer);
            badgeUpdateTimer = setTimeout(() => {
                badgeUpdateTimer = null;
                if (badgeUpdateRaf) cancelAnimationFrame(badgeUpdateRaf);
                badgeUpdateRaf = requestAnimationFrame(() => {
                    badgeUpdateRaf = null;
                    updateBadgePositions();
                });
            }, delay);
        }

        const handleScrollOrResize = () => {
            if (qvaultMatches.length === 0 || activeBadgeMap.size === 0) return;
            if (badgeUpdateRaf) return;
            badgeUpdateRaf = requestAnimationFrame(() => {
                badgeUpdateRaf = null;
                updateBadgePositions();
            });
        };

        let hasLoadedCredentials = false;
        let mutationDebounceTimer = null;

        function isQVaultInternalNode(node) {
            if (!node || node.nodeType !== 1) return false;
            if (node.id === 'qvault-autofill-isolation-styles') return true;
            if (node.classList && (node.classList.contains('qvault-inline-key-btn') || node.classList.contains('qvault-autofill-dropdown'))) {
                return true;
            }
            return Boolean(node.closest && node.closest('.qvault-autofill-dropdown, .qvault-inline-key-btn'));
        }

        function nodeAffectsLoginInputs(node) {
            if (!node || node.nodeType !== 1 || isQVaultInternalNode(node)) return false;
            const tag = node.tagName;
            if (tag === 'INPUT' || tag === 'FORM') return true;
            return Boolean(node.querySelector && node.querySelector('input'));
        }

        // Mutation observer to detect newly rendered login inputs (debounced & ignoring non-input DOM edits during typing)
        const observer = new MutationObserver((mutations) => {
            let hasInputChange = false;
            for (let i = 0; i < mutations.length; i++) {
                const m = mutations[i];
                for (let j = 0; j < m.addedNodes.length; j++) {
                    if (nodeAffectsLoginInputs(m.addedNodes[j])) {
                        hasInputChange = true;
                        break;
                    }
                }
                if (hasInputChange) break;
                for (let j = 0; j < m.removedNodes.length; j++) {
                    if (nodeAffectsLoginInputs(m.removedNodes[j])) {
                        hasInputChange = true;
                        break;
                    }
                }
                if (hasInputChange) break;
            }
            if (!hasInputChange) return;

            if (mutationDebounceTimer) clearTimeout(mutationDebounceTimer);
            mutationDebounceTimer = setTimeout(() => {
                mutationDebounceTimer = null;
                syncQVaultObservers();
                if (qvaultMatches.length > 0) {
                    scheduleBadgePositionsUpdate(50);
                }
            }, 350);
        });

        function syncQVaultObservers() {
            const shouldObserve = shouldObserveQVault();
            if (shouldObserve && !isQVaultObserving) {
                if (document.body) {
                    observer.observe(document.body, { childList: true, subtree: true });
                    window.addEventListener('scroll', handleScrollOrResize, { passive: true, capture: true });
                    window.addEventListener('resize', handleScrollOrResize, { passive: true });
                    isQVaultObserving = true;
                } else if (typeof document !== 'undefined') {
                    document.addEventListener('DOMContentLoaded', () => syncQVaultObservers(), { once: true });
                }
            } else if (!shouldObserve && isQVaultObserving) {
                observer.disconnect();
                window.removeEventListener('scroll', handleScrollOrResize, { passive: true, capture: true });
                window.removeEventListener('resize', handleScrollOrResize, { passive: true });
                isQVaultObserving = false;
                cleanUpBadges();
            }
        }

        // Listen for matching credentials from host
        ipcRenderer.on('qvault-matching-credentials', (event, matches) => {
            qvaultMatches = Array.isArray(matches) ? matches : [];
            syncQVaultObservers();
            scheduleBadgePositionsUpdate(30);
        });

        // Self-query matching credentials from main on page load & focus
        async function refreshMatchingCredentialsFromMain() {
            if (!window.location.hostname || window.location.protocol === 'about:') return;
            try {
                const res = await ipcRenderer.invoke('vault-get-matching', window.location.hostname);
                const loginMatches = (res || []).filter(m => m.itemType !== 'passkey' && !m.passkeyData);
                qvaultMatches = loginMatches;
                syncQVaultObservers();
                if (loginMatches.length > 0) {
                    scheduleBadgePositionsUpdate(30);
                } else {
                    cleanUpBadges();
                }
            } catch (e) {
                console.warn('[QVault] refreshMatchingCredentialsFromMain error:', e);
            }
        }

        if (document.readyState === 'interactive' || document.readyState === 'complete') {
            syncQVaultObservers();
            refreshMatchingCredentialsFromMain();
        } else {
            document.addEventListener('DOMContentLoaded', () => {
                syncQVaultObservers();
                refreshMatchingCredentialsFromMain();
            });
        }
        window.addEventListener('load', () => {
            syncQVaultObservers();
            refreshMatchingCredentialsFromMain();
        });

        document.addEventListener('focusin', (e) => {
            const target = e.target;
            if (!target || target.tagName !== 'INPUT') return;

            const isCredentialCandidate = target.type === 'password' || isLikelyUsernameInput(target);

            if (isCredentialCandidate) {
                syncQVaultObservers();
                if (!hasLoadedCredentials || qvaultMatches.length === 0) {
                    hasLoadedCredentials = true;
                    refreshMatchingCredentialsFromMain();
                } else {
                    scheduleBadgePositionsUpdate(20);
                }
            }
        }, true);
    })();

};
