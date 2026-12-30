'use strict';

module.exports = function initPasskeyBridge(ctx) {
    const { ipcRenderer, contextBridge, webFrame, DEBUG_LOGS, debugLog, isExtensionPage, isChallengeFrame } = ctx;
    if (isExtensionPage || isChallengeFrame) return;

    // --- QVAULT PASSKEY INTEGRATION (MAIN WORLD INJECTION) ---
    try {
        const normalizePasskeyCredIdToHex = (input) => {
            if (!input) return '';
            const str = String(input).trim();
            if (!str) return '';
            if (/^[0-9a-fA-F]+$/.test(str) && str.length % 2 === 0) {
                return str.toLowerCase();
            }
            try {
                const b64 = str.replace(/-/g, '+').replace(/_/g, '/');
                const padded = b64.padEnd(b64.length + (4 - b64.length % 4) % 4, '=');
                const binary = atob(padded);
                let hex = '';
                for (let i = 0; i < binary.length; i++) {
                    hex += binary.charCodeAt(i).toString(16).padStart(2, '0');
                }
                return hex.toLowerCase();
            } catch (_) {
                return str.toLowerCase();
            }
        };

        contextBridge.exposeInMainWorld('__qbrowse_passkey_bridge', {
            getConfig: () => {
                try {
                    const cfg = ipcRenderer.sendSync('vault-get-passkey-config-sync');
                    if (cfg && typeof cfg === 'object') {
                        return {
                            passkeyProviderMode: cfg.passkeyProviderMode === 'hardware' ? 'hardware' : 'qvault',
                            passkeyHardwareFallback: cfg.passkeyHardwareFallback !== false,
                            vaultProvider: typeof cfg.vaultProvider === 'string' ? cfg.vaultProvider : 'qvault',
                            isEphemeral: Boolean(cfg.isEphemeral)
                        };
                    }
                } catch (_) {}
                return {
                    passkeyProviderMode: 'qvault',
                    passkeyHardwareFallback: true,
                    vaultProvider: 'qvault',
                    isEphemeral: false
                };
            },
            cancelVerification: async (requestId) => {
                try {
                    if (!requestId) return false;
                    return await ipcRenderer.invoke('vault-cancel-passkey-verification', { requestId });
                } catch (_) {
                    return false;
                }
            },
            nativeGet: async (req) => {
                try {
                    return await ipcRenderer.invoke('vault-native-webauthn-get', req);
                } catch (err) {
                    return { ok: false, domError: 'NotAllowedError', error: err?.message || 'Native WebAuthn IPC failed' };
                }
            },
            nativeCreate: async (req) => {
                try {
                    return await ipcRenderer.invoke('vault-native-webauthn-create', req);
                } catch (err) {
                    return { ok: false, domError: 'NotAllowedError', error: err?.message || 'Native WebAuthn IPC failed' };
                }
            },
            reportDebug: (entry) => {
                try {
                    if (entry && typeof entry === 'object') {
                        const safeEntry = {
                            action: entry.action ? String(entry.action) : 'unknown',
                            rpId: entry.rpId ? String(entry.rpId) : '',
                            host: String(window.location.hostname || '').toLowerCase(),
                            mediation: entry.mediation ? String(entry.mediation) : '',
                            allowCredentialsCount: typeof entry.allowCredentialsCount === 'number' ? entry.allowCredentialsCount : 0,
                            vaultProvider: entry.vaultProvider ? String(entry.vaultProvider) : 'qvault',
                            passkeyProviderMode: entry.passkeyProviderMode ? String(entry.passkeyProviderMode) : 'qvault',
                            outcome: entry.outcome ? String(entry.outcome) : '',
                            error: entry.error ? String(entry.error) : null
                        };
                        ipcRenderer.send('vault-passkey-debug-log', safeEntry);
                        const shouldEmit = DEBUG_LOGS || Boolean(entry.emitHost) || Boolean(typeof window !== 'undefined' && window.__qbrowseDebugLogs);
                        if (shouldEmit) {
                            const cleanEntry = { ...entry };
                            delete cleanEntry.emitHost;
                            ipcRenderer.sendToHost('webauthn-debug', cleanEntry);
                        }
                    }
                } catch (_) {}
            },
            create: async (data) => {
                try {
                    const hostname = (window.location.hostname || '').toLowerCase().replace(/\.$/, '');
                    const rpId = String(data?.rpId || hostname).trim().toLowerCase().replace(/\.$/, '');
                    const rpName = String(data?.rpName || '').trim();
                    const username = String(data?.username || data?.displayName || 'user').trim();
                    const displayName = String(data?.displayName || username).trim();
                    const userHandleHex = typeof data?.userHandleHex === 'string' ? data.userHandleHex.toLowerCase() : '';
                    const excludeIds = Array.isArray(data?.excludeCredentials)
                        ? data.excludeCredentials.map(normalizePasskeyCredIdToHex).filter(Boolean)
                        : [];

                    // 1. WebAuthn excludeCredentials check: reject with InvalidStateError if already registered
                    if (excludeIds.length > 0) {
                        const existingMatches = await ipcRenderer.invoke('vault-get-matching', {
                            hostname,
                            rpId,
                            allowCredentials: excludeIds
                        });
                        const existingPasskeys = (existingMatches || []).filter(m =>
                            m.itemType === 'passkey' || (m.passkeyData && (m.passkeyData.credentialId || m.passkeyData.rpId))
                        );
                        const hasExcluded = existingPasskeys.some(p => {
                            const cid = normalizePasskeyCredIdToHex(p.passkeyData?.credentialId);
                            return cid && excludeIds.includes(cid);
                        });
                        if (hasExcluded) {
                            debugLog("[QVault WebAuthn] Excluded credential already exists in QVault for", rpId);
                            return { excluded: true };
                        }
                    }

                    // 2. Perform explicit User Verification (UV) before generating & saving passkey
                    debugLog("[QVault WebAuthn] Requesting user verification to create passkey for", rpId, username);
                    const verifyRes = await ipcRenderer.invoke('vault-verify-passkey-usage', {
                        requestId: data?.requestId || undefined,
                        hostname,
                        rpId,
                        username,
                        credentialId: '',
                        mode: 'passkey-create',
                        hardwareFallbackAvailable: true,
                        timeout: data?.timeout
                    });

                    if (!verifyRes || !verifyRes.verified) {
                        console.warn("[QVault WebAuthn] Passkey creation verification cancelled or handed off:", verifyRes?.error || (verifyRes?.fallbackToNative ? 'fallbackToNative' : 'denied'));
                        if (verifyRes?.aborted) return { aborted: true };
                        if (verifyRes?.fallbackToNative) return { fallbackToNative: true };
                        return { denied: true };
                    }

                    // 3. Generate ECDSA P-256 keypair and 32-byte credential ID
                    const keyPair = await window.crypto.subtle.generateKey(
                        { name: "ECDSA", namedCurve: "P-256" },
                        true,
                        ["sign", "verify"]
                    );
                    const pubJwk = await window.crypto.subtle.exportKey("jwk", keyPair.publicKey);
                    const privJwk = await window.crypto.subtle.exportKey("jwk", keyPair.privateKey);
                    const pubSpki = await window.crypto.subtle.exportKey("spki", keyPair.publicKey);
                    const pubSpkiHex = Array.from(new Uint8Array(pubSpki)).map(b => b.toString(16).padStart(2, '0')).join('');

                    const randomBytes = new Uint8Array(32);
                    window.crypto.getRandomValues(randomBytes);
                    const credIdHex = Array.from(randomBytes).map(b => b.toString(16).padStart(2, '0')).join('');

                    debugLog("[QVault WebAuthn] Saving QVault passkey for", rpId, "(host:", hostname, ") Cred ID:", credIdHex);

                    // 4. Persist passkey directly in main process (works in both <webview> tabs AND OAuth popups)
                    const saveRes = await ipcRenderer.invoke('vault-save-passkey', {
                        hostname,
                        rpId,
                        rpName,
                        username,
                        displayName,
                        userHandle: userHandleHex || null,
                        credentialId: credIdHex,
                        publicKey: pubJwk,
                        privateKey: privJwk,
                        backupEligible: true,
                        transports: ['hybrid', 'internal'],
                        created: Date.now()
                    });

                    if (!saveRes || !saveRes.success) {
                        console.warn("[QVault WebAuthn] Failed to persist passkey to QVault:", saveRes?.error);
                        if (saveRes?.ephemeral) {
                            return { ephemeral: true, saveFailed: true, error: saveRes?.error || 'Ephemeral session' };
                        }
                        return { saveFailed: true, error: saveRes?.error || 'Failed to save passkey' };
                    }

                    return { credIdHex, pubJwk, pubSpkiHex, backupEligible: true };
                } catch (err) {
                    console.warn("[QVault WebAuthn] Bridge create error:", err);
                    return null;
                }
            },
            get: async (data) => {
                try {
                    if (data?.conditional) {
                        // Never trigger OS or modal passkey prompts on automatic background conditional mediation probes
                        return { conditionalIgnored: true };
                    }
                    const hostname = (window.location.hostname || '').toLowerCase().replace(/\.$/, '');
                    const requestedRpId = String(data?.rpId || hostname).trim().toLowerCase().replace(/\.$/, '');
                    const allowIds = Array.isArray(data?.allowCredentials)
                        ? data.allowCredentials.map(normalizePasskeyCredIdToHex).filter(Boolean)
                        : [];

                    const matches = await ipcRenderer.invoke('vault-get-matching', {
                        hostname,
                        rpId: requestedRpId,
                        allowCredentials: allowIds
                    });
                    let passkeys = (matches || []).filter(m =>
                        m.itemType === 'passkey' || (m.passkeyData && (m.passkeyData.credentialId || m.passkeyData.rpId))
                    );

                    // Per WebAuthn §6.3.3: if allowCredentials is non-empty, ONLY credentials in allowCredentials are eligible
                    if (allowIds.length > 0) {
                        passkeys = passkeys.filter(p => {
                            const cid = normalizePasskeyCredIdToHex(p.passkeyData?.credentialId);
                            return cid && allowIds.includes(cid);
                        });
                    }

                    if (passkeys.length > 0) {
                        // Prefer passkeys with a valid privateKey and most recent timestamp
                        passkeys.sort((a, b) => {
                            const aHasKey = a.passkeyData?.privateKey ? 1 : 0;
                            const bHasKey = b.passkeyData?.privateKey ? 1 : 0;
                            if (bHasKey !== aHasKey) return bHasKey - aHasKey;
                            const aTs = Number(a.updatedAt || a.passkeyData?.created || 0);
                            const bTs = Number(b.updatedAt || b.passkeyData?.created || 0);
                            return bTs - aTs;
                        });

                        let chosen = passkeys[0];
                        debugLog("[QVault WebAuthn] Requesting user verification for passkey on", requestedRpId, chosen.username);
                        const verifyRes = await ipcRenderer.invoke('vault-verify-passkey-usage', {
                            requestId: data?.requestId || undefined,
                            hostname,
                            rpId: requestedRpId,
                            username: chosen.username || chosen.passkeyData?.displayName || '',
                            credentialId: chosen.passkeyData?.credentialId || '',
                            mode: 'passkey',
                            hardwareFallbackAvailable: true,
                            timeout: data?.timeout
                        });

                        if (!verifyRes || !verifyRes.verified) {
                            console.warn("[QVault WebAuthn] Passkey user verification cancelled or handed off:", verifyRes?.error || (verifyRes?.fallbackToNative ? 'fallbackToNative' : 'denied'));
                            if (verifyRes?.aborted) return { aborted: true };
                            if (verifyRes?.fallbackToNative) return { fallbackToNative: true };
                            return { denied: true };
                        }

                        // Re-fetch matching passkey after verification in case the vault was locked prior to verification
                        if (!chosen.passkeyData?.privateKey) {
                            try {
                                const unlockedMatches = await ipcRenderer.invoke('vault-get-matching', {
                                    hostname,
                                    rpId: requestedRpId,
                                    allowCredentials: allowIds
                                });
                                const unlockedPasskeys = (unlockedMatches || []).filter(m =>
                                    m.itemType === 'passkey' || (m.passkeyData && (m.passkeyData.credentialId || m.passkeyData.rpId))
                                );
                                const chosenCid = normalizePasskeyCredIdToHex(chosen.passkeyData?.credentialId);
                                const freshChosen = unlockedPasskeys.find(p =>
                                    String(p.id) === String(chosen.id) ||
                                    (chosenCid && normalizePasskeyCredIdToHex(p.passkeyData?.credentialId) === chosenCid)
                                ) || unlockedPasskeys[0];
                                if (freshChosen) chosen = freshChosen;
                            } catch (_) {}
                        }

                        if (!chosen.passkeyData?.privateKey) {
                            console.warn("[QVault WebAuthn] Verified passkey is missing privateKey for", requestedRpId);
                            return { noKey: true };
                        }

                        const credIdHex = normalizePasskeyCredIdToHex(chosen.passkeyData?.credentialId);
                        if (!credIdHex) {
                            return { noKey: true };
                        }

                        const userHandleHex = chosen.passkeyData?.userHandle
                            ? normalizePasskeyCredIdToHex(chosen.passkeyData.userHandle)
                            : null;

                        debugLog("[QVault WebAuthn] User verified! Using QVault passkey for", requestedRpId, chosen.username);
                        ipcRenderer.sendToHost('webauthn-used', { hostname: requestedRpId || hostname, username: chosen.username || '' });
                        return {
                            credIdHex,
                            username: chosen.username || '',
                            userHandleHex: userHandleHex || null,
                            privateKey: chosen.passkeyData.privateKey,
                            backupEligible: Boolean(chosen.passkeyData?.backupEligible),
                            rpId: requestedRpId
                        };
                    } else {
                        if (!data?.hardwareFallback) {
                            ipcRenderer.sendToHost('webauthn-no-passkey', { hostname: requestedRpId || hostname });
                        }
                        return { noPasskey: true, hardwareOnlyTransports: Boolean(data?.hardwareOnlyTransports) };
                    }
                } catch (err) {
                    console.warn("[QVault WebAuthn] Bridge get error:", err);
                }
                return { noPasskey: true };
            }
        });
    } catch(e) {}

    const injectMainWorldPasskeyOverride = () => {
        try {
            const nativeCapsJson = JSON.stringify(ctx.__qbrowseNativeWebAuthnCaps || { nativeSupported: false, uvpaa: false, apiVersion: 0 });
            const code = `
                (function() {
                    const __qbrowseNativeCaps = ${nativeCapsJson};
                    if (typeof window === 'undefined' || !window.navigator || !window.navigator.credentials) return;
                    if (window.__qbrowse_passkey_overridden) return;
                    const debugLog = (...args) => {
                        try { if (window.__qbrowseDebugLogs) console.log(...args); } catch (_) {}
                    };
                    try {
                        Object.defineProperty(window, '__qbrowse_passkey_overridden', {
                            value: true,
                            writable: true,
                            configurable: true,
                            enumerable: false
                        });
                    } catch(_) {
                        window.__qbrowse_passkey_overridden = true;
                    }
                    try {
                        if (window.__qbrowse_passkey_bridge) {
                            Object.defineProperty(window, '__qbrowse_passkey_bridge', {
                                enumerable: false
                            });
                        }
                    } catch (_) {}

                    const passkeyMaskedToStringMap = new WeakMap();
                    const origPasskeyFnToString = Function.prototype.toString;
                    const passkeyToStringProxy = new Proxy(origPasskeyFnToString, {
                        apply(target, thisArg, args) {
                            if (thisArg && passkeyMaskedToStringMap.has(thisArg)) {
                                return passkeyMaskedToStringMap.get(thisArg);
                            }
                            return Reflect.apply(target, thisArg, args);
                        }
                    });
                    try {
                        Object.defineProperty(Function.prototype, 'toString', {
                            value: passkeyToStringProxy,
                            writable: true,
                            configurable: true,
                            enumerable: false
                        });
                        passkeyMaskedToStringMap.set(passkeyToStringProxy, 'function toString() { [native code] }');
                    } catch (_) {}
                    const maskPasskeyNative = (fn, label) => {
                        if (typeof fn === 'function') {
                            passkeyMaskedToStringMap.set(fn, 'function ' + label + '() { [native code] }');
                        }
                        return fn;
                    };

                    const isNativeFn = (fn) => {
                        try {
                            return typeof fn === 'function' && Function.prototype.toString.call(fn).includes('[native code]');
                        } catch (_) {
                            return false;
                        }
                    };
                    const credsProto = Object.getPrototypeOf(navigator.credentials);
                    const initialRawGet = navigator.credentials.get;
                    const initialRawCreate = navigator.credentials.create;
                    let extCredentialsGet = (!isNativeFn(initialRawGet) && typeof initialRawGet === 'function') ? initialRawGet : null;
                    let extCredentialsCreate = (!isNativeFn(initialRawCreate) && typeof initialRawCreate === 'function') ? initialRawCreate : null;
                    const nativeProtoGet = (credsProto && typeof credsProto.get === 'function') ? credsProto.get : initialRawGet;
                    const nativeProtoCreate = (credsProto && typeof credsProto.create === 'function') ? credsProto.create : initialRawCreate;
                    const origGet = nativeProtoGet.bind(navigator.credentials);
                    const origCreate = nativeProtoCreate.bind(navigator.credentials);
                    const origGetCapabilities = (typeof window.PublicKeyCredential !== 'undefined' && typeof window.PublicKeyCredential.getClientCapabilities === 'function')
                        ? window.PublicKeyCredential.getClientCapabilities.bind(window.PublicKeyCredential)
                        : null;
                    const origIsUVPAA = (typeof window.PublicKeyCredential !== 'undefined' && typeof window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable === 'function')
                        ? window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable.bind(window.PublicKeyCredential)
                        : null;
                    const origIsConditionalAvailable = (typeof window.PublicKeyCredential !== 'undefined' && typeof window.PublicKeyCredential.isConditionalMediationAvailable === 'function')
                        ? window.PublicKeyCredential.isConditionalMediationAvailable.bind(window.PublicKeyCredential)
                        : null;

                    // Preserve native WebAuthn entrypoints cleanly for hardware security key & OS authenticator fallback
                    try {
                        Object.defineProperty(window, '__qbrowse_native_credentials', {
                            value: Object.freeze({ get: origGet, create: origCreate }),
                            enumerable: false,
                            configurable: true,
                            writable: false
                        });
                    } catch (_) {}

                    const HARDWARE_ONLY_TRANSPORTS = new Set(['usb', 'nfc', 'ble', 'hybrid']);

                    const getPasskeyConfig = () => {
                        try {
                            const bridge = window.__qbrowse_passkey_bridge;
                            if (bridge && typeof bridge.getConfig === 'function') {
                                const cfg = bridge.getConfig();
                                if (cfg && typeof cfg === 'object') {
                                    return {
                                        passkeyProviderMode: cfg.passkeyProviderMode === 'hardware' ? 'hardware' : 'qvault',
                                        passkeyHardwareFallback: cfg.passkeyHardwareFallback !== false,
                                        vaultProvider: typeof cfg.vaultProvider === 'string' ? cfg.vaultProvider : 'qvault',
                                        isEphemeral: Boolean(cfg.isEphemeral)
                                    };
                                }
                            }
                        } catch (_) {}
                        return {
                            passkeyProviderMode: 'qvault',
                            passkeyHardwareFallback: true,
                            vaultProvider: 'qvault',
                            isEphemeral: false
                        };
                    };

                    const recordPasskeyDebug = (entry) => {
                        try {
                            const payload = {
                                timestamp: new Date().toISOString(),
                                action: entry && entry.action ? String(entry.action) : 'unknown',
                                rpId: entry && entry.rpId ? String(entry.rpId) : '',
                                mediation: entry && entry.mediation ? String(entry.mediation) : '',
                                allowCredentialsCount: typeof entry?.allowCredentialsCount === 'number' ? entry.allowCredentialsCount : 0,
                                vaultProvider: entry && entry.vaultProvider ? String(entry.vaultProvider) : 'qvault',
                                passkeyProviderMode: entry && entry.passkeyProviderMode ? String(entry.passkeyProviderMode) : 'qvault',
                                outcome: entry && entry.outcome ? String(entry.outcome) : '',
                                error: entry && entry.error ? String(entry.error) : null
                            };
                            if (!Array.isArray(window.__qbrowsePasskeyDebug)) {
                                try {
                                    Object.defineProperty(window, '__qbrowsePasskeyDebug', {
                                        value: [],
                                        writable: true,
                                        configurable: true,
                                        enumerable: false
                                    });
                                } catch (_) {
                                    window.__qbrowsePasskeyDebug = [];
                                }
                            }
                            window.__qbrowsePasskeyDebug.push(payload);
                            if (window.__qbrowsePasskeyDebug.length > 50) {
                                window.__qbrowsePasskeyDebug.splice(0, window.__qbrowsePasskeyDebug.length - 50);
                            }
                            if (window.__qbrowse_passkey_bridge && typeof window.__qbrowse_passkey_bridge.reportDebug === 'function') {
                                window.__qbrowse_passkey_bridge.reportDebug({
                                    ...payload,
                                    emitHost: Boolean(window.__qbrowseDebugLogs)
                                });
                            }
                        } catch (_) {}
                    };

                    // Byte/Buffer conversion helpers (strictly respect ArrayBufferView byteOffset & byteLength!)
                    const base64urlToBytes = (str) => {
                        if (!str || typeof str !== 'string') return new Uint8Array(0);
                        const base64 = str.replace(/-/g, '+').replace(/_/g, '/');
                        const padded = base64.padEnd(base64.length + (4 - base64.length % 4) % 4, '=');
                        const binary = atob(padded);
                        const bytes = new Uint8Array(binary.length);
                        for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
                        return bytes;
                    };

                    const toUint8Array = (input) => {
                        if (!input) return new Uint8Array(0);
                        if (input instanceof Uint8Array) {
                            return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
                        }
                        if (ArrayBuffer.isView(input)) {
                            return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
                        }
                        if (input instanceof ArrayBuffer) {
                            return new Uint8Array(input);
                        }
                        if (typeof input === 'string') {
                            return base64urlToBytes(input);
                        }
                        if (Array.isArray(input)) {
                            return new Uint8Array(input);
                        }
                        return new Uint8Array(0);
                    };

                    const base64url = (buf) => {
                        const bytes = toUint8Array(buf);
                        let binary = '';
                        for (let i = 0; i < bytes.byteLength; i++) binary += String.fromCharCode(bytes[i]);
                        return btoa(binary).replace(/\\+/g, '-').replace(/\\//g, '_').replace(/=+$/, '');
                    };

                    const bytesToHex = (buf) => {
                        const bytes = toUint8Array(buf);
                        let hex = '';
                        for (let i = 0; i < bytes.byteLength; i++) hex += bytes[i].toString(16).padStart(2, '0');
                        return hex;
                    };

                    const hexToBytes = (hex) => {
                        if (!hex || typeof hex !== 'string') return new Uint8Array(0);
                        const clean = hex.trim();
                        if (!clean) return new Uint8Array(0);
                        const pairs = clean.match(/.{1,2}/g) || [];
                        const out = new Uint8Array(pairs.length);
                        for (let i = 0; i < pairs.length; i++) out[i] = parseInt(pairs[i], 16);
                        return out;
                    };

                    const padTo32Bytes = (bytes) => {
                        if (bytes.length === 32) return bytes;
                        const out = new Uint8Array(32);
                        if (bytes.length < 32) {
                            out.set(bytes, 32 - bytes.length);
                        } else {
                            out.set(bytes.slice(bytes.length - 32), 0);
                        }
                        return out;
                    };

                    const encodeCborBstrHeader = (len) => {
                        if (len < 24) return new Uint8Array([0x40 | len]);
                        if (len <= 0xff) return new Uint8Array([0x58, len]);
                        return new Uint8Array([0x59, (len >> 8) & 0xff, len & 0xff]);
                    };

                    const isValidRpIdForHost = (rpId, host) => {
                        if (!rpId || !host) return false;
                        const r = String(rpId).trim().toLowerCase().replace(/\\.$/, '');
                        const h = String(host).trim().toLowerCase().replace(/\\.$/, '');
                        if (!r || !h) return false;
                        if (r === h) return true;
                        // Registrable domain suffix match (e.g. google.com for accounts.google.com)
                        if (h.endsWith('.' + r) && r.includes('.')) return true;
                        return false;
                    };

                    const isCrossOriginContext = () => {
                        try {
                            if (window.self === window.top) return false;
                            return window.top.location.origin !== window.location.origin;
                        } catch (_) {
                            return true;
                        }
                    };

                    const makeAbortError = (signal) => {
                        if (signal && signal.reason && (signal.reason instanceof DOMException || signal.reason instanceof Error)) {
                            return signal.reason;
                        }
                        return new DOMException('The operation was aborted.', 'AbortError');
                    };

                    // Build prototype-backed WebAuthn objects so instanceof & Symbol.toStringTag pass without WebIDL Illegal invocation
                    const defineOwnProps = (target, props) => {
                        const descriptors = {};
                        const keys = Object.keys(props);
                        for (let i = 0; i < keys.length; i++) {
                            const k = keys[i];
                            descriptors[k] = {
                                value: props[k],
                                enumerable: true,
                                configurable: true,
                                writable: false
                            };
                        }
                        Object.defineProperties(target, descriptors);
                        return target;
                    };

                    const createAttestationResponseInstance = (props) => {
                        let obj;
                        try {
                            obj = (typeof window.AuthenticatorAttestationResponse === 'function' && window.AuthenticatorAttestationResponse.prototype)
                                ? Object.create(window.AuthenticatorAttestationResponse.prototype)
                                : {};
                        } catch (_) {
                            obj = {};
                        }
                        return defineOwnProps(obj, props);
                    };

                    const createAssertionResponseInstance = (props) => {
                        let obj;
                        try {
                            obj = (typeof window.AuthenticatorAssertionResponse === 'function' && window.AuthenticatorAssertionResponse.prototype)
                                ? Object.create(window.AuthenticatorAssertionResponse.prototype)
                                : {};
                        } catch (_) {
                            obj = {};
                        }
                        return defineOwnProps(obj, props);
                    };

                    const createPublicKeyCredentialInstance = (props) => {
                        let obj;
                        try {
                            obj = (typeof window.PublicKeyCredential === 'function' && window.PublicKeyCredential.prototype)
                                ? Object.create(window.PublicKeyCredential.prototype)
                                : {};
                        } catch (_) {
                            obj = {};
                        }
                        return defineOwnProps(obj, props);
                    };

                    const runWithAbortSignal = (promise, signal, requestId) => {
                        if (!signal) return promise;
                        if (signal.aborted) {
                            if (requestId && window.__qbrowse_passkey_bridge?.cancelVerification) {
                                window.__qbrowse_passkey_bridge.cancelVerification(requestId).catch(() => {});
                            }
                            return Promise.reject(makeAbortError(signal));
                        }
                        return new Promise((resolve, reject) => {
                            const onAbort = () => {
                                if (requestId && window.__qbrowse_passkey_bridge?.cancelVerification) {
                                    window.__qbrowse_passkey_bridge.cancelVerification(requestId).catch(() => {});
                                }
                                reject(makeAbortError(signal));
                            };
                            signal.addEventListener('abort', onAbort, { once: true });
                            promise.then(
                                (val) => {
                                    signal.removeEventListener('abort', onAbort);
                                    resolve(val);
                                },
                                (err) => {
                                    signal.removeEventListener('abort', onAbort);
                                    reject(err);
                                }
                            );
                        });
                    };

                    const invokeNativeCreate = async (options) => {
                        if (options && options.signal && options.signal.aborted) {
                            throw makeAbortError(options.signal);
                        }
                        const pk = options && options.publicKey ? options.publicKey : null;
                        const bridge = window.__qbrowse_passkey_bridge;
                        if (pk && bridge && typeof bridge.nativeCreate === 'function') {
                            const currentHost = String(window.location.hostname || '').trim().toLowerCase().replace(/\\.$/, '');
                            const effectiveRpId = String((pk.rp && pk.rp.id) || currentHost).trim().toLowerCase().replace(/\\.$/, '');
                            if (!isValidRpIdForHost(effectiveRpId, currentHost)) {
                                throw new DOMException("The relying party ID is not a registrable domain suffix of, nor equal to the current domain.", "SecurityError");
                            }
                            const challenge = pk.challenge;
                            const challengeStr = typeof challenge === 'string'
                                ? challenge
                                : (challenge ? base64url(challenge) : '');
                            const clientDataObj = {
                                type: "webauthn.create",
                                challenge: challengeStr,
                                origin: window.location.origin,
                                crossOrigin: isCrossOriginContext()
                            };
                            const clientDataJsonStr = JSON.stringify(clientDataObj);
                            const clientDataJSON = new TextEncoder().encode(clientDataJsonStr).buffer;

                            const cfg = getPasskeyConfig();
                            recordPasskeyDebug({
                                action: 'create',
                                rpId: effectiveRpId,
                                mediation: String((pk && pk.mediation) || (options && options.mediation) || ''),
                                allowCredentialsCount: 0,
                                vaultProvider: cfg.vaultProvider,
                                passkeyProviderMode: cfg.passkeyProviderMode,
                                outcome: 'calling_native'
                            });
                            const rpName = String((pk.rp && pk.rp.name) || effectiveRpId);
                            const userName = String((pk.user && (pk.user.name || pk.user.displayName)) || 'user');
                            const userDisplayName = String((pk.user && (pk.user.displayName || pk.user.name)) || userName);
                            const userIdHex = pk.user && pk.user.id ? bytesToHex(pk.user.id) : '';
                            const res = await runWithAbortSignal(
                                bridge.nativeCreate({
                                rp: {
                                    id: effectiveRpId,
                                    name: rpName
                                },
                                user: {
                                    idHex: userIdHex,
                                    name: userName,
                                    displayName: userDisplayName
                                },
                                rpId: effectiveRpId,
                                rpName,
                                origin: window.location.origin,
                                clientDataJson: clientDataJsonStr,
                                pubKeyCredParams: Array.isArray(pk.pubKeyCredParams)
                                    ? pk.pubKeyCredParams.map(p => ({ type: String((p && p.type) || 'public-key'), alg: Number(p && p.alg) })).filter(p => Number.isFinite(p.alg))
                                    : [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
                                excludeCredentials: Array.isArray(pk.excludeCredentials)
                                    ? pk.excludeCredentials.map(c => ({
                                        idHex: c && c.id ? bytesToHex(c.id) : '',
                                        type: (c && c.type) || 'public-key',
                                        transports: Array.isArray(c && c.transports) ? c.transports.map(String) : []
                                    })).filter(c => c.idHex)
                                    : [],
                                authenticatorAttachment: pk.authenticatorSelection ? pk.authenticatorSelection.authenticatorAttachment : undefined,
                                residentKey: pk.authenticatorSelection ? (pk.authenticatorSelection.residentKey || (pk.authenticatorSelection.requireResidentKey ? 'required' : undefined)) : undefined,
                                requireResidentKey: Boolean(pk.authenticatorSelection && (pk.authenticatorSelection.requireResidentKey || pk.authenticatorSelection.residentKey === 'required')),
                                userVerification: (pk.authenticatorSelection && pk.authenticatorSelection.userVerification) || 'preferred',
                                attestation: pk.attestation || 'none',
                                timeoutMs: (typeof pk.timeout === 'number' && Number.isFinite(pk.timeout)) ? pk.timeout : undefined,
                                isInPrivate: Boolean(cfg.isEphemeral)
                                }),
                                options.signal,
                                null
                            );

                            if (options.signal && options.signal.aborted) {
                                throw makeAbortError(options.signal);
                            }
                            if (!res || !res.unsupported) {
                                if (res && res.domError) {
                                    throw new DOMException(res.error || 'The operation was not allowed.', res.domError);
                                }
                                if (!res || res.ok === false || !res.credentialIdHex) {
                                    throw new DOMException((res && res.error) || 'The operation either timed out or was not allowed.', 'NotAllowedError');
                                }
                                const rawIdBytes = hexToBytes(res.credentialIdHex);
                                const attestationObjectBytes = hexToBytes(res.attestationObjectHex || '');
                                const authDataBytes = res.authenticatorDataHex ? hexToBytes(res.authenticatorDataHex) : new Uint8Array(0);
                                const spkiBuffer = res.publicKeySpkiHex ? hexToBytes(res.publicKeySpkiHex).buffer : null;
                                const pubKeyAlg = typeof res.publicKeyAlgorithm === 'number' ? res.publicKeyAlgorithm : -7;
                                const inferredAttachment = res.authenticatorAttachment || (
                                    (pk.authenticatorSelection && pk.authenticatorSelection.authenticatorAttachment === 'cross-platform')
                                        ? 'cross-platform'
                                        : (Array.isArray(res.transports) && res.transports.some(t => ['usb', 'nfc', 'ble', 'hybrid'].includes(String(t))))
                                            ? 'cross-platform'
                                            : 'platform'
                                );
                                const transports = Array.isArray(res.transports) && res.transports.length > 0
                                    ? res.transports.map(String)
                                    : (inferredAttachment === 'cross-platform' ? ['usb'] : ['internal']);
                                const id = base64url(rawIdBytes);
                                const authenticatorAttachment = inferredAttachment;
                                const clientExtResults = (res.clientExtensionResults && typeof res.clientExtensionResults === 'object') ? res.clientExtensionResults : {};

                                const responseObj = createAttestationResponseInstance({
                                    clientDataJSON,
                                    attestationObject: attestationObjectBytes.buffer,
                                    getPublicKey: () => spkiBuffer ? spkiBuffer.slice(0) : null,
                                    getPublicKeyAlgorithm: () => pubKeyAlg,
                                    getTransports: () => transports.slice(),
                                    getAuthenticatorData: () => authDataBytes.buffer.slice(0)
                                });

                                return createPublicKeyCredentialInstance({
                                    id,
                                    rawId: rawIdBytes.buffer,
                                    type: "public-key",
                                    authenticatorAttachment,
                                    response: responseObj,
                                    getClientExtensionResults: () => Object.assign({}, clientExtResults),
                                    toJSON: () => ({
                                        id,
                                        rawId: id,
                                        type: "public-key",
                                        authenticatorAttachment,
                                        clientExtensionResults: Object.assign({}, clientExtResults),
                                        response: {
                                            clientDataJSON: base64url(clientDataJSON),
                                            attestationObject: base64url(attestationObjectBytes.buffer),
                                            authenticatorData: base64url(authDataBytes.buffer),
                                            transports: transports.slice(),
                                            publicKey: spkiBuffer ? base64url(spkiBuffer) : null,
                                            publicKeyAlgorithm: pubKeyAlg
                                        }
                                    })
                                });
                            }
                        }
                        const nativeCreds = window.__qbrowse_native_credentials;
                        const fn = (nativeCreds && typeof nativeCreds.create === 'function') ? nativeCreds.create : origCreate;
                        return await fn.call(navigator.credentials, options);
                    };

                    const invokeNativeGet = async (options) => {
                        if (options && options.signal && options.signal.aborted) {
                            throw makeAbortError(options.signal);
                        }
                        const pk = options && options.publicKey ? options.publicKey : null;
                        const isConditional = Boolean((pk && pk.mediation === 'conditional') || (options && options.mediation === 'conditional'));
                        if (isConditional) {
                            if (options && options.signal) {
                                if (options.signal.aborted) {
                                    throw makeAbortError(options.signal);
                                }
                                return await new Promise((_, reject) => {
                                    options.signal.addEventListener('abort', () => {
                                        reject(makeAbortError(options.signal));
                                    }, { once: true });
                                });
                            }
                            throw new DOMException('Conditional passkey mediation is disabled.', 'NotAllowedError');
                        }
                        const cfg = getPasskeyConfig();
                        const bridge = window.__qbrowse_passkey_bridge;
                        if (pk && bridge && typeof bridge.nativeGet === 'function') {
                            const currentHost = String(window.location.hostname || '').trim().toLowerCase().replace(/\\.$/, '');
                            const effectiveRpId = String(pk.rpId || currentHost).trim().toLowerCase().replace(/\\.$/, '');
                            if (!isValidRpIdForHost(effectiveRpId, currentHost)) {
                                throw new DOMException("The relying party ID is not a registrable domain suffix of, nor equal to the current domain.", "SecurityError");
                            }
                            const challenge = pk.challenge;
                            const challengeStr = typeof challenge === 'string'
                                ? challenge
                                : (challenge ? base64url(challenge) : '');
                            const clientDataObj = {
                                type: "webauthn.get",
                                challenge: challengeStr,
                                origin: window.location.origin,
                                crossOrigin: isCrossOriginContext()
                            };
                            const clientDataJsonStr = JSON.stringify(clientDataObj);
                            const clientDataJSON = new TextEncoder().encode(clientDataJsonStr).buffer;

                            const allowCreds = Array.isArray(pk.allowCredentials)
                                ? pk.allowCredentials.map(c => ({
                                    idHex: c && c.id ? bytesToHex(c.id) : '',
                                    type: (c && c.type) || 'public-key',
                                    transports: Array.isArray(c && c.transports) ? c.transports.map(String) : []
                                })).filter(c => c.idHex)
                                : [];
                            recordPasskeyDebug({
                                action: 'get',
                                rpId: effectiveRpId,
                                mediation: String((pk && pk.mediation) || (options && options.mediation) || ''),
                                allowCredentialsCount: allowCreds.length,
                                vaultProvider: cfg.vaultProvider,
                                passkeyProviderMode: cfg.passkeyProviderMode,
                                outcome: 'calling_native'
                            });

                            const res = await runWithAbortSignal(
                                bridge.nativeGet({
                                    rpId: effectiveRpId,
                                    origin: window.location.origin,
                                    clientDataJson: clientDataJsonStr,
                                    allowCredentials: allowCreds,
                                    userVerification: pk.userVerification || 'preferred',
                                    timeoutMs: (typeof pk.timeout === 'number' && Number.isFinite(pk.timeout)) ? pk.timeout : undefined,
                                    mediation: String((pk && pk.mediation) || (options && options.mediation) || ''),
                                    isInPrivate: Boolean(cfg.isEphemeral)
                                }),
                                options.signal,
                                null
                            );

                            if (options.signal && options.signal.aborted) {
                                throw makeAbortError(options.signal);
                            }
                            if (!res || !res.unsupported) {
                                if (res && res.domError) {
                                    throw new DOMException(res.error || 'The operation was not allowed.', res.domError);
                                }
                                if (!res || res.ok === false || !res.credentialIdHex) {
                                    throw new DOMException((res && res.error) || 'The operation either timed out or was not allowed.', 'NotAllowedError');
                                }
                                const rawIdBytes = hexToBytes(res.credentialIdHex);
                                const authDataBytes = hexToBytes(res.authenticatorDataHex || '');
                                const sigBytes = hexToBytes(res.signatureHex || '');
                                const userHandleBuffer = (res.userHandleHex && res.userHandleHex.length > 0)
                                    ? hexToBytes(res.userHandleHex).buffer
                                    : null;
                                const id = base64url(rawIdBytes);
                                const hasHardwareTransportHint = Array.isArray(pk.allowCredentials) && pk.allowCredentials.some(
                                    c => Array.isArray(c?.transports) && c.transports.some(t => ['usb', 'nfc', 'ble', 'hybrid'].includes(String(t)))
                                );
                                const authenticatorAttachment = res.authenticatorAttachment || (hasHardwareTransportHint ? 'cross-platform' : 'platform');
                                const clientExtResults = (res.clientExtensionResults && typeof res.clientExtensionResults === 'object') ? res.clientExtensionResults : {};

                                const responseObj = createAssertionResponseInstance({
                                    clientDataJSON,
                                    authenticatorData: authDataBytes.buffer,
                                    signature: sigBytes.buffer,
                                    userHandle: userHandleBuffer
                                });

                                const jsonResponse = {
                                    clientDataJSON: base64url(clientDataJSON),
                                    authenticatorData: base64url(authDataBytes.buffer),
                                    signature: base64url(sigBytes.buffer)
                                };
                                if (userHandleBuffer) {
                                    jsonResponse.userHandle = base64url(userHandleBuffer);
                                }

                                return createPublicKeyCredentialInstance({
                                    id,
                                    rawId: rawIdBytes.buffer,
                                    type: "public-key",
                                    authenticatorAttachment,
                                    response: responseObj,
                                    getClientExtensionResults: () => Object.assign({}, clientExtResults),
                                    toJSON: () => ({
                                        id,
                                        rawId: id,
                                        type: "public-key",
                                        authenticatorAttachment,
                                        clientExtensionResults: Object.assign({}, clientExtResults),
                                        response: jsonResponse
                                    })
                                });
                            }
                        }
                        const nativeCreds = window.__qbrowse_native_credentials;
                        const fn = (nativeCreds && typeof nativeCreds.get === 'function') ? nativeCreds.get : origGet;
                        return await fn.call(navigator.credentials, options);
                    };

                    const isHardwareOnlyAllowCredentials = (allowCredentials) => {
                        if (!Array.isArray(allowCredentials) || allowCredentials.length === 0) return false;
                        let sawAnyTransport = false;
                        for (let i = 0; i < allowCredentials.length; i++) {
                            const cred = allowCredentials[i];
                            const transports = cred && Array.isArray(cred.transports) ? cred.transports : null;
                            if (!transports || transports.length === 0) return false;
                            sawAnyTransport = true;
                            const normalized = transports.map(t => String(t || '').toLowerCase());
                            if (normalized.includes('internal')) return false;
                            if (!normalized.some(t => HARDWARE_ONLY_TRANSPORTS.has(t))) return false;
                        }
                        return sawAnyTransport;
                    };

                    // Advertise QVault + Hardware/Hybrid authenticator capabilities accurately
                    // and delegate directly to Chromium native WebAuthn when passkeyProviderMode === 'hardware'
                    try {
                        if (typeof window.PublicKeyCredential !== 'undefined') {
                            window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable = maskPasskeyNative(async function isUserVerifyingPlatformAuthenticatorAvailable() {
                                const cfg = getPasskeyConfig();
                                if (cfg.passkeyProviderMode === 'hardware' || (cfg.vaultProvider || '').startsWith('ext:')) {
                                    if (origIsUVPAA) {
                                        try {
                                            const origRes = await origIsUVPAA();
                                            if (origRes) return true;
                                        } catch (_) {}
                                    }
                                    return Boolean(__qbrowseNativeCaps && (__qbrowseNativeCaps.uvpaa || __qbrowseNativeCaps.nativeSupported));
                                }
                                return true;
                            }, 'isUserVerifyingPlatformAuthenticatorAvailable');
                            window.PublicKeyCredential.isConditionalMediationAvailable = maskPasskeyNative(async function isConditionalMediationAvailable() {
                                const cfg = getPasskeyConfig();
                                if ((cfg.passkeyProviderMode === 'hardware' || (cfg.vaultProvider || '').startsWith('ext:')) && origIsConditionalAvailable) {
                                    try { return await origIsConditionalAvailable(); } catch (_) {}
                                }
                                return false;
                            }, 'isConditionalMediationAvailable');
                            window.PublicKeyCredential.getClientCapabilities = maskPasskeyNative(async function getClientCapabilities() {
                                const cfg = getPasskeyConfig();
                                if (cfg.passkeyProviderMode === 'hardware' || (cfg.vaultProvider || '').startsWith('ext:')) {
                                    const nativeUvpaa = Boolean(__qbrowseNativeCaps && (__qbrowseNativeCaps.uvpaa || __qbrowseNativeCaps.nativeSupported));
                                    const nativeHw = Boolean(__qbrowseNativeCaps && __qbrowseNativeCaps.nativeSupported);
                                    if (origGetCapabilities) {
                                        try {
                                            const nativeCaps = await origGetCapabilities();
                                            if (nativeCaps && typeof nativeCaps === 'object') {
                                                return Object.assign({}, nativeCaps, {
                                                    hybridTransport: Boolean(nativeCaps.hybridTransport || nativeHw),
                                                    passkeyPlatformAuthenticator: Boolean(nativeCaps.passkeyPlatformAuthenticator || nativeUvpaa),
                                                    userVerifyingPlatformAuthenticator: Boolean(nativeCaps.userVerifyingPlatformAuthenticator || nativeUvpaa)
                                                });
                                            }
                                        } catch (_) {}
                                    }
                                    return {
                                        conditionalCreate: false,
                                        conditionalGet: false,
                                        hybridTransport: nativeHw,
                                        passkeyPlatformAuthenticator: nativeUvpaa,
                                        relatedOrigins: false,
                                        signalAllAcceptedCredentials: false,
                                        signalCurrentUserDetails: false,
                                        signalUnknownCredential: false,
                                        userVerifyingPlatformAuthenticator: nativeUvpaa,
                                        'extension:credProps': true
                                    };
                                }
                                return {
                                    conditionalCreate: false,
                                    conditionalGet: false,
                                    hybridTransport: true,
                                    passkeyPlatformAuthenticator: true,
                                    relatedOrigins: false,
                                    signalAllAcceptedCredentials: false,
                                    signalCurrentUserDetails: false,
                                    signalUnknownCredential: false,
                                    userVerifyingPlatformAuthenticator: true,
                                    'extension:credProps': true
                                };
                            }, 'getClientCapabilities');
                            if (typeof window.PublicKeyCredential.parseCreationOptionsFromJSON !== 'function') {
                                window.PublicKeyCredential.parseCreationOptionsFromJSON = maskPasskeyNative(function parseCreationOptionsFromJSON(json) {
                                    if (!json || typeof json !== 'object') {
                                        throw new TypeError('Invalid PublicKeyCredentialCreationOptionsJSON');
                                    }
                                    const out = Object.assign({}, json);
                                    if (typeof json.challenge === 'string') {
                                        out.challenge = base64urlToBytes(json.challenge).buffer;
                                    }
                                    if (json.user && typeof json.user === 'object') {
                                        out.user = Object.assign({}, json.user);
                                        if (typeof json.user.id === 'string') {
                                            out.user.id = base64urlToBytes(json.user.id).buffer;
                                        }
                                    }
                                    if (Array.isArray(json.excludeCredentials)) {
                                        out.excludeCredentials = json.excludeCredentials.map(c => Object.assign({}, c, {
                                            id: typeof c.id === 'string' ? base64urlToBytes(c.id).buffer : c.id
                                        }));
                                    }
                                    return out;
                                }, 'parseCreationOptionsFromJSON');
                            }
                            if (typeof window.PublicKeyCredential.parseRequestOptionsFromJSON !== 'function') {
                                window.PublicKeyCredential.parseRequestOptionsFromJSON = maskPasskeyNative(function parseRequestOptionsFromJSON(json) {
                                    if (!json || typeof json !== 'object') {
                                        throw new TypeError('Invalid PublicKeyCredentialRequestOptionsJSON');
                                    }
                                    const out = Object.assign({}, json);
                                    if (typeof json.challenge === 'string') {
                                        out.challenge = base64urlToBytes(json.challenge).buffer;
                                    }
                                    if (Array.isArray(json.allowCredentials)) {
                                        out.allowCredentials = json.allowCredentials.map(c => Object.assign({}, c, {
                                            id: typeof c.id === 'string' ? base64urlToBytes(c.id).buffer : c.id
                                        }));
                                    }
                                    return out;
                                }, 'parseRequestOptionsFromJSON');
                            }
                        }
                    } catch (_) {}

                    const buildAttestationObject = async (rpId, credIdBytes, pubJwk, backupEligible = true) => {
                        const rpIdHash = new Uint8Array(await window.crypto.subtle.digest("SHA-256", new TextEncoder().encode(rpId)));
                        const credIdLen = new Uint8Array([(credIdBytes.length >> 8) & 0xff, credIdBytes.length & 0xff]);

                        const xBytes = padTo32Bytes(base64urlToBytes(pubJwk.x));
                        const yBytes = padTo32Bytes(base64urlToBytes(pubJwk.y));

                        // Canonical CBOR COSE_Key (EC2, ES256, P-256): {1: 2, 3: -7, -1: 1, -2: x(32B), -3: y(32B)}
                        const coseKey = new Uint8Array(77);
                        let offset = 0;
                        coseKey.set([0xa5, 0x01, 0x02, 0x03, 0x26, 0x20, 0x01], offset); offset += 7;
                        coseKey.set([0x21, 0x58, 0x20], offset); offset += 3;
                        coseKey.set(xBytes, offset); offset += 32;
                        coseKey.set([0x22, 0x58, 0x20], offset); offset += 3;
                        coseKey.set(yBytes, offset); offset += 32;

                        const authData = new Uint8Array(32 + 1 + 4 + 16 + 2 + credIdBytes.length + coseKey.length);
                        offset = 0;
                        authData.set(rpIdHash, offset); offset += 32;
                        // Flags: UP(0x01) | UV(0x04) | BE(0x08) | BS(0x10) | AT(0x40) = 0x5d for synced passkeys
                        authData[offset++] = backupEligible ? 0x5d : 0x45;
                        authData.set([0, 0, 0, 0], offset); offset += 4; // signCount = 0 for synced multi-device passkeys
                        authData.set(new Uint8Array(16), offset); offset += 16; // aaguid (all-zero for "none" attestation)
                        authData.set(credIdLen, offset); offset += 2;
                        authData.set(credIdBytes, offset); offset += credIdBytes.length;
                        authData.set(coseKey, offset);

                        // Canonical CBOR map: {"fmt": "none", "attStmt": {}, "authData": bstr}
                        const mapPrefix = new Uint8Array([
                            0xa3,
                            0x63, 0x66, 0x6d, 0x74, 0x64, 0x6e, 0x6f, 0x6e, 0x65,
                            0x67, 0x61, 0x74, 0x74, 0x53, 0x74, 0x6d, 0x74, 0xa0,
                            0x68, 0x61, 0x75, 0x74, 0x68, 0x44, 0x61, 0x74, 0x61
                        ]);
                        const authDataLenHeader = encodeCborBstrHeader(authData.length);
                        const attestationObject = new Uint8Array(mapPrefix.length + authDataLenHeader.length + authData.length);
                        attestationObject.set(mapPrefix, 0);
                        attestationObject.set(authDataLenHeader, mapPrefix.length);
                        attestationObject.set(authData, mapPrefix.length + authDataLenHeader.length);

                        return { attestationObject: attestationObject.buffer, authData: authData.buffer };
                    };

                    // Convert WebCrypto IEEE P1363 ECDSA P-256 signature (r || s) to canonical Low-S ASN.1 DER
                    const P256_N = BigInt('0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551');
                    const P256_HALF_N = P256_N >> 1n;

                    const p1363ToDER = (sigBuffer) => {
                        const sig = toUint8Array(sigBuffer);
                        if (sig.length !== 64) {
                            throw new Error('Unexpected ECDSA P-256 signature length: ' + sig.length);
                        }
                        const rBytes = sig.slice(0, 32);
                        let sBytes = sig.slice(32, 64);

                        // Canonical Low-S normalization
                        try {
                            let sVal = 0n;
                            for (let i = 0; i < 32; i++) sVal = (sVal << 8n) | BigInt(sBytes[i]);
                            if (sVal > P256_HALF_N) {
                                sVal = P256_N - sVal;
                                const lowS = new Uint8Array(32);
                                for (let i = 31; i >= 0; i--) {
                                    lowS[i] = Number(sVal & 0xffn);
                                    sVal >>= 8n;
                                }
                                sBytes = lowS;
                            }
                        } catch (_) {}

                        const toDerInt = (bytes) => {
                            let i = 0;
                            while (i < bytes.length - 1 && bytes[i] === 0) i++;
                            let val = bytes.slice(i);
                            if ((val[0] & 0x80) !== 0) {
                                const padded = new Uint8Array(val.length + 1);
                                padded[0] = 0;
                                padded.set(val, 1);
                                val = padded;
                            }
                            return val;
                        };
                        const rDer = toDerInt(rBytes);
                        const sDer = toDerInt(sBytes);
                        const der = new Uint8Array(2 + 2 + rDer.length + 2 + sDer.length);
                        let offset = 0;
                        der[offset++] = 0x30;
                        der[offset++] = 2 + rDer.length + 2 + sDer.length;
                        der[offset++] = 0x02;
                        der[offset++] = rDer.length;
                        der.set(rDer, offset); offset += rDer.length;
                        der[offset++] = 0x02;
                        der[offset++] = sDer.length;
                        der.set(sDer, offset);
                        return der.buffer;
                    };

                    const origCreateImpl = async function(options) {
                        if (options && options.publicKey) {
                            if (options.signal && options.signal.aborted) {
                                throw makeAbortError(options.signal);
                            }

                            const cfg = getPasskeyConfig();
                            const pk = options.publicKey;

                            // Rule 1: User configured Hardware / System Key or an extension vault as primary provider
                            if (cfg.passkeyProviderMode === 'hardware' || (cfg.vaultProvider || '').startsWith('ext:')) {
                                return await invokeNativeCreate(options);
                            }

                            // Rule 2: Site explicitly requests a cross-platform / roaming hardware security key (YubiKey, FIDO2, NFC/USB/BLE)
                            if (pk.authenticatorSelection && pk.authenticatorSelection.authenticatorAttachment === 'cross-platform') {
                                debugLog("[QVault Passkey] cross-platform authenticator requested — routing directly to native Hardware WebAuthn");
                                return await invokeNativeCreate(options);
                            }

                            // Rule 6: Ephemeral Ghost/Tor session where QVault cannot persist passkeys -> route to native hardware/OS authenticator when fallback enabled
                            if (cfg.isEphemeral && cfg.passkeyHardwareFallback) {
                                debugLog("[QVault Passkey] Ephemeral session — routing passkey creation to native Hardware / System WebAuthn");
                                return await invokeNativeCreate(options);
                            }

                            if (!window.__qbrowse_passkey_bridge) {
                                if (cfg.passkeyHardwareFallback) {
                                    return await invokeNativeCreate(options);
                                }
                                throw new DOMException("Passkey creation is unavailable.", "NotAllowedError");
                            }

                            const currentHost = String(window.location.hostname || '').trim().toLowerCase().replace(/\\.$/, '');
                            const effectiveRpId = String(pk.rp?.id || currentHost).trim().toLowerCase().replace(/\\.$/, '');
                            if (!isValidRpIdForHost(effectiveRpId, currentHost)) {
                                throw new DOMException("The relying party ID is not a registrable domain suffix of, nor equal to the current domain.", "SecurityError");
                            }

                            // Rule 3: Verify ES256 (-7) is accepted by pubKeyCredParams; if not and fallback enabled, delegate to hardware key (e.g. RS256/Ed25519)
                            if (Array.isArray(pk.pubKeyCredParams) && pk.pubKeyCredParams.length > 0) {
                                const acceptsEs256 = pk.pubKeyCredParams.some(p => p && p.type === 'public-key' && Number(p.alg) === -7);
                                if (!acceptsEs256) {
                                    if (cfg.passkeyHardwareFallback) {
                                        debugLog("[QVault Passkey] Non-ES256 pubKeyCredParams — falling back to native Hardware / System WebAuthn");
                                        return await invokeNativeCreate(options);
                                    }
                                    throw new DOMException("None of the requested publicKeyCredParams algorithms are supported.", "NotSupportedError");
                                }
                            }

                            const username = String(pk.user?.name || pk.user?.displayName || 'user');
                            const displayName = String(pk.user?.displayName || username);
                            const userHandleBytes = pk.user?.id ? toUint8Array(pk.user.id) : new Uint8Array(0);
                            const userHandleHex = userHandleBytes.byteLength > 0 ? bytesToHex(userHandleBytes) : '';
                            const excludeCredIds = Array.isArray(pk.excludeCredentials)
                                ? pk.excludeCredentials.map(c => {
                                    try { return c && c.id ? bytesToHex(c.id) : null; } catch (_) { return null; }
                                }).filter(Boolean)
                                : [];

                            const requestId = 'pkc_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
                            debugLog("[QVault Passkey] Intercepted credentials.create in Main World! rpId:", effectiveRpId, "user:", username);

                            const res = await runWithAbortSignal(
                                window.__qbrowse_passkey_bridge.create({
                                    requestId,
                                    rpId: effectiveRpId,
                                    rpName: pk.rp?.name || '',
                                    username,
                                    displayName,
                                    userHandleHex,
                                    excludeCredentials: excludeCredIds,
                                    timeout: pk.timeout
                                }),
                                options.signal,
                                requestId
                            );

                            if (options.signal && options.signal.aborted) {
                                throw makeAbortError(options.signal);
                            }
                            if (res && res.excluded) {
                                throw new DOMException("The user attempted to register an authenticator that contains one of the credentials already registered with the relying party.", "InvalidStateError");
                            }
                            if (res && res.aborted) {
                                throw makeAbortError(options.signal);
                            }
                            if (res && res.fallbackToNative) {
                                debugLog("[QVault Passkey] User selected Hardware / System Key — handing off credentials.create to native WebAuthn");
                                return await invokeNativeCreate(options);
                            }
                            if (res && res.ephemeral && cfg.passkeyHardwareFallback) {
                                debugLog("[QVault Passkey] Ephemeral vault cannot persist passkey — falling back to native Hardware WebAuthn");
                                return await invokeNativeCreate(options);
                            }
                            if (!res || res.denied || res.saveFailed || !res.credIdHex || !res.pubJwk) {
                                throw new DOMException("The operation either timed out or was not allowed.", "NotAllowedError");
                            }

                            const rawIdBytes = hexToBytes(res.credIdHex);
                            const { attestationObject, authData } = await buildAttestationObject(
                                effectiveRpId,
                                rawIdBytes,
                                res.pubJwk,
                                res.backupEligible !== false
                            );
                            const spkiBuffer = res.pubSpkiHex ? hexToBytes(res.pubSpkiHex).buffer : null;

                            const challenge = pk.challenge;
                            const challengeStr = typeof challenge === 'string'
                                ? challenge
                                : (challenge ? base64url(challenge) : '');

                            const clientDataObj = {
                                type: "webauthn.create",
                                challenge: challengeStr,
                                origin: window.location.origin,
                                crossOrigin: isCrossOriginContext()
                            };
                            const clientDataJSON = new TextEncoder().encode(JSON.stringify(clientDataObj)).buffer;
                            const id = base64url(rawIdBytes);
                            const transports = ["hybrid", "internal"];

                            const clientExtResults = {};
                            if (pk.extensions && pk.extensions.credProps) {
                                clientExtResults.credProps = { rk: true };
                            }

                            const responseObj = createAttestationResponseInstance({
                                clientDataJSON,
                                attestationObject,
                                getPublicKey: () => spkiBuffer ? spkiBuffer.slice(0) : null,
                                getPublicKeyAlgorithm: () => -7,
                                getTransports: () => transports.slice(),
                                getAuthenticatorData: () => authData.slice(0)
                            });

                            return createPublicKeyCredentialInstance({
                                id,
                                rawId: rawIdBytes.buffer,
                                type: "public-key",
                                authenticatorAttachment: "platform",
                                response: responseObj,
                                getClientExtensionResults: () => Object.assign({}, clientExtResults),
                                toJSON: () => ({
                                    id,
                                    rawId: id,
                                    type: "public-key",
                                    authenticatorAttachment: "platform",
                                    clientExtensionResults: Object.assign({}, clientExtResults),
                                    response: {
                                        clientDataJSON: base64url(clientDataJSON),
                                        attestationObject: base64url(attestationObject),
                                        authenticatorData: base64url(authData),
                                        transports: transports.slice(),
                                        publicKey: spkiBuffer ? base64url(spkiBuffer) : null,
                                        publicKeyAlgorithm: -7
                                    }
                                })
                            });
                        }
                        return await invokeNativeCreate(options);
                    };

                    const getCreateDebugMeta = (options) => {
                        const pk = options && options.publicKey ? options.publicKey : null;
                        const currentHost = String(window.location.hostname || '').trim().toLowerCase().replace(/\\.$/, '');
                        const rpId = pk ? String((pk.rp && pk.rp.id) || currentHost).trim().toLowerCase().replace(/\\.$/, '') : currentHost;
                        const mediation = String((pk && pk.mediation) || (options && options.mediation) || '');
                        return { rpId, mediation };
                    };

                    const getGetDebugMeta = (options) => {
                        const pk = options && options.publicKey ? options.publicKey : null;
                        const currentHost = String(window.location.hostname || '').trim().toLowerCase().replace(/\\.$/, '');
                        const rpId = pk ? String(pk.rpId || currentHost).trim().toLowerCase().replace(/\\.$/, '') : currentHost;
                        const mediation = String((pk && pk.mediation) || (options && options.mediation) || '');
                        const allowCredentialsCount = pk && Array.isArray(pk.allowCredentials) ? pk.allowCredentials.length : 0;
                        const action = options && options.identity ? 'get.identity' : 'get';
                        return { rpId, mediation, allowCredentialsCount, action };
                    };

                    const activeExtCreateOptions = new WeakSet();
                    const activeExtGetOptions = new WeakSet();
                    let extConditionalInFlight = 0;

                    const qbrowseDispatcherCreate = async function(options) {
                        const cfg = getPasskeyConfig();
                        const { rpId, mediation } = getCreateDebugMeta(options);

                        // Case 1: Extension fallback re-entry -> route straight to native WebAuthn
                        if (options && typeof options === 'object' && activeExtCreateOptions.has(options)) {
                            try {
                                const res = await invokeNativeCreate(options);
                                recordPasskeyDebug({ action: 'create', rpId, mediation, allowCredentialsCount: 0, vaultProvider: cfg.vaultProvider, passkeyProviderMode: cfg.passkeyProviderMode, outcome: 'ext_fallback_native' });
                                return res;
                            } catch (err) {
                                recordPasskeyDebug({ action: 'create', rpId, mediation, allowCredentialsCount: 0, vaultProvider: cfg.vaultProvider, passkeyProviderMode: cfg.passkeyProviderMode, outcome: 'ext_fallback_error', error: err && err.name ? (err.name + ': ' + (err.message || '')) : String(err || 'Error') });
                                throw err;
                            }
                        }

                        // Case 2: Hardware / System Key mode -> ignore extension override, route straight to native WebAuthn
                        if (cfg.passkeyProviderMode === 'hardware') {
                            try {
                                const res = await invokeNativeCreate(options);
                                recordPasskeyDebug({ action: 'create', rpId, mediation, allowCredentialsCount: 0, vaultProvider: cfg.vaultProvider, passkeyProviderMode: cfg.passkeyProviderMode, outcome: 'hardware_success' });
                                return res;
                            } catch (err) {
                                recordPasskeyDebug({ action: 'create', rpId, mediation, allowCredentialsCount: 0, vaultProvider: cfg.vaultProvider, passkeyProviderMode: cfg.passkeyProviderMode, outcome: 'hardware_error', error: err && err.name ? (err.name + ': ' + (err.message || '')) : String(err || 'Error') });
                                throw err;
                            }
                        }

                        // Case 3: External extension vault active
                        if ((cfg.vaultProvider || '').startsWith('ext:')) {
                            if (typeof extCredentialsCreate === 'function') {
                                recordPasskeyDebug({ action: 'create', rpId, mediation, allowCredentialsCount: 0, vaultProvider: cfg.vaultProvider, passkeyProviderMode: cfg.passkeyProviderMode, outcome: 'delegated_to_ext' });
                                if (options && typeof options === 'object') activeExtCreateOptions.add(options);
                                try {
                                    const res = await extCredentialsCreate.call(navigator.credentials, options);
                                    recordPasskeyDebug({ action: 'create', rpId, mediation, allowCredentialsCount: 0, vaultProvider: cfg.vaultProvider, passkeyProviderMode: cfg.passkeyProviderMode, outcome: 'ext_success' });
                                    return res;
                                } catch (err) {
                                    recordPasskeyDebug({ action: 'create', rpId, mediation, allowCredentialsCount: 0, vaultProvider: cfg.vaultProvider, passkeyProviderMode: cfg.passkeyProviderMode, outcome: 'ext_error', error: err && err.name ? (err.name + ': ' + (err.message || '')) : String(err || 'Error') });
                                    throw err;
                                } finally {
                                    if (options && typeof options === 'object') activeExtCreateOptions.delete(options);
                                }
                            }
                            try {
                                const res = await invokeNativeCreate(options);
                                recordPasskeyDebug({ action: 'create', rpId, mediation, allowCredentialsCount: 0, vaultProvider: cfg.vaultProvider, passkeyProviderMode: cfg.passkeyProviderMode, outcome: 'ext_missing_fallback_native' });
                                return res;
                            } catch (err) {
                                recordPasskeyDebug({ action: 'create', rpId, mediation, allowCredentialsCount: 0, vaultProvider: cfg.vaultProvider, passkeyProviderMode: cfg.passkeyProviderMode, outcome: 'ext_missing_fallback_error', error: err && err.name ? (err.name + ': ' + (err.message || '')) : String(err || 'Error') });
                                throw err;
                            }
                        }

                        // Case 4: QVault mode -> ignore any extension hijack, run QVault + auto hardware fallback
                        try {
                            const result = await origCreateImpl(options);
                            recordPasskeyDebug({
                                action: 'create',
                                rpId,
                                mediation,
                                allowCredentialsCount: 0,
                                vaultProvider: cfg.vaultProvider,
                                passkeyProviderMode: cfg.passkeyProviderMode,
                                outcome: 'success'
                            });
                            return result;
                        } catch (err) {
                            recordPasskeyDebug({
                                action: 'create',
                                rpId,
                                mediation,
                                allowCredentialsCount: 0,
                                vaultProvider: cfg.vaultProvider,
                                passkeyProviderMode: cfg.passkeyProviderMode,
                                outcome: 'error',
                                error: err && err.name ? (err.name + ': ' + (err.message || '')) : String(err || 'Error')
                            });
                            throw err;
                        }
                    };

                    const origGetImpl = async function(options) {
                        if (options && options.identity) {
                            // FedCM is not supported in desktop Electron: reject with NotSupportedError to trigger immediate popup fallback
                            return Promise.reject(new DOMException('FedCM is not supported in this environment', 'NotSupportedError'));
                        }
                        if (options && options.publicKey) {
                            if (options.signal && options.signal.aborted) {
                                throw makeAbortError(options.signal);
                            }

                            const cfg = getPasskeyConfig();

                            // Rule 1 & Rule 7: When provider mode is 'hardware' or an extension vault is active, forward all get calls directly to native WebAuthn
                            if (cfg.passkeyProviderMode === 'hardware' || (cfg.vaultProvider || '').startsWith('ext:')) {
                                return await invokeNativeGet(options);
                            }

                            const isConditional = options.publicKey.mediation === 'conditional' || options.mediation === 'conditional';
                            if (isConditional) {
                                // Never invoke native Windows WebAuthn (origGet) or modals on background conditional mediation probes in QVault mode!
                                // If an AbortSignal was passed, wait quietly until aborted; otherwise reject quietly with NotAllowedError.
                                if (options.signal) {
                                    if (options.signal.aborted) {
                                        throw makeAbortError(options.signal);
                                    }
                                    return await new Promise((_, reject) => {
                                        options.signal.addEventListener('abort', () => {
                                            reject(makeAbortError(options.signal));
                                        }, { once: true });
                                    });
                                }
                                throw new DOMException('Conditional passkey mediation is disabled.', 'NotAllowedError');
                            }

                            if (!window.__qbrowse_passkey_bridge) {
                                if (cfg.passkeyHardwareFallback) {
                                    return await invokeNativeGet(options);
                                }
                                throw new DOMException('No passkey available in QVault.', 'NotAllowedError');
                            }

                            const pk = options.publicKey;
                            const currentHost = String(window.location.hostname || '').trim().toLowerCase().replace(/\\.$/, '');
                            const effectiveRpId = String(pk.rpId || currentHost).trim().toLowerCase().replace(/\\.$/, '');
                            if (!isValidRpIdForHost(effectiveRpId, currentHost)) {
                                throw new DOMException("The relying party ID is not a registrable domain suffix of, nor equal to the current domain.", "SecurityError");
                            }

                            const allowCredIds = Array.isArray(pk.allowCredentials)
                                ? pk.allowCredentials.map(c => {
                                    try { return c && c.id ? bytesToHex(c.id) : null; } catch (_) { return null; }
                                }).filter(Boolean)
                                : [];
                            const hardwareOnlyTransports = isHardwareOnlyAllowCredentials(pk.allowCredentials);
                            if (hardwareOnlyTransports && cfg.passkeyHardwareFallback) {
                                debugLog("[QVault Passkey] allowCredentials restricts to hardware transports — routing directly to native WebAuthn for", effectiveRpId);
                                return await invokeNativeGet(options);
                            }

                            const requestId = 'pkg_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
                            debugLog("[QVault Passkey] Intercepted credentials.get in Main World! rpId:", effectiveRpId, "allowCreds:", allowCredIds.length, "hwOnlyTransports:", hardwareOnlyTransports);

                            const res = await runWithAbortSignal(
                                window.__qbrowse_passkey_bridge.get({
                                    requestId,
                                    conditional: false,
                                    rpId: effectiveRpId,
                                    allowCredentials: allowCredIds,
                                    hardwareOnlyTransports,
                                    hardwareFallback: cfg.passkeyHardwareFallback,
                                    timeout: pk.timeout
                                }),
                                options.signal,
                                requestId
                            );

                            if (options.signal && options.signal.aborted) {
                                throw makeAbortError(options.signal);
                            }
                            if (res && res.aborted) {
                                throw makeAbortError(options.signal);
                            }
                            // User explicitly clicked "Use Hardware / System Key" in PasskeyVerificationModal
                            if (res && res.fallbackToNative) {
                                debugLog("[QVault Passkey] User selected Hardware / System Key — handing off credentials.get to native WebAuthn");
                                return await invokeNativeGet(options);
                            }
                            // User explicitly clicked Cancel -> NEVER invoke native fallback
                            if (res && res.denied) {
                                throw new DOMException("The operation either timed out or was not allowed.", "NotAllowedError");
                            }
                            // Rules 4, 5, 6: No matching QVault passkey (including hardware-only transports or Ghost/Tor without vault key) -> seamlessly fall back to native WebAuthn when enabled
                            if (cfg.passkeyHardwareFallback && (!res || res.noPasskey || res.noKey)) {
                                debugLog("[QVault Passkey] No matching QVault passkey — falling back to native Hardware / System WebAuthn for", effectiveRpId);
                                return await invokeNativeGet(options);
                            }
                            if (!res || res.noPasskey || res.noKey || res.conditionalIgnored || !res.credIdHex || !res.privateKey) {
                                throw new DOMException("The operation either timed out or was not allowed.", "NotAllowedError");
                            }

                            const rawIdBytes = hexToBytes(res.credIdHex);
                            const challenge = pk.challenge;
                            const challengeStr = typeof challenge === 'string'
                                ? challenge
                                : (challenge ? base64url(challenge) : '');

                            const clientDataObj = {
                                type: "webauthn.get",
                                challenge: challengeStr,
                                origin: window.location.origin,
                                crossOrigin: isCrossOriginContext()
                            };
                            const clientDataJSON = new TextEncoder().encode(JSON.stringify(clientDataObj)).buffer;
                            const id = base64url(rawIdBytes);

                            // Always hash effectiveRpId (e.g. "google.com" when on accounts.google.com)
                            const authData = new Uint8Array(37);
                            authData.set(new Uint8Array(await window.crypto.subtle.digest("SHA-256", new TextEncoder().encode(effectiveRpId))), 0);
                            // Flags: UP|UV|BE|BS (0x1d) for synced passkeys; preserve UP|UV (0x05) for legacy passkeys created with BE=0
                            authData[32] = res.backupEligible ? 0x1d : 0x05;

                            let signatureBuffer;
                            try {
                                const privKey = await window.crypto.subtle.importKey(
                                    "jwk",
                                    res.privateKey,
                                    { name: "ECDSA", namedCurve: "P-256" },
                                    false,
                                    ["sign"]
                                );
                                const clientDataHash = await window.crypto.subtle.digest("SHA-256", clientDataJSON);
                                const signedData = new Uint8Array(authData.length + clientDataHash.byteLength);
                                signedData.set(authData, 0);
                                signedData.set(new Uint8Array(clientDataHash), authData.length);
                                const rawSig = await window.crypto.subtle.sign(
                                    { name: "ECDSA", hash: { name: "SHA-256" } },
                                    privKey,
                                    signedData
                                );
                                signatureBuffer = p1363ToDER(rawSig);
                            } catch (err) {
                                console.warn("[QVault Passkey] ECDSA sign error:", err);
                                throw new DOMException("Failed to sign WebAuthn assertion.", "NotAllowedError");
                            }

                            const userHandleBuffer = (res.userHandleHex && res.userHandleHex.length > 0)
                                ? hexToBytes(res.userHandleHex).buffer
                                : null;

                            const clientExtResults = {};
                            const responseObj = createAssertionResponseInstance({
                                clientDataJSON,
                                authenticatorData: authData.buffer,
                                signature: signatureBuffer,
                                userHandle: userHandleBuffer
                            });

                            const jsonResponse = {
                                clientDataJSON: base64url(clientDataJSON),
                                authenticatorData: base64url(authData.buffer),
                                signature: base64url(signatureBuffer)
                            };
                            if (userHandleBuffer) {
                                jsonResponse.userHandle = base64url(userHandleBuffer);
                            }

                            return createPublicKeyCredentialInstance({
                                id,
                                rawId: rawIdBytes.buffer,
                                type: "public-key",
                                authenticatorAttachment: "platform",
                                response: responseObj,
                                getClientExtensionResults: () => Object.assign({}, clientExtResults),
                                toJSON: () => ({
                                    id,
                                    rawId: id,
                                    type: "public-key",
                                    authenticatorAttachment: "platform",
                                    clientExtensionResults: Object.assign({}, clientExtResults),
                                    response: jsonResponse
                                })
                            });
                        }
                        return await invokeNativeGet(options);
                    };

                    const qbrowseDispatcherGet = async function(options) {
                        const cfg = getPasskeyConfig();
                        const { rpId, mediation, allowCredentialsCount, action } = getGetDebugMeta(options);
                        const isConditional = mediation === 'conditional';

                        if (options && options.identity) {
                            recordPasskeyDebug({ action: 'get.identity', rpId, mediation, allowCredentialsCount, vaultProvider: cfg.vaultProvider, passkeyProviderMode: cfg.passkeyProviderMode, outcome: 'rejected_fedcm' });
                            return Promise.reject(new DOMException('FedCM is not supported in this environment', 'NotSupportedError'));
                        }

                        // Case 1: Extension fallback re-entry -> route straight to native WebAuthn
                        if ((options && typeof options === 'object' && activeExtGetOptions.has(options)) || (isConditional && extConditionalInFlight > 0)) {
                            try {
                                const res = await invokeNativeGet(options);
                                recordPasskeyDebug({ action, rpId, mediation, allowCredentialsCount, vaultProvider: cfg.vaultProvider, passkeyProviderMode: cfg.passkeyProviderMode, outcome: 'ext_fallback_native' });
                                return res;
                            } catch (err) {
                                recordPasskeyDebug({ action, rpId, mediation, allowCredentialsCount, vaultProvider: cfg.vaultProvider, passkeyProviderMode: cfg.passkeyProviderMode, outcome: 'ext_fallback_error', error: err && err.name ? (err.name + ': ' + (err.message || '')) : String(err || 'Error') });
                                throw err;
                            }
                        }

                        // Case 2: Hardware / System Key mode -> ignore extension override, route straight to native WebAuthn
                        if (cfg.passkeyProviderMode === 'hardware') {
                            try {
                                const res = await invokeNativeGet(options);
                                recordPasskeyDebug({ action, rpId, mediation, allowCredentialsCount, vaultProvider: cfg.vaultProvider, passkeyProviderMode: cfg.passkeyProviderMode, outcome: 'hardware_success' });
                                return res;
                            } catch (err) {
                                recordPasskeyDebug({ action, rpId, mediation, allowCredentialsCount, vaultProvider: cfg.vaultProvider, passkeyProviderMode: cfg.passkeyProviderMode, outcome: 'hardware_error', error: err && err.name ? (err.name + ': ' + (err.message || '')) : String(err || 'Error') });
                                throw err;
                            }
                        }

                        // Case 3: External extension vault active
                        if ((cfg.vaultProvider || '').startsWith('ext:')) {
                            if (typeof extCredentialsGet === 'function') {
                                recordPasskeyDebug({ action, rpId, mediation, allowCredentialsCount, vaultProvider: cfg.vaultProvider, passkeyProviderMode: cfg.passkeyProviderMode, outcome: 'delegated_to_ext' });
                                if (options && typeof options === 'object') activeExtGetOptions.add(options);
                                if (isConditional) extConditionalInFlight++;
                                try {
                                    const res = await extCredentialsGet.call(navigator.credentials, options);
                                    recordPasskeyDebug({ action, rpId, mediation, allowCredentialsCount, vaultProvider: cfg.vaultProvider, passkeyProviderMode: cfg.passkeyProviderMode, outcome: 'ext_success' });
                                    return res;
                                } catch (err) {
                                    recordPasskeyDebug({ action, rpId, mediation, allowCredentialsCount, vaultProvider: cfg.vaultProvider, passkeyProviderMode: cfg.passkeyProviderMode, outcome: 'ext_error', error: err && err.name ? (err.name + ': ' + (err.message || '')) : String(err || 'Error') });
                                    throw err;
                                } finally {
                                    if (isConditional) extConditionalInFlight = Math.max(0, extConditionalInFlight - 1);
                                    if (options && typeof options === 'object') activeExtGetOptions.delete(options);
                                }
                            }
                            try {
                                const res = await invokeNativeGet(options);
                                recordPasskeyDebug({ action, rpId, mediation, allowCredentialsCount, vaultProvider: cfg.vaultProvider, passkeyProviderMode: cfg.passkeyProviderMode, outcome: 'ext_missing_fallback_native' });
                                return res;
                            } catch (err) {
                                recordPasskeyDebug({ action, rpId, mediation, allowCredentialsCount, vaultProvider: cfg.vaultProvider, passkeyProviderMode: cfg.passkeyProviderMode, outcome: 'ext_missing_fallback_error', error: err && err.name ? (err.name + ': ' + (err.message || '')) : String(err || 'Error') });
                                throw err;
                            }
                        }

                        // Case 4: QVault mode -> ignore any extension hijack, run QVault + auto hardware fallback
                        try {
                            const result = await origGetImpl(options);
                            recordPasskeyDebug({
                                action,
                                rpId,
                                mediation,
                                allowCredentialsCount,
                                vaultProvider: cfg.vaultProvider,
                                passkeyProviderMode: cfg.passkeyProviderMode,
                                outcome: 'success'
                            });
                            return result;
                        } catch (err) {
                            recordPasskeyDebug({
                                action,
                                rpId,
                                mediation,
                                allowCredentialsCount,
                                vaultProvider: cfg.vaultProvider,
                                passkeyProviderMode: cfg.passkeyProviderMode,
                                outcome: 'error',
                                error: err && err.name ? (err.name + ': ' + (err.message || '')) : String(err || 'Error')
                            });
                            throw err;
                        }
                    };

                    try {
                        Object.defineProperty(qbrowseDispatcherGet, 'name', { value: 'get', configurable: true });
                        Object.defineProperty(qbrowseDispatcherCreate, 'name', { value: 'create', configurable: true });
                        maskPasskeyNative(qbrowseDispatcherGet, 'get');
                        maskPasskeyNative(qbrowseDispatcherCreate, 'create');
                    } catch (_) {}

                    try {
                        Object.defineProperty(navigator.credentials, 'get', {
                            configurable: true,
                            enumerable: true,
                            get() { return qbrowseDispatcherGet; },
                            set(fn) {
                                if (typeof fn === 'function' && fn !== qbrowseDispatcherGet) {
                                    extCredentialsGet = fn;
                                } else {
                                    extCredentialsGet = null;
                                }
                            }
                        });
                        Object.defineProperty(navigator.credentials, 'create', {
                            configurable: true,
                            enumerable: true,
                            get() { return qbrowseDispatcherCreate; },
                            set(fn) {
                                if (typeof fn === 'function' && fn !== qbrowseDispatcherCreate) {
                                    extCredentialsCreate = fn;
                                } else {
                                    extCredentialsCreate = null;
                                }
                            }
                        });
                    } catch (_) {
                        navigator.credentials.get = qbrowseDispatcherGet;
                        navigator.credentials.create = qbrowseDispatcherCreate;
                    }
                })();
            `;

            if (typeof webFrame !== 'undefined' && webFrame.executeJavaScript) {
                webFrame.executeJavaScript(code).catch(() => {});
            }
        } catch(err) {}
    };

    if (!isExtensionPage) {
        injectMainWorldPasskeyOverride();
        if (typeof window !== 'undefined') window.addEventListener('DOMContentLoaded', injectMainWorldPasskeyOverride);
    }

};
