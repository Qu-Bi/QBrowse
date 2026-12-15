'use strict';

const crypto = require('crypto');
const fs = require('fs').promises;
const fsSync = require('fs');

function deriveKey(password, saltHex) {
    if (!password) return null;
    if (saltHex) {
        try {
            const salt = Buffer.isBuffer(saltHex) ? saltHex : Buffer.from(saltHex, 'hex');
            return crypto.scryptSync(password, salt, 32);
        } catch (e) {
            console.warn('[Vault] deriveKey with saltHex failed:', e.message);
        }
    }
    return deriveLegacyKey(password);
}

function deriveLegacyKey(password) {
    if (!password) return null;
    return crypto.scryptSync(password, 'QBrowseSalt', 32);
}

function deriveLegacyKey2026(password) {
    if (!password) return null;
    return crypto.scryptSync(password, 'QBrowseSecureSalt2026', 32);
}

function isEncryptedPayload(str) {
    return typeof str === 'string' && /^[0-9a-fA-F]{24}:[0-9a-fA-F]{32}:[0-9a-fA-F]+$/.test(str.trim());
}

function encrypt(text, key) {
    if (text === null || text === undefined) text = '';
    text = String(text);
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    let encrypted = cipher.update(text, 'utf8', 'hex');
    encrypted += cipher.final('hex');
    const authTag = cipher.getAuthTag().toString('hex');
    return `${iv.toString('hex')}:${authTag}:${encrypted}`;
}

function safeDecrypt(ciphertext, key) {
    if (!ciphertext || !key || !isEncryptedPayload(ciphertext)) return null;
    try {
        const parts = ciphertext.trim().split(':');
        if (parts.length !== 3) return null;
        const [ivHex, authTagHex, encryptedHex] = parts;
        const iv = Buffer.from(ivHex, 'hex');
        const authTag = Buffer.from(authTagHex, 'hex');
        const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
        decipher.setAuthTag(authTag);
        let decrypted = decipher.update(encryptedHex, 'hex', 'utf8');
        decrypted += decipher.final('utf8');
        return decrypted;
    } catch (e) {
        return null;
    }
}

function decrypt(text, key) {
    const res = safeDecrypt(text, key);
    if (res === null) {
        throw new Error('Decryption failed');
    }
    return res;
}

function extractVaultItemMeta(rawTitle, item = {}) {
    if (rawTitle && typeof rawTitle === 'object') {
        item = rawTitle;
        rawTitle = item.title || '';
    }
    const baseItem = item && typeof item === 'object' ? item : {};
    if (typeof rawTitle !== 'string' && (!item || typeof item !== 'object')) {
        return {
            cleanTitle: '',
            itemType: 'login',
            type: 'login',
            passkeyData: null,
            cardData: null,
            addressData: null,
            notes: '',
            totpSecret: null
        };
    }

    let cleanTitle = typeof rawTitle === 'string' ? rawTitle : (baseItem.title || '');
    let meta = {
        itemType: baseItem.itemType || 'login',
        type: baseItem.itemType || 'login',
        passkeyData: baseItem.passkeyData || null,
        notes: baseItem.notes || '',
        cardData: baseItem.cardData || null,
        addressData: baseItem.addressData || null,
        totpSecret: baseItem.totpSecret || null
    };

    if (cleanTitle.includes('|||')) {
        const parts = cleanTitle.split('|||');
        cleanTitle = parts[0];
        try {
            const parsed = JSON.parse(parts[1]);
            meta = {
                itemType: parsed.type || parsed.itemType || meta.itemType,
                type: parsed.type || parsed.itemType || meta.itemType,
                notes: parsed.notes || meta.notes || '',
                passkeyData: parsed.passkeyData || meta.passkeyData,
                cardData: parsed.cardData || meta.cardData,
                addressData: parsed.addressData || meta.addressData,
                totpSecret: parsed.totpSecret || baseItem.totpSecret || null
            };
        } catch (e) {}
    }

    return {
        cleanTitle,
        itemType: meta.itemType,
        type: meta.itemType,
        passkeyData: meta.passkeyData,
        cardData: meta.cardData,
        addressData: meta.addressData,
        notes: meta.notes,
        totpSecret: meta.totpSecret || null
    };
}

function healAndDecryptVaultItems(vault, primaryKey, candidatePasswords = [], activeMasterPassword = null, writeVaultFn = null) {
    if (!vault) return [];
    if (!Array.isArray(vault.passwords)) {
        vault.passwords = [];
        return [];
    }
    if (!primaryKey) return [];

    let vaultModified = false;

    // Build unique candidate keys for self-healing
    const candidateKeys = [];
    const seenKeyHexes = new Set();
    const addCandidateKey = (k) => {
        if (k && Buffer.isBuffer(k)) {
            const hex = k.toString('hex');
            if (!seenKeyHexes.has(hex)) {
                seenKeyHexes.add(hex);
                candidateKeys.push(k);
            }
        }
    };

    // 1. Primary key first
    addCandidateKey(primaryKey);

    // 2. Candidate passwords with current salt and legacy salts
    const allCandidatePasswords = [...candidatePasswords];
    if (activeMasterPassword && !allCandidatePasswords.includes(activeMasterPassword)) {
        allCandidatePasswords.push(activeMasterPassword);
    }
    for (const pw of allCandidatePasswords) {
        if (typeof pw === 'string' && pw.length > 0) {
            if (vault.vaultSalt) {
                addCandidateKey(deriveKey(pw, vault.vaultSalt));
            }
            addCandidateKey(deriveLegacyKey(pw));
            addCandidateKey(deriveLegacyKey2026(pw));
        }
    }

    // 3. Fallback default and Windows Hello keys
    addCandidateKey(deriveLegacyKey('QBrowseDefaultVaultKey'));
    addCandidateKey(deriveLegacyKey2026('QBrowseDefaultVaultKey'));
    addCandidateKey(deriveLegacyKey('QBrowseWindowsHelloVaultKey'));
    addCandidateKey(deriveLegacyKey2026('QBrowseWindowsHelloVaultKey'));

    const decryptedResults = [];

    for (const p of vault.passwords) {
        if (!p || typeof p !== 'object') continue;

        const meta = extractVaultItemMeta(p.title, p);

        let rawDecryptedPassword = null;
        let needsReencrypt = false;

        const rawPasswordProp = p.password;

        if (rawPasswordProp === null || rawPasswordProp === undefined || rawPasswordProp === '') {
            rawDecryptedPassword = '';
        } else if (!isEncryptedPayload(rawPasswordProp)) {
            // Raw unencrypted string was stored directly
            rawDecryptedPassword = String(rawPasswordProp);
            needsReencrypt = true;
        } else {
            // It is an encrypted payload: try primaryKey first
            const decPrimary = safeDecrypt(rawPasswordProp, primaryKey);
            if (decPrimary !== null) {
                rawDecryptedPassword = decPrimary;
            } else {
                // Try fallback candidate keys
                for (const fallbackKey of candidateKeys) {
                    if (fallbackKey.equals(primaryKey)) continue;
                    const decFallback = safeDecrypt(rawPasswordProp, fallbackKey);
                    if (decFallback !== null) {
                        rawDecryptedPassword = decFallback;
                        needsReencrypt = true;
                        break;
                    }
                }
            }
        }

        // Repair parameter swap bug from electronIPC.updatePassword
        // In the bug:
        // p.username got url (e.g. 'https://...')
        // p.url got plaintext password
        // p.password got encrypted username
        if (rawDecryptedPassword !== null) {
            const userStr = typeof p.username === 'string' ? p.username.trim() : '';
            const urlStr = typeof p.url === 'string' ? p.url.trim() : '';
            const looksLikeUrl = /^https?:\/\//i.test(userStr);
            const urlLooksLikeUrl = /^https?:\/\//i.test(urlStr);
            const urlLooksLikeDomain = /^[a-zA-Z0-9-]+\.[a-zA-Z]{2,}/.test(urlStr) && !urlStr.includes(' ');

            if (looksLikeUrl && !urlLooksLikeUrl && !urlLooksLikeDomain) {
                const repairedUrl = p.username;
                const repairedUsername = rawDecryptedPassword;
                const repairedPasswordPlaintext = p.url;

                p.url = repairedUrl;
                p.username = repairedUsername;
                rawDecryptedPassword = repairedPasswordPlaintext;
                needsReencrypt = true;
                vaultModified = true;
            }
        }

        // Re-encrypt with primaryKey if decrypted via fallback, or was unencrypted, or was repaired
        if (rawDecryptedPassword !== null && needsReencrypt) {
            p.password = encrypt(rawDecryptedPassword, primaryKey);
            vaultModified = true;
        }

        if (rawDecryptedPassword === null) {
            // Undecryptable item: NEVER return raw ciphertext to renderer
            decryptedResults.push({
                ...p,
                title: meta.cleanTitle,
                rawTitle: p.title,
                itemType: meta.itemType || (meta.passkeyData ? 'passkey' : 'login'),
                passkeyData: meta.passkeyData,
                cardData: meta.cardData,
                addressData: meta.addressData,
                notes: meta.notes || '',
                totpSecret: meta.totpSecret,
                password: '',
                decryptionFailed: true
            });
        } else {
            decryptedResults.push({
                ...p,
                title: meta.cleanTitle,
                rawTitle: p.title,
                itemType: meta.itemType || (meta.passkeyData ? 'passkey' : 'login'),
                passkeyData: meta.passkeyData,
                cardData: meta.cardData,
                addressData: meta.addressData,
                notes: meta.notes || '',
                totpSecret: meta.totpSecret,
                password: rawDecryptedPassword
            });
        }
    }

    if (vaultModified && typeof writeVaultFn === 'function') {
        writeVaultFn(vault);
    }

    return decryptedResults;
}


function createVaultFileStore(ctx) {
    async function ensureVault() {
        try {
            await fs.access(ctx.vaultPath);
        } catch {
            await fs.writeFile(ctx.vaultPath, JSON.stringify({ canary: null, vaultSalt: null, passwords: [] }, null, 2));
        }
    }

    function readVaultSync() {
        try {
            if (fsSync.existsSync(ctx.vaultPath)) {
                const data = fsSync.readFileSync(ctx.vaultPath, 'utf8');
                const parsed = JSON.parse(data);
                if (!parsed.passwords || !Array.isArray(parsed.passwords)) {
                    parsed.passwords = [];
                }
                // Support legacy testEncryption as canary
                if (!parsed.canary && parsed.testEncryption) {
                    parsed.canary = parsed.testEncryption;
                }
                return parsed;
            }
        } catch (e) {
            console.error('[Vault] Error reading vault.json:', e);
        }
        return { canary: null, vaultSalt: null, passwords: [] };
    }

    function writeVaultSync(vault) {
        try {
            fsSync.writeFileSync(ctx.vaultPath, JSON.stringify(vault, null, 2), 'utf8');
            return true;
        } catch (e) {
            console.error('[Vault] Error writing vault.json:', e);
            return false;
        }
    }

    return {
        ensureVault,
        readVaultSync,
        writeVaultSync,
        deriveKey,
        deriveLegacyKey,
        deriveLegacyKey2026,
        isEncryptedPayload,
        encrypt,
        safeDecrypt,
        decrypt,
        extractVaultItemMeta,
        healAndDecryptVaultItems: (vault, primaryKey, candidatePasswords = []) =>
            healAndDecryptVaultItems(vault, primaryKey, candidatePasswords, ctx.activeMasterPassword, writeVaultSync)
    };
}

module.exports = {
    deriveKey,
    deriveLegacyKey,
    deriveLegacyKey2026,
    isEncryptedPayload,
    encrypt,
    safeDecrypt,
    decrypt,
    extractVaultItemMeta,
    healAndDecryptVaultItems,
    createVaultFileStore
};
