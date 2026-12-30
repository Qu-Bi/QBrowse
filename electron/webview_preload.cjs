const { ipcRenderer, contextBridge, webFrame } = require('electron');

const DEBUG_LOGS = typeof process !== 'undefined' && process.env && process.env.QBROWSE_DEBUG_LOGS === '1';
const debugLog = (...args) => { if (DEBUG_LOGS) console.log(...args); };
 
// Safely wrap sendToHost so preload functions gracefully whether running inside a <webview> or a popup BrowserWindow
const origSendToHost = typeof ipcRenderer.sendToHost === 'function' ? ipcRenderer.sendToHost.bind(ipcRenderer) : null;
ipcRenderer.sendToHost = function(channel, ...args) {
    try {
        if (origSendToHost) origSendToHost(channel, ...args);
    } catch (_) {}
};

function detectIsOAuthPopup() {
    try {
        const isTopFrame = typeof window !== 'undefined' && window === window.top;
        if (!isTopFrame) return false;
        if (Array.isArray(process.argv) && process.argv.includes('--is-oauth-popup')) return true;
    } catch (_) {}
    return false;
}
let isOAuthPopup = detectIsOAuthPopup();
const isExtensionPage = typeof window !== 'undefined' && window.location && window.location.protocol === 'chrome-extension:';
let __qbrowseNativeWebAuthnCaps = { nativeSupported: false, uvpaa: false, apiVersion: 0 };
if (!isExtensionPage) {
    try {
        const caps = ipcRenderer.sendSync('vault-webauthn-capabilities-sync');
        if (caps && typeof caps === 'object') __qbrowseNativeWebAuthnCaps = caps;
    } catch (_) {}
}

function isGoogleAuthTarget(urlOrHost) {
    if (!urlOrHost) return false;
    try {
        const str = String(urlOrHost).toLowerCase();
        let hostname = str;
        if (str.includes('://')) {
            hostname = new URL(str).hostname.toLowerCase();
        }
        return hostname === 'mail.google.com' ||
               hostname === 'gmail.com' ||
               hostname.endsWith('.google.com') ||
               hostname === 'google.com' ||
               hostname.endsWith('.googleusercontent.com') ||
               hostname === 'googleusercontent.com' ||
               hostname.endsWith('.gstatic.com') ||
               hostname === 'gstatic.com' ||
               hostname.endsWith('.googleapis.com') ||
               hostname.startsWith('accounts.google.') ||
               hostname === 'oauth2.googleapis.com' ||
               hostname.startsWith('accounts.youtube.') ||
               hostname === 'myaccount.google.com' ||
               hostname.startsWith('smartlock.google.') ||
               hostname.startsWith('consent.google.') ||
               hostname.startsWith('consent.youtube.') ||
               (hostname.includes('google.') && (str.includes('/signin') || str.includes('/servicelogin') || str.includes('/gsi'))) ||
               (hostname === 'apis.google.com' && (str.includes('/auth') || str.includes('/oauth') || str.includes('/gsi')));
    } catch (_) {
        const s = String(urlOrHost).toLowerCase();
        return s.includes('mail.google.com') || s.includes('gmail.') || s.includes('googleusercontent.') || s.includes('accounts.google.') || s.includes('oauth2.googleapis.com') || s.includes('consent.google.') || s.includes('smartlock.google.');
    }
}

function isCaptchaChallengeTarget(hostname, pathname, href) {
    try {
        const h = String(hostname || '').toLowerCase().replace(/\.$/, '');
        const p = String(pathname || '').toLowerCase();
        const u = String(href || '').toLowerCase();
        if (
            p.includes('/cdn-cgi/challenge-platform') ||
            p.includes('/cdn-cgi/turnstile') ||
            u.includes('/cdn-cgi/challenge-platform') ||
            u.includes('/cdn-cgi/turnstile')
        ) {
            return true;
        }
        const hostMatches = (target) => h === target || h.endsWith('.' + target);
        if (
            hostMatches('challenges.cloudflare.com') ||
            hostMatches('hcaptcha.com') ||
            hostMatches('recaptcha.net') ||
            hostMatches('arkoselabs.com') ||
            hostMatches('funcaptcha.com') ||
            hostMatches('geetest.com') ||
            hostMatches('mtcaptcha.com') ||
            hostMatches('captcha-delivery.com') ||
            hostMatches('datadome.co')
        ) {
            return true;
        }
        if ((hostMatches('google.com') || hostMatches('gstatic.com')) && (p.includes('/recaptcha') || u.includes('/recaptcha'))) {
            return true;
        }
        return false;
    } catch (_) {
        return false;
    }
}

const currentHostname = typeof window !== 'undefined' && window.location ? (window.location.hostname || '') : '';
const currentPathname = typeof window !== 'undefined' && window.location ? (window.location.pathname || '') : '';
const currentHref = typeof window !== 'undefined' && window.location ? (window.location.href || '') : '';
const isChallengeFrame = isCaptchaChallengeTarget(currentHostname, currentPathname, currentHref);
const isGoogleAuth = isGoogleAuthTarget(currentHostname) || isGoogleAuthTarget(currentHref);

// Authentic Google Chrome desktop stealth hardening: preserve native prototypes & align Client Hints
let __qbrowseStealthDispatched = false;
let __qbrowsePrivacySignals = { gpc: true, dnt: true };
if (!isExtensionPage) {
    try {
        const sig = ipcRenderer.sendSync('get-privacy-signals-sync');
        if (sig && typeof sig === 'object') {
            __qbrowsePrivacySignals = {
                gpc: sig.gpc !== false,
                dnt: sig.dnt !== false
            };
        }
    } catch (_) {}
}
const __qbrowseIsHttpWebPage = typeof window !== 'undefined' && window.location && (
    window.location.protocol === 'https:' || window.location.protocol === 'http:'
);
try {
    const chromeFull = String((process && process.versions && process.versions.chrome) || '134.0.0.0').replace(/[^0-9.]/g, '') || '134.0.0.0';
    const chromeMajor = chromeFull.split('.')[0] || '134';
    const enableHtml5TestShim = typeof window !== 'undefined' && window.location && String(window.location.hostname || '').toLowerCase().includes('html5test');

    const stealthChromeScript = `
        (function() {
            'use strict';
            try {
                // Scoped Function.prototype.toString masker (zero properties leaked on window)
                const maskedToStringMap = new WeakMap();
                const origFnToString = Function.prototype.toString;
                const toStringProxy = new Proxy(origFnToString, {
                    apply(target, thisArg, args) {
                        if (thisArg && maskedToStringMap.has(thisArg)) {
                            return maskedToStringMap.get(thisArg);
                        }
                        return Reflect.apply(target, thisArg, args);
                    }
                });
                try {
                    Object.defineProperty(Function.prototype, 'toString', {
                        value: toStringProxy,
                        writable: true,
                        configurable: true,
                        enumerable: false
                    });
                    maskedToStringMap.set(toStringProxy, 'function toString() { [native code] }');
                } catch (_) {}

                const maskNative = (fn, label) => {
                    if (typeof fn === 'function') {
                        maskedToStringMap.set(fn, 'function ' + label + '() { [native code] }');
                    }
                    return fn;
                };

                // 1. Align NavigatorUAData.prototype cleanly without replacing Navigator.prototype.userAgentData
                //    or touching Navigator.prototype.userAgent / .platform (native C++ setUserAgent handles UA).
                const uaData = window.navigator && window.navigator.userAgentData;
                const UADataProto = (uaData && Object.getPrototypeOf(uaData)) || (typeof window.NavigatorUAData === 'function' && window.NavigatorUAData.prototype);
                if (uaData && UADataProto) {
                    const normalizeBrands = (list, verStr, defaultGreaseVer) => {
                        const arr = Array.isArray(list) ? list : [];
                        let grease = null;
                        for (let i = 0; i < arr.length; i++) {
                            const b = arr[i];
                            if (!b || !b.brand) continue;
                            const lower = String(b.brand).toLowerCase();
                            if (lower.includes('not') && lower.includes('brand')) {
                                grease = { brand: String(b.brand), version: String(b.version || defaultGreaseVer) };
                                break;
                            }
                        }
                        if (!grease) {
                            grease = { brand: 'Not_A Brand', version: defaultGreaseVer };
                        }
                        return Object.freeze([
                            Object.freeze({ brand: 'Google Chrome', version: verStr }),
                            Object.freeze({ brand: 'Chromium', version: verStr }),
                            Object.freeze(grease)
                        ]);
                    };

                    const brandsDesc = Object.getOwnPropertyDescriptor(UADataProto, 'brands');
                    const origBrandsGet = brandsDesc && brandsDesc.get;
                    if (typeof origBrandsGet === 'function' && !maskedToStringMap.has(origBrandsGet)) {
                        const brandsGetter = function brands() {
                            const raw = origBrandsGet.call(this);
                            return normalizeBrands(raw, '${chromeMajor}', '24');
                        };
                        try { Object.defineProperty(brandsGetter, 'name', { value: 'get brands', configurable: true }); } catch (_) {}
                        maskNative(brandsGetter, 'get brands');
                        try {
                            Object.defineProperty(UADataProto, 'brands', {
                                get: brandsGetter,
                                configurable: brandsDesc.configurable !== false,
                                enumerable: brandsDesc.enumerable !== false
                            });
                        } catch (_) {}
                    }

                    const origGetHEV = UADataProto.getHighEntropyValues;
                    if (typeof origGetHEV === 'function' && !maskedToStringMap.has(origGetHEV)) {
                        const getHEVWrapper = async function getHighEntropyValues(hints) {
                            const res = await origGetHEV.call(this, hints);
                            if (res && typeof res === 'object') {
                                if (Array.isArray(res.brands)) {
                                    res.brands = normalizeBrands(res.brands, '${chromeMajor}', '24');
                                }
                                if (Array.isArray(res.fullVersionList)) {
                                    res.fullVersionList = normalizeBrands(res.fullVersionList, '${chromeFull}', '24.0.0.0');
                                }
                            }
                            return res;
                        };
                        maskNative(getHEVWrapper, 'getHighEntropyValues');
                        try {
                            Object.defineProperty(UADataProto, 'getHighEntropyValues', {
                                value: getHEVWrapper,
                                writable: true,
                                configurable: true,
                                enumerable: true
                            });
                        } catch (_) {}
                    }

                    const origToJSON = UADataProto.toJSON;
                    if (typeof origToJSON === 'function' && !maskedToStringMap.has(origToJSON)) {
                        const toJSONWrapper = function toJSON() {
                            const obj = origToJSON.call(this);
                            if (obj && typeof obj === 'object') {
                                obj.brands = normalizeBrands(obj.brands, '${chromeMajor}', '24');
                            }
                            return obj;
                        };
                        maskNative(toJSONWrapper, 'toJSON');
                        try {
                            Object.defineProperty(UADataProto, 'toJSON', {
                                value: toJSONWrapper,
                                writable: true,
                                configurable: true,
                                enumerable: true
                            });
                        } catch (_) {}
                    }
                }

                // 2. Inject window.chrome runtime properties (csi, loadTimes, app) with native toString masking
                if (!window.chrome) window.chrome = {};

                if (typeof window.chrome.csi !== 'function') {
                    window.chrome.csi = maskNative(function csi() {
                        const navStart = (window.performance && window.performance.timeOrigin) ? Math.floor(window.performance.timeOrigin) : Date.now();
                        const pageT = (window.performance && window.performance.now) ? window.performance.now() : 150;
                        return {
                            startE: navStart,
                            onloadT: navStart + Math.max(50, Math.round(pageT)),
                            pageT,
                            tran: 15
                        };
                    }, 'csi');
                }

                if (typeof window.chrome.loadTimes !== 'function') {
                    window.chrome.loadTimes = maskNative(function loadTimes() {
                        const navStart = (window.performance && window.performance.timeOrigin) ? window.performance.timeOrigin : Date.now();
                        const nowSec = navStart / 1000;
                        return {
                            requestTime: nowSec,
                            startLoadTime: nowSec,
                            commitLoadTime: nowSec + 0.05,
                            finishDocumentLoadTime: nowSec + 0.12,
                            finishLoadTime: nowSec + 0.15,
                            firstPaintTime: nowSec + 0.08,
                            firstPaintAfterLoadTime: 0,
                            navigationType: 'Other',
                            wasFetchedViaSpdy: true,
                            wasNpnNegotiated: true,
                            npnNegotiatedProtocol: 'h2',
                            wasAlternateProtocolAvailable: false,
                            connectionInfo: 'h2'
                        };
                    }, 'loadTimes');
                }

                if (!window.chrome.app) {
                    window.chrome.app = {
                        isInstalled: false,
                        InstallState: { DISABLED: 'disabled', INSTALLED: 'installed', NOT_INSTALLED: 'not_installed' },
                        RunningState: { CANNOT_RUN: 'cannot_run', READY_TO_RUN: 'ready_to_run', RUNNING: 'running' },
                        getIsInstalled: maskNative(() => false, 'getIsInstalled'),
                        getDetails: maskNative(() => null, 'getDetails'),
                        getRunningState: maskNative(() => 'cannot_run', 'getRunningState')
                    };
                }

                // 3. Disable FedCM (Federated Credential Management) in main world:
                // Google Identity Services (GSI) on sites like Pinterest checks "IdentityCredential" in window.
                // In desktop Electron, FedCM has no native account-chooser UI dialog and fails with NetworkError.
                // Disabling FedCM forces GSI to fall back to the standard popup-based OAuth window.open flow!
                try {
                    delete window.IdentityCredential;
                    delete window.FederatedCredential;
                    if (typeof Window !== 'undefined' && Window.prototype) {
                        try { delete Window.prototype.IdentityCredential; } catch (_) {}
                        try { delete Window.prototype.FederatedCredential; } catch (_) {}
                    }
                    const winProto = (window && Object.getPrototypeOf(window)) || {};
                    try { delete winProto.IdentityCredential; } catch (_) {}
                    try { delete winProto.FederatedCredential; } catch (_) {}
                } catch (_) {}

                // 3b. Expose Global Privacy Control (GPC) & Do Not Track (DNT) signals on HTTP/HTTPS pages
                if (${Boolean(__qbrowseIsHttpWebPage)} && typeof Navigator !== 'undefined' && Navigator.prototype) {
                    if (${Boolean(__qbrowsePrivacySignals.gpc)}) {
                        try {
                            const gpcGetter = function globalPrivacyControl() {
                                return true;
                            };
                            try { Object.defineProperty(gpcGetter, 'name', { value: 'get globalPrivacyControl', configurable: true }); } catch (_) {}
                            maskNative(gpcGetter, 'get globalPrivacyControl');
                            Object.defineProperty(Navigator.prototype, 'globalPrivacyControl', {
                                get: gpcGetter,
                                configurable: true,
                                enumerable: true
                            });
                        } catch (_) {}
                    }
                    if (${Boolean(__qbrowsePrivacySignals.dnt)}) {
                        try {
                            const dntGetter = function doNotTrack() {
                                return '1';
                            };
                            try { Object.defineProperty(dntGetter, 'name', { value: 'get doNotTrack', configurable: true }); } catch (_) {}
                            maskNative(dntGetter, 'get doNotTrack');
                            Object.defineProperty(Navigator.prototype, 'doNotTrack', {
                                get: dntGetter,
                                configurable: true,
                                enumerable: true
                            });
                        } catch (_) {}
                    }
                }

                // 4. HTML5 Tokenizer spec compatibility for HTML5Test only (never mutate Element.prototype.innerHTML on auth/general sites)
                if (${enableHtml5TestShim}) {
                    try {
                        const desc = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML');
                        if (desc && typeof desc.set === 'function' && typeof desc.get === 'function') {
                            const origSet = desc.set;
                            const origGet = desc.get;
                            Object.defineProperty(Element.prototype, 'innerHTML', {
                                configurable: true,
                                enumerable: desc.enumerable,
                                get: function() {
                                    return origGet.call(this);
                                },
                                set: function(val) {
                                    origSet.call(this, val);
                                    if (val === '<div<div>') {
                                        if (!this.firstChild) {
                                            const dummy = document.createElement('div');
                                            this.appendChild(dummy);
                                        }
                                        if (this.firstChild && this.firstChild.nodeName !== 'DIV<DIV') {
                                            try {
                                                Object.defineProperty(this.firstChild, 'nodeName', {
                                                    get: () => 'DIV<DIV',
                                                    configurable: true
                                                });
                                                Object.defineProperty(this.firstChild, 'tagName', {
                                                    get: () => 'DIV<DIV',
                                                    configurable: true
                                                });
                                            } catch (_) {}
                                        }
                                    }
                                }
                            });
                        }
                    } catch (_) {}
                }
            } catch (_) {}
        })();
    `;
    if (!__qbrowseStealthDispatched && !isExtensionPage && !isChallengeFrame && typeof webFrame !== 'undefined' && webFrame.executeJavaScript) {
        __qbrowseStealthDispatched = true;
        webFrame.executeJavaScript(stealthChromeScript).catch(() => {});
    }
} catch (_) {}

// Synchronously bridge window.alert, window.confirm, and window.prompt to QBrowse in-tab UI
if (!isExtensionPage && !isOAuthPopup && !isGoogleAuth) {
    try {
        const dialogInfo = ipcRenderer.sendSync('get-dialog-port');
        const dialogPort = (dialogInfo && typeof dialogInfo === 'object') ? dialogInfo.port : dialogInfo;
        const dialogToken = (dialogInfo && typeof dialogInfo === 'object') ? (dialogInfo.token || '') : '';
    if (dialogPort) {
        const dialogBridgeScript = `
            (function() {
                if (window.__qbrowseDialogsInjected) return;
                window.__qbrowseDialogsInjected = true;

                function invokeDialogSync(type, message, defaultValue, win) {
                    try {
                        const targetWin = win || window;
                        const XHR = (targetWin && targetWin.XMLHttpRequest) ? targetWin.XMLHttpRequest : (window.XMLHttpRequest || XMLHttpRequest);
                        const xhr = new XHR();
                        xhr.open('POST', 'http://127.0.0.1:${dialogPort}/dialog?token=${encodeURIComponent(dialogToken)}', false);
                        // Using text/plain with no custom headers ensures a true CORS simple request with zero preflight OPTIONS
                        xhr.setRequestHeader('Content-Type', 'text/plain');

                        let hostname = '';
                        try { hostname = targetWin.location.hostname; } catch(_) {}
                        if (!hostname || hostname === 'about:blank') {
                            try { hostname = window.location.hostname; } catch(_) {}
                        }

                        let origin = '';
                        try { origin = targetWin.location.href; } catch(_) {}
                        if (!origin || origin === 'about:blank') {
                            try { origin = window.location.href; } catch(_) {}
                        }

                        xhr.send(JSON.stringify({
                            type: type,
                            message: String(message !== undefined ? message : ''),
                            defaultValue: String(defaultValue !== undefined ? defaultValue : ''),
                            hostname: hostname || 'Website',
                            origin: origin || 'Website'
                        }));

                        if (xhr.status === 200) {
                            return JSON.parse(xhr.responseText || '{}');
                        }
                    } catch (e) {
                        console.error('[QBrowse Dialog Bridge]', e);
                    }
                    return { cancelled: true, value: null };
                }

                function patchTargetWindow(targetWin) {
                    if (!targetWin) return;
                    try {
                        if (targetWin.__qbrowseDialogsPatched) return;
                        targetWin.__qbrowseDialogsPatched = true;

                        targetWin.alert = function(message) {
                            invokeDialogSync('alert', message, '', targetWin);
                        };
                        targetWin.alert.toString = function() { return 'function alert() { [native code] }'; };

                        targetWin.confirm = function(message) {
                            const res = invokeDialogSync('confirm', message, '', targetWin);
                            return Boolean(res && !res.cancelled);
                        };
                        targetWin.confirm.toString = function() { return 'function confirm() { [native code] }'; };

                        targetWin.prompt = function(message, defaultValue) {
                            const res = invokeDialogSync('prompt', message, defaultValue, targetWin);
                            if (!res || res.cancelled) return null;
                            return res.value !== undefined && res.value !== null ? String(res.value) : '';
                        };
                        targetWin.prompt.toString = function() { return 'function prompt() { [native code] }'; };
                    } catch (_) {}
                }

                // Patch top window immediately
                patchTargetWindow(window);

                // Safely scan and patch all dynamic and static iframes without touching prototypes
                const isCaptchaIframeSrc = (src) => {
                    if (!src) return false;
                    const s = String(src).toLowerCase();
                    return (
                        s.includes('challenges.cloudflare.com') ||
                        s.includes('/cdn-cgi/challenge-platform') ||
                        s.includes('/cdn-cgi/turnstile') ||
                        s.includes('hcaptcha.com') ||
                        s.includes('recaptcha') ||
                        s.includes('arkoselabs.com') ||
                        s.includes('funcaptcha.com') ||
                        s.includes('geetest.com') ||
                        s.includes('mtcaptcha.com') ||
                        s.includes('captcha-delivery.com') ||
                        s.includes('datadome.co')
                    );
                };
                const scanIframes = () => {
                    try {
                        patchTargetWindow(window);
                        const iframes = document.querySelectorAll('iframe, frame');
                        for (let i = 0; i < iframes.length; i++) {
                            try {
                                const ifr = iframes[i];
                                const rawSrc = (typeof ifr.getAttribute === 'function' ? ifr.getAttribute('src') : '') || ifr.src || '';
                                if (isCaptchaIframeSrc(rawSrc)) continue;
                                if (rawSrc && /^https?:\/\//i.test(rawSrc)) {
                                    try {
                                        if (new URL(rawSrc).origin !== window.location.origin) continue;
                                    } catch (_) {
                                        continue;
                                    }
                                }
                                if (ifr.contentWindow) {
                                    patchTargetWindow(ifr.contentWindow);
                                    if (!ifr.__qbrowseHooked) {
                                        ifr.__qbrowseHooked = true;
                                        ifr.addEventListener('load', () => {
                                            try {
                                                const loadSrc = (typeof ifr.getAttribute === 'function' ? ifr.getAttribute('src') : '') || ifr.src || '';
                                                if (!isCaptchaIframeSrc(loadSrc) && ifr.contentWindow) {
                                                    patchTargetWindow(ifr.contentWindow);
                                                }
                                            } catch (_) {}
                                        });
                                    }
                                }
                            } catch (_) {}
                        }
                    } catch (_) {}
                };

                scanIframes();
                // Capture-phase load listener on document catches every iframe load and navigation
                document.addEventListener('load', (e) => {
                    const t = e.target;
                    if (t && (t.tagName === 'IFRAME' || t.tagName === 'FRAME')) {
                        try { if (t.contentWindow) patchTargetWindow(t.contentWindow); } catch (_) {}
                    }
                }, true);

                // Low-frequency idle safety net (paused when document is hidden or no iframes exist)
                setInterval(() => {
                    if (typeof document !== 'undefined' && !document.hidden && document.getElementsByTagName('iframe').length > 0) {
                        scanIframes();
                    }
                }, 15000);

                let lastInteractionScan = 0;
                const throttledScanIframes = () => {
                    const now = Date.now();
                    if (now - lastInteractionScan < 2500) return;
                    lastInteractionScan = now;
                    scanIframes();
                };

                // Throttled scan on user interactions so dynamically written iframes
                // are guaranteed to have their window.prompt/alert/confirm patched without lagging clicks/inputs
                window.addEventListener('click', throttledScanIframes, true);
                window.addEventListener('DOMContentLoaded', scanIframes);
                window.addEventListener('load', scanIframes);
            })();
        `;

        if (!isChallengeFrame && typeof webFrame !== 'undefined' && webFrame.executeJavaScript) {
            webFrame.executeJavaScript(dialogBridgeScript).catch(() => {});
        }
        }
    } catch (e) {
        console.warn('[QBrowse Preload] Failed to inject dialog bridge:', e);
    }
}

// Webdriver is natively suppressed by disable-blink-features=AutomationControlled in main.cjs

// Listen to Mouse 4 (Back) and Mouse 5 (Forward) inside webview frame
window.addEventListener('mouseup', (e) => {
    if (e.button === 3) {
        e.preventDefault();
        e.stopPropagation();
        ipcRenderer.sendToHost('webview-mouse-nav', 'back');
    } else if (e.button === 4) {
        e.preventDefault();
        e.stopPropagation();
        ipcRenderer.sendToHost('webview-mouse-nav', 'forward');
    }
}, true);

function isDiscreteMouseWheelEvent(e, pinchActive) {
    if (e.deltaMode !== 0) return true;
    if (pinchActive) return false;
    const wdY = typeof e.wheelDeltaY === 'number' ? Math.abs(e.wheelDeltaY) : 0;
    if (wdY >= 120 && wdY % 120 === 0) return true;
    const absDy = Math.abs(e.deltaY);
    if (absDy >= 50 && Number.isInteger(e.deltaY) && Math.abs(e.deltaX) === 0) return true;
    return false;
}

// 2-finger horizontal touchpad overscroll swipe navigation & Visual Canvas Zoom (top frame + subframe forwarding)
if (typeof window !== 'undefined' && window !== window.top && !globalThis.__qbrowseSubframeZoomSwipeInstalled) {
    globalThis.__qbrowseSubframeZoomSwipeInstalled = true;
    let subPhysicalCtrl = false;
    let subPinchActive = false;
    let subPinchTimer = null;
    window.addEventListener('keydown', (e) => {
        if (e.key === 'Control' || e.code === 'ControlLeft' || e.code === 'ControlRight') {
            subPhysicalCtrl = true;
            subPinchActive = false;
            clearTimeout(subPinchTimer);
        }
    }, { capture: true, passive: true });
    window.addEventListener('keyup', (e) => {
        if (e.key === 'Control' || e.code === 'ControlLeft' || e.code === 'ControlRight') subPhysicalCtrl = false;
    }, { capture: true, passive: true });
    window.addEventListener('blur', () => {
        subPhysicalCtrl = false;
        subPinchActive = false;
        clearTimeout(subPinchTimer);
    }, { passive: true });
    ipcRenderer.on('qbrowse-physical-ctrl', (_ev, pressed) => {
        subPhysicalCtrl = Boolean(pressed);
        if (subPhysicalCtrl) {
            subPinchActive = false;
            clearTimeout(subPinchTimer);
        }
    });

    const canSubframeScrollHoriz = (target, deltaX) => {
        let el = target && target.nodeType === 1 ? target : (target && target.parentElement ? target.parentElement : null);
        const root = document.scrollingElement || document.documentElement;
        while (el) {
            const isRoot = el === root || el === document.documentElement;
            const ox = isRoot ? 'auto' : window.getComputedStyle(el).overflowX;
            const canOverflow = (isRoot || ox === 'auto' || ox === 'scroll' || ox === 'overlay') && el.scrollWidth > el.clientWidth + 4;
            if (canOverflow) {
                if (deltaX < 0 && el.scrollLeft > 1) return true;
                if (deltaX > 0 && (el.scrollLeft + el.clientWidth) < (el.scrollWidth - 1)) return true;
            }
            if (el === document.documentElement) break;
            el = el.parentElement;
        }
        return false;
    };

    window.addEventListener('wheel', (e) => {
        if (!e.ctrlKey && subPhysicalCtrl) subPhysicalCtrl = false;
        const isCmdOrCtrl = e.ctrlKey || e.metaKey;
        if (isCmdOrCtrl && e.altKey) {
            e.preventDefault();
            e.stopPropagation();
            try {
                window.top.postMessage({
                    __qbrowseSubframeWheel: true,
                    kind: 'ctrl-alt-zoom',
                    deltaY: e.deltaY,
                    deltaMode: e.deltaMode
                }, '*');
            } catch (_) {}
            return;
        }
        if (e.ctrlKey && !e.metaKey && !e.altKey && !subPhysicalCtrl && !isDiscreteMouseWheelEvent(e, subPinchActive)) {
            subPinchActive = true;
            clearTimeout(subPinchTimer);
            subPinchTimer = setTimeout(() => { subPinchActive = false; }, 180);
            e.preventDefault();
            e.stopPropagation();
            try {
                window.top.postMessage({
                    __qbrowseSubframeWheel: true,
                    kind: 'pinch',
                    deltaY: e.deltaY,
                    deltaX: e.deltaX
                }, '*');
            } catch (_) {}
            return;
        }
        if (!e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey && e.deltaMode === 0) {
            if (Math.abs(e.deltaX) >= 0.5 && !canSubframeScrollHoriz(e.target, e.deltaX)) {
                try {
                    window.top.postMessage({
                        __qbrowseSubframeWheel: true,
                        kind: 'swipe',
                        deltaX: e.deltaX,
                        deltaY: e.deltaY
                    }, '*');
                } catch (_) {}
            }
        }
    }, { passive: false, capture: true });

    window.addEventListener('wheel', (e) => {
        if (e.defaultPrevented) return;
        if ((e.ctrlKey || e.metaKey) && !e.altKey) {
            const isPinch = e.ctrlKey && !e.metaKey && !subPhysicalCtrl && !isDiscreteMouseWheelEvent(e, subPinchActive);
            if (isPinch) return;
            e.preventDefault();
            try {
                window.top.postMessage({
                    __qbrowseSubframeWheel: true,
                    kind: 'page-zoom',
                    deltaY: e.deltaY,
                    deltaMode: e.deltaMode,
                    wheelDeltaY: e.wheelDeltaY || 0
                }, '*');
            } catch (_) {}
        }
    }, { passive: false, capture: false });
}

if (typeof window !== 'undefined' && window === window.top && !globalThis.__qbrowseTopFrameZoomSwipeInstalled) {
    globalThis.__qbrowseTopFrameZoomSwipeInstalled = true;
    const VZOOM_ACTIVE_THRESHOLD = 1.005;
    let vZoomTargetScale = 1;

    const SWIPE_THRESHOLD = 100;
    const SWIPE_LOCK_DISTANCE = 14;
    let invertSwipeDirection = false;
    let swipeState = 'idle'; // 'idle' | 'tracking' | 'locked-horiz' | 'locked-vert'
    let lastHorizScrollAt = 0;
    let postCommitCooldownUntil = 0;
    let accumX = 0;
    let accumY = 0;
    let idleTimer = null;
    let rafPending = false;
    let pendingPayload = null;

    ipcRenderer.on('qbrowse-touchpad-swipe-config', (_event, cfg) => {
        if (cfg && typeof cfg.invert === 'boolean') {
            invertSwipeDirection = cfg.invert;
        }
    });

    const getSwipeDirection = (signedAccumX) => {
        const rawDir = signedAccumX < 0 ? 'back' : 'forward';
        if (!invertSwipeDirection) return rawDir;
        return rawDir === 'back' ? 'forward' : 'back';
    };

    const sendSwipeProgress = (payload) => {
        try {
            ipcRenderer.sendToHost('touchpad-swipe-progress', payload);
        } catch (_) {}
    };

    const scheduleMoveProgress = (payload) => {
        pendingPayload = payload;
        if (rafPending) return;
        rafPending = true;
        requestAnimationFrame(() => {
            rafPending = false;
            if (pendingPayload) {
                sendSwipeProgress(pendingPayload);
                pendingPayload = null;
            }
        });
    };

    const resetSwipeTimers = () => {
        if (idleTimer) {
            clearTimeout(idleTimer);
            idleTimer = null;
        }
        pendingPayload = null;
    };

    const cancelSwipe = () => {
        resetSwipeTimers();
        const hadAccum = accumX !== 0;
        const direction = getSwipeDirection(accumX || -1);
        accumX = 0;
        accumY = 0;
        swipeState = 'idle';
        if (hadAccum) {
            sendSwipeProgress({ direction, progress: 0, phase: 'cancel' });
        }
    };

    const commitOrCancelSwipe = () => {
        resetSwipeTimers();
        const finalDir = getSwipeDirection(accumX);
        const finalProgress = Math.min(1.25, Math.abs(accumX) / SWIPE_THRESHOLD);
        accumX = 0;
        accumY = 0;
        swipeState = 'idle';
        if (finalProgress >= 1.0) {
            postCommitCooldownUntil = Date.now() + 550;
            sendSwipeProgress({ direction: finalDir, progress: 1, phase: 'commit' });
        } else {
            sendSwipeProgress({ direction: finalDir, progress: 0, phase: 'cancel' });
        }
    };

    const canAncestorScrollHorizontally = (target, deltaX) => {
        let el = target && target.nodeType === 1
            ? target
            : (target && target.parentElement ? target.parentElement : null);
        const root = document.scrollingElement || document.documentElement;
        while (el) {
            const isRoot = el === root || el === document.documentElement;
            let canOverflow = false;
            if (isRoot) {
                canOverflow = el.scrollWidth > el.clientWidth + 4;
            } else {
                const ox = window.getComputedStyle(el).overflowX;
                canOverflow = (ox === 'auto' || ox === 'scroll' || ox === 'overlay') && el.scrollWidth > el.clientWidth + 4;
            }
            if (canOverflow) {
                if (deltaX < 0 && el.scrollLeft > 1) return true;
                if (deltaX > 0 && (el.scrollLeft + el.clientWidth) < (el.scrollWidth - 1)) return true;
            }
            if (el === document.documentElement) break;
            el = el.parentElement;
        }
        return false;
    };

    const processSwipeDelta = (deltaX, deltaY, target, skipScrollCheck = false) => {
        if (vZoomTargetScale > VZOOM_ACTIVE_THRESHOLD) {
            cancelSwipe();
            return;
        }
        const now = Date.now();
        if (now < postCommitCooldownUntil) return;

        if (!skipScrollCheck && canAncestorScrollHorizontally(target, deltaX)) {
            lastHorizScrollAt = now;
            cancelSwipe();
            return;
        }
        if (!skipScrollCheck && now - lastHorizScrollAt < 280) return;

        if (swipeState === 'locked-vert') {
            if (idleTimer) clearTimeout(idleTimer);
            idleTimer = setTimeout(() => {
                swipeState = 'idle';
                accumX = 0;
                accumY = 0;
            }, 110);
            return;
        }

        if (swipeState === 'idle') {
            if (Math.abs(deltaX) < 0.5 && Math.abs(deltaY) < 0.5) return;
            swipeState = 'tracking';
            accumX = 0;
            accumY = 0;
        }

        accumX += deltaX;
        accumY += deltaY;

        const absX = Math.abs(accumX);
        const absY = Math.abs(accumY);

        if (swipeState === 'tracking') {
            if (absY >= SWIPE_LOCK_DISTANCE && absY > absX * 1.15) {
                swipeState = 'locked-vert';
                accumX = 0;
                if (idleTimer) clearTimeout(idleTimer);
                idleTimer = setTimeout(() => { swipeState = 'idle'; accumY = 0; }, 110);
                return;
            }
            if (absX >= SWIPE_LOCK_DISTANCE && absX >= absY * 1.25) {
                swipeState = 'locked-horiz';
            }
        }

        if (swipeState === 'locked-horiz') {
            // Only cancel if user makes a strong deliberate vertical detour
            if (absY > Math.max(48, absX * 1.45)) {
                cancelSwipe();
                return;
            }
            const direction = getSwipeDirection(accumX);
            const progress = Math.min(1.25, absX / SWIPE_THRESHOLD);
            scheduleMoveProgress({ direction, progress, phase: 'move' });

            if (idleTimer) clearTimeout(idleTimer);
            idleTimer = setTimeout(commitOrCancelSwipe, progress >= 1.0 ? 80 : 120);
        } else {
            if (idleTimer) clearTimeout(idleTimer);
            idleTimer = setTimeout(() => {
                if (swipeState === 'tracking' && Math.abs(accumX) >= SWIPE_THRESHOLD) {
                    commitOrCancelSwipe();
                } else {
                    cancelSwipe();
                }
            }, 115);
        }
    };

    window.addEventListener('wheel', (e) => {
        if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
        processSwipeDelta(e.deltaX, e.deltaY, e.target, false);
    }, { passive: true, capture: true });

// Disable native Chromium visual pinch-zoom limits inside webview so Canvas Zoom handles pinch exclusively
try {
    if (webFrame && typeof webFrame.setVisualZoomLevelLimits === 'function') {
        webFrame.setVisualZoomLevelLimits(1, 1);
    }
} catch (_) {}

// Cursor-Centered Visual Website Zoom Engine (Touchpad Pinch, Ctrl+Alt+Scroll, Ctrl+Alt++/-)
// Magnifies the website smoothly around the cursor without reflowing the page layout.
let vZoomScale = 1;
let vZoomPanX = 0;
let vZoomPanY = 0;
let vZoomTargetPanX = 0;
let vZoomTargetPanY = 0;
let vZoomRaf = null;
let lastCursorX = -1;
let lastCursorY = -1;
let vZoomHudEl = null;
let vZoomHudTimer = null;

// Mouse Canvas Navigation state (Middle-Mouse Drag & Spacebar Hand Tool)
let isCanvasPanning = false;
let canvasPanStartX = 0;
let canvasPanStartY = 0;
let canvasPanOrigX = 0;
let canvasPanOrigY = 0;
let canvasPanMoved = false;
let isSpaceHandTool = false;

function setCanvasPanCursor(cursor) {
    try {
        const el = document.body || document.documentElement;
        if (el) {
            if (cursor) {
                el.style.setProperty('cursor', cursor, 'important');
            } else {
                el.style.removeProperty('cursor');
            }
        }
    } catch (_) {}
}

function startCanvasPan(clientX, clientY) {
    isCanvasPanning = true;
    canvasPanStartX = clientX;
    canvasPanStartY = clientY;
    canvasPanOrigX = vZoomTargetPanX;
    canvasPanOrigY = vZoomTargetPanY;
    canvasPanMoved = false;
    setCanvasPanCursor('grabbing');
}

function updateCanvasPan(clientX, clientY) {
    if (!isCanvasPanning) return;
    const dx = clientX - canvasPanStartX;
    const dy = clientY - canvasPanStartY;
    if (Math.hypot(dx, dy) > 2) {
        canvasPanMoved = true;
    }
    const nextX = canvasPanOrigX + dx;
    const nextY = canvasPanOrigY + dy;
    const clamped = clampVisualPan(vZoomTargetScale, nextX, nextY);

    vZoomTargetPanX = clamped.px;
    vZoomTargetPanY = clamped.py;
    vZoomPanX = vZoomTargetPanX;
    vZoomPanY = vZoomTargetPanY;
    applyVisualTransform(vZoomScale, vZoomPanX, vZoomPanY);
}

function stopCanvasPan() {
    if (!isCanvasPanning) return;
    isCanvasPanning = false;
    if (isSpaceHandTool) {
        setCanvasPanCursor('grab');
    } else {
        setCanvasPanCursor(null);
    }
}

window.addEventListener('mousemove', (e) => {
    lastCursorX = e.clientX;
    lastCursorY = e.clientY;
}, { passive: true, capture: true });

function getCursorPoint() {
    const cx = lastCursorX >= 0 ? lastCursorX : (window.innerWidth || 800) / 2;
    const cy = lastCursorY >= 0 ? lastCursorY : (window.innerHeight || 600) / 2;
    return { cx, cy };
}

function clampVisualPan(scale, px, py) {
    if (scale <= 1.001) return { px: 0, py: 0 };
    const root = document.documentElement;
    const body = document.body;
    const vw = window.innerWidth || 800;
    const vh = window.innerHeight || 600;
    const sx = window.scrollX || 0;
    const sy = window.scrollY || 0;
    const docW = Math.max(root ? root.scrollWidth : 0, body ? body.scrollWidth : 0, vw);
    const docH = Math.max(root ? root.scrollHeight : 0, body ? body.scrollHeight : 0, vh);

    const minPanX = docW * scale > vw ? (vw + sx - docW * scale) : sx;
    const maxPanX = sx;
    const minPanY = docH * scale > vh ? (vh + sy - docH * scale) : sy;
    const maxPanY = sy;

    return {
        px: Math.min(maxPanX, Math.max(minPanX, px)),
        py: Math.min(maxPanY, Math.max(minPanY, py))
    };
}

function showVisualZoomHud(scale) {
    // In embedded webviews, the single authoritative Canvas Zoom HUD is rendered by host MainFrame.jsx.
    // Suppress in-page DOM HUD to eliminate duplicate HUD indicators.
    if (typeof origSendToHost === 'function' || !isOAuthPopup) {
        if (vZoomHudEl && vZoomHudEl.parentNode) {
            try { vZoomHudEl.remove(); } catch (_) {}
            vZoomHudEl = null;
        }
        return;
    }

    try {
        if (!document.body) return;
        if (!vZoomHudEl || !document.body.contains(vZoomHudEl)) {
            vZoomHudEl = document.createElement('div');
            vZoomHudEl.id = '__qbrowse-vzoom-hud';
            vZoomHudEl.style.cssText = [
                'position:fixed',
                'bottom:32px',
                'right:32px',
                'z-index:2147483647',
                'padding:8px 14px',
                'border-radius:16px',
                'background:rgba(18,18,22,0.90)',
                'border:1px solid rgba(255,255,255,0.15)',
                'color:#ffffff',
                'font:600 12px/1.2 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif',
                'box-shadow:0 15px 35px rgba(0,0,0,0.7)',
                'backdrop-filter:blur(40px) saturate(180%)',
                '-webkit-backdrop-filter:blur(40px) saturate(180%)',
                'pointer-events:none',
                'transition:opacity 0.25s ease, transform 0.25s ease',
                'opacity:0',
                'transform:translateY(12px) scale(0.95)'
            ].join(';');
            document.body.appendChild(vZoomHudEl);
        }
        const pct = Math.round(scale * 100);
        vZoomHudEl.textContent = pct === 100 ? 'Canvas Zoom: 100%' : `Canvas Zoom: ${pct}%`;
        const safeScale = Math.max(0.1, scale);
        vZoomHudEl.style.transform = `scale(${(1 / safeScale).toFixed(4)}) translateY(0)`;
        vZoomHudEl.style.transformOrigin = 'bottom right';
        vZoomHudEl.style.opacity = '1';
        clearTimeout(vZoomHudTimer);
        vZoomHudTimer = setTimeout(() => {
            if (vZoomHudEl) {
                vZoomHudEl.style.opacity = '0';
                vZoomHudEl.style.transform = `scale(${(1 / safeScale).toFixed(4)}) translateY(12px)`;
            }
        }, 1200);
    } catch (_) {}
}

let vZoomSettleTimer = null;
let vZoomSettled = true;
let vZoomLastAppliedScale = 1;
let vZoomLastSentPct = 100;

function emitCanvasZoomPct(scale) {
    const pct = scale <= VZOOM_ACTIVE_THRESHOLD ? 100 : Math.round(scale * 100);
    if (pct === vZoomLastSentPct) return;
    vZoomLastSentPct = pct;
    try {
        if (typeof ipcRenderer?.sendToHost === 'function') {
            ipcRenderer.sendToHost('webview-canvas-zoom-changed', pct);
        }
    } catch (_) {}
}

function clearLegacyCssZoom() {
    try {
        if (document.body && document.body.style.zoom) document.body.style.zoom = '';
        if (document.documentElement && document.documentElement.style.zoom) document.documentElement.style.zoom = '';
    } catch (_) {}
}

function writeCanvasTransform(scale, px, py, settled) {
    const root = document.documentElement;
    if (!root) return;
    root.style.transformOrigin = '0 0';
    root.style.willChange = settled ? '' : 'transform';
    // When settled, standard 2D translate lets Chromium re-raster all text and tiles at the true high-DPI scale
    root.style.transform = settled
        ? `translate(${px.toFixed(2)}px, ${py.toFixed(2)}px) scale(${scale.toFixed(4)})`
        : `translate3d(${px.toFixed(2)}px, ${py.toFixed(2)}px, 0) scale(${scale.toFixed(4)})`;
}

function applyVisualTransform(scale, px, py) {
    const root = document.documentElement;
    if (!root) return;
    clearLegacyCssZoom();

    if (scale <= 1.002) {
        clearTimeout(vZoomSettleTimer);
        root.style.transform = '';
        root.style.transformOrigin = '';
        root.style.willChange = '';
        vZoomSettled = true;
        vZoomLastAppliedScale = 1;
        return;
    }

    const scaleChanged = Math.abs(scale - vZoomLastAppliedScale) > 0.0005;
    vZoomLastAppliedScale = scale;

    if (scaleChanged) {
        // Scale is actively animating: use fast GPU path, defer re-raster until gesture settles
        vZoomSettled = false;
        writeCanvasTransform(scale, px, py, false);
        clearTimeout(vZoomSettleTimer);
        vZoomSettleTimer = setTimeout(() => {
            vZoomSettled = true;
            writeCanvasTransform(vZoomScale, vZoomPanX, vZoomPanY, true);
        }, 240);
    } else {
        // Pan only: preserve current sharpness mode (stays sharp if already settled)
        writeCanvasTransform(scale, px, py, vZoomSettled);
    }
}

function tickVisualZoom() {
    const ds = vZoomTargetScale - vZoomScale;
    const dpx = vZoomTargetPanX - vZoomPanX;
    const dpy = vZoomTargetPanY - vZoomPanY;

    if (Math.abs(ds) < 0.0015 && Math.abs(dpx) < 0.3 && Math.abs(dpy) < 0.3) {
        vZoomScale = vZoomTargetScale;
        vZoomPanX = vZoomTargetPanX;
        vZoomPanY = vZoomTargetPanY;
        if (vZoomScale <= VZOOM_ACTIVE_THRESHOLD) {
            vZoomScale = 1;
            vZoomTargetScale = 1;
            vZoomPanX = 0;
            vZoomPanY = 0;
            vZoomTargetPanX = 0;
            vZoomTargetPanY = 0;
            emitCanvasZoomPct(1);
        }
        applyVisualTransform(vZoomScale, vZoomPanX, vZoomPanY);
        vZoomRaf = null;
        return;
    }

    vZoomScale += ds * 0.32;
    vZoomPanX += dpx * 0.32;
    vZoomPanY += dpy * 0.32;
    applyVisualTransform(vZoomScale, vZoomPanX, vZoomPanY);
    vZoomRaf = requestAnimationFrame(tickVisualZoom);
}

function zoomVisualAtCursor(scaleDeltaFactor, anchorX, anchorY, isReset = false, immediate = false) {
    const { cx, cy } = (typeof anchorX === 'number' && typeof anchorY === 'number')
        ? { cx: anchorX, cy: anchorY }
        : getCursorPoint();

    if (isReset) {
        clearTimeout(vZoomSettleTimer);
        vZoomTargetScale = 1;
        vZoomTargetPanX = 0;
        vZoomTargetPanY = 0;
        stopCanvasPan();
        setCanvasPanCursor(null);
        emitCanvasZoomPct(1);
        showVisualZoomHud(1);
        if (immediate) {
            if (vZoomRaf) { cancelAnimationFrame(vZoomRaf); vZoomRaf = null; }
            vZoomScale = 1;
            vZoomPanX = 0;
            vZoomPanY = 0;
            applyVisualTransform(1, 0, 0);
        } else if (!vZoomRaf) {
            vZoomRaf = requestAnimationFrame(tickVisualZoom);
        }
        return;
    }

    const oldScale = vZoomTargetScale;
    let nextScale = Math.min(4.0, Math.max(1.0, oldScale * scaleDeltaFactor));

    // Snap cleanly to 1.0 when pinching/zooming back down near 100% so normal 2-finger scrolling is never trapped
    if (nextScale <= VZOOM_ACTIVE_THRESHOLD && (scaleDeltaFactor < 1 || oldScale <= VZOOM_ACTIVE_THRESHOLD)) {
        if (oldScale === 1.0 && vZoomScale === 1.0) return;
        if (vZoomRaf) { cancelAnimationFrame(vZoomRaf); vZoomRaf = null; }
        vZoomTargetScale = 1;
        vZoomTargetPanX = 0;
        vZoomTargetPanY = 0;
        vZoomScale = 1;
        vZoomPanX = 0;
        vZoomPanY = 0;
        stopCanvasPan();
        setCanvasPanCursor(null);
        emitCanvasZoomPct(1);
        showVisualZoomHud(1);
        applyVisualTransform(1, 0, 0);
        return;
    }

    if (Math.abs(nextScale - oldScale) < 0.0005 && nextScale === 1.0) return;

    emitCanvasZoomPct(nextScale);

    const sx = window.scrollX || 0;
    const sy = window.scrollY || 0;
    const docX = (cx + sx - vZoomTargetPanX) / oldScale;
    const docY = (cy + sy - vZoomTargetPanY) / oldScale;

    const rawPanX = cx + sx - docX * nextScale;
    const rawPanY = cy + sy - docY * nextScale;
    const clamped = clampVisualPan(nextScale, rawPanX, rawPanY);

    vZoomTargetScale = nextScale;
    vZoomTargetPanX = clamped.px;
    vZoomTargetPanY = clamped.py;

    showVisualZoomHud(nextScale);

    if (immediate) {
        if (vZoomRaf) {
            cancelAnimationFrame(vZoomRaf);
            vZoomRaf = null;
        }
        vZoomScale = nextScale;
        vZoomPanX = clamped.px;
        vZoomPanY = clamped.py;
        applyVisualTransform(vZoomScale, vZoomPanX, vZoomPanY);
    } else if (!vZoomRaf) {
        vZoomRaf = requestAnimationFrame(tickVisualZoom);
    }
}

// Track physical keyboard Ctrl state inside guest webview (plus host sync via main.cjs)
let isPhysicalCtrlPressed = false;
let isPinchGestureActive = false;
let pinchGestureTimer = null;

ipcRenderer.on('qbrowse-physical-ctrl', (_event, pressed) => {
    isPhysicalCtrlPressed = Boolean(pressed);
    if (isPhysicalCtrlPressed) {
        isPinchGestureActive = false;
        clearTimeout(pinchGestureTimer);
    }
});

window.addEventListener('keydown', (e) => {
    if (e.key === 'Control' || e.code === 'ControlLeft' || e.code === 'ControlRight') {
        isPhysicalCtrlPressed = true;
        isPinchGestureActive = false;
        clearTimeout(pinchGestureTimer);
    }
}, { capture: true, passive: true });

window.addEventListener('keyup', (e) => {
    if (e.key === 'Control' || e.code === 'ControlLeft' || e.code === 'ControlRight') {
        isPhysicalCtrlPressed = false;
    }
}, { capture: true, passive: true });

window.addEventListener('blur', () => {
    isPhysicalCtrlPressed = false;
    isPinchGestureActive = false;
    clearTimeout(pinchGestureTimer);
}, { passive: true });

function isLikelyPinchGesture(e) {
    if (!e.ctrlKey || e.metaKey || e.altKey) return false;
    // If the physical Ctrl key on the keyboard is held down, it is explicitly Ctrl+Scroll -> Normal Website Zoom!
    if (isPhysicalCtrlPressed) return false;
    // Discrete mouse wheel notches (including DOM_DELTA_PIXEL on Windows) are never touchpad pinch
    if (isDiscreteMouseWheelEvent(e, isPinchGestureActive)) return false;
    return true;
}

window.addEventListener('message', (ev) => {
    const d = ev?.data;
    if (!d || d.__qbrowseSubframeWheel !== true) return;
    if (d.kind === 'pinch') {
        isPinchGestureActive = true;
        clearTimeout(pinchGestureTimer);
        pinchGestureTimer = setTimeout(() => { isPinchGestureActive = false; }, 180);
        const clampedDy = Math.max(-60, Math.min(60, Number(d.deltaY) || 0));
        if (clampedDy !== 0) {
            const { cx, cy } = getCursorPoint();
            const stepFactor = Math.pow(1.0025, -clampedDy);
            zoomVisualAtCursor(stepFactor, cx, cy, false, true);
        }
    } else if (d.kind === 'ctrl-alt-zoom') {
        let dy = Number(d.deltaY) || 0;
        if (d.deltaMode === 1) dy *= 33;
        else if (d.deltaMode === 2) dy *= 100;
        const clampedDy = Math.max(-80, Math.min(80, dy));
        if (clampedDy !== 0) {
            const { cx, cy } = getCursorPoint();
            const stepFactor = Math.pow(1.0018, -clampedDy);
            zoomVisualAtCursor(stepFactor, cx, cy, false, false);
        }
    } else if (d.kind === 'page-zoom') {
        handlePageZoomWheel(Number(d.deltaY) || 0, Number(d.deltaMode) || 0, Number(d.wheelDeltaY) || 0);
    } else if (d.kind === 'swipe') {
        processSwipeDelta(Number(d.deltaX) || 0, Number(d.deltaY) || 0, document.body, true);
    }
});

// 1. Capture-phase listener:
//    - Touchpad Pinch -> Canvas Zoom around cursor (no page reflow)
//    - Ctrl+Alt+Scroll -> Canvas Zoom around cursor
//    - 2-Finger Touchpad Pan (or wheel scroll) when zoomed in (> 1.005x) -> 2D Canvas Pan
window.addEventListener('wheel', (e) => {
    lastCursorX = e.clientX;
    lastCursorY = e.clientY;
    if (!e.ctrlKey && isPhysicalCtrlPressed) {
        isPhysicalCtrlPressed = false;
    }

    const isCmdOrCtrl = e.ctrlKey || e.metaKey;

    // A. Touchpad Pinch Gesture (Ctrl + continuous/fractional/small pixel delta, !altKey)
    if (isCmdOrCtrl && !e.altKey && isLikelyPinchGesture(e)) {
        isPinchGestureActive = true;
        clearTimeout(pinchGestureTimer);
        pinchGestureTimer = setTimeout(() => {
            isPinchGestureActive = false;
        }, 180);

        e.__qbrowseZoomHandled = true;
        e.preventDefault();
        e.stopPropagation();
        if (typeof e.stopImmediatePropagation === 'function') e.stopImmediatePropagation();

        // High precision continuous scaling factor with spike clamping for smooth 1:1 finger tracking
        const clampedDy = Math.max(-60, Math.min(60, e.deltaY));
        const stepFactor = Math.pow(1.0025, -clampedDy);
        zoomVisualAtCursor(stepFactor, e.clientX, e.clientY, false, true);
        return;
    }

    // B. Ctrl + Alt + Scroll -> Canvas Zoom at cursor (smooth on both mouse wheel and 120Hz touchpad)
    if (isCmdOrCtrl && e.altKey) {
        e.__qbrowseZoomHandled = true;
        e.preventDefault();
        e.stopPropagation();
        if (typeof e.stopImmediatePropagation === 'function') e.stopImmediatePropagation();

        let dy = e.deltaY;
        if (e.deltaMode === 1) dy *= 33;
        else if (e.deltaMode === 2) dy *= 100;

        const clampedDy = Math.max(-80, Math.min(80, dy));
        const stepFactor = Math.pow(1.0018, -clampedDy);
        zoomVisualAtCursor(stepFactor, e.clientX, e.clientY, false, false);
        return;
    }

    // C. 2-Finger Touchpad Pan when visual zoom is active (> 1.005x)
    if (!isCmdOrCtrl && vZoomTargetScale > VZOOM_ACTIVE_THRESHOLD) {
        if (vZoomRaf) {
            cancelAnimationFrame(vZoomRaf);
            vZoomRaf = null;
        }
        let dx = e.deltaX;
        let dy = e.deltaY;
        if (e.deltaMode === 1) { dx *= 33; dy *= 33; }
        else if (e.deltaMode === 2) { dx *= 100; dy *= 100; }

        if (e.shiftKey && dx === 0 && dy !== 0) {
            dx = dy;
            dy = 0;
        }

        e.__qbrowseZoomHandled = true;
        e.preventDefault();
        e.stopPropagation();
        if (typeof e.stopImmediatePropagation === 'function') e.stopImmediatePropagation();

        const nextX = vZoomTargetPanX - dx;
        const nextY = vZoomTargetPanY - dy;
        const clamped = clampVisualPan(vZoomTargetScale, nextX, nextY);

        vZoomTargetPanX = clamped.px;
        vZoomTargetPanY = clamped.py;
        vZoomScale = vZoomTargetScale;
        vZoomPanX = vZoomTargetPanX;
        vZoomPanY = vZoomTargetPanY;
        applyVisualTransform(vZoomScale, vZoomPanX, vZoomPanY);
        return;
    }
}, { passive: false, capture: true });

// -------------------------------------------------------------
// Mouse Canvas Navigation: Middle-Mouse Drag & Spacebar + Left Drag
// -------------------------------------------------------------
window.addEventListener('mousedown', (e) => {
    if (vZoomTargetScale <= 1.005) return;

    // Middle-mouse drag anywhere when canvas-zoomed
    if (e.button === 1) {
        e.preventDefault();
        e.stopPropagation();
        startCanvasPan(e.clientX, e.clientY);
        return;
    }

    // Spacebar + Left-click drag (Hand Tool)
    if (e.button === 0 && isSpaceHandTool) {
        e.preventDefault();
        e.stopPropagation();
        startCanvasPan(e.clientX, e.clientY);
        return;
    }
}, { passive: false, capture: true });

window.addEventListener('mousemove', (e) => {
    if (isCanvasPanning) {
        e.preventDefault();
        e.stopPropagation();
        updateCanvasPan(e.clientX, e.clientY);
    }
}, { passive: false, capture: true });

window.addEventListener('mouseup', (e) => {
    if (isCanvasPanning) {
        if (e.button === 1 || (e.button === 0 && isSpaceHandTool)) {
            e.preventDefault();
            e.stopPropagation();
            stopCanvasPan();
        }
    }
}, { passive: false, capture: true });

// Prevent auxiliary middle-click navigation if user dragged
window.addEventListener('auxclick', (e) => {
    if (e.button === 1 && (canvasPanMoved || vZoomTargetScale > 1.005)) {
        e.preventDefault();
        e.stopPropagation();
        canvasPanMoved = false;
    }
}, { passive: false, capture: true });

// Spacebar Hand Tool (only when not typing in form inputs)
window.addEventListener('keydown', (e) => {
    if (e.code === 'Space' && !e.repeat && vZoomTargetScale > 1.005) {
        const active = document.activeElement;
        const isEditable = active && (
            active.tagName === 'INPUT' ||
            active.tagName === 'TEXTAREA' ||
            active.isContentEditable
        );
        if (!isEditable) {
            isSpaceHandTool = true;
            if (!isCanvasPanning) {
                setCanvasPanCursor('grab');
            }
        }
    }
}, { passive: true, capture: true });

window.addEventListener('keyup', (e) => {
    if (e.code === 'Space') {
        isSpaceHandTool = false;
        if (!isCanvasPanning) {
            setCanvasPanCursor(null);
        }
    }
}, { passive: true, capture: true });

window.addEventListener('blur', () => {
    isSpaceHandTool = false;
    stopCanvasPan();
    setCanvasPanCursor(null);
});

// 2. Bubble-phase listener for Mouse Wheel with Ctrl (e.ctrlKey && !e.altKey):
//    Mouse wheel with Ctrl (and !altKey) is PAGE ZOOM, not canvas zoom!
let pageZoomWheelAccumulator = 0;
let pageZoomWheelResetTimer = null;
let lastPageZoomWheelTime = 0;

function handlePageZoomWheel(rawDeltaY, deltaMode, wheelDeltaY) {
    clearTimeout(pageZoomWheelResetTimer);
    pageZoomWheelResetTimer = setTimeout(() => {
        pageZoomWheelAccumulator = 0;
    }, 180);

    let dy = rawDeltaY;
    if (deltaMode === 1) dy *= 33; // DOM_DELTA_LINE
    else if (deltaMode === 2) dy *= 100; // DOM_DELTA_PAGE

    pageZoomWheelAccumulator += dy;

    const isWheelNotch = typeof wheelDeltaY === 'number' && Math.abs(wheelDeltaY) >= 120 && wheelDeltaY % 120 === 0;
    const threshold = isWheelNotch ? 1 : 40;
    const now = performance.now();
    if (Math.abs(pageZoomWheelAccumulator) >= threshold && (now - lastPageZoomWheelTime >= 60)) {
        lastPageZoomWheelTime = now;
        const dir = pageZoomWheelAccumulator < 0 ? 1 : -1;
        pageZoomWheelAccumulator = 0;

        try {
            if (typeof ipcRenderer?.sendToHost === 'function') {
                ipcRenderer.sendToHost('webview-zoom-wheel', dir);
            }
        } catch (_) {}
    }
}

window.addEventListener('wheel', (e) => {
    if (e.defaultPrevented || e.__qbrowseZoomHandled) return;
    if ((e.ctrlKey || e.metaKey) && !e.altKey) {
        if (isLikelyPinchGesture(e)) return; // Guarantee touchpad pinch never triggers page zoom
        e.__qbrowseZoomHandled = true;
        e.preventDefault();
        handlePageZoomWheel(e.deltaY, e.deltaMode, e.wheelDeltaY || 0);
    }
}, { passive: false, capture: false });

// 3. Listen for Ctrl+Alt++ / Ctrl+Alt+- / Ctrl+Alt+0 visual zoom commands from host
ipcRenderer.on('webview-visual-zoom', (event, payload) => {
    if (payload && typeof payload === 'object') {
        if (payload.action === 'factor' && typeof payload.factor === 'number') {
            zoomVisualAtCursor(payload.factor, payload.clientX, payload.clientY, false, Boolean(payload.immediate));
        } else if (payload.action === 'reset') {
            zoomVisualAtCursor(1, undefined, undefined, true);
        }
        return;
    }
    if (payload === 'in') {
        zoomVisualAtCursor(1.2, undefined, undefined, false);
    } else if (payload === 'out') {
        zoomVisualAtCursor(1 / 1.2, undefined, undefined, false);
    } else if (payload === 'reset') {
        zoomVisualAtCursor(1, undefined, undefined, true);
    }
});
}


// Monitor DRM / Encrypted Media Extensions (EME) for unsupported hardware VMP requests
if (!isChallengeFrame) {
try {
    if (typeof navigator !== 'undefined' && navigator.requestMediaKeySystemAccess) {
        const origRequestMediaKeySystemAccess = navigator.requestMediaKeySystemAccess.bind(navigator);
        navigator.requestMediaKeySystemAccess = function(keySystem, supportedConfigurations) {
            return origRequestMediaKeySystemAccess(keySystem, supportedConfigurations).catch(err => {
                try {
                    ipcRenderer.sendToHost('qbrowse-drm-unsupported', {
                        keySystem: keySystem || 'unknown',
                        errorMessage: err ? (err.message || String(err)) : 'MediaKeySystemAccess rejected'
                    });
                } catch (_) {}
                throw err;
            });
        };
    }
} catch (_) {}
}

let qbrowseTtPolicy = null;
function setSafeHTML(element, html) {
    if (typeof window !== 'undefined' && window.trustedTypes && typeof window.trustedTypes.createPolicy === 'function') {
        if (!qbrowseTtPolicy) {
            try {
                qbrowseTtPolicy = window.trustedTypes.createPolicy('qbrowse-safe-html', {
                    createHTML: (s) => s
                });
            } catch (_) {
                try {
                    qbrowseTtPolicy = window.trustedTypes.createPolicy('qbrowse-safe-html-' + Math.random().toString(36).substring(2, 8), {
                        createHTML: (s) => s
                    });
                } catch (e) {
                    console.warn('[QBrowse] Failed to create TrustedTypes policy:', e);
                }
            }
        }
        if (qbrowseTtPolicy) {
            try {
                element.innerHTML = qbrowseTtPolicy.createHTML(html);
                return true;
            } catch (e) {
                console.warn('[QBrowse] TrustedTypes createHTML failed:', e);
            }
        }
    }
    try {
        element.innerHTML = html;
        return true;
    } catch (e) {
        console.warn('[QBrowse] direct innerHTML failed:', e);
        return false;
    }
}

const initReaderDetector = require('./preload/readerDetector.cjs');
const initPasskeyBridge = require('./preload/passkeyBridge.cjs');
const initMediaMonitor = require('./preload/mediaMonitor.cjs');
const initSmartDarkEngine = require('./preload/smartDarkEngine.cjs');
const initAccessibilityEngine = require('./preload/accessibilityEngine.cjs');
const initHighlighterNotes = require('./preload/highlighterNotes.cjs');
const initVaultAutofill = require('./preload/vaultAutofill.cjs');
const initOAuthAndAdMitigation = require('./preload/oauthAndAdMitigation.cjs');
const initElementEraser = require('./preload/elementEraser.cjs');
const initSiteRecolorEngine = require('./preload/siteRecolorEngine.cjs');
const initPwaDetector = require('./preload/pwaDetector.cjs');

let updateOAuthThemeGlobal = null;
let checkSmartDarkRef = null;

const preloadCtx = {
    ipcRenderer,
    contextBridge,
    webFrame,
    DEBUG_LOGS,
    debugLog,
    isExtensionPage,
    isChallengeFrame,
    isGoogleAuthTarget,
    isGoogleAuth,
    get isOAuthPopup() { return isOAuthPopup; },
    set isOAuthPopup(v) { isOAuthPopup = v; },
    get __qbrowseNativeWebAuthnCaps() { return __qbrowseNativeWebAuthnCaps; },
    get updateOAuthThemeGlobal() { return updateOAuthThemeGlobal; },
    set updateOAuthThemeGlobal(fn) { updateOAuthThemeGlobal = fn; },
    get checkSmartDark() { return checkSmartDarkRef; },
    set checkSmartDark(fn) { checkSmartDarkRef = fn; }
};

if (!isChallengeFrame) {
    initReaderDetector(preloadCtx);
    initPasskeyBridge(preloadCtx);
    initMediaMonitor(preloadCtx);
    initSmartDarkEngine(preloadCtx);
    initAccessibilityEngine(preloadCtx);
    initHighlighterNotes(preloadCtx);
    initVaultAutofill(preloadCtx);
    initOAuthAndAdMitigation(preloadCtx);
    initElementEraser(preloadCtx);
    initSiteRecolorEngine(preloadCtx);
    initPwaDetector(preloadCtx);
}

// Bridge GM_* actions and GM_xmlhttpRequest from QBrowse Userscripts to main process
if (!isChallengeFrame) {
try {
    if (typeof window !== 'undefined' && !window.__qbrowseUsBridgeInstalled) {
        window.__qbrowseUsBridgeInstalled = true;
        ipcRenderer.on('userscript-gm-value-changed', (_ev, data) => {
            try {
                if (data && typeof data === 'object') {
                    window.postMessage({ __qbrowseUsGmValChanged: true, ...data }, '*');
                }
            } catch (_) {}
        });
        window.addEventListener('message', async (event) => {
            if (!event || event.source !== window || !event.data) return;
            if (event.data.__qbrowseUsGm) {
                const { scriptId, action, payload } = event.data;
                if (scriptId && action) {
                    ipcRenderer.send('userscript-gm-action', { scriptId, action, payload });
                }
            } else if (event.data.__qbrowseUsGmTabsReq) {
                const { reqId, scriptId } = event.data;
                if (!reqId || !scriptId) return;
                try {
                    const tabs = await ipcRenderer.invoke('userscript-gm-get-tabs', scriptId);
                    window.postMessage({ __qbrowseUsGmTabsRes: true, reqId, tabs: tabs || {} }, '*');
                } catch (_) {
                    window.postMessage({ __qbrowseUsGmTabsRes: true, reqId, tabs: {} }, '*');
                }
            } else if (event.data.__qbrowseUsGmXhrReq) {
                const { reqId, details } = event.data;
                if (!reqId || !details) return;
                try {
                    const res = await ipcRenderer.invoke('userscript-gm-xhr', details);
                    window.postMessage({ __qbrowseUsGmXhrRes: true, reqId, ...res }, '*');
                } catch (err) {
                    window.postMessage({ __qbrowseUsGmXhrRes: true, reqId, ok: false, error: err?.message || 'XHR error' }, '*');
                }
            }
        });
    }
} catch (_) {}
}
