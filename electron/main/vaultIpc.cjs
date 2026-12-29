'use strict';

module.exports = function registerVaultIpc(ctx) {
    const {
        BrowserWindow,
        VALID_VAULT_PROVIDER_RE,
        assertTrustedAppShell,
        browserWindows,
        crypto,
        deriveKey,
        deriveLegacyKey,
        deriveLegacyKey2026,
        encrypt,
        ensureVault,
        extractVaultItemMeta,
        getDecryptedVaultItemsCached,
        getLockedVaultSummaryCached,
        healAndDecryptVaultItems,
        ipcMain,
        isEncryptedPayload,
        os,
        readVaultSync,
        resolvePasskeyConfig,
        rustBridge,
        safeDecrypt,
        safeStorage,
        systemPreferences,
        writeVaultSync
    } = ctx;

    ipcMain.handle('vault-get-status', async () => {
        try {
            await ensureVault();
            const vault = readVaultSync();
            return {
                isInitialized: (vault.canary || vault.testEncryption) ? true : false,
                isUnlocked: Boolean(ctx.masterKey),
                hasPin: Boolean(vault.pinConfig?.enabled && vault.pinConfig?.wrappedSecret),
                hasWindowsHello: process.platform !== 'linux' && Boolean((vault.canary || vault.testEncryption) && vault.bioConfig?.enabled === true && (vault.bioConfig?.wrappedSecretBase64 || vault.osKeyWrap)),
                itemCount: Array.isArray(vault.passwords) ? vault.passwords.length : 0,
                failedPinAttempts: vault.pinConfig?.failedAttempts || 0,
                pinLockUntil: vault.pinConfig?.lockUntil || 0
            };
        } catch (e) {
            return {
                isInitialized: false,
                isUnlocked: false,
                hasPin: false,
                hasWindowsHello: false,
                itemCount: 0,
                failedPinAttempts: 0,
                pinLockUntil: 0
            };
        }
    });

    function wrapMasterKeyForOS(vault, keyBuffer, masterPasswordStr) {
        if (!keyBuffer || !Buffer.isBuffer(keyBuffer) || !vault) return;
        try {
            const secretJson = JSON.stringify({
                keyHex: keyBuffer.toString('hex'),
                masterPassword: masterPasswordStr || ctx.activeMasterPassword || ''
            });
            if (safeStorage && safeStorage.isEncryptionAvailable()) {
                vault.osKeyWrap = {
                    useSafeStorage: true,
                    wrappedKeyBase64: safeStorage.encryptString(secretJson).toString('base64')
                };
            } else {
                console.warn('[Vault] OS credential encryption (safeStorage) unavailable; skipping OS key wrapping.');
                return;
            }
        } catch (err) {
            console.warn('[Vault] Failed to wrap master key for OS:', err);
        }
    }

    function tryUnwrapMasterKeyFromOS(vault) {
        if (!vault) return null;
        // 1. Try vault.osKeyWrap
        const wrapData = vault.osKeyWrap;
        if (wrapData) {
            try {
                let secretJson = '';
                const wrappedBase64 = typeof wrapData === 'string' ? wrapData : wrapData.wrappedKeyBase64;
                const useSafe = typeof wrapData === 'object' ? wrapData.useSafeStorage !== false : true;

                if (useSafe && safeStorage && safeStorage.isEncryptionAvailable()) {
                    try {
                        secretJson = safeStorage.decryptString(Buffer.from(wrappedBase64, 'base64'));
                    } catch (_) {}
                }
                if (!secretJson) {
                    const machineKey = deriveLegacyKey(os.hostname() + (os.userInfo()?.username || 'user') + 'QBrowseOSKey');
                    try {
                        const raw = Buffer.from(wrappedBase64, 'base64').toString('utf8');
                        secretJson = safeDecrypt(raw, machineKey);
                    } catch (_) {}
                }
                if (secretJson) {
                    const parsed = JSON.parse(secretJson);
                    if (parsed.keyHex) {
                        return {
                            masterKey: Buffer.from(parsed.keyHex, 'hex'),
                            masterPassword: parsed.masterPassword || null
                        };
                    }
                }
            } catch (err) {
                console.warn('[Vault] tryUnwrapMasterKeyFromOS osKeyWrap failed:', err);
            }
        }
        // 2. Try vault.bioConfig
        if (vault.bioConfig?.wrappedSecretBase64) {
            try {
                let secretJson = '';
                if (vault.bioConfig.useSafeStorage && safeStorage && safeStorage.isEncryptionAvailable()) {
                    try {
                        secretJson = safeStorage.decryptString(Buffer.from(vault.bioConfig.wrappedSecretBase64, 'base64'));
                    } catch (_) {}
                }
                if (!secretJson) {
                    const machineKey = deriveLegacyKey(os.hostname() + (os.userInfo()?.username || 'user') + 'QBrowseBio');
                    try {
                        const raw = Buffer.from(vault.bioConfig.wrappedSecretBase64, 'base64').toString('utf8');
                        secretJson = safeDecrypt(raw, machineKey);
                    } catch (_) {}
                }
                if (secretJson) {
                    const parsed = JSON.parse(secretJson);
                    if (parsed.keyHex) {
                        return {
                            masterKey: Buffer.from(parsed.keyHex, 'hex'),
                            masterPassword: parsed.masterPassword || null
                        };
                    }
                }
            } catch (err) {
                console.warn('[Vault] tryUnwrapMasterKeyFromOS bioConfig failed:', err);
            }
        }
        return null;
    }

    ipcMain.handle('vault-unlock', async (event, masterPassword) => {
        assertTrustedAppShell(event, 'vault-unlock');
        try {
            if (!masterPassword || typeof masterPassword !== 'string') {
                return false;
            }
            await ensureVault();
            const vault = readVaultSync();

            // Check if legacy testEncryption exists without canary
            if (!vault.canary && vault.testEncryption) {
                vault.canary = vault.testEncryption;
            }

            // Case A: New / Uninitialized Vault
            if (!vault.canary) {
                vault.vaultSalt = crypto.randomBytes(32).toString('hex');
                const key = deriveKey(masterPassword, vault.vaultSalt);
                vault.canary = encrypt('QBROWSE_VAULT_OK', key);
                ctx.masterKey = key;
                ctx.activeMasterPassword = masterPassword;
                healAndDecryptVaultItems(vault, ctx.masterKey, [masterPassword]);
                if (vault.bioConfig?.enabled === true) {
                    wrapMasterKeyForOS(vault, ctx.masterKey, ctx.activeMasterPassword);
                }
                writeVaultSync(vault);
                return true;
            }

            // Case B: Initialized Vault
            let isValid = false;
            let keyToUse = null;

            // 1. Check with stored salt
            if (vault.vaultSalt) {
                const k = deriveKey(masterPassword, vault.vaultSalt);
                if (safeDecrypt(vault.canary, k) !== null) {
                    isValid = true;
                    keyToUse = k;
                }
            }

            // 2. Check legacy salt
            if (!isValid) {
                const kLegacy = deriveLegacyKey(masterPassword);
                if (safeDecrypt(vault.canary, kLegacy) !== null) {
                    isValid = true;
                    keyToUse = kLegacy;
                }
            }
            if (!isValid) {
                const kLegacy2026 = deriveLegacyKey2026(masterPassword);
                if (safeDecrypt(vault.canary, kLegacy2026) !== null) {
                    isValid = true;
                    keyToUse = kLegacy2026;
                }
            }

            // 3. Canary fallback check: if canary was accidentally encrypted with default or windows hello keys
            if (!isValid) {
                const fallbackCanaryKeys = [
                    deriveLegacyKey('QBrowseDefaultVaultKey'),
                    deriveLegacyKey2026('QBrowseDefaultVaultKey'),
                    deriveLegacyKey('QBrowseWindowsHelloVaultKey'),
                    deriveLegacyKey2026('QBrowseWindowsHelloVaultKey')
                ];
                const canaryMatchesFallback = fallbackCanaryKeys.some(fk => safeDecrypt(vault.canary, fk) !== null);
                if (canaryMatchesFallback) {
                    const userKeys = [
                        vault.vaultSalt ? deriveKey(masterPassword, vault.vaultSalt) : null,
                        deriveLegacyKey(masterPassword),
                        deriveLegacyKey2026(masterPassword)
                    ].filter(Boolean);

                    const hasMatchingItem = Array.isArray(vault.passwords) && vault.passwords.some(p => {
                        if (!p || !p.password || !isEncryptedPayload(p.password)) return false;
                        return userKeys.some(uk => safeDecrypt(p.password, uk) !== null);
                    });

                    if (hasMatchingItem || (!vault.passwords || vault.passwords.length === 0)) {
                        isValid = true;
                    }
                }
            }

            if (isValid) {
                // Migrate to random salt if needed
                if (!vault.vaultSalt || !keyToUse) {
                    vault.vaultSalt = crypto.randomBytes(32).toString('hex');
                    ctx.masterKey = deriveKey(masterPassword, vault.vaultSalt);
                    vault.canary = encrypt('QBROWSE_VAULT_OK', ctx.masterKey);
                } else {
                    ctx.masterKey = keyToUse;
                }
                ctx.activeMasterPassword = masterPassword;

                // Heal all legacy items
                healAndDecryptVaultItems(vault, ctx.masterKey, [masterPassword]);
                if (vault.bioConfig?.enabled === true) {
                    wrapMasterKeyForOS(vault, ctx.masterKey, ctx.activeMasterPassword);
                }

                // If Windows Hello was enabled, refresh wrappedSecretBase64
                if (vault.bioConfig?.enabled) {
                    const secretJson = JSON.stringify({ keyHex: ctx.masterKey.toString('hex'), masterPassword: ctx.activeMasterPassword || '' });
                    if (safeStorage && safeStorage.isEncryptionAvailable()) {
                        vault.bioConfig.wrappedSecretBase64 = safeStorage.encryptString(secretJson).toString('base64');
                        vault.bioConfig.useSafeStorage = true;
                    } else {
                        const machineKey = deriveLegacyKey(os.hostname() + (os.userInfo()?.username || 'user') + 'QBrowseBio');
                        vault.bioConfig.wrappedSecretBase64 = Buffer.from(encrypt(secretJson, machineKey), 'utf8').toString('base64');
                        vault.bioConfig.useSafeStorage = false;
                    }
                }

                writeVaultSync(vault);
                return true;
            }

            return false;
        } catch (e) {
            console.error('[Vault] vault-unlock error:', e);
            return false;
        }
    });

    ipcMain.handle('vault-lock', async (event) => {
        assertTrustedAppShell(event, 'vault-lock');
        ctx.masterKey = null;
        ctx.activeMasterPassword = null;
        return true;
    });

    async function requestWindowsHelloVerification(message = "Verify your identity for QBrowse Passkey", targetWin = null) {
        if (process.platform === 'darwin') {
            if (!systemPreferences || typeof systemPreferences.canPromptTouchID !== 'function' || !systemPreferences.canPromptTouchID()) {
                return { verified: false, success: false, status: 'NotAvailable' };
            }
            try {
                await systemPreferences.promptTouchID(message || 'Unlock QBrowse Password Vault');
                return { verified: true, success: true, status: 'Verified' };
            } catch (err) {
                return {
                    verified: false,
                    success: false,
                    status: 'Canceled',
                    error: err?.message || undefined
                };
            }
        }
        if (process.platform !== 'win32') {
            return { verified: false, status: 'NotSupported' };
        }
        try {
            let hwnd = null;
            try {
                const win = (targetWin && !targetWin.isDestroyed())
                    ? targetWin
                    : (BrowserWindow.getFocusedWindow() || ctx.mainWindow);
                if (win && !win.isDestroyed()) {
                    const buf = win.getNativeWindowHandle();
                    if (buf && buf.length >= 4) {
                        hwnd = buf.length >= 8 ? Number(buf.readBigInt64LE(0)) : buf.readInt32LE(0);
                    }
                }
            } catch (_) {}
            const res = await rustBridge.vaultVerifyWindowsHello(message, hwnd);
            if (res && res.verified) {
                return { verified: true, success: true, status: 'Verified' };
            }
            return {
                verified: false,
                success: false,
                status: res?.available === false ? 'NotAvailable' : 'Canceled',
                error: res?.error || undefined
            };
        } catch (err) {
            console.warn('[Windows Hello] Native error:', err);
            return { verified: false, status: 'Error', error: err.message };
        }
    }

    const pendingPasskeyVerifications = new Map();

    ipcMain.handle('vault-verify-passkey-usage', async (event, details = {}) => {
        // Prompt custom QVault Passkey Verification Modal in mainWindow
        return new Promise((resolve) => {
            const requestId = (details && typeof details.requestId === 'string' && details.requestId.trim())
                ? details.requestId.trim()
                : ('pv_' + Date.now() + '_' + Math.random().toString(36).substring(2, 8));
            const rawTimeout = Number(details?.timeout);
            const timeoutMs = Number.isFinite(rawTimeout) && rawTimeout > 0
                ? Math.min(Math.max(rawTimeout, 30000), 300000)
                : 120000;

            const appWin = (ctx.mainWindow && !ctx.mainWindow.isDestroyed()) 
                ? ctx.mainWindow 
                : Array.from(browserWindows).find(w => w && !w.isDestroyed());

            const timer = setTimeout(() => {
                if (pendingPasskeyVerifications.has(requestId)) {
                    pendingPasskeyVerifications.delete(requestId);
                    if (appWin && !appWin.isDestroyed()) {
                        try { appWin.webContents.send('dismiss-passkey-verification', { requestId }); } catch (_) {}
                    }
                    resolve({ verified: false, error: 'Timeout' });
                }
            }, timeoutMs);

            pendingPasskeyVerifications.set(requestId, { 
                resolve, 
                timer,
                callerSender: event.sender,
                appWin
            });

            if (appWin && !appWin.isDestroyed()) {
                try {
                    if (appWin.isMinimized()) appWin.restore();
                    appWin.show();
                    appWin.focus();
                    appWin.moveTop();
                } catch (_) {}

                const promptMode = details.mode || 'passkey';
                const hardwareFallbackAvailable = typeof details.hardwareFallbackAvailable === 'boolean'
                    ? details.hardwareFallbackAvailable
                    : promptMode !== 'autofill';

                appWin.webContents.send('prompt-passkey-verification', {
                    requestId,
                    rpId: details.rpId,
                    username: details.username,
                    hostname: details.hostname,
                    credentialId: details.credentialId,
                    mode: promptMode,
                    hardwareFallbackAvailable
                });
            } else {
                clearTimeout(timer);
                pendingPasskeyVerifications.delete(requestId);
                resolve({ verified: false, approved: false, fallbackToNative: false, error: 'NoWindow' });
            }
        });
    });

    ipcMain.on('vault-get-passkey-config-sync', (event) => {
        event.returnValue = resolvePasskeyConfig(event.sender);
    });

    ipcMain.handle('vault-get-passkey-config', (event) => {
        return resolvePasskeyConfig(event.sender);
    });

    function getWindowHwndIsize(win) {
        if (!win || win.isDestroyed()) return null;
        try {
            const buf = win.getNativeWindowHandle();
            if (!buf || buf.length < 4) return null;
            // Read unsigned pointer width so HWNDs with the high bit set are never rejected as negative
            const hwndVal = buf.length >= 8
                ? Number(buf.readBigUInt64LE(0))
                : buf.readUInt32LE(0);
            return (Number.isFinite(hwndVal) && hwndVal > 0) ? hwndVal : null;
        } catch (_) {
            return null;
        }
    }

    let cachedWebAuthnCapabilities = null;
    function getWebAuthnCapabilities() {
        if (cachedWebAuthnCapabilities) return cachedWebAuthnCapabilities;
        const caps = {
            nativeSupported: Boolean(rustBridge.sysWebAuthnIsSupported && rustBridge.sysWebAuthnIsSupported()),
            uvpaa: Boolean(rustBridge.sysWebAuthnIsUvpaa && rustBridge.sysWebAuthnIsUvpaa()),
            apiVersion: Number(rustBridge.sysWebAuthnApiVersion ? rustBridge.sysWebAuthnApiVersion() : 0) || 0
        };
        cachedWebAuthnCapabilities = caps;
        return caps;
    }

    ipcMain.on('vault-webauthn-capabilities-sync', (event) => {
        try {
            event.returnValue = getWebAuthnCapabilities();
        } catch (_) {
            event.returnValue = { nativeSupported: false, uvpaa: false, apiVersion: 0 };
        }
    });

    ipcMain.handle('vault-webauthn-capabilities', () => getWebAuthnCapabilities());

    function validateNativeWebAuthnSender(event, req) {
        let senderUrl = '';
        try {
            senderUrl = event.senderFrame?.url || event.sender?.getURL?.() || '';
        } catch (_) {}
        let host = '';
        try {
            host = senderUrl ? new URL(senderUrl).hostname.toLowerCase().replace(/\.$/, '') : '';
        } catch (_) {}
        const rpId = String(req?.rpId || host || '').trim().toLowerCase().replace(/\.$/, '');
        if (!host || !rpId || !rpIdMatches(rpId, host, host)) {
            return { valid: false, rpId };
        }
        return { valid: true, rpId };
    }

    ipcMain.on('vault-passkey-debug-log', (_event, entry = {}) => {
        try {
            if (!entry || typeof entry !== 'object') return;
            console.log(
                `[Passkey:Page] action=${entry.action || '?'} rpId=${entry.rpId || '-'} host=${entry.host || '-'} mediation=${entry.mediation || 'none'} allowCreds=${entry.allowCredentialsCount ?? 0} provider=${entry.vaultProvider || 'qvault'}/${entry.passkeyProviderMode || 'qvault'} outcome=${entry.outcome || '-'}${entry.error ? ` err="${entry.error}"` : ''}`
            );
        } catch (_) {}
    });

    ipcMain.handle('vault-native-webauthn-get', async (event, req = {}) => {
        const { valid, rpId } = validateNativeWebAuthnSender(event, req);
        const cfg = resolvePasskeyConfig(event.sender);
        if (!valid) {
            console.warn(`[Passkey:Native] get rejected SecurityError rpId=${rpId || '-'}`);
            return { ok: false, domError: 'SecurityError', error: 'Invalid RP ID for origin' };
        }
        if (process.platform !== 'win32') {
            return { unsupported: true };
        }
        try {
            const hostWin = BrowserWindow.fromWebContents(event.sender.hostWebContents || event.sender) ||
                ((ctx.mainWindow && !ctx.mainWindow.isDestroyed()) ? ctx.mainWindow : null);
            const hwnd = getWindowHwndIsize(hostWin);
            if (!hwnd) {
                console.warn(`[Passkey:Native] get unsupported (no HWND) rpId=${rpId}`);
                return { unsupported: true };
            }
            const safeReq = req && typeof req === 'object' ? req : {};
            const allowCount = Array.isArray(safeReq.allowCredentials) ? safeReq.allowCredentials.length : 0;
            const isInPrivate = typeof safeReq.isInPrivate === 'boolean' ? safeReq.isInPrivate : Boolean(cfg.isEphemeral);
            console.log(`[Passkey:Native] get -> rpId=${rpId} hwnd=0x${hwnd.toString(16)} allowCreds=${allowCount} isInPrivate=${isInPrivate}`);
            const res = await rustBridge.sysWebAuthnGetAssertion(hwnd, {
                ...safeReq,
                rpId,
                isInPrivate
            });
            console.log(
                `[Passkey:Native] get <- rpId=${rpId} ok=${Boolean(res?.ok)} unsupported=${Boolean(res?.unsupported)} api=${res?.apiVersion ?? '?'} hr=${res?.hresultHex || '-'} domError=${res?.domError || '-'} transport=${res?.usedTransport || '-'}${res?.error ? ` err="${res.error}"` : ''}`
            );
            return res;
        } catch (err) {
            console.warn(`[Passkey:Native] get exception rpId=${rpId}:`, err?.message || err);
            return { ok: false, domError: 'NotAllowedError', error: err?.message || 'Native WebAuthn assertion failed' };
        }
    });

    ipcMain.handle('vault-native-webauthn-create', async (event, req = {}) => {
        const safeReq = req && typeof req === 'object' ? req : {};
        const { valid, rpId } = validateNativeWebAuthnSender(event, { rpId: safeReq.rp?.id || safeReq.rpId });
        const cfg = resolvePasskeyConfig(event.sender);
        if (!valid) {
            console.warn(`[Passkey:Native] create rejected SecurityError rpId=${rpId || '-'}`);
            return { ok: false, domError: 'SecurityError', error: 'Invalid RP ID for origin' };
        }
        if (process.platform !== 'win32') {
            return { unsupported: true };
        }
        try {
            const hostWin = BrowserWindow.fromWebContents(event.sender.hostWebContents || event.sender) ||
                ((ctx.mainWindow && !ctx.mainWindow.isDestroyed()) ? ctx.mainWindow : null);
            const hwnd = getWindowHwndIsize(hostWin);
            if (!hwnd) {
                console.warn(`[Passkey:Native] create unsupported (no HWND) rpId=${rpId}`);
                return { unsupported: true };
            }
            const isInPrivate = typeof safeReq.isInPrivate === 'boolean' ? safeReq.isInPrivate : Boolean(cfg.isEphemeral);
            const normalizedReq = {
                ...safeReq,
                rp: {
                    id: rpId,
                    name: String(safeReq.rp?.name || safeReq.rpName || rpId),
                    ...(safeReq.rp?.icon ? { icon: safeReq.rp.icon } : {})
                },
                user: {
                    idHex: String(safeReq.user?.idHex || safeReq.userIdHex || ''),
                    name: String(safeReq.user?.name || safeReq.userName || 'user'),
                    displayName: String(safeReq.user?.displayName || safeReq.userDisplayName || safeReq.user?.name || safeReq.userName || 'user'),
                    ...(safeReq.user?.icon ? { icon: safeReq.user.icon } : {})
                },
                isInPrivate
            };
            console.log(`[Passkey:Native] create -> rpId=${rpId} hwnd=0x${hwnd.toString(16)} isInPrivate=${isInPrivate}`);
            const res = await rustBridge.sysWebAuthnMakeCredential(hwnd, normalizedReq);
            console.log(
                `[Passkey:Native] create <- rpId=${rpId} ok=${Boolean(res?.ok)} unsupported=${Boolean(res?.unsupported)} api=${res?.apiVersion ?? '?'} hr=${res?.hresultHex || '-'} domError=${res?.domError || '-'}${res?.error ? ` err="${res.error}"` : ''}`
            );
            return res;
        } catch (err) {
            console.warn(`[Passkey:Native] create exception rpId=${rpId}:`, err?.message || err);
            return { ok: false, domError: 'NotAllowedError', error: err?.message || 'Native WebAuthn credential creation failed' };
        }
    });

    ipcMain.on('sync-passkey-settings', (event, data = {}) => {
        if (!data || typeof data !== 'object') return;
        if (data.passkeyProviderMode === 'hardware' || data.passkeyProviderMode === 'qvault') {
            ctx.livePasskeyState.passkeyProviderMode = data.passkeyProviderMode;
            ctx.settingsStore.passkeyProviderMode = data.passkeyProviderMode;
        }
        if (typeof data.passkeyHardwareFallback === 'boolean') {
            ctx.livePasskeyState.passkeyHardwareFallback = data.passkeyHardwareFallback;
            ctx.settingsStore.passkeyHardwareFallback = data.passkeyHardwareFallback;
        }
        if (typeof data.vaultProvider === 'string' && VALID_VAULT_PROVIDER_RE.test(data.vaultProvider)) {
            ctx.livePasskeyState.vaultProvider = data.vaultProvider;
            ctx.settingsStore.vaultProvider = data.vaultProvider;
        }
        ctx.scheduleSettingsDiskFlush();
    });

    ipcMain.handle('vault-cancel-passkey-verification', async (event, { requestId } = {}) => {
        if (!requestId) return false;
        const pending = pendingPasskeyVerifications.get(requestId);
        if (pending) {
            clearTimeout(pending.timer);
            pendingPasskeyVerifications.delete(requestId);
            if (pending.appWin && !pending.appWin.isDestroyed()) {
                try { pending.appWin.webContents.send('dismiss-passkey-verification', { requestId }); } catch (_) {}
            }
            pending.resolve({ verified: false, approved: false, fallbackToNative: false, aborted: true, error: 'Aborted' });
            return true;
        }
        return false;
    });

    ipcMain.handle('respond-passkey-verification', async (event, payload = {}) => {
        assertTrustedAppShell(event, 'respond-passkey-verification');
        const requestId = payload?.requestId;
        const approved = Boolean(payload?.approved ?? payload?.verified);
        const fallbackToNative = !approved && Boolean(payload?.fallbackToNative);
        const pending = pendingPasskeyVerifications.get(requestId);
        if (pending) {
            clearTimeout(pending.timer);
            pendingPasskeyVerifications.delete(requestId);
            pending.resolve({
                verified: approved,
                approved,
                fallbackToNative
            });

            // If caller was an OAuth popup window, refocus it so login can complete seamlessly
            if (pending.callerSender && !pending.callerSender.isDestroyed()) {
                try {
                    const callerWin = BrowserWindow.fromWebContents(pending.callerSender);
                    if (callerWin && !callerWin.isDestroyed()) {
                        callerWin.focus();
                    }
                } catch (_) {}
            }

            return true;
        }
        return false;
    });

    ipcMain.handle('vault-is-popup-window', async (event) => {
        try {
            const win = BrowserWindow.fromWebContents(event.sender);
            return Boolean(win && (!ctx.mainWindow || win !== ctx.mainWindow));
        } catch {
            return false;
        }
    });

    ipcMain.handle('verify-windows-hello', async (event, message) => {
        assertTrustedAppShell(event, 'verify-windows-hello');
        const senderWin = BrowserWindow.fromWebContents(event.sender) || ctx.mainWindow;
        const verifyRes = await requestWindowsHelloVerification(message || "Verify your identity for QBrowse Passkey", senderWin);
        if (verifyRes && verifyRes.verified) {
            if (!ctx.masterKey) {
                try {
                    await ensureVault();
                    const vault = readVaultSync();
                    const unwrapped = tryUnwrapMasterKeyFromOS(vault);
                    if (unwrapped && unwrapped.masterKey) {
                        ctx.masterKey = unwrapped.masterKey;
                        ctx.activeMasterPassword = unwrapped.masterPassword || null;
                        healAndDecryptVaultItems(vault, ctx.masterKey, ctx.activeMasterPassword ? [ctx.activeMasterPassword] : []);
                        wrapMasterKeyForOS(vault, ctx.masterKey, ctx.activeMasterPassword);
                        writeVaultSync(vault);
                    }
                } catch (err) {
                    console.warn('[Vault] Failed to unwrap master key after Windows Hello verification:', err);
                }
            }
        }
        return {
            ...verifyRes,
            unlockedVault: Boolean(ctx.masterKey),
            masterPassword: ctx.activeMasterPassword || null
        };
    });

    ipcMain.handle('vault-check-password', async (event, passwordToCheck) => {
        assertTrustedAppShell(event, 'vault-check-password');
        try {
            if (!passwordToCheck || typeof passwordToCheck !== 'string') return false;
            await ensureVault();
            const vault = readVaultSync();
            if (!vault.canary && vault.testEncryption) {
                vault.canary = vault.testEncryption;
            }
            if (!vault.canary) return false;

            if (ctx.activeMasterPassword && passwordToCheck === ctx.activeMasterPassword) {
                return true;
            }

            if (vault.vaultSalt) {
                const k = deriveKey(passwordToCheck, vault.vaultSalt);
                if (safeDecrypt(vault.canary, k) !== null) return true;
            }

            const kLegacy = deriveLegacyKey(passwordToCheck);
            if (safeDecrypt(vault.canary, kLegacy) !== null) return true;

            const kLegacy2026 = deriveLegacyKey2026(passwordToCheck);
            if (safeDecrypt(vault.canary, kLegacy2026) !== null) return true;

            return false;
        } catch (e) {
            return false;
        }
    });

    ipcMain.handle('vault-setup-pin', async (event, payload) => {
        assertTrustedAppShell(event, 'vault-setup-pin');
        try {
            const pin = typeof payload === 'object' && payload !== null ? payload.pin : payload;
            const mp = typeof payload === 'object' && payload !== null ? payload.masterPassword : null;

            await ensureVault();
            const vault = readVaultSync();

            // If locked but mp provided, try to unlock first
            if (!ctx.masterKey && mp && typeof mp === 'string') {
                if (vault.vaultSalt) {
                    const k = deriveKey(mp, vault.vaultSalt);
                    if (safeDecrypt(vault.canary, k) !== null) {
                        ctx.masterKey = k;
                        ctx.activeMasterPassword = mp;
                    }
                }
                if (!ctx.masterKey) {
                    const kLegacy = deriveLegacyKey(mp);
                    if (safeDecrypt(vault.canary, kLegacy) !== null) {
                        ctx.masterKey = kLegacy;
                        ctx.activeMasterPassword = mp;
                    }
                }
            }

            if (!ctx.masterKey || !pin || String(pin).length < 4) {
                return { success: false, error: 'Vault must be unlocked to set up PIN' };
            }

            const pinSalt = crypto.randomBytes(32).toString('hex');
            const pinKey = crypto.scryptSync(String(pin), Buffer.from(pinSalt, 'hex'), 32);
            const secretJson = JSON.stringify({ keyHex: ctx.masterKey.toString('hex'), masterPassword: ctx.activeMasterPassword || mp || '' });

            vault.pinConfig = {
                enabled: true,
                salt: pinSalt,
                wrappedSecret: encrypt(secretJson, pinKey),
                failedAttempts: 0,
                lockUntil: 0
            };

            writeVaultSync(vault);
            return { success: true };
        } catch (e) {
            console.error('[Vault] vault-setup-pin error:', e);
            return { success: false, error: e.message };
        }
    });

    ipcMain.handle('vault-unlock-pin', async (event, pin) => {
        assertTrustedAppShell(event, 'vault-unlock-pin');
        try {
            await ensureVault();
            const vault = readVaultSync();

            if (!vault.pinConfig?.enabled || !vault.pinConfig?.wrappedSecret) {
                return { success: false, error: 'PIN is not configured on this vault' };
            }

            if (vault.pinConfig.lockUntil && Date.now() < vault.pinConfig.lockUntil) {
                return {
                    success: false,
                    lockedOut: true,
                    lockUntil: vault.pinConfig.lockUntil,
                    remainingSeconds: Math.ceil((vault.pinConfig.lockUntil - Date.now()) / 1000)
                };
            }

            const pinSalt = vault.pinConfig.salt;
            const pinKey = crypto.scryptSync(String(pin), Buffer.from(pinSalt, 'hex'), 32);
            const decrypted = safeDecrypt(vault.pinConfig.wrappedSecret, pinKey);

            if (decrypted) {
                try {
                    const { keyHex, masterPassword } = JSON.parse(decrypted);
                    ctx.masterKey = Buffer.from(keyHex, 'hex');
                    ctx.activeMasterPassword = masterPassword || null;
                    vault.pinConfig.failedAttempts = 0;
                    vault.pinConfig.lockUntil = 0;

                    healAndDecryptVaultItems(vault, ctx.masterKey, ctx.activeMasterPassword ? [ctx.activeMasterPassword] : []);
                    wrapMasterKeyForOS(vault, ctx.masterKey, ctx.activeMasterPassword);
                    writeVaultSync(vault);

                    return { success: true, masterPassword: ctx.activeMasterPassword || null };
                } catch (jsonErr) {
                    return { success: false, error: 'Invalid PIN wrapper data' };
                }
            }

            // Decryption failed: increment failed attempts
            vault.pinConfig.failedAttempts = (vault.pinConfig.failedAttempts || 0) + 1;
            if (vault.pinConfig.failedAttempts >= 5) {
                vault.pinConfig.lockUntil = Date.now() + 30000; // 30s lockout
            }
            writeVaultSync(vault);

            return {
                success: false,
                failedAttempts: vault.pinConfig.failedAttempts,
                lockUntil: vault.pinConfig.lockUntil || 0
            };
        } catch (e) {
            console.error('[Vault] vault-unlock-pin error:', e);
            return { success: false, error: e.message };
        }
    });

    ipcMain.handle('vault-remove-pin', async (event) => {
        assertTrustedAppShell(event, 'vault-remove-pin');
        try {
            await ensureVault();
            const vault = readVaultSync();
            delete vault.pinConfig;
            writeVaultSync(vault);
            return { success: true };
        } catch (e) {
            return { success: false, error: e.message };
        }
    });

    ipcMain.handle('vault-setup-windows-hello', async (event, payload) => {
        assertTrustedAppShell(event, 'vault-setup-windows-hello');
        try {
            const enable = typeof payload === 'object' && payload !== null ? Boolean(payload.enable) : Boolean(payload);
            const mp = typeof payload === 'object' && payload !== null ? payload.masterPassword : null;

            await ensureVault();
            const vault = readVaultSync();

            if (!enable) {
                vault.bioConfig = { enabled: false };
                writeVaultSync(vault);
                return { success: true, enabled: false };
            }

            // Enable requested: unlock if mp provided and not yet unlocked
            if (!ctx.masterKey && mp && typeof mp === 'string') {
                if (vault.vaultSalt) {
                    const k = deriveKey(mp, vault.vaultSalt);
                    if (safeDecrypt(vault.canary, k) !== null) {
                        ctx.masterKey = k;
                        ctx.activeMasterPassword = mp;
                    }
                }
                if (!ctx.masterKey) {
                    const kLegacy = deriveLegacyKey(mp);
                    if (safeDecrypt(vault.canary, kLegacy) !== null) {
                        ctx.masterKey = kLegacy;
                        ctx.activeMasterPassword = mp;
                    }
                }
            }

            if (!ctx.masterKey && !mp && vault.bioConfig?.enabled !== false) {
                const unwrapped = tryUnwrapMasterKeyFromOS(vault);
                if (unwrapped && unwrapped.masterKey) {
                    ctx.masterKey = unwrapped.masterKey;
                    ctx.activeMasterPassword = unwrapped.masterPassword || null;
                    healAndDecryptVaultItems(vault, ctx.masterKey, ctx.activeMasterPassword ? [ctx.activeMasterPassword] : []);
                }
            }

            if (!ctx.masterKey) {
                return { success: false, error: 'Unlock vault with Master Password first' };
            }

            if (!(safeStorage && safeStorage.isEncryptionAvailable())) {
                return { success: false, error: 'OS credential encryption (safeStorage) is unavailable on this system.' };
            }

            const senderWin = BrowserWindow.fromWebContents(event.sender) || ctx.mainWindow;
            const verifyRes = await requestWindowsHelloVerification('Confirm your identity to enable Windows Hello for QVault', senderWin);
            if (!verifyRes || !verifyRes.verified) {
                return { success: false, error: 'Windows Hello verification cancelled' };
            }

            const secretJson = JSON.stringify({ keyHex: ctx.masterKey.toString('hex'), masterPassword: ctx.activeMasterPassword || mp || '' });
            let wrappedSecretBase64 = '';
            let useSafeStorage = false;

            if (safeStorage && safeStorage.isEncryptionAvailable()) {
                wrappedSecretBase64 = safeStorage.encryptString(secretJson).toString('base64');
                useSafeStorage = true;
            } else {
                const machineKey = deriveLegacyKey(os.hostname() + (os.userInfo()?.username || 'user') + 'QBrowseBio');
                wrappedSecretBase64 = Buffer.from(encrypt(secretJson, machineKey), 'utf8').toString('base64');
                useSafeStorage = false;
            }

            vault.bioConfig = {
                enabled: true,
                useSafeStorage,
                wrappedSecretBase64
            };

            wrapMasterKeyForOS(vault, ctx.masterKey, ctx.activeMasterPassword);
            writeVaultSync(vault);
            return { success: true, enabled: true };
        } catch (e) {
            console.error('[Vault] vault-setup-windows-hello error:', e);
            return { success: false, error: e.message };
        }
    });

    ipcMain.handle('vault-unlock-windows-hello', async (event) => {
        assertTrustedAppShell(event, 'vault-unlock-windows-hello');
        try {
            await ensureVault();
            const vault = readVaultSync();
            if (vault.bioConfig?.enabled !== true) {
                return { success: false, error: 'Windows Hello is disabled for QVault' };
            }

            const senderWin = BrowserWindow.fromWebContents(event.sender) || ctx.mainWindow;
            const verifyRes = await requestWindowsHelloVerification('Unlock QBrowse Password Vault', senderWin);
            if (!verifyRes || !verifyRes.verified) {
                return { success: false, error: 'Biometric verification failed' };
            }

            const unwrapped = tryUnwrapMasterKeyFromOS(vault);
            if (unwrapped && unwrapped.masterKey) {
                ctx.masterKey = unwrapped.masterKey;
                ctx.activeMasterPassword = unwrapped.masterPassword || null;
                healAndDecryptVaultItems(vault, ctx.masterKey, ctx.activeMasterPassword ? [ctx.activeMasterPassword] : []);
                wrapMasterKeyForOS(vault, ctx.masterKey, ctx.activeMasterPassword);
                writeVaultSync(vault);
                return { success: true, masterPassword: ctx.activeMasterPassword || null };
            }

            // If vault.bioConfig is not yet set up but canary exists:
            if (vault.canary || vault.testEncryption) {
                const testKeyWinHello = deriveLegacyKey('QBrowseWindowsHelloVaultKey');
                const testKeyDefault = deriveLegacyKey('QBrowseDefaultVaultKey');
                const testKeyWinHello2026 = deriveLegacyKey2026('QBrowseWindowsHelloVaultKey');
                const testKeyDefault2026 = deriveLegacyKey2026('QBrowseDefaultVaultKey');

                const canaryStr = vault.canary || vault.testEncryption;
                let legacyKey = null;
                if (safeDecrypt(canaryStr, testKeyWinHello)) legacyKey = testKeyWinHello;
                else if (safeDecrypt(canaryStr, testKeyWinHello2026)) legacyKey = testKeyWinHello2026;
                else if (safeDecrypt(canaryStr, testKeyDefault)) legacyKey = testKeyDefault;
                else if (safeDecrypt(canaryStr, testKeyDefault2026)) legacyKey = testKeyDefault2026;

                if (legacyKey) {
                    ctx.masterKey = legacyKey;
                    ctx.activeMasterPassword = null;
                    healAndDecryptVaultItems(vault, ctx.masterKey, []);
                    wrapMasterKeyForOS(vault, ctx.masterKey, ctx.activeMasterPassword);
                    writeVaultSync(vault);
                    return { success: true, masterPassword: null };
                }
            }

            return {
                success: false,
                needsMasterPasswordSetup: true,
                error: 'Please unlock with your Master Password once to link Windows Hello'
            };
        } catch (e) {
            console.error('[Vault] vault-unlock-windows-hello error:', e);
            return { success: false, error: e.message };
        }
    });

    ipcMain.handle('vault-add-password', async (event, title, url, username, passwordPlaintext) => {
        assertTrustedAppShell(event, 'vault-add-password');
        await ensureVault();
        const vault = readVaultSync();

        let encryptionKey = ctx.masterKey;
        if (!encryptionKey) {
            const unwrapped = tryUnwrapMasterKeyFromOS(vault);
            if (unwrapped && unwrapped.masterKey) {
                encryptionKey = unwrapped.masterKey;
            } else {
                encryptionKey = deriveLegacyKey('QBrowseDefaultVaultKey');
            }
        }

        const normUrl = (u) => String(u || '').trim().toLowerCase().replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/\/$/, '');
        const normUser = (u) => String(u || '').trim().toLowerCase();

        const targetUrlNorm = normUrl(url);
        const targetUserNorm = normUser(username);
        const incomingMeta = extractVaultItemMeta(title);
        const incomingIsPasskey = incomingMeta.itemType === 'passkey' || !!incomingMeta.passkeyData;
        const incomingCredId = incomingMeta.passkeyData?.credentialId ? String(incomingMeta.passkeyData.credentialId).toLowerCase() : '';

        // Deduplicate without ever allowing a login item to overwrite a passkey item (or vice versa)
        const existingIndex = vault.passwords.findIndex(p => {
            if (!p) return false;
            const pMeta = extractVaultItemMeta(p.title, p);
            const pIsPasskey = pMeta.itemType === 'passkey' || !!pMeta.passkeyData;
            if (pIsPasskey !== incomingIsPasskey) return false;
            if (incomingIsPasskey) {
                const pCredId = pMeta.passkeyData?.credentialId ? String(pMeta.passkeyData.credentialId).toLowerCase() : '';
                return Boolean(incomingCredId && pCredId && incomingCredId === pCredId);
            }
            return normUrl(p.url) === targetUrlNorm && normUser(p.username) === targetUserNorm;
        });

        if (existingIndex !== -1) {
            const existing = vault.passwords[existingIndex];
            existing.title = title || existing.title || url || 'Saved Login';
            existing.password = encrypt(String(passwordPlaintext || ''), encryptionKey);
            existing.updatedAt = Date.now();
            writeVaultSync(vault);
            return { ...existing, password: String(passwordPlaintext || '') };
        }

        const newEntry = {
            id: crypto.randomUUID ? crypto.randomUUID() : (Date.now().toString() + '_' + Math.random().toString(36).substring(2, 7)),
            title: title || url || 'Saved Login',
            url: url || '',
            username: username || '',
            password: encrypt(String(passwordPlaintext || ''), encryptionKey),
            updatedAt: Date.now()
        };

        vault.passwords.push(newEntry);
        writeVaultSync(vault);
        return { ...newEntry, password: String(passwordPlaintext || '') };
    });

    ipcMain.handle('vault-save-passkey', async (event, data = {}) => {
        try {
            // Respect ephemeral Ghost / Tor sessions: never persist passkeys from non-persistent partitions to disk
            if (event.sender && event.sender.session && typeof event.sender.session.isPersistent === 'function' && !event.sender.session.isPersistent()) {
                return { success: false, ephemeral: true, error: 'Passkeys cannot be saved in private Ghost or Tor sessions' };
            }

            const rpId = String(data.rpId || data.hostname || '').trim().toLowerCase().replace(/\.$/, '');
            const credentialId = String(data.credentialId || '').trim().toLowerCase();
            if (!rpId || !credentialId || !data.privateKey) {
                return { success: false, error: 'Missing required passkey fields' };
            }

            await ensureVault();
            const vault = readVaultSync();
            if (!Array.isArray(vault.passwords)) vault.passwords = [];

            let encryptionKey = ctx.masterKey;
            if (!encryptionKey) {
                const unwrapped = tryUnwrapMasterKeyFromOS(vault);
                if (unwrapped && unwrapped.masterKey) {
                    encryptionKey = unwrapped.masterKey;
                } else {
                    encryptionKey = deriveLegacyKey('QBrowseDefaultVaultKey');
                }
            }

            const passkeyData = {
                rpId,
                rpName: String(data.rpName || ''),
                displayName: String(data.displayName || data.username || ''),
                userHandle: data.userHandle ? String(data.userHandle).toLowerCase() : null,
                credentialId,
                publicKey: data.publicKey || null,
                privateKey: data.privateKey || null,
                backupEligible: data.backupEligible !== false,
                transports: Array.isArray(data.transports) ? data.transports : ['hybrid', 'internal'],
                created: Number(data.created) || Date.now()
            };

            const payload = {
                type: 'passkey',
                notes: '',
                totpSecret: null,
                passkeyData,
                cardData: null,
                addressData: null
            };
            const combinedTitle = `${rpId}|||${JSON.stringify(payload)}`;
            const url = `https://${rpId}`;
            const username = String(data.username || data.displayName || '');

            const existingIndex = vault.passwords.findIndex(p => {
                if (!p) return false;
                const pMeta = extractVaultItemMeta(p.title, p);
                const pIsPasskey = pMeta.itemType === 'passkey' || !!pMeta.passkeyData;
                if (!pIsPasskey) return false;
                const pCid = pMeta.passkeyData?.credentialId ? String(pMeta.passkeyData.credentialId).toLowerCase() : '';
                return Boolean(pCid && pCid === credentialId);
            });

            let savedId;
            if (existingIndex !== -1) {
                vault.passwords[existingIndex] = {
                    ...vault.passwords[existingIndex],
                    title: combinedTitle,
                    url,
                    username,
                    password: encrypt('', encryptionKey),
                    updatedAt: Date.now()
                };
                savedId = vault.passwords[existingIndex].id;
            } else {
                const newEntry = {
                    id: crypto.randomUUID ? crypto.randomUUID() : (Date.now().toString() + '_' + Math.random().toString(36).substring(2, 7)),
                    title: combinedTitle,
                    url,
                    username,
                    password: encrypt('', encryptionKey),
                    updatedAt: Date.now()
                };
                vault.passwords.push(newEntry);
                savedId = newEntry.id;
            }

            writeVaultSync(vault);

            const appWin = (ctx.mainWindow && !ctx.mainWindow.isDestroyed())
                ? ctx.mainWindow
                : Array.from(browserWindows).find(w => w && !w.isDestroyed());
            if (appWin && !appWin.isDestroyed()) {
                try {
                    appWin.webContents.send('qvault-passkey-saved', {
                        id: savedId,
                        rpId,
                        hostname: data.hostname || rpId,
                        username,
                        credentialId
                    });
                } catch (_) {}
            }

            return { success: true, id: savedId };
        } catch (e) {
            console.error('[Vault] vault-save-passkey error:', e);
            return { success: false, error: e.message || 'Failed to save passkey' };
        }
    });

    ipcMain.handle('vault-delete-password', async (event, id) => {
        assertTrustedAppShell(event, 'vault-delete-password');
        try {
            await ensureVault();
            const vault = readVaultSync();
            if (!ctx.masterKey) {
                const unwrapped = tryUnwrapMasterKeyFromOS(vault);
                if (unwrapped && unwrapped.masterKey) {
                    ctx.masterKey = unwrapped.masterKey;
                    ctx.activeMasterPassword = unwrapped.masterPassword || null;
                }
            }
            vault.passwords = (vault.passwords || []).filter(p => String(p.id) !== String(id));
            writeVaultSync(vault);
            return true;
        } catch (e) {
            console.error('[Vault] vault-delete-password error:', e);
            return false;
        }
    });

    ipcMain.handle('vault-update-password', async (event, id, title, url, username, passwordPlaintext) => {
        assertTrustedAppShell(event, 'vault-update-password');
        try {
            await ensureVault();
            const vault = readVaultSync();

            let encryptionKey = ctx.masterKey;
            if (!encryptionKey) {
                const unwrapped = tryUnwrapMasterKeyFromOS(vault);
                if (unwrapped && unwrapped.masterKey) {
                    encryptionKey = unwrapped.masterKey;
                    ctx.masterKey = encryptionKey;
                    ctx.activeMasterPassword = unwrapped.masterPassword || null;
                } else {
                    encryptionKey = deriveLegacyKey('QBrowseDefaultVaultKey');
                }
            }

            if (!encryptionKey) return false;

            const index = vault.passwords.findIndex(p => String(p.id) === String(id));
            if (index === -1) return false;

            // Defensive normalization: detect if caller passed (id, title, username, password, url)
            let finalUrl = url;
            let finalUsername = username;
            let finalPassword = passwordPlaintext;

            if (typeof passwordPlaintext === 'string' && /^https?:\/\//i.test(passwordPlaintext) &&
                typeof url === 'string' && !/^https?:\/\//i.test(url) && !url.includes('.')) {
                finalUrl = passwordPlaintext;
                finalPassword = username;
                finalUsername = url;
            }

            let encryptedPassword = vault.passwords[index].password;
            if (finalPassword !== undefined && finalPassword !== null) {
                if (isEncryptedPayload(finalPassword)) {
                    encryptedPassword = finalPassword;
                } else {
                    encryptedPassword = encrypt(String(finalPassword || ''), encryptionKey);
                }
            }

            vault.passwords[index] = {
                ...vault.passwords[index],
                title: title !== undefined ? title : vault.passwords[index].title,
                url: finalUrl !== undefined ? finalUrl : vault.passwords[index].url,
                username: finalUsername !== undefined ? finalUsername : vault.passwords[index].username,
                password: encryptedPassword,
                updatedAt: Date.now()
            };

            writeVaultSync(vault);
            return true;
        } catch (e) {
            console.error('[Vault] vault-update-password error:', e);
            return false;
        }
    });

    function normalizeHostOnly(hostOrUrl) {
        if (!hostOrUrl) return '';
        try {
            const str = String(hostOrUrl).trim().toLowerCase();
            if (!str) return '';
            if (str.includes('://')) {
                return new URL(str).hostname.toLowerCase().replace(/\.$/, '');
            }
            return str.split('/')[0].split(':')[0].replace(/\.$/, '');
        } catch {
            return String(hostOrUrl).trim().toLowerCase().replace(/^https?:\/\//i, '').split('/')[0].split(':')[0].replace(/\.$/, '');
        }
    }

    function normalizeCredIdToHex(id) {
        if (!id) return '';
        const str = String(id).trim();
        if (!str) return '';
        if (/^[0-9a-fA-F]+$/.test(str) && str.length % 2 === 0) {
            return str.toLowerCase();
        }
        try {
            const b64 = str.replace(/-/g, '+').replace(/_/g, '/');
            const padded = b64.padEnd(b64.length + (4 - b64.length % 4) % 4, '=');
            return Buffer.from(padded, 'base64').toString('hex').toLowerCase();
        } catch {
            return str.toLowerCase();
        }
    }

    // Strict WebAuthn RP ID / subdomain matching (e.g., google.com <-> accounts.google.com, never matching via public suffixes like co.uk)
    function rpIdMatches(storedDomainOrRpId, targetRpId, targetHost) {
        const stored = normalizeHostOnly(storedDomainOrRpId);
        const rp = normalizeHostOnly(targetRpId);
        const host = normalizeHostOnly(targetHost);
        if (!stored) return false;
        if (rp) {
            if (stored === rp) return true;
            // Registrable domain suffix match (e.g. stored "google.com" matches rpId "accounts.google.com" or legacy stored "accounts.google.com" matches rpId "google.com")
            if ((stored.endsWith('.' + rp) && rp.includes('.')) || (rp.endsWith('.' + stored) && stored.includes('.'))) {
                return true;
            }
        }
        if (host) {
            if (stored === host) return true;
            if ((host.endsWith('.' + stored) && stored.includes('.')) || (stored.endsWith('.' + host) && host.includes('.'))) {
                return true;
            }
        }
        return false;
    }

    function getDomainRoots(hostOrUrl) {
        if (!hostOrUrl) return [];
        try {
            let clean = String(hostOrUrl).trim().toLowerCase();
            if (clean.includes('://')) {
                clean = new URL(clean).hostname;
            }
            clean = clean.split('/')[0].split(':')[0].replace(/^www\./, '');
            const parts = clean.split('.');
            const candidates = [clean];
            if (parts.length >= 2) {
                candidates.push(parts.slice(-2).join('.'));
            }
            if (parts.length >= 3) {
                candidates.push(parts.slice(-3).join('.'));
            }
            return candidates;
        } catch {
            return [];
        }
    }

    function domainsMatch(d1, d2) {
        if (!d1 || !d2) return false;
        const clean1 = String(d1).replace(/^https?:\/\//i, '').replace(/^www\./i, '').split('/')[0].split(':')[0].toLowerCase();
        const clean2 = String(d2).replace(/^https?:\/\//i, '').replace(/^www\./i, '').split('/')[0].split(':')[0].toLowerCase();
        if (clean1 === clean2) return true;
        if (clean1.endsWith('.' + clean2) || clean2.endsWith('.' + clean1)) return true;

        const roots1 = getDomainRoots(clean1);
        const roots2 = getDomainRoots(clean2);
        return roots1.some(r => roots2.includes(r));
    }

    ipcMain.handle('vault-get-passwords', async (event) => {
        assertTrustedAppShell(event, 'vault-get-passwords');
        if (!ctx.masterKey) {
            return [];
        }
        await ensureVault();
        const vault = readVaultSync();
        return healAndDecryptVaultItems(vault, ctx.masterKey, ctx.activeMasterPassword ? [ctx.activeMasterPassword] : []);
    });

    ipcMain.handle('vault-get-matching', async (event, query) => {
        await ensureVault();

        let targetHost = '';
        let targetRpId = '';
        let allowCreds = [];

        if (typeof query === 'string') {
            targetHost = query;
        } else if (query && typeof query === 'object') {
            targetHost = query.hostname || '';
            targetRpId = query.rpId || '';
            allowCreds = Array.isArray(query.allowCredentials)
                ? query.allowCredentials.map(normalizeCredIdToHex).filter(Boolean)
                : [];
        }

        try {
            let items = [];
            if (ctx.masterKey) {
                const decrypted = typeof getDecryptedVaultItemsCached === 'function'
                    ? getDecryptedVaultItemsCached(ctx.masterKey, ctx.activeMasterPassword ? [ctx.activeMasterPassword] : [])
                    : healAndDecryptVaultItems(
                        readVaultSync(),
                        ctx.masterKey,
                        ctx.activeMasterPassword ? [ctx.activeMasterPassword] : []
                    );
                items = decrypted.map(item => ({ ...item, locked: false }));
            } else {
                if (targetRpId) {
                    console.log(`[Passkey:Vault] vault-get-matching locked (no masterKey) rpId=${targetRpId} host=${targetHost}`);
                }
                if (typeof getLockedVaultSummaryCached === 'function') {
                    items = getLockedVaultSummaryCached();
                } else {
                    const vault = readVaultSync();
                    if (!vault.passwords || !Array.isArray(vault.passwords)) return [];
                    items = vault.passwords.map(p => {
                        if (!p || typeof p !== 'object') return null;
                        const meta = extractVaultItemMeta(p);
                        let itemUrl = p.url || '';
                        let itemUser = p.username || '';
                        if (/^https?:\/\//i.test(itemUser) && !/^https?:\/\//i.test(itemUrl) && !/^[a-zA-Z0-9-]+\.[a-zA-Z]{2,}/.test(itemUrl)) {
                            itemUrl = p.username;
                            itemUser = '';
                        }
                        return {
                            id: p.id,
                            title: meta.cleanTitle,
                            url: itemUrl,
                            username: itemUser,
                            password: '', // Never expose password while locked
                            itemType: meta.itemType,
                            passkeyData: meta.passkeyData,
                            cardData: meta.cardData,
                            addressData: meta.addressData,
                            notes: meta.notes,
                            updatedAt: p.updatedAt || 0,
                            locked: true
                        };
                    }).filter(Boolean);
                }
            }

            return items.filter(p => {
                const isPasskey = p.itemType === 'passkey' || !!p.passkeyData;
                if (!isPasskey) {
                    if (!p.locked && (!p.username || !p.password)) return false;
                    if (p.locked && (!p.username && !p.password && !p.url && !p.title)) return false;

                    if (!targetHost && !targetRpId) return false;
                    const itemHost = p.url || p.title || '';
                    if (targetHost && domainsMatch(targetHost, itemHost)) return true;
                    if (targetRpId && domainsMatch(targetRpId, itemHost)) return true;
                    return false;
                }

                // Passkey matching: strictly validate WebAuthn RP ID / registrable domain scope
                const storedRp = p.passkeyData?.rpId || p.url || p.title || '';
                const rpMatched = rpIdMatches(storedRp, targetRpId, targetHost) ||
                    (p.url && rpIdMatches(p.url, targetRpId, targetHost));

                if (!rpMatched) {
                    return false;
                }

                // If allowCredentials were provided, check normalized credentialId match
                if (allowCreds.length > 0 && p.passkeyData?.credentialId) {
                    const credId = normalizeCredIdToHex(p.passkeyData.credentialId);
                    if (credId && allowCreds.includes(credId)) {
                        return true;
                    }
                }

                return true;
            });
        } catch (e) {
            console.error('[vault-get-matching] Error:', e);
            return [];
        }
    });

    ipcMain.handle('vault-change-password', async (event, oldPassword, newPassword) => {
        assertTrustedAppShell(event, 'vault-change-password');
        try {
            if (!newPassword || typeof newPassword !== 'string') {
                return { success: false, error: 'Invalid new password' };
            }
            await ensureVault();
            const vault = readVaultSync();

            let oldKey = null;
            if (ctx.masterKey && (!oldPassword || oldPassword === ctx.activeMasterPassword)) {
                oldKey = ctx.masterKey;
            } else if (oldPassword) {
                if (vault.vaultSalt) {
                    const k = deriveKey(oldPassword, vault.vaultSalt);
                    if (safeDecrypt(vault.canary, k) !== null) oldKey = k;
                }
                if (!oldKey) {
                    const kLegacy = deriveLegacyKey(oldPassword);
                    if (safeDecrypt(vault.canary, kLegacy) !== null) oldKey = kLegacy;
                }
                if (!oldKey) {
                    const kLegacy2026 = deriveLegacyKey2026(oldPassword);
                    if (safeDecrypt(vault.canary, kLegacy2026) !== null) oldKey = kLegacy2026;
                }
            }

            if (!oldKey && !ctx.masterKey) {
                return { success: false, error: 'Incorrect current master password' };
            }

            const effectiveOldKey = oldKey || ctx.masterKey;

            // Decrypt all existing items with effective old key and candidate passwords
            const decryptedItems = healAndDecryptVaultItems(
                vault,
                effectiveOldKey,
                [oldPassword, ctx.activeMasterPassword].filter(Boolean)
            );

            // Generate fresh random salt for the new password
            const newSalt = crypto.randomBytes(32).toString('hex');
            const newKey = deriveKey(newPassword, newSalt);

            vault.vaultSalt = newSalt;
            vault.canary = encrypt('QBROWSE_VAULT_OK', newKey);

            // Re-encrypt every password item with newKey
            vault.passwords = decryptedItems.map(item => {
                const copy = { ...item };
                if (copy.rawTitle !== undefined) {
                    copy.title = copy.rawTitle;
                    delete copy.rawTitle;
                }
                delete copy.decryptionFailed;
                return {
                    ...copy,
                    password: encrypt(item.password || '', newKey)
                };
            });

            ctx.masterKey = newKey;
            ctx.activeMasterPassword = newPassword;

            // If Windows Hello enabled, automatically re-wrap bioConfig
            if (vault.bioConfig?.enabled) {
                const secretJson = JSON.stringify({ keyHex: newKey.toString('hex'), masterPassword: newPassword });
                if (safeStorage && safeStorage.isEncryptionAvailable()) {
                    vault.bioConfig.wrappedSecretBase64 = safeStorage.encryptString(secretJson).toString('base64');
                    vault.bioConfig.useSafeStorage = true;
                } else {
                    const machineKey = deriveLegacyKey(os.hostname() + (os.userInfo()?.username || 'user') + 'QBrowseBio');
                    vault.bioConfig.wrappedSecretBase64 = Buffer.from(encrypt(secretJson, machineKey), 'utf8').toString('base64');
                    vault.bioConfig.useSafeStorage = false;
                }
            }

            writeVaultSync(vault);
            return { success: true };
        } catch (e) {
            console.error('[Vault] vault-change-password error:', e);
            return { success: false, error: e.message };
        }
    });

    ipcMain.handle('vault-reset', async (event) => {
        assertTrustedAppShell(event, 'vault-reset');
        try {
            const vault = { canary: null, vaultSalt: null, passwords: [] };
            ctx.masterKey = null;
            ctx.activeMasterPassword = null;
            writeVaultSync(vault);
            return { success: true };
        } catch (e) {
            return { success: false, error: e.message };
        }
    });

    ipcMain.handle('vault-wrap-sync-secret', async (event, secret) => {
        assertTrustedAppShell(event, 'vault-wrap-sync-secret');
        try {
            if (!secret) return null;
            if (safeStorage && safeStorage.isEncryptionAvailable()) {
                return safeStorage.encryptString(String(secret)).toString('base64');
            }
            const machineKey = deriveLegacyKey(os.hostname() + (os.userInfo()?.username || 'user') + 'QBrowseSync');
            const encrypted = encrypt(String(secret), machineKey);
            return Buffer.from(encrypted, 'utf8').toString('base64');
        } catch (e) {
            console.error('[Vault] vault-wrap-sync-secret failed:', e);
            return null;
        }
    });

    ipcMain.handle('vault-unwrap-sync-secret', async (event, wrappedBase64) => {
        assertTrustedAppShell(event, 'vault-unwrap-sync-secret');
        try {
            if (!wrappedBase64) return null;
            if (safeStorage && safeStorage.isEncryptionAvailable()) {
                try {
                    return safeStorage.decryptString(Buffer.from(wrappedBase64, 'base64'));
                } catch (_) {
                    // If safeStorage decrypt failed, fall through to fallback decrypt
                }
            }
            const machineKey = deriveLegacyKey(os.hostname() + (os.userInfo()?.username || 'user') + 'QBrowseSync');
            const raw = Buffer.from(wrappedBase64, 'base64').toString('utf8');
            return safeDecrypt(raw, machineKey);
        } catch (e) {
            console.error('[Vault] vault-unwrap-sync-secret failed:', e);
            return null;
        }
    });

};
