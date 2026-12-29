import { create } from 'zustand';
import { registerStore } from './storeRegistry';
import { t, loadLocale, resolveActiveLanguage } from '../i18n/index';
import useUIStore from './useUIStore';
import { isBackgroundServiceAllowed } from '../utils/networkPrivacy';
import useVaultStore from './useVaultStore';
import useTabStore, { isValidSyncTab, getCleanTabTitle } from './useTabStore';
import { stripEphemeralTabMediaFields } from '../utils/mediaStateHelpers.js';
import useHistoryStore from './useHistoryStore';
import useExtensionStore from './useExtensionStore';
import useUserscriptStore from './useUserscriptStore';
import useAnnotationStore from './useAnnotationStore';
import useAIStore from './useAIStore';
import useProfileStore from './useProfileStore';
import usePwaStore from './usePwaStore';
import {
    parseTimestampMs,
    pruneTombstoneObject,
    normalizeVaultTombstones,
    mergeVaultTombstones,
    mergeIdTombstones,
    normalizeRemoteHistoryItems,
    shouldApplyRemoteSettings,
    normalizeWallpaperForSync,
    diffSyncedPwas,
    normalizeDevicePlatform,
    getPlatformDisplayLabel,
    buildDefaultDeviceName,
    resolveEffectiveDeviceName,
    isPushedTabForDevice,
    resolvePushWriteTarget
} from './sync/syncHelpers.js';
import { saveCustomPresetsToStorage, setSavedPresetId } from '../utils/experiencePresets';
import { qsyncWipeAllLocalData } from '../services/electronIPC';
import { auth, db } from '../services/firebase';
import { 
    createUserWithEmailAndPassword, 
    signInWithEmailAndPassword, 
    signOut, 
    onAuthStateChanged,
    updatePassword,
    reauthenticateWithCredential,
    EmailAuthProvider
} from 'firebase/auth';
import { doc, setDoc, getDoc, updateDoc, deleteField, collection, getDocs, deleteDoc, onSnapshot } from 'firebase/firestore';

export function isRawCiphertextString(str) {
    return typeof str === 'string' && /^[0-9a-fA-F]{24}:[0-9a-fA-F]{32}:[0-9a-fA-F]+$/.test(str.trim());
}

// Proactively remove legacy plaintext pending cloud vault cache from localStorage
try {
    if (typeof localStorage !== 'undefined') {
        localStorage.removeItem('qbrowse_vault_cloud_pending');
    }
} catch (_) {}

export async function saveWrappedPassphrase(passphrase) {
    try {
        localStorage.removeItem('qbrowse_master_passphrase');
    } catch (_) {}
    if (!passphrase) {
        try {
            localStorage.removeItem('qbrowse_wrapped_mp');
        } catch (_) {}
        return;
    }
    try {
        if (window.electronAPI?.wrapSyncSecret) {
            const wrapped = await window.electronAPI.wrapSyncSecret(passphrase);
            if (wrapped) {
                localStorage.setItem('qbrowse_wrapped_mp', wrapped);
                return wrapped;
            }
        } else {
            const encoded = btoa(unescape(encodeURIComponent(passphrase)));
            localStorage.setItem('qbrowse_wrapped_mp', encoded);
            return encoded;
        }
    } catch (e) {
        console.warn('[Sync] saveWrappedPassphrase error:', e);
    }
}

export async function loadWrappedPassphrase() {
    try {
        const legacy = localStorage.getItem('qbrowse_master_passphrase');
        if (legacy) {
            await saveWrappedPassphrase(legacy);
            try { localStorage.removeItem('qbrowse_master_passphrase'); } catch (_) {}
            return legacy;
        }

        const wrapped = localStorage.getItem('qbrowse_wrapped_mp');
        if (!wrapped) return '';

        if (window.electronAPI?.unwrapSyncSecret) {
            const unwrapped = await window.electronAPI.unwrapSyncSecret(wrapped);
            return unwrapped || '';
        } else {
            try {
                return decodeURIComponent(escape(atob(wrapped)));
            } catch (_) {
                return '';
            }
        }
    } catch (e) {
        console.warn('[Sync] loadWrappedPassphrase error:', e);
        return '';
    }
}

function toUint8Array(val) {
    if (val instanceof Uint8Array) return val;
    if (Array.isArray(val)) return new Uint8Array(val);
    if (typeof val === 'string') {
        return new Uint8Array(val.match(/.{1,2}/g)?.map(b => parseInt(b, 16)) || []);
    }
    return new Uint8Array();
}

function toHexString(val) {
    if (typeof val === 'string') return val;
    if (val instanceof Uint8Array || Array.isArray(val)) {
        return Array.from(val, b => Number(b).toString(16).padStart(2, '0')).join('');
    }
    return null;
}

// Web Crypto API Encryption Helpers (AES-GCM 256-bit with PBKDF2)
async function deriveKey(passphrase, saltInput) {
    const encoder = new TextEncoder();
    const passphraseKey = await window.crypto.subtle.importKey(
        'raw',
        encoder.encode(passphrase),
        { name: 'PBKDF2' },
        false,
        ['deriveKey']
    );
    const salt = toUint8Array(saltInput);
    if (salt.length === 0) {
        const err = new Error(t('stores.sync.errMalformedPayload', 'Malformed encrypted payload structure'));
        err.isStructureError = true;
        throw err;
    }
    return await window.crypto.subtle.deriveKey(
        {
            name: 'PBKDF2',
            salt: salt,
            iterations: 100000,
            hash: 'SHA-256'
        },
        passphraseKey,
        { name: 'AES-GCM', length: 256 },
        false,
        ['encrypt', 'decrypt']
    );
}

function generateSaltHex() {
    const array = new Uint8Array(16);
    window.crypto.getRandomValues(array);
    return Array.from(array, byte => byte.toString(16).padStart(2, '0')).join('');
}

async function encryptData(payloadObj, passphrase) {
    try {
        const jsonStr = JSON.stringify(payloadObj);
        if (typeof window !== 'undefined' && typeof window.electronAPI?.rustEncryptSync === 'function') {
            try {
                const rustEnc = await window.electronAPI.rustEncryptSync(jsonStr, passphrase);
                if (rustEnc && rustEnc.salt && rustEnc.iv && rustEnc.cipher) return rustEnc;
            } catch (_) {}
        }
        const encoder = new TextEncoder();
        const dataBytes = encoder.encode(jsonStr);
        const saltHex = generateSaltHex();
        const key = await deriveKey(passphrase, saltHex);
        const iv = window.crypto.getRandomValues(new Uint8Array(12));
        const encryptedContent = await window.crypto.subtle.encrypt(
            { name: 'AES-GCM', iv: iv },
            key,
            dataBytes
        );
        return {
            salt: saltHex,
            iv: Array.from(iv, b => b.toString(16).padStart(2, '0')).join(''),
            cipher: Array.from(new Uint8Array(encryptedContent), b => b.toString(16).padStart(2, '0')).join('')
        };
    } catch(e) {
        console.error("[Encryption Error]", e);
        throw e;
    }
}

// Robust extractor for encrypted backup payloads across all schema variations and legacy versions
export function extractEncryptedPayload(candidate) {
    if (!candidate) return null;

    // 1. If candidate is a JSON string, attempt parsing
    if (typeof candidate === 'string') {
        const trimmed = candidate.trim();
        if ((trimmed.startsWith('{') && trimmed.endsWith('}')) || (trimmed.startsWith('"') && trimmed.endsWith('"'))) {
            try {
                const parsed = JSON.parse(trimmed);
                return extractEncryptedPayload(parsed);
            } catch (_) {}
        }
        return null;
    }

    if (typeof candidate !== 'object') return null;

    // 2. Direct encrypted object check: candidate has salt, iv, and cipher (or variations)
    const salt = candidate.salt || candidate.s;
    const iv = candidate.iv || candidate.initializationVector;
    const cipher = candidate.cipher || candidate.ciphertext || candidate.data || candidate.encryptedContent;
    if (salt && iv && cipher) {
        const saltStr = toHexString(salt);
        const ivStr = toHexString(iv);
        const cipherStr = toHexString(cipher);
        if (saltStr && ivStr && cipherStr) {
            return { salt: saltStr, iv: ivStr, cipher: cipherStr };
        }
    }

    // 3. Inspect nested candidate properties in order of common usage
    const candidateKeys = [
        'encrypted',
        'encryptedData',
        'encryptedPayload',
        'payload',
        'backupData',
        'data',
        'ciphertext',
        'cipher',
        'content',
        'backup',
        'blob'
    ];

    for (const key of candidateKeys) {
        if (candidate[key] && candidate[key] !== candidate) {
            const extracted = extractEncryptedPayload(candidate[key]);
            if (extracted) return extracted;
        }
    }

    return null;
}

// Lightweight IndexedDB helper for resilient offline backup cache
function openBackupDB() {
    return new Promise((resolve, reject) => {
        if (typeof window === 'undefined' || !window.indexedDB) {
            return reject(new Error("IndexedDB unavailable"));
        }
        const req = window.indexedDB.open('qbrowse_backups_db', 1);
        req.onupgradeneeded = (e) => {
            const idb = e.target.result;
            if (!idb.objectStoreNames.contains('backups')) {
                idb.createObjectStore('backups', { keyPath: 'id' });
            }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error || new Error("IndexedDB open error"));
    });
}

async function saveIndexedDBBackup(backupRecord) {
    if (!backupRecord || !backupRecord.id) return;
    try {
        const idb = await openBackupDB();
        const tx = idb.transaction('backups', 'readwrite');
        const store = tx.objectStore('backups');
        store.put(backupRecord);
        await new Promise((resolve) => {
            tx.oncomplete = () => resolve();
            tx.onerror = () => resolve();
        });
    } catch (_) {}
}

async function getIndexedDBBackup(targetId, targetCreatedAt) {
    try {
        const idb = await openBackupDB();
        const tx = idb.transaction('backups', 'readonly');
        const store = tx.objectStore('backups');
        if (targetId) {
            const req = store.get(targetId);
            const res = await new Promise((resolve) => {
                req.onsuccess = () => resolve(req.result);
                req.onerror = () => resolve(null);
            });
            if (res) return res;
        }
        const allReq = store.getAll();
        const all = await new Promise((resolve) => {
            allReq.onsuccess = () => resolve(allReq.result || []);
            allReq.onerror = () => resolve([]);
        });
        return all.find(b => 
            (targetId && b.id === targetId) || 
            (targetCreatedAt && b.createdAt === targetCreatedAt)
        ) || null;
    } catch (_) {
        return null;
    }
}

async function getAllIndexedDBBackups() {
    try {
        const idb = await openBackupDB();
        const tx = idb.transaction('backups', 'readonly');
        const store = tx.objectStore('backups');
        const allReq = store.getAll();
        return await new Promise((resolve) => {
            allReq.onsuccess = () => resolve(allReq.result || []);
            allReq.onerror = () => resolve([]);
        });
    } catch (_) {
        return [];
    }
}

async function deleteIndexedDBBackup(backupId) {
    if (!backupId) return;
    try {
        const idb = await openBackupDB();
        const tx = idb.transaction('backups', 'readwrite');
        const store = tx.objectStore('backups');
        store.delete(backupId);
        await new Promise((resolve) => {
            tx.oncomplete = () => resolve();
            tx.onerror = () => resolve();
        });
    } catch (_) {}
}

const MAX_DECRYPT_CACHE = 48;
const _decryptJsonCache = new Map();

function hashPassphraseForCache(str) {
    let h1 = 0x811c9dc5;
    let h2 = 0x9e3779b9;
    for (let i = 0; i < str.length; i++) {
        const c = str.charCodeAt(i);
        h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
        h2 = Math.imul(h2 ^ c, 0x85ebca6b) >>> 0;
    }
    return `${str.length}:${h1.toString(16)}:${h2.toString(16)}`;
}

function computeDecryptCacheKey(salt, iv, cipher, passphrase) {
    const cStr = typeof cipher === 'string' ? cipher : String(cipher || '');
    const sStr = typeof salt === 'string' ? salt : String(salt || '');
    const iStr = typeof iv === 'string' ? iv : String(iv || '');
    return `${hashPassphraseForCache(String(passphrase || ''))}|${sStr}|${iStr}|${cStr.length}|${cStr.slice(0, 24)}|${cStr.slice(-24)}`;
}

export function clearSyncDecryptCache() {
    _decryptJsonCache.clear();
}

function cacheDecryptedValue(cacheKey, decoded) {
    if (!cacheKey || decoded === undefined) return;
    try {
        const jsonStr = JSON.stringify(decoded);
        if (typeof jsonStr !== 'string') return;
        if (_decryptJsonCache.has(cacheKey)) {
            _decryptJsonCache.delete(cacheKey);
        } else if (_decryptJsonCache.size >= MAX_DECRYPT_CACHE) {
            const oldestKey = _decryptJsonCache.keys().next().value;
            if (oldestKey !== undefined) _decryptJsonCache.delete(oldestKey);
        }
        _decryptJsonCache.set(cacheKey, jsonStr);
    } catch (_) {}
}

async function decryptData(encryptedObj, passphrase) {
    try {
        if (!encryptedObj || !passphrase) {
            throw new Error(t('stores.sync.errMissingEncryptedData', "Missing encrypted data or encryption passphrase"));
        }

        let payload = encryptedObj;
        if (typeof payload === 'string') {
            try {
                payload = JSON.parse(payload);
            } catch (_) {}
        }

        const normalized = extractEncryptedPayload(payload) || payload;
        const salt = normalized.salt || normalized.s;
        const iv = normalized.iv || normalized.initializationVector;
        const cipher = normalized.cipher || normalized.ciphertext || normalized.data || normalized.encryptedContent;

        if (!salt || !iv || !cipher) {
            const err = new Error(t('stores.sync.errMalformedPayload', "Malformed encrypted payload structure"));
            err.isStructureError = true;
            throw err;
        }

        const cacheKey = computeDecryptCacheKey(salt, iv, cipher, passphrase);
        const cachedJson = _decryptJsonCache.get(cacheKey);
        if (cachedJson !== undefined) {
            _decryptJsonCache.delete(cacheKey);
            _decryptJsonCache.set(cacheKey, cachedJson);
            return JSON.parse(cachedJson);
        }

        if (typeof window !== 'undefined' && typeof window.electronAPI?.rustDecryptSync === 'function') {
            try {
                const rustJson = await window.electronAPI.rustDecryptSync({ salt, iv, cipher }, passphrase);
                if (typeof rustJson === 'string') {
                    let decoded = JSON.parse(rustJson);
                    if (typeof decoded === 'string') {
                        try { decoded = JSON.parse(decoded); } catch (_) {}
                    }
                    cacheDecryptedValue(cacheKey, decoded);
                    return decoded;
                }
            } catch (_) {}
        }

        const key = await deriveKey(passphrase, salt);

        const ivArray = toUint8Array(iv);
        const cipherArray = toUint8Array(cipher);

        if (ivArray.length === 0 || cipherArray.length === 0) {
            const err = new Error(t('stores.sync.errInvalidIvCipher', "Invalid IV or Cipher length in backup data"));
            err.isStructureError = true;
            throw err;
        }

        const decryptedBytes = await window.crypto.subtle.decrypt(
            { name: 'AES-GCM', iv: ivArray },
            key,
            cipherArray
        );
        const decoder = new TextDecoder();
        let decoded = JSON.parse(decoder.decode(decryptedBytes));
        if (typeof decoded === 'string') {
            try {
                decoded = JSON.parse(decoded);
            } catch (_) {}
        }
        cacheDecryptedValue(cacheKey, decoded);
        return decoded;
    } catch(e) {
        console.warn("[Decryption Error] Passphrase mismatch or corrupted payload", e);
        if (e?.isStructureError || e.message?.includes("Malformed") || e.message?.includes("Invalid IV")) {
            throw e;
        }
        throw new Error(t('stores.sync.errInvalidMasterOrCorrupt', "Invalid Master Encryption Password or corrupted cloud data"));
    }
}

function formatAuthError(error) {
    if (!error) return null;
    const code = error.code || '';
    const message = error.message || '';

    if (code === 'auth/configuration-not-found' || message.includes('configuration-not-found')) {
        return t('stores.sync.authConfigNotFound', 'Email/Password Authentication is not enabled in Firebase Console. Please enable Email/Password under Firebase Console -> Authentication -> Sign-in method.');
    }
    if (code === 'auth/api-key-not-valid' || message.includes('api-key-not-valid') || message.includes('API key not valid')) {
        return t('stores.sync.authInvalidApiKey', 'Firebase API key is invalid or expired. Check your .env configuration.');
    }
    if (code === 'auth/network-request-failed' || message.includes('network-request-failed')) {
        return t('stores.sync.authNetworkError', 'Network connection error. Please check your internet connection.');
    }
    if (code === 'auth/email-already-in-use') {
        return t('stores.sync.authEmailInUse', 'An account with this email already exists. Try signing in instead.');
    }
    if (code === 'auth/weak-password') {
        return t('stores.sync.authWeakPassword', 'Password should be at least 6 characters long.');
    }
    if (code === 'auth/invalid-email') {
        return t('stores.sync.authInvalidEmail', 'Please enter a valid email address.');
    }
    if (code === 'auth/user-not-found' || code === 'auth/wrong-password' || code === 'auth/invalid-credential') {
        return t('stores.sync.authInvalidCredential', 'Invalid email or password combination.');
    }
    return message.replace(/^Firebase:\s*/, '');
}

// Self-healing migration to keep Firestore root document safe and strictly below 1MB.
// Only runs if the root document is genuinely approaching the limit (> 700KB).
// Safely preserves full backups and verifies subcollection capability before pruning.
async function healBloatedRootDocument(userId) {
    if (!userId) return;
    try {
        const rootRef = doc(db, 'users', userId);
        const userSnap = await getDoc(rootRef);
        if (!userSnap.exists()) return;

        const data = userSnap.data();
        const approxDocBytes = JSON.stringify(data).length;

        // If the document is safely below 700KB (Firestore limit is 1MB), root document is completely healthy
        if (approxDocBytes < 700000) return;

        console.log(`[Sync] Heavy root document detected (~${Math.round(approxDocBytes / 1024)}KB). Running safe backup pruning...`);

        // Cache all local backups to IndexedDB and localStorage before modifying anything
        if (Array.isArray(data.manual_backups)) {
            for (const b of data.manual_backups) {
                if (b && b.id) {
                    const enc = extractEncryptedPayload(b);
                    if (enc) {
                        saveIndexedDBBackup({ ...b, encrypted: enc }).catch(() => {});
                    }
                }
            }
        }

        // Test if subcollection write is permitted
        let canWriteSubcollection = false;
        try {
            const probeId = '_probe_' + Date.now();
            await setDoc(doc(db, 'users', userId, 'backups', probeId), { probe: true });
            await deleteDoc(doc(db, 'users', userId, 'backups', probeId));
            canWriteSubcollection = true;
        } catch (_) {
            canWriteSubcollection = false;
        }

        // If subcollection write works, copy all backups there
        if (canWriteSubcollection && Array.isArray(data.manual_backups)) {
            for (const b of data.manual_backups) {
                const enc = extractEncryptedPayload(b);
                if (b && b.id && enc) {
                    try {
                        await setDoc(doc(db, 'users', userId, 'backups', b.id), { ...b, encrypted: enc });
                    } catch(subErr) {
                        console.warn("[Sync] Backup migration subcollection notice:", subErr);
                    }
                }
            }
        }

        // Clean metadata for root doc: ALWAYS preserve the newest backup with its full encrypted payload!
        // Only strip encrypted payload from older backups (idx >= 1) if subcollection is working or size is critical
        const cleanedBackups = Array.isArray(data.manual_backups)
            ? data.manual_backups.map((b, idx) => {
                const enc = extractEncryptedPayload(b);
                if (idx === 0 && enc) {
                    return { ...b, encrypted: enc };
                }
                if (!canWriteSubcollection && enc && idx < 2) {
                    return { ...b, encrypted: enc };
                }
                return {
                    id: b.id,
                    label: b.label || 'Manual Backup',
                    createdAt: b.createdAt || new Date().toISOString(),
                    stats: b.stats || {}
                };
            }).slice(0, 5)
            : [];

        try {
            await setDoc(rootRef, { manual_backups: cleanedBackups }, { merge: true });
        } catch(e) {}

        console.log("[Sync] Root document safe pruning completed successfully.");
    } catch(err) {
        console.warn("[Sync] healBloatedRootDocument notice:", err);
    }
}

// Persistent Device Identification for Cross-Device Tabs Sync
export function getOrCreateDeviceId() {
    let id = '';
    try {
        id = localStorage.getItem('qbrowse_device_id');
        if (!id) {
            id = (typeof crypto !== 'undefined' && crypto.randomUUID) 
                ? crypto.randomUUID() 
                : `dev-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
            localStorage.setItem('qbrowse_device_id', id);
        }
    } catch (_) {
        id = `dev-${Date.now()}`;
    }
    return id;
}

let cachedHostDeviceInfo = null;
export function getDeviceInfo() {
    if (cachedHostDeviceInfo) return cachedHostDeviceInfo;
    let hostname = '';
    let rawPlatform = '';
    let arch = '';
    let appVersion = '';
    try {
        const ipcInfo = typeof window !== 'undefined' ? window.electronAPI?.getDeviceInfoSync?.() : null;
        if (ipcInfo && typeof ipcInfo === 'object') {
            hostname = String(ipcInfo.hostname || '').trim();
            rawPlatform = String(ipcInfo.platform || '').trim();
            arch = String(ipcInfo.arch || '').trim();
            appVersion = String(ipcInfo.appVersion || '').trim();
        }
    } catch (_) {}
    if (!rawPlatform && typeof window !== 'undefined' && window.electronAPI?.platform) {
        rawPlatform = String(window.electronAPI.platform);
    }
    if (!rawPlatform && typeof navigator !== 'undefined') {
        const ua = navigator.userAgent || '';
        if (ua.includes('Windows')) rawPlatform = 'win32';
        else if (ua.includes('Macintosh') || ua.includes('Mac OS')) rawPlatform = 'darwin';
        else if (ua.includes('Linux') && !ua.includes('Android')) rawPlatform = 'linux';
        else if (ua.includes('Android')) rawPlatform = 'android';
        else if (ua.includes('iPhone') || ua.includes('iPad')) rawPlatform = 'ios';
    }
    const platform = normalizeDevicePlatform(rawPlatform);
    const osLabel = getPlatformDisplayLabel(platform);
    cachedHostDeviceInfo = { hostname, platform, osLabel, arch, appVersion, deviceType: 'desktop' };
    return cachedHostDeviceInfo;
}

const recentlyRemovedDevices = new Map();
const REMOVED_DEVICE_TTL_MS = 60 * 1000;
function markDeviceRecentlyRemoved(deviceId) {
    if (!deviceId) return;
    recentlyRemovedDevices.set(String(deviceId), Date.now() + REMOVED_DEVICE_TTL_MS);
}
function isDeviceRecentlyRemoved(deviceId) {
    if (!deviceId) return false;
    const key = String(deviceId);
    const expiry = recentlyRemovedDevices.get(key);
    if (!expiry) return false;
    if (Date.now() > expiry) {
        recentlyRemovedDevices.delete(key);
        return false;
    }
    return true;
}

export function getDeviceName() {
    try {
        const customName = localStorage.getItem('qbrowse_custom_device_name');
        if (customName && customName.trim()) return customName.trim();
        return buildDefaultDeviceName(getDeviceInfo());
    } catch (_) {
        return 'Browser Client';
    }
}

function getEffectiveRemoteAliases(data) {
    return (data?.deviceAliases && typeof data.deviceAliases === 'object' && !Array.isArray(data.deviceAliases))
        ? data.deviceAliases
        : {};
}

// Aggregates remote devices from Firestore snapshot while strictly ignoring the current device
async function parseRemoteDevicesFromSnapshot(data, masterPassword, currentDeviceId) {
    if (!data || !masterPassword) return [];
    const rawDeviceMap = { ...(data.devices || {}), ...(data.deviceTabs || {}) };
    const aliases = getEffectiveRemoteAliases(data);
    const remoteList = [];

    for (const [dId, devData] of Object.entries(rawDeviceMap)) {
        if (!devData || typeof devData !== 'object') continue;
        // Strictly ignore tabs from current device to prevent startup race & self-echo
        if (dId === currentDeviceId || devData.deviceId === currentDeviceId) {
            continue;
        }
        if (isDeviceRecentlyRemoved(dId)) {
            continue;
        }

        let dec = null;
        if (devData.encrypted) {
            try {
                dec = await decryptData(devData.encrypted, masterPassword);
            } catch (e) {
                console.warn('[Sync] Could not decrypt device tabs for:', dId, e);
            }
        } else if (Array.isArray(devData.tabs)) {
            dec = devData;
        }

        let tabs = [];
        if (dec) {
            tabs = Array.isArray(dec.tabs) ? dec.tabs.filter(isValidSyncTab) : [];
            if (tabs.length === 0) {
                const p = (dec.privateTabs || []).filter(isValidSyncTab).map(tb => ({ ...tb, spaceId: 'personal', spaceName: t('stores.sync.spacePersonal', 'Personal') }));
                const w = (dec.workTabs || []).filter(isValidSyncTab).map(tb => ({ ...tb, spaceId: 'work', spaceName: t('stores.sync.spaceWork', 'Work') }));
                const c = [];
                if (dec.customSpaceTabs && typeof dec.customSpaceTabs === 'object') {
                    Object.entries(dec.customSpaceTabs).forEach(([sId, list]) => {
                        (list || []).filter(isValidSyncTab).forEach(tb => c.push({ ...tb, spaceId: sId, spaceName: sId }));
                    });
                }
                tabs = [...p, ...w, ...c];
            }
        }

        const rawDeviceName = (dec?.deviceName || devData.deviceName || '').trim() || t('stores.sync.remoteDevice', 'Remote Device');
        const platform = normalizeDevicePlatform(dec?.platform || devData.platform || '', dId, rawDeviceName);
        const osLabel = (dec?.osLabel || devData.osLabel || '').trim() || getPlatformDisplayLabel(platform);
        const hostname = (dec?.hostname || devData.hostname || '').trim();
        const deviceType = (dec?.deviceType || devData.deviceType || '').trim() || ((platform === 'android' || platform === 'ios') ? 'mobile' : 'desktop');
        const appVersion = (dec?.appVersion || devData.appVersion || '').trim();
        const deviceName = resolveEffectiveDeviceName({ deviceId: dId, deviceName: rawDeviceName }, aliases);
        const lastSynced = parseTimestampMs(dec?.lastSynced) || parseTimestampMs(devData.lastSynced) || parseTimestampMs(devData.updatedAt) || 0;

        remoteList.push({
            deviceId: dId,
            deviceName,
            rawDeviceName,
            platform,
            osLabel,
            hostname,
            deviceType,
            appVersion,
            lastSynced,
            tabs
        });
    }

    // Fallback: If no structured device tabs yet, check legacy data.tabs.encrypted
    // Ensure we do NOT echo back if it was written by this same device!
    if (remoteList.length === 0 && data.tabs?.encrypted && data.lastSyncDeviceId !== currentDeviceId && !isDeviceRecentlyRemoved('legacy-remote')) {
        try {
            const dec = await decryptData(data.tabs.encrypted, masterPassword);
            if (dec) {
                const p = (dec.privateTabs || []).filter(isValidSyncTab).map(tb => ({ ...tb, spaceId: 'personal', spaceName: t('stores.sync.spacePersonal', 'Personal') }));
                const w = (dec.workTabs || []).filter(isValidSyncTab).map(tb => ({ ...tb, spaceId: 'work', spaceName: t('stores.sync.spaceWork', 'Work') }));
                const c = [];
                if (dec.customSpaceTabs && typeof dec.customSpaceTabs === 'object') {
                    Object.entries(dec.customSpaceTabs).forEach(([sId, list]) => {
                        (list || []).filter(isValidSyncTab).forEach(tb => c.push({ ...tb, spaceId: sId, spaceName: sId }));
                    });
                }
                const tabs = [...p, ...w, ...c];
                if (tabs.length > 0) {
                    const fallbackPlatform = normalizeDevicePlatform(dec.platform || '', '', data.userAgent || '');
                    const fallbackRawName = dec.deviceName || (fallbackPlatform === 'macos' ? 'Mac' : fallbackPlatform === 'windows' ? 'Windows PC' : fallbackPlatform === 'linux' ? 'Linux PC' : t('stores.sync.remoteClient', 'Remote Client'));
                    remoteList.push({
                        deviceId: 'legacy-remote',
                        deviceName: resolveEffectiveDeviceName({ deviceId: 'legacy-remote', deviceName: fallbackRawName }, aliases),
                        rawDeviceName: fallbackRawName,
                        platform: fallbackPlatform,
                        osLabel: getPlatformDisplayLabel(fallbackPlatform),
                        hostname: dec.hostname || '',
                        deviceType: 'desktop',
                        appVersion: dec.appVersion || '',
                        lastSynced: parseTimestampMs(data.tabs.updatedAt) || Date.now(),
                        tabs
                    });
                }
            }
        } catch (_) {}
    }

    remoteList.sort((a, b) => (b.lastSynced || 0) - (a.lastSynced || 0));
    return remoteList;
}

// Global active snapshot listener unsubscribers
let unsubscribeCloudListeners = [];
let isApplyingCloudUpdate = false;
let isApplyingRemoteSync = false;
let remoteApplyDepth = 0;
let remoteApplyResetTimer = null;
let autoSyncIntervalTimer = null;
let debounceSyncTimer = null;
let storeUnsubscribers = [];
let watchersArmed = false;
let watcherArmTimer = null;
let hasSyncedThisSession = false;
let sessionSyncedUid = '';
let hasAppliedInitialCloudSnapshot = false;
let localSettingsDirty = false;
let localTabsDirty = false;
let localPresetsDirty = false;
let lastAutoSyncExecutedAt = 0;
let lastLocalWriteIso = '';
let vaultUnlockSyncInFlight = null;
let vaultMergeChain = Promise.resolve();
const MIN_AUTO_SYNC_COOLDOWN_MS = 30000; // Minimum 30s between automatic silent syncs

const SETTINGS_UPDATED_AT_KEY = 'qbrowse_settings_updated_at';
const TABS_UPDATED_AT_KEY = 'qbrowse_tabs_updated_at';
const PRESETS_UPDATED_AT_KEY = 'qbrowse_presets_updated_at';
const PROFILE_UPDATED_AT_KEY = 'qbrowse_profile_updated_at';
const SEEN_PUSHED_TABS_KEY = 'qbrowse_seen_pushed_tab_ids';
const VAULT_DELETED_IDS_KEY = 'qbrowse_vault_deleted_ids';
const PRESETS_DELETED_IDS_KEY = 'qbrowse_deleted_preset_ids';

// Cached payload signatures to prevent re-encrypting & re-uploading unchanged categories
let lastSyncedSignatures = {
    settings: '',
    vault: '',
    tabs: '',
    pinnedTabs: '',
    history: '',
    presets: '',
    extensions: '',
    userscripts: '',
    annotations: '',
    profile: '',
    pwas: ''
};

function getLocalProfileSyncPayload() {
    try {
        const activeProf = useProfileStore.getState?.()?.getActiveProfile?.();
        let username = (activeProf?.name || localStorage.getItem('qbrowse_profile_username') || '').trim();
        const genericNames = new Set(['', 'personal', 'work', 'ghost', 'default', 'zen explorer', 'new profile']);
        if (genericNames.has(username.toLowerCase()) && auth.currentUser?.email) {
            username = auth.currentUser.email.split('@')[0] || username || 'Personal';
        }
        if (!username) username = 'Personal';
        const statusQuote = localStorage.getItem('qbrowse_profile_status') || 'Exploring the Zen web';
        const avatarPreset = activeProf?.avatar || localStorage.getItem('qbrowse_profile_avatar_preset') || 'rocket';
        const rawAvatarUrl = String(activeProf?.avatarUrl ?? localStorage.getItem('qbrowse_profile_avatar_url') ?? '').trim();
        const customAvatarUrl = /^https?:\/\//i.test(rawAvatarUrl) ? rawAvatarUrl : '';
        const updatedAt = localStorage.getItem(PROFILE_UPDATED_AT_KEY) || new Date().toISOString();
        return { username, statusQuote, avatarPreset, customAvatarUrl, updatedAt };
    } catch (_) {
        return { username: 'Personal', statusQuote: 'Exploring the Zen web', avatarPreset: 'rocket', customAvatarUrl: '', updatedAt: new Date().toISOString() };
    }
}

function applyRemoteProfileToLocal(remoteProfile, remoteUpdatedAtMs) {
    if (!remoteProfile || typeof remoteProfile !== 'object') return;
    const remoteName = String(remoteProfile.username || remoteProfile.name || '').trim();
    const remoteAvatarUrl = String(remoteProfile.customAvatarUrl || remoteProfile.avatarUrl || '').trim();
    const remoteAvatarPreset = String(remoteProfile.avatarPreset || remoteProfile.avatar || 'rocket').trim();
    const remoteQuote = String(remoteProfile.statusQuote || '').trim();
    if (!remoteName && !remoteAvatarUrl) return;
    try {
        const localTs = parseTimestampMs(localStorage.getItem(PROFILE_UPDATED_AT_KEY));
        const localName = (localStorage.getItem('qbrowse_profile_username') || 'Personal').trim();
        const localIsGeneric = !localName || localName === 'Personal';
        const remoteIsGeneric = !remoteName || remoteName === 'Personal';
        if (remoteIsGeneric && !localIsGeneric) return;
        if (localTs > 0 && remoteUpdatedAtMs > 0 && remoteUpdatedAtMs <= localTs && !localIsGeneric) return;
        if (remoteName) localStorage.setItem('qbrowse_profile_username', remoteName);
        if (remoteQuote) localStorage.setItem('qbrowse_profile_status', remoteQuote);
        if (remoteAvatarPreset) localStorage.setItem('qbrowse_profile_avatar_preset', remoteAvatarPreset);
        if (remoteAvatarUrl) localStorage.setItem('qbrowse_profile_avatar_url', remoteAvatarUrl);
        if (remoteUpdatedAtMs > 0) localStorage.setItem(PROFILE_UPDATED_AT_KEY, new Date(remoteUpdatedAtMs).toISOString());
        const profStore = useProfileStore.getState?.();
        const activeProf = profStore?.getActiveProfile?.();
        if (activeProf && profStore?.updateProfile) {
            profStore.updateProfile(activeProf.id, {
                name: remoteName || activeProf.name,
                avatar: remoteAvatarPreset || activeProf.avatar,
                avatarUrl: remoteAvatarUrl,
                silent: true
            });
        }
    } catch (_) {}
}

function handleIncomingPushedTabsPayload(payload, currentDeviceId) {
    if (!isPushedTabForDevice(payload, currentDeviceId)) return;
    const tabs = Array.isArray(payload.tabs) ? payload.tabs : [];
    if (tabs.length === 0) return;

    let seenIds = [];
    try {
        seenIds = JSON.parse(localStorage.getItem(SEEN_PUSHED_TABS_KEY) || '[]');
        if (!Array.isArray(seenIds)) seenIds = [];
    } catch (_) { seenIds = []; }

    const unseen = tabs.filter(t => t && t.url && !seenIds.includes(String(t.id || t.url)));
    if (unseen.length === 0) return;

    const updatedSeen = [...seenIds, ...unseen.map(t => String(t.id || t.url))].slice(-40);
    try { localStorage.setItem(SEEN_PUSHED_TABS_KEY, JSON.stringify(updatedSeen)); } catch (_) {}

    const sourceDevice = payload.deviceName || 'QBrowse Device';
    unseen.forEach(t => {
        const cleanUrl = String(t.url).trim();
        if (!/^https?:\/\//i.test(cleanUrl)) return;
        const targetSpace = (t.spaceId === 'work' || t.spaceId === 'personal') ? t.spaceId : 'personal';
        try {
            useTabStore.getState().addTab(targetSpace, cleanUrl, { title: t.title || cleanUrl });
        } catch (_) {}
        const label = t.title || cleanUrl;
        useUIStore.getState().showToast(`Opened tab from ${sourceDevice}: ${label}`);
        try {
            if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
                const n = new Notification(`Tab from ${sourceDevice}`, { body: label });
                n.onclick = () => { try { window.focus(); } catch (_) {} };
            }
        } catch (_) {}
    });
}

let lastObservedTabSig = '';
let lastObservedSharedTabsMetaSig = '';
let lastObservedVaultSig = '';
let lastObservedVaultMap = new Map();
let lastObservedVaultUnlocked = false;
let lastObservedVaultPrefsSig = '';
let lastObservedSettingsSig = '';
let lastObservedPresetsSig = '';
let lastObservedPresetIds = new Set();
let lastObservedAnnotationSig = '';
let lastObservedHistorySig = '';

function getEffectiveCustomSpaces(uiState, tabState) {
    const settingsSpaces = uiState?.settings?.customSpaces;
    if (Array.isArray(settingsSpaces) && settingsSpaces.length > 0) return settingsSpaces;
    const topSpaces = uiState?.customSpaces;
    if (Array.isArray(topSpaces) && topSpaces.length > 0) return topSpaces;
    const tabSpaces = tabState?.customSpaces;
    if (Array.isArray(tabSpaces) && tabSpaces.length > 0) return tabSpaces;
    return Array.isArray(settingsSpaces)
        ? settingsSpaces
        : Array.isArray(topSpaces)
            ? topSpaces
            : Array.isArray(tabSpaces)
                ? tabSpaces
                : [];
}

function getEffectiveSpaceOrder(uiState, tabState) {
    if (Array.isArray(uiState?.spaceOrder) && uiState.spaceOrder.length > 0) return uiState.spaceOrder;
    if (Array.isArray(uiState?.settings?.spaceOrder) && uiState.settings.spaceOrder.length > 0) return uiState.settings.spaceOrder;
    if (Array.isArray(tabState?.spaceOrder) && tabState.spaceOrder.length > 0) return tabState.spaceOrder;
    return Array.isArray(uiState?.spaceOrder)
        ? uiState.spaceOrder
        : Array.isArray(tabState?.spaceOrder)
            ? tabState.spaceOrder
            : [];
}

function computeTabsWatcherSignature(tabState) {
    if (!tabState) return '';
    const formatSigTab = (t) => `${t.id}|${t.url || ''}|${getCleanTabTitle(t)}|${t.folderId || ''}`;
    const priv = (tabState.privateTabs || []).filter(isValidSyncTab).map(formatSigTab).join(';');
    const work = (tabState.workTabs || []).filter(isValidSyncTab).map(formatSigTab).join(';');
    const customEntries = Object.entries(tabState.customSpaceTabs || {})
        .map(([sId, list]) => `${sId}:${(list || []).filter(isValidSyncTab).map(formatSigTab).join(',')}`)
        .join('|');
    const uiState = useUIStore.getState();
    const pins = (tabState.pinnedTabs || []).map(p => `${p.id}|${p.domain || ''}|${p.url || ''}|${p.title || ''}|${p.spaceId || 'personal'}`).join(';');
    const folders = JSON.stringify(Array.isArray(tabState.folders) ? tabState.folders : []);
    const spaces = JSON.stringify(getEffectiveCustomSpaces(uiState, tabState));
    const spaceOrder = JSON.stringify(getEffectiveSpaceOrder(uiState, tabState));
    return `${priv}::${work}::${customEntries}::${pins}::${folders}::${spaces}::${spaceOrder}`;
}

function computeSharedTabsMetaSignature(uiState, tabState) {
    const pins = ((tabState && tabState.pinnedTabs) || []).map(p => `${p.id}|${p.domain || ''}|${p.url || ''}|${p.title || ''}|${p.spaceId || 'personal'}`).join(';');
    const folders = JSON.stringify(Array.isArray(tabState?.folders) ? tabState.folders : []);
    const spaces = JSON.stringify(getEffectiveCustomSpaces(uiState, tabState));
    const spaceOrder = JSON.stringify(getEffectiveSpaceOrder(uiState, tabState));
    return `${pins}::${folders}::${spaces}::${spaceOrder}`;
}

function computeVaultWatcherSignature(vaultState) {
    if (!vaultState || !Array.isArray(vaultState.passwords)) return '';
    return vaultState.passwords
        .map(p => `${p.id}|${p.updatedAt || ''}|${p.url || ''}|${p.username || ''}|${p.password || ''}`)
        .join(';');
}

function computeVaultPrefsSignature(vaultState) {
    if (!vaultState) return '';
    return JSON.stringify({
        neverSaveDomains: Array.isArray(vaultState.neverSaveDomains) ? vaultState.neverSaveDomains : [],
        allowVaultInGhostTor: vaultState.allowVaultInGhostTor !== false
    });
}

const MAX_SYNC_FONT_DATA_BYTES = 700 * 1024;

function buildSyncedSettingsPayload(uiState, tabState, vaultState, aiState, deletedPresetIds = null) {
    const rawSettings = { ...(uiState?.settings || {}) };
    delete rawSettings.syncedCloudSettings;
    if (rawSettings.appFontType === 'file' && typeof rawSettings.appFontFileData === 'string' && rawSettings.appFontFileData) {
        if (rawSettings.appFontFileData.length > MAX_SYNC_FONT_DATA_BYTES) {
            delete rawSettings.appFontFileData;
            rawSettings._syncAppFontFileSkippedTooLarge = true;
            rawSettings._syncAppFontFileName = rawSettings.appFontFileName || '';
        }
    }
    const uiSettings = normalizeWallpaperForSync(rawSettings);
    uiSettings._syncZoomByHost = (uiState?.zoomByHost && typeof uiState.zoomByHost === 'object') ? uiState.zoomByHost : {};
    uiSettings._syncActivePresetId = uiState?.activePresetId || uiState?.activePreset || 'default';
    uiSettings._syncActivePreset = uiSettings._syncActivePresetId;
    uiSettings._syncCustomPresets = uiState?.customPresets || [];
    uiSettings._syncPresetOverrides = uiState?.presetOverrides || {};
    if (deletedPresetIds) {
        uiSettings._syncDeletedPresetIds = deletedPresetIds;
    }
    uiSettings._syncTheme = uiState?.theme || 'dark';
    uiSettings._syncAccentColor = uiState?.accentColor || '#d4bc94';
    uiSettings._syncIsForceDark = Boolean(uiState?.isForceDark);
    uiSettings._syncDarkExclusions = Array.isArray(uiState?.darkExclusions) ? uiState.darkExclusions : [];
    uiSettings._syncDarkExcludeMedia = uiState?.darkExcludeMedia !== false;
    uiSettings._syncCustomShortcuts = uiState?.customShortcuts || {};
    uiSettings._syncIsGlassEnabled = uiState?.isGlassEnabled !== false;
    uiSettings._syncIsSwipeEnabled = uiState?.isSwipeEnabled !== false;
    uiSettings._syncIsAdblockEnabled = uiState?.isAdblockEnabled !== false;
    uiSettings._syncTextHighlightStyle = uiState?.textHighlightStyle || 'tinted';
    uiSettings._syncTextHighlightColor = uiState?.textHighlightColor || 'accent';
    uiSettings._syncTextHighlightApplyToWeb = uiState?.textHighlightApplyToWeb !== false;
    uiSettings._syncHiddenElementsByDomain = uiState?.hiddenElementsByDomain || {};
    uiSettings._syncSiteRecolorByDomain = uiState?.siteRecolorByDomain || {};
    uiSettings._syncSplitOrientation = uiState?.splitOrientation || 'horizontal';
    uiSettings._syncReduceVisualsOnEco = uiState?.reduceVisualsOnEco !== false;
    uiSettings._syncSpaceOrder = getEffectiveSpaceOrder(uiState, tabState);
    uiSettings._syncNeverSaveDomains = Array.isArray(vaultState?.neverSaveDomains) ? vaultState.neverSaveDomains : [];
    uiSettings._syncAllowVaultInGhostTor = vaultState?.allowVaultInGhostTor !== false;
    uiSettings._syncAiPrefs = {
        aiContextEnabled: aiState?.aiContextEnabled !== false,
        webSearchEnabled: Boolean(aiState?.webSearchEnabled),
        parsePdfAsImage: aiState?.parsePdfAsImage !== false,
        temperature: typeof aiState?.temperature === 'number' ? aiState.temperature : 0.7
    };
    return uiSettings;
}

function buildSyncedExtensionsPayload() {
    const rawExtensions = useExtensionStore.getState()?.extensions || [];
    const tombstones = useExtensionStore.getState()?.getExtensionTombstones?.() || (() => {
        try { return JSON.parse(localStorage.getItem('qbrowse_removed_extensions_v1') || '{}'); } catch (_) { return {}; }
    })();
    return rawExtensions
        .filter((ext) => {
            if (!ext) return false;
            const idLower = String(ext.id || '').toLowerCase();
            if (!(ext.source === 'cws' || /^[a-p]{32}$/i.test(idLower))) return false;
            if (tombstones && tombstones[idLower]) return false;
            return true;
        })
        .map((ext) => ({
            id: String(ext.id).toLowerCase(),
            enabled: ext.enabled !== false,
            pinned: Boolean(ext.pinned),
            name: ext.name || '',
            version: ext.version || ''
        }))
        .sort((a, b) => a.id.localeCompare(b.id));
}

function buildSyncedUserscriptsPayload() {
    const rawScripts = useUserscriptStore.getState()?.scripts || [];
    const sorted = rawScripts
        .filter((s) => s && typeof s.code === 'string' && s.code.trim())
        .map((s) => ({
            id: String(s.id || ''),
            name: s.meta?.name || '',
            namespace: s.meta?.namespace || '',
            code: String(s.code),
            enabled: s.enabled !== false,
            sourceUrl: s.sourceUrl || '',
            customMatches: Array.isArray(s.customMatches) ? s.customMatches : [],
            customExcludes: Array.isArray(s.customExcludes) ? s.customExcludes : [],
            runAtOverride: s.runAtOverride || 'auto',
            updatedAt: Number(s.updatedAt) || 0
        }))
        .sort((a, b) => a.id.localeCompare(b.id));

    const out = [];
    let totalBytes = 2;
    const MAX_BYTES = 450000;
    for (const item of sorted) {
        const size = JSON.stringify(item).length + 1;
        if (totalBytes + size > MAX_BYTES) continue;
        totalBytes += size;
        out.push(item);
    }
    return out;
}

function buildSanitizedAnnotationsPayload() {
    const list = useAnnotationStore.getState()?.annotations || [];
    return list
        .filter(a => a && typeof a === 'object' && a.space !== 'ghost' && a.space !== 'tor' && !String(a.url || '').toLowerCase().includes('.onion'))
        .slice(0, 300);
}

function computeSettingsWatcherSignature(uiState) {
    if (!uiState) return '';
    const vaultState = useVaultStore.getState();
    const aiState = useAIStore.getState();
    const tabState = useTabStore.getState();
    return JSON.stringify(buildSyncedSettingsPayload(uiState, tabState, vaultState, aiState));
}

function computePresetsWatcherSignature(uiState) {
    if (!uiState) return '';
    return JSON.stringify({
        activePresetId: uiState.activePresetId || uiState.activePreset || 'default',
        customPresets: uiState.customPresets || [],
        presetOverrides: uiState.presetOverrides || {}
    });
}

function getVaultStableKey(item) {
    if (!item || typeof item !== 'object') return '';
    const norm = (s) => (s ? String(s).trim().toLowerCase() : '');
    const title = norm(item.title?.split('|||')[0]);
    const url = norm(item.url);
    const user = norm(item.username);
    if (!url && !title) return '';
    return `${url}|${title}|${user}`;
}

function buildLocalVaultSnapshotMap(passwords) {
    const map = new Map();
    if (!Array.isArray(passwords)) return map;
    passwords.forEach(item => {
        if (!item || item.id === undefined || item.id === null) return;
        map.set(String(item.id), {
            id: String(item.id),
            updatedAtMs: parseTimestampMs(item.updatedAt || item.createdAt),
            stableKey: getVaultStableKey(item)
        });
    });
    return map;
}

function getLocalVaultTombstones() {
    try {
        const raw = localStorage.getItem(VAULT_DELETED_IDS_KEY);
        return raw ? normalizeVaultTombstones(JSON.parse(raw)) : { deletedIds: {}, deletedKeys: {} };
    } catch (_) {
        return { deletedIds: {}, deletedKeys: {} };
    }
}

function saveLocalVaultTombstones(tombstones) {
    try {
        const norm = mergeVaultTombstones(tombstones, null);
        localStorage.setItem(VAULT_DELETED_IDS_KEY, JSON.stringify(norm));
        return norm;
    } catch (_) {
        return { deletedIds: {}, deletedKeys: {} };
    }
}

function recordLocalVaultDeletions(deletedEntries, currentPasswords = []) {
    if (!Array.isArray(deletedEntries) || deletedEntries.length === 0) return;
    const tombstones = getLocalVaultTombstones();
    const now = Date.now();
    deletedEntries.forEach(entry => {
        if (!entry) return;
        const id = typeof entry === 'object' ? String(entry.id || '') : String(entry);
        const key = typeof entry === 'object' ? (entry.stableKey || getVaultStableKey(entry)) : '';
        if (id) tombstones.deletedIds[id] = now;
        if (key) tombstones.deletedKeys[key] = now;
    });
    (currentPasswords || []).forEach(p => {
        if (!p) return;
        const idStr = p.id !== undefined && p.id !== null ? String(p.id) : '';
        const key = getVaultStableKey(p);
        if (idStr) delete tombstones.deletedIds[idStr];
        if (key) delete tombstones.deletedKeys[key];
    });
    saveLocalVaultTombstones(tombstones);
}

function getLocalDeletedPresetIds() {
    try {
        const raw = localStorage.getItem(PRESETS_DELETED_IDS_KEY);
        if (!raw) return {};
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
            const out = {};
            parsed.forEach(id => {
                if (id) out[String(id)] = 1;
            });
            return out;
        }
        if (parsed && typeof parsed === 'object') {
            const out = {};
            Object.entries(parsed).forEach(([k, v]) => {
                const ms = parseTimestampMs(v);
                out[String(k)] = ms || 1;
            });
            return out;
        }
    } catch (_) {}
    return {};
}

function saveLocalDeletedPresetIds(map) {
    try {
        localStorage.setItem(PRESETS_DELETED_IDS_KEY, JSON.stringify(pruneTombstoneObject(map)));
    } catch (_) {}
}

function mergeHistoryLists(localList, remoteList, limit = 200) {
    const byKey = new Map();
    const ingest = (list) => {
        for (const item of normalizeRemoteHistoryItems(list)) {
            const key = item.url ? item.url.trim() : String(item.id);
            const existing = byKey.get(key);
            if (!existing) {
                byKey.set(key, item);
            } else {
                const newestTs = Math.max(existing.lastVisit || 0, item.lastVisit || 0);
                const maxVisits = Math.max(existing.visits || 1, item.visits || 1);
                const preferIncoming = (item.lastVisit || 0) >= (existing.lastVisit || 0);
                byKey.set(key, {
                    ...(preferIncoming ? existing : item),
                    ...(preferIncoming ? item : existing),
                    id: existing.id || item.id,
                    url: existing.url || item.url,
                    title: (preferIncoming ? item.title : existing.title) || existing.title || item.title || existing.url,
                    lastVisit: newestTs,
                    visits: maxVisits
                });
            }
        }
    };
    ingest(localList);
    ingest(remoteList);
    return Array.from(byKey.values())
        .sort((a, b) => (b.lastVisit || 0) - (a.lastVisit || 0))
        .slice(0, limit);
}

function mergePresetsAndOverrides({
    localCustomPresets = [],
    remoteCustomPresets = [],
    localOverrides = {},
    remoteOverrides = {},
    localActivePresetId = 'default',
    remoteActivePresetId = '',
    remoteDeletedPresetIds = null,
    remotePresetsUpdatedAtMs = 0,
    localPresetsUpdatedAtMs = 0,
    localPresetsDirty = false
}) {
    const localTombstones = getLocalDeletedPresetIds();
    const mergedDeleted = mergeIdTombstones(localTombstones, remoteDeletedPresetIds);

    // Clear tombstones if either side has a preset updated strictly after its deletion
    const byId = new Map();
    const ingestPreset = (preset, sourceUpdatedAtMs, isRemote) => {
        if (!preset || typeof preset !== 'object' || !preset.id) return;
        const id = String(preset.id);
        const itemTs = parseTimestampMs(preset.updatedAt || preset.createdAt) || sourceUpdatedAtMs || 0;
        const deletedAt = mergedDeleted[id] || 0;
        if (deletedAt > 0 && deletedAt >= itemTs && itemTs > 0) return;
        if (deletedAt > 0 && itemTs === 0 && deletedAt >= 1 && isRemote && deletedAt > sourceUpdatedAtMs) return;
        if (deletedAt > 0 && itemTs === 0 && !isRemote) {
            // Live local preset clears stale local tombstone unless remote deleted more recently
            if (deletedAt > localPresetsUpdatedAtMs) return;
        }
        if (deletedAt > 0 && itemTs > deletedAt) {
            delete mergedDeleted[id];
        }

        const existing = byId.get(id);
        if (!existing) {
            byId.set(id, { preset, ts: itemTs, isRemote });
        } else if (itemTs > existing.ts || (itemTs === existing.ts && isRemote && remotePresetsUpdatedAtMs >= localPresetsUpdatedAtMs)) {
            byId.set(id, { preset, ts: itemTs, isRemote });
        }
    };

    (Array.isArray(localCustomPresets) ? localCustomPresets : []).forEach(p =>
        ingestPreset(p, localPresetsUpdatedAtMs, false)
    );
    (Array.isArray(remoteCustomPresets) ? remoteCustomPresets : []).forEach(p =>
        ingestPreset(p, remotePresetsUpdatedAtMs, true)
    );

    const mergedCustomPresets = [];
    for (const [id, entry] of byId.entries()) {
        const deletedAt = mergedDeleted[id] || 0;
        if (deletedAt > 0 && (entry.ts === 0 || deletedAt >= entry.ts)) continue;
        mergedCustomPresets.push(entry.preset);
    }

    const preferRemoteOverrides = remotePresetsUpdatedAtMs > localPresetsUpdatedAtMs || (!localPresetsDirty && localPresetsUpdatedAtMs === 0);
    const mergedOverrides = preferRemoteOverrides
        ? { ...(localOverrides || {}), ...(remoteOverrides || {}) }
        : { ...(remoteOverrides || {}), ...(localOverrides || {}) };

    let nextActivePresetId = localActivePresetId || 'default';
    if (
        remoteActivePresetId &&
        !mergedDeleted[String(remoteActivePresetId)] &&
        (remotePresetsUpdatedAtMs > localPresetsUpdatedAtMs || (!localPresetsDirty && localPresetsUpdatedAtMs === 0))
    ) {
        nextActivePresetId = remoteActivePresetId;
    }

    saveLocalDeletedPresetIds(mergedDeleted);
    return {
        customPresets: mergedCustomPresets,
        presetOverrides: mergedOverrides,
        activePresetId: nextActivePresetId,
        deletedPresetIds: mergedDeleted
    };
}

function refreshObservedWatcherSignatures() {
    try {
        const tabState = useTabStore.getState();
        const vaultState = useVaultStore.getState();
        const uiState = useUIStore.getState();
        const annList = buildSanitizedAnnotationsPayload();
        const histList = useHistoryStore.getState()?.history || [];
        lastObservedTabSig = computeTabsWatcherSignature(tabState);
        lastObservedSharedTabsMetaSig = computeSharedTabsMetaSignature(uiState, tabState);
        lastObservedVaultSig = computeVaultWatcherSignature(vaultState);
        lastObservedVaultPrefsSig = computeVaultPrefsSignature(vaultState);
        lastObservedVaultUnlocked = Boolean(vaultState?.isUnlocked);
        if (lastObservedVaultUnlocked) {
            lastObservedVaultMap = buildLocalVaultSnapshotMap(vaultState?.passwords);
        }
        lastObservedSettingsSig = computeSettingsWatcherSignature(uiState);
        lastObservedPresetsSig = computePresetsWatcherSignature(uiState);
        lastObservedPresetIds = new Set((uiState?.customPresets || []).map(p => p && String(p.id)).filter(Boolean));
        lastObservedAnnotationSig = JSON.stringify(annList.map(a => `${a.id}|${a.updatedAt || ''}|${a.color || ''}|${a.note || ''}`));
        lastObservedHistorySig = JSON.stringify(histList.slice(0, 40).map(h => `${h.url}|${h.lastVisit || ''}`));
    } catch (_) {}
}

function beginRemoteApply() {
    if (remoteApplyResetTimer) {
        clearTimeout(remoteApplyResetTimer);
        remoteApplyResetTimer = null;
    }
    remoteApplyDepth += 1;
    isApplyingCloudUpdate = true;
    isApplyingRemoteSync = true;
}

function finalizeRemoteApplyState() {
    refreshObservedWatcherSignatures();
    isApplyingCloudUpdate = false;
    isApplyingRemoteSync = false;
}

function endRemoteApply(delayMs = 0) {
    remoteApplyDepth = Math.max(0, remoteApplyDepth - 1);
    if (remoteApplyDepth > 0) return;
    if (remoteApplyResetTimer) {
        clearTimeout(remoteApplyResetTimer);
        remoteApplyResetTimer = null;
    }
    refreshObservedWatcherSignatures();
    if (delayMs > 0) {
        remoteApplyResetTimer = setTimeout(() => {
            remoteApplyResetTimer = null;
            if (remoteApplyDepth === 0) {
                finalizeRemoteApplyState();
            }
        }, delayMs);
    } else {
        finalizeRemoteApplyState();
    }
}

function restoreTimestampKey(storageKey, prevValue, remoteMs, { adoptRemote = false } = {}) {
    try {
        if (adoptRemote && remoteMs > 0) {
            localStorage.setItem(storageKey, String(remoteMs));
        } else if (prevValue !== null && prevValue !== undefined && prevValue !== '') {
            localStorage.setItem(storageKey, prevValue);
        } else {
            localStorage.removeItem(storageKey);
        }
    } catch (_) {}
}

function applyRemoteSettingsToUIStore(decryptedSettings, remoteUpdatedAtMs = 0, options = {}) {
    if (!decryptedSettings || typeof decryptedSettings !== 'object') return;
    const forceApply = Boolean(options?.forceApply);
    const prevSettingsTs = (() => {
        try { return localStorage.getItem(SETTINGS_UPDATED_AT_KEY); } catch (_) { return null; }
    })();
    beginRemoteApply();
    try {
        const uiStore = useUIStore.getState();
        const currentSettings = uiStore.settings || {};
        Object.keys(decryptedSettings).forEach(key => {
            if (key.startsWith('_sync')) return;
            if (key === 'customSpaces' && (!Array.isArray(decryptedSettings[key]) || decryptedSettings[key].length === 0)) {
                return;
            }
            if (
                decryptedSettings._syncAppFontFileSkippedTooLarge &&
                (key === 'appFontFileData' || key === 'appFontType' || key === 'appFontFileName') &&
                currentSettings.appFontType === 'file' &&
                currentSettings.appFontFileData &&
                currentSettings.appFontFileName === decryptedSettings._syncAppFontFileName
            ) {
                return;
            }
            const curVal = currentSettings[key];
            const nextVal = decryptedSettings[key];
            const isDifferent = (typeof nextVal === 'object' && nextVal !== null)
                ? JSON.stringify(curVal) !== JSON.stringify(nextVal)
                : curVal !== nextVal;
            if (key !== 'syncedCloudSettings' && nextVal !== undefined && isDifferent) {
                if (key === 'customWallpaper' && decryptedSettings.customWallpaper && decryptedSettings.customWallpaperSource === 'url') {
                    if (window.electronAPI && window.electronAPI.importWallpaperUrl) {
                        window.electronAPI.importWallpaperUrl(decryptedSettings.customWallpaper).then(res => {
                            if (res && res.success) {
                                const prevTs = localStorage.getItem(SETTINGS_UPDATED_AT_KEY);
                                beginRemoteApply();
                                try {
                                    useUIStore.getState().setCustomWallpaper(res.url, 'url', decryptedSettings.customWallpaper);
                                } finally {
                                    restoreTimestampKey(SETTINGS_UPDATED_AT_KEY, prevTs, remoteUpdatedAtMs, { adoptRemote: remoteUpdatedAtMs > 0 });
                                    endRemoteApply(0);
                                }
                            }
                        }).catch(() => {});
                    }
                } else if (typeof uiStore.setSettingValue === 'function') {
                    uiStore.setSettingValue(key, nextVal);
                }
            }
        });
        if (decryptedSettings.customWallpaperSource === 'default' && currentSettings.customWallpaperSource === 'url') {
            useUIStore.getState().setCustomWallpaper(null, 'default', null);
        }
        if (typeof document !== 'undefined' && !document.documentElement.classList.contains('eco-mode')) {
            const blurMap = { subtle: '14px', balanced: '24px', frosted: '40px', off: '0px' };
            if (typeof decryptedSettings.uiGlassBlur === 'number') {
                document.documentElement.style.setProperty('--glass-blur', `${Math.round(decryptedSettings.uiGlassBlur)}px`);
            } else if (decryptedSettings.glassBlur && blurMap[decryptedSettings.glassBlur]) {
                document.documentElement.style.setProperty('--glass-blur', blurMap[decryptedSettings.glassBlur]);
            }
        }
        if (decryptedSettings.appLanguage) {
            try {
                const resolvedLang = resolveActiveLanguage(decryptedSettings.appLanguage);
                loadLocale(resolvedLang).catch(() => {});
                if (typeof document !== 'undefined') {
                    document.documentElement.lang = resolvedLang;
                }
            } catch (_) {}
        }
        if (Array.isArray(decryptedSettings.customSpaces) && decryptedSettings.customSpaces.length > 0) {
            useUIStore.setState(state => ({
                customSpaces: decryptedSettings.customSpaces,
                settings: {
                    ...(state.settings || {}),
                    customSpaces: decryptedSettings.customSpaces
                }
            }));
            useTabStore.getState().setCustomSpaces?.(decryptedSettings.customSpaces);
        }
        if (Array.isArray(decryptedSettings._syncSpaceOrder)) {
            useUIStore.setState(state => ({
                spaceOrder: decryptedSettings._syncSpaceOrder,
                settings: {
                    ...(state.settings || {}),
                    spaceOrder: decryptedSettings._syncSpaceOrder
                }
            }));
        }
        const latestUI = useUIStore.getState();
        const localSettingsUpdatedAtMs = parseTimestampMs(prevSettingsTs);
        const canApplyRemoteTheme = forceApply || (!localSettingsDirty && !(localSettingsUpdatedAtMs > remoteUpdatedAtMs));
        if (canApplyRemoteTheme && decryptedSettings._syncTheme && decryptedSettings._syncTheme !== latestUI.theme && typeof latestUI.setTheme === 'function') {
            try {
                latestUI.setTheme(decryptedSettings._syncTheme);
            } catch (_) {}
        }
        if (decryptedSettings._syncAccentColor && decryptedSettings._syncAccentColor !== latestUI.accentColor && typeof latestUI.setAccentColor === 'function') {
            try {
                latestUI.setAccentColor(decryptedSettings._syncAccentColor, { skipTimestamp: true });
            } catch (_) {}
        }
        if (typeof decryptedSettings._syncIsForceDark === 'boolean' && decryptedSettings._syncIsForceDark !== latestUI.isForceDark && typeof latestUI.setIsForceDark === 'function') {
            try {
                latestUI.setIsForceDark(decryptedSettings._syncIsForceDark);
            } catch (_) {}
        }
        if (Array.isArray(decryptedSettings._syncDarkExclusions) && typeof latestUI.setDarkExclusions === 'function') {
            try {
                const currentSig = JSON.stringify(latestUI.darkExclusions || []);
                const nextSig = JSON.stringify(decryptedSettings._syncDarkExclusions);
                if (currentSig !== nextSig) {
                    latestUI.setDarkExclusions(decryptedSettings._syncDarkExclusions);
                }
            } catch (_) {}
        }
        if (typeof decryptedSettings._syncDarkExcludeMedia === 'boolean' && decryptedSettings._syncDarkExcludeMedia !== latestUI.darkExcludeMedia && typeof latestUI.setDarkExcludeMedia === 'function') {
            try {
                latestUI.setDarkExcludeMedia(decryptedSettings._syncDarkExcludeMedia);
            } catch (_) {}
        }
        if (decryptedSettings._syncCustomShortcuts && typeof decryptedSettings._syncCustomShortcuts === 'object' && !Array.isArray(decryptedSettings._syncCustomShortcuts)) {
            try {
                if (JSON.stringify(uiStore.customShortcuts || {}) !== JSON.stringify(decryptedSettings._syncCustomShortcuts)) {
                    localStorage.setItem('qbrowse_custom_shortcuts', JSON.stringify(decryptedSettings._syncCustomShortcuts));
                    useUIStore.setState({ customShortcuts: decryptedSettings._syncCustomShortcuts });
                }
            } catch (_) {}
        }
        if (typeof decryptedSettings._syncIsGlassEnabled === 'boolean' && decryptedSettings._syncIsGlassEnabled !== uiStore.isGlassEnabled && typeof uiStore.setIsGlassEnabled === 'function') {
            try { uiStore.setIsGlassEnabled(decryptedSettings._syncIsGlassEnabled); } catch (_) {}
        }
        if (typeof decryptedSettings._syncIsSwipeEnabled === 'boolean' && decryptedSettings._syncIsSwipeEnabled !== uiStore.isSwipeEnabled && typeof uiStore.setIsSwipeEnabled === 'function') {
            try { uiStore.setIsSwipeEnabled(decryptedSettings._syncIsSwipeEnabled); } catch (_) {}
        }
        if (typeof decryptedSettings._syncIsAdblockEnabled === 'boolean' && decryptedSettings._syncIsAdblockEnabled !== uiStore.isAdblockEnabled && typeof uiStore.setIsAdblockActive === 'function') {
            try { uiStore.setIsAdblockActive(decryptedSettings._syncIsAdblockEnabled); } catch (_) {}
        }
        if (typeof decryptedSettings._syncTextHighlightStyle === 'string' && decryptedSettings._syncTextHighlightStyle !== uiStore.textHighlightStyle && typeof uiStore.setTextHighlightStyle === 'function') {
            try { uiStore.setTextHighlightStyle(decryptedSettings._syncTextHighlightStyle); } catch (_) {}
        }
        if (typeof decryptedSettings._syncTextHighlightColor === 'string' && decryptedSettings._syncTextHighlightColor !== uiStore.textHighlightColor && typeof uiStore.setTextHighlightColor === 'function') {
            try { uiStore.setTextHighlightColor(decryptedSettings._syncTextHighlightColor); } catch (_) {}
        }
        if (typeof decryptedSettings._syncTextHighlightApplyToWeb === 'boolean' && decryptedSettings._syncTextHighlightApplyToWeb !== uiStore.textHighlightApplyToWeb && typeof uiStore.setTextHighlightApplyToWeb === 'function') {
            try { uiStore.setTextHighlightApplyToWeb(decryptedSettings._syncTextHighlightApplyToWeb); } catch (_) {}
        }
        if (decryptedSettings._syncHiddenElementsByDomain && typeof decryptedSettings._syncHiddenElementsByDomain === 'object' && !Array.isArray(decryptedSettings._syncHiddenElementsByDomain)) {
            try {
                if (JSON.stringify(uiStore.hiddenElementsByDomain || {}) !== JSON.stringify(decryptedSettings._syncHiddenElementsByDomain)) {
                    localStorage.setItem('qbrowse_hidden_elements', JSON.stringify(decryptedSettings._syncHiddenElementsByDomain));
                    useUIStore.setState({ hiddenElementsByDomain: decryptedSettings._syncHiddenElementsByDomain });
                }
            } catch (_) {}
        }
        if (decryptedSettings._syncSiteRecolorByDomain && typeof decryptedSettings._syncSiteRecolorByDomain === 'object' && !Array.isArray(decryptedSettings._syncSiteRecolorByDomain)) {
            try {
                if (JSON.stringify(uiStore.siteRecolorByDomain || {}) !== JSON.stringify(decryptedSettings._syncSiteRecolorByDomain)) {
                    localStorage.setItem('qbrowse_site_recolor', JSON.stringify(decryptedSettings._syncSiteRecolorByDomain));
                    useUIStore.setState({ siteRecolorByDomain: decryptedSettings._syncSiteRecolorByDomain });
                }
            } catch (_) {}
        }
        if (typeof decryptedSettings._syncSplitOrientation === 'string' && decryptedSettings._syncSplitOrientation !== uiStore.splitOrientation && typeof uiStore.setSplitOrientation === 'function') {
            try { uiStore.setSplitOrientation(decryptedSettings._syncSplitOrientation); } catch (_) {}
        }
        if (typeof decryptedSettings._syncReduceVisualsOnEco === 'boolean' && decryptedSettings._syncReduceVisualsOnEco !== uiStore.reduceVisualsOnEco && typeof uiStore.setReduceVisualsOnEco === 'function') {
            try { uiStore.setReduceVisualsOnEco(decryptedSettings._syncReduceVisualsOnEco); } catch (_) {}
        }
        if (decryptedSettings._syncZoomByHost && typeof decryptedSettings._syncZoomByHost === 'object' && !Array.isArray(decryptedSettings._syncZoomByHost)) {
            try {
                const mergedZoom = { ...(uiStore.zoomByHost || {}), ...decryptedSettings._syncZoomByHost };
                if (JSON.stringify(uiStore.zoomByHost || {}) !== JSON.stringify(mergedZoom)) {
                    localStorage.setItem('qbrowse_zoom_by_host', JSON.stringify(mergedZoom));
                    useUIStore.setState({ zoomByHost: mergedZoom });
                }
            } catch (_) {}
        }
        if (Array.isArray(decryptedSettings._syncNeverSaveDomains)) {
            try {
                const curVault = useVaultStore.getState();
                if (JSON.stringify(curVault.neverSaveDomains || []) !== JSON.stringify(decryptedSettings._syncNeverSaveDomains)) {
                    localStorage.setItem('qbrowse_vault_never_save', JSON.stringify(decryptedSettings._syncNeverSaveDomains));
                    useVaultStore.setState({ neverSaveDomains: decryptedSettings._syncNeverSaveDomains });
                }
            } catch (_) {}
        }
        if (typeof decryptedSettings._syncAllowVaultInGhostTor === 'boolean') {
            try {
                const curVault = useVaultStore.getState();
                if (curVault.allowVaultInGhostTor !== decryptedSettings._syncAllowVaultInGhostTor) {
                    localStorage.setItem('qbrowse_vault_ghost_tor', String(decryptedSettings._syncAllowVaultInGhostTor));
                    useVaultStore.setState({ allowVaultInGhostTor: decryptedSettings._syncAllowVaultInGhostTor });
                }
            } catch (_) {}
        }
        if (decryptedSettings._syncAiPrefs && typeof decryptedSettings._syncAiPrefs === 'object') {
            try {
                const ai = useAIStore.getState();
                const ap = decryptedSettings._syncAiPrefs;
                if (typeof ap.aiContextEnabled === 'boolean' && ap.aiContextEnabled !== ai.aiContextEnabled) ai.setAiContextEnabled?.(ap.aiContextEnabled);
                if (typeof ap.webSearchEnabled === 'boolean' && ap.webSearchEnabled !== ai.webSearchEnabled) ai.setWebSearchEnabled?.(ap.webSearchEnabled);
                if (typeof ap.parsePdfAsImage === 'boolean' && ap.parsePdfAsImage !== ai.parsePdfAsImage) ai.setParsePdfAsImage?.(ap.parsePdfAsImage);
                if (typeof ap.temperature === 'number' && Number.isFinite(ap.temperature) && ap.temperature !== ai.temperature) ai.setTemperature?.(ap.temperature);
            } catch (_) {}
        }
    } finally {
        restoreTimestampKey(SETTINGS_UPDATED_AT_KEY, prevSettingsTs, remoteUpdatedAtMs, { adoptRemote: remoteUpdatedAtMs > 0 });
        endRemoteApply(0);
    }
}

function applyRemotePresetsToUIStore(mergedPresets, remotePresetsUpdatedAtMs = 0, { adoptRemoteTimestamp = false } = {}) {
    if (!mergedPresets) return;
    const prevPresetsTs = (() => {
        try { return localStorage.getItem(PRESETS_UPDATED_AT_KEY); } catch (_) { return null; }
    })();
    const prevSettingsTs = (() => {
        try { return localStorage.getItem(SETTINGS_UPDATED_AT_KEY); } catch (_) { return null; }
    })();
    beginRemoteApply();
    try {
        if (Array.isArray(mergedPresets.customPresets)) {
            try {
                saveCustomPresetsToStorage(mergedPresets.customPresets);
                useUIStore.setState({ customPresets: mergedPresets.customPresets });
            } catch (_) {}
        }
        if (mergedPresets.presetOverrides && typeof mergedPresets.presetOverrides === 'object') {
            try {
                localStorage.setItem('qbrowse_preset_overrides', JSON.stringify(mergedPresets.presetOverrides));
                useUIStore.setState({ presetOverrides: mergedPresets.presetOverrides });
            } catch (_) {}
        }
        const uiStore = useUIStore.getState();
        if (mergedPresets.activePresetId && mergedPresets.activePresetId !== uiStore.activePresetId) {
            try {
                setSavedPresetId(mergedPresets.activePresetId);
                useUIStore.setState({ activePresetId: mergedPresets.activePresetId });
            } catch (_) {}
        }
    } finally {
        restoreTimestampKey(PRESETS_UPDATED_AT_KEY, prevPresetsTs, remotePresetsUpdatedAtMs, { adoptRemote: adoptRemoteTimestamp && remotePresetsUpdatedAtMs > 0 });
        restoreTimestampKey(SETTINGS_UPDATED_AT_KEY, prevSettingsTs, 0, { adoptRemote: false });
        endRemoteApply(0);
    }
}

function applyRemoteTabsMetaToStores(tabsData, { pinnedTabsOverride = undefined, remoteTabsUpdatedAtMs = 0, adoptRemoteTimestamp = false } = {}) {
    if (!tabsData && pinnedTabsOverride === undefined) return;
    const prevTabsTs = (() => {
        try { return localStorage.getItem(TABS_UPDATED_AT_KEY); } catch (_) { return null; }
    })();
    const prevSettingsTs = (() => {
        try { return localStorage.getItem(SETTINGS_UPDATED_AT_KEY); } catch (_) { return null; }
    })();
    beginRemoteApply();
    try {
        if (tabsData && typeof tabsData === 'object') {
            if (Array.isArray(tabsData.folders)) {
                useTabStore.getState().setFolders?.(tabsData.folders);
            }
            const uiUpdate = {};
            const settingsPatch = {};
            if (Array.isArray(tabsData.customSpaces) && tabsData.customSpaces.length > 0) {
                uiUpdate.customSpaces = tabsData.customSpaces;
                settingsPatch.customSpaces = tabsData.customSpaces;
                useTabStore.getState().setCustomSpaces?.(tabsData.customSpaces);
            }
            if (Array.isArray(tabsData.spaceOrder)) {
                uiUpdate.spaceOrder = tabsData.spaceOrder;
                settingsPatch.spaceOrder = tabsData.spaceOrder;
            }
            if (Object.keys(uiUpdate).length > 0) {
                useUIStore.setState(state => ({
                    ...uiUpdate,
                    settings: {
                        ...(state.settings || {}),
                        ...settingsPatch
                    }
                }));
            }
        }
        const resolvedPinned = pinnedTabsOverride !== undefined
            ? pinnedTabsOverride
            : (tabsData && Array.isArray(tabsData.pinnedTabs) ? tabsData.pinnedTabs : undefined);
        if (Array.isArray(resolvedPinned)) {
            useTabStore.getState().setPinnedTabs(resolvedPinned);
        }
    } finally {
        restoreTimestampKey(TABS_UPDATED_AT_KEY, prevTabsTs, remoteTabsUpdatedAtMs, { adoptRemote: adoptRemoteTimestamp && remoteTabsUpdatedAtMs > 0 });
        restoreTimestampKey(SETTINGS_UPDATED_AT_KEY, prevSettingsTs, 0, { adoptRemote: false });
        endRemoteApply(0);
    }
}

function applySyncedUIPresetsAndTheme(decryptedSettings, remoteUpdatedAtMs = 0) {
    if (!decryptedSettings || typeof decryptedSettings !== 'object') return;
    const uiStore = useUIStore.getState();
    const localPresetsUpdatedAtMs = parseTimestampMs((() => {
        try { return localStorage.getItem(PRESETS_UPDATED_AT_KEY); } catch (_) { return ''; }
    })());
    const mergedPresets = mergePresetsAndOverrides({
        localCustomPresets: uiStore.customPresets || [],
        remoteCustomPresets: Array.isArray(decryptedSettings._syncCustomPresets) ? decryptedSettings._syncCustomPresets : [],
        localOverrides: uiStore.presetOverrides || {},
        remoteOverrides: (decryptedSettings._syncPresetOverrides && typeof decryptedSettings._syncPresetOverrides === 'object') ? decryptedSettings._syncPresetOverrides : {},
        localActivePresetId: uiStore.activePresetId || uiStore.activePreset || 'default',
        remoteActivePresetId: decryptedSettings._syncActivePresetId || decryptedSettings._syncActivePreset || '',
        remoteDeletedPresetIds: decryptedSettings._syncDeletedPresetIds || null,
        remotePresetsUpdatedAtMs: remoteUpdatedAtMs,
        localPresetsUpdatedAtMs,
        localPresetsDirty
    });
    applyRemotePresetsToUIStore(mergedPresets, remoteUpdatedAtMs, { adoptRemoteTimestamp: remoteUpdatedAtMs > localPresetsUpdatedAtMs });

    const prevSettingsTs = (() => {
        try { return localStorage.getItem(SETTINGS_UPDATED_AT_KEY); } catch (_) { return null; }
    })();
    beginRemoteApply();
    try {
        const localSettingsUpdatedAtMs = parseTimestampMs(prevSettingsTs);
        const canApplyRemoteTheme = !localSettingsDirty && !(localSettingsUpdatedAtMs > remoteUpdatedAtMs);
        if (canApplyRemoteTheme && decryptedSettings._syncTheme && decryptedSettings._syncTheme !== uiStore.theme && typeof uiStore.setTheme === 'function') {
            try {
                uiStore.setTheme(decryptedSettings._syncTheme);
            } catch (_) {}
        }
        if (decryptedSettings._syncAccentColor && decryptedSettings._syncAccentColor !== uiStore.accentColor && typeof uiStore.setAccentColor === 'function') {
            try {
                uiStore.setAccentColor(decryptedSettings._syncAccentColor);
            } catch (_) {}
        }
        if (typeof decryptedSettings._syncIsForceDark === 'boolean' && decryptedSettings._syncIsForceDark !== uiStore.isForceDark && typeof uiStore.setIsForceDark === 'function') {
            try {
                uiStore.setIsForceDark(decryptedSettings._syncIsForceDark);
            } catch (_) {}
        }
        if (Array.isArray(decryptedSettings._syncDarkExclusions) && typeof uiStore.setDarkExclusions === 'function') {
            try {
                const currentSig = JSON.stringify(uiStore.darkExclusions || []);
                const nextSig = JSON.stringify(decryptedSettings._syncDarkExclusions);
                if (currentSig !== nextSig) {
                    uiStore.setDarkExclusions(decryptedSettings._syncDarkExclusions);
                }
            } catch (_) {}
        }
        if (typeof decryptedSettings._syncDarkExcludeMedia === 'boolean' && decryptedSettings._syncDarkExcludeMedia !== uiStore.darkExcludeMedia && typeof uiStore.setDarkExcludeMedia === 'function') {
            try {
                uiStore.setDarkExcludeMedia(decryptedSettings._syncDarkExcludeMedia);
            } catch (_) {}
        }
    } finally {
        restoreTimestampKey(SETTINGS_UPDATED_AT_KEY, prevSettingsTs, remoteUpdatedAtMs, { adoptRemote: remoteUpdatedAtMs > 0 });
        endRemoteApply(0);
    }
}

function parseVaultItemMeta(item) {
    const rawTitle = typeof item?.title === 'string' ? item.title : '';
    const sepIdx = rawTitle.indexOf('|||');
    let parsedMeta = {};
    if (sepIdx !== -1) {
        const jsonPart = rawTitle.slice(sepIdx + 3).trim();
        if (jsonPart) {
            try {
                const candidate = JSON.parse(jsonPart);
                if (candidate && typeof candidate === 'object') {
                    parsedMeta = candidate;
                }
            } catch (_) {}
        }
    }
    const cleanBaseTitle = sepIdx !== -1 ? rawTitle.slice(0, sepIdx) : rawTitle;
    const meta = {
        type: item?.itemType || item?.type || parsedMeta.type || parsedMeta.itemType || 'login',
        notes: (item?.notes ?? parsedMeta.notes ?? '') || '',
        totpSecret: (item?.totpSecret ?? parsedMeta.totpSecret ?? null) || null,
        passkeyData: (item?.passkeyData ?? parsedMeta.passkeyData ?? null) || null,
        cardData: (item?.cardData ?? parsedMeta.cardData ?? null) || null,
        addressData: (item?.addressData ?? parsedMeta.addressData ?? null) || null,
    };
    return { cleanBaseTitle, meta };
}

function buildSerializedVaultTitle(item, fallbackBaseTitle = '') {
    const { cleanBaseTitle, meta } = parseVaultItemMeta(item);
    const finalBaseTitle = cleanBaseTitle || fallbackBaseTitle;
    return `${finalBaseTitle}|||${JSON.stringify(meta)}`;
}

async function readLocalVaultForBackup(passphrase) {
    const vaultStore = useVaultStore.getState();

    if (vaultStore.isUnlocked && window.electronAPI?.getPasswords) {
        try {
            const res = await window.electronAPI.getPasswords();
            if (Array.isArray(res)) {
                if (res.length > 0) return res;
                if (Array.isArray(vaultStore.passwords) && vaultStore.passwords.length > 0) {
                    return vaultStore.passwords;
                }
                return res;
            }
        } catch (_) {}
        if (Array.isArray(vaultStore.passwords) && vaultStore.passwords.length > 0) {
            return vaultStore.passwords;
        }
    }

    if (window.electronAPI) {
        let status = null;
        try {
            status = await window.electronAPI.getVaultStatus?.();
        } catch (_) {}

        if (status?.isUnlocked && window.electronAPI.getPasswords) {
            try {
                const res = await window.electronAPI.getPasswords();
                return Array.isArray(res) ? res : [];
            } catch (_) {}
        }
    }

    return Array.isArray(vaultStore.passwords) ? vaultStore.passwords : [];
}

const LEGACY_PRESETS_DELETED_KEY = 'qbrowse_deleted_presets';

function removeIdsFromDeletedStorageKey(storageKey, idSet) {
    if (!storageKey || idSet.size === 0) return;
    try {
        const raw = localStorage.getItem(storageKey);
        if (!raw) return;
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
            const filtered = parsed.filter(entry => {
                const entryId = typeof entry === 'object' && entry !== null ? entry.id : entry;
                return !idSet.has(String(entryId));
            });
            if (filtered.length !== parsed.length) {
                localStorage.setItem(storageKey, JSON.stringify(filtered));
            }
        } else if (parsed && typeof parsed === 'object') {
            let changed = false;
            idSet.forEach(id => {
                if (Object.prototype.hasOwnProperty.call(parsed, id)) {
                    delete parsed[id];
                    changed = true;
                }
            });
            if (changed) {
                localStorage.setItem(storageKey, JSON.stringify(parsed));
            }
        }
    } catch (_) {}
}

function clearDeletedPresetIdsForRestore(presetsList, extraIds = []) {
    const idSet = new Set();
    if (Array.isArray(presetsList)) {
        presetsList.forEach(p => {
            if (p && p.id !== undefined && p.id !== null) {
                idSet.add(String(p.id));
            } else if (typeof p === 'string' && p) {
                idSet.add(p);
            }
        });
    }
    (extraIds || []).forEach(id => {
        if (id && id !== 'default') idSet.add(String(id));
    });
    if (idSet.size === 0) return;
    removeIdsFromDeletedStorageKey(PRESETS_DELETED_IDS_KEY, idSet);
    removeIdsFromDeletedStorageKey(LEGACY_PRESETS_DELETED_KEY, idSet);
}

function normalizeTabListActiveFlag(tabs, preferredActiveId = null) {
    if (!Array.isArray(tabs) || tabs.length === 0) return [];
    let chosenIdx = -1;
    if (preferredActiveId) {
        chosenIdx = tabs.findIndex(t => t && t.id === preferredActiveId);
    }
    if (chosenIdx === -1) {
        chosenIdx = tabs.findIndex(t => t && t.active);
    }
    if (chosenIdx === -1) {
        chosenIdx = 0;
    }
    return tabs.map((t, idx) => ({
        ...t,
        active: idx === chosenIdx
    }));
}

function applyRemoteOpenTabsToTabStore(targetTabs, { preserveCloudTabs = false } = {}) {
    if (!targetTabs) return;
    const tabStore = useTabStore.getState();
    let cleanPrivate = [];
    let cleanWork = [];
    let cleanCustom = {};

    if (Array.isArray(targetTabs)) {
        targetTabs.filter(isValidSyncTab).forEach(t => {
            if (t.spaceId === 'work') cleanWork.push(t);
            else if (t.spaceId && t.spaceId !== 'personal' && t.spaceId !== 'private') {
                if (!cleanCustom[t.spaceId]) cleanCustom[t.spaceId] = [];
                cleanCustom[t.spaceId].push(t);
            } else {
                cleanPrivate.push(t);
            }
        });
    } else if (typeof targetTabs === 'object') {
        cleanPrivate = (targetTabs.privateTabs || []).filter(isValidSyncTab);
        cleanWork = (targetTabs.workTabs || []).filter(isValidSyncTab);
        if (targetTabs.customSpaceTabs && typeof targetTabs.customSpaceTabs === 'object') {
            Object.entries(targetTabs.customSpaceTabs).forEach(([sId, list]) => {
                if (Array.isArray(list)) {
                    const validList = list.filter(isValidSyncTab);
                    if (validList.length > 0) {
                        cleanCustom[sId] = validList;
                    }
                }
            });
        }
    }

    const prevActiveId = tabStore.activeTabId || null;
    cleanPrivate = normalizeTabListActiveFlag(cleanPrivate.map(t => stripEphemeralTabMediaFields(t)), prevActiveId);
    cleanWork = normalizeTabListActiveFlag(cleanWork.map(t => stripEphemeralTabMediaFields(t)), prevActiveId);
    Object.keys(cleanCustom).forEach(sId => {
        cleanCustom[sId] = normalizeTabListActiveFlag(cleanCustom[sId].map(t => stripEphemeralTabMediaFields(t)), prevActiveId);
    });

    if (!preserveCloudTabs) {
        tabStore.setCloudTabs?.({
            privateTabs: cleanPrivate,
            workTabs: cleanWork,
            customSpaceTabs: cleanCustom
        });
    }

    // Always call setPrivateTabs even if empty so closed/removed tabs don't linger
    tabStore.setPrivateTabs?.(cleanPrivate);
    if (cleanWork.length > 0 || (typeof targetTabs === 'object' && !Array.isArray(targetTabs) && Array.isArray(targetTabs.workTabs))) {
        tabStore.setWorkTabs?.(cleanWork);
    }
    if (typeof targetTabs === 'object' && !Array.isArray(targetTabs) && targetTabs.customSpaceTabs && typeof targetTabs.customSpaceTabs === 'object') {
        Object.keys(tabStore.customSpaceTabs || {}).forEach(sId => {
            if (!cleanCustom[sId] && typeof tabStore.setTabsForSpace === 'function') {
                tabStore.setTabsForSpace(sId, []);
            }
        });
    }
    Object.entries(cleanCustom).forEach(([sId, list]) => {
        if (typeof tabStore.setTabsForSpace === 'function') {
            tabStore.setTabsForSpace(sId, list);
        }
    });

    const allRestoredEntries = [
        ...cleanPrivate.map(t => ({ tab: t, space: 'personal' })),
        ...cleanWork.map(t => ({ tab: t, space: 'work' })),
        ...Object.entries(cleanCustom).flatMap(([sId, list]) => list.map(t => ({ tab: t, space: sId })))
    ];

    const currentActiveExists = prevActiveId && allRestoredEntries.some(e => e.tab.id === prevActiveId);
    if (!currentActiveExists) {
        const currentSpace = tabStore.activeSpace || 'personal';
        const spaceMatch = allRestoredEntries.find(e => e.space === currentSpace && e.tab.active)
            || allRestoredEntries.find(e => e.space === currentSpace)
            || allRestoredEntries.find(e => e.tab.active)
            || allRestoredEntries[0]
            || null;
        if (spaceMatch) {
            if (typeof tabStore.setActiveTab === 'function') {
                tabStore.setActiveTab(spaceMatch.tab.id, spaceMatch.space);
            }
            if (typeof useTabStore.setState === 'function') {
                useTabStore.setState({ activeTabId: spaceMatch.tab.id });
            }
        } else if (typeof useTabStore.setState === 'function' && 'activeTabId' in tabStore) {
            useTabStore.setState({ activeTabId: null });
        }
    }
}

async function applySnapshotPayload(get, payloadRoot, passToUse) {
    const targetSettings = payloadRoot.settings || payloadRoot.uiSettings || payloadRoot.preferences;
    const targetVaultRaw = payloadRoot.vault || payloadRoot.passwords;
    const targetVault = Array.isArray(targetVaultRaw)
        ? targetVaultRaw
        : (targetVaultRaw && Array.isArray(targetVaultRaw.items) ? targetVaultRaw.items : null);
    const targetTabs = payloadRoot.tabs;
    const targetCustomSpaces = payloadRoot.customSpaces || payloadRoot.tabs?.customSpaces;
    const targetSpaceOrder = payloadRoot.spaceOrder || payloadRoot.tabs?.spaceOrder;
    const targetHistory = payloadRoot.history || payloadRoot.historyEntries;
    const targetPinned = payloadRoot.pinnedTabs || payloadRoot.pinned || payloadRoot.pinnedApps || payloadRoot.tabs?.pinnedTabs;

    beginRemoteApply();
    try {
        // 1. Restore Settings & Presets
        if ((targetSettings && typeof targetSettings === 'object') || Array.isArray(payloadRoot.customPresets)) {
            const uiStore = useUIStore.getState();
            const normalizedSettings = { ...(targetSettings || {}) };
            if (!Array.isArray(normalizedSettings._syncCustomPresets)) {
                if (Array.isArray(normalizedSettings.customPresets)) {
                    normalizedSettings._syncCustomPresets = normalizedSettings.customPresets;
                } else if (Array.isArray(payloadRoot.customPresets)) {
                    normalizedSettings._syncCustomPresets = payloadRoot.customPresets;
                }
            }
            if (!normalizedSettings._syncPresetOverrides || typeof normalizedSettings._syncPresetOverrides !== 'object') {
                if (normalizedSettings.presetOverrides && typeof normalizedSettings.presetOverrides === 'object') {
                    normalizedSettings._syncPresetOverrides = normalizedSettings.presetOverrides;
                } else if (payloadRoot.presetOverrides && typeof payloadRoot.presetOverrides === 'object') {
                    normalizedSettings._syncPresetOverrides = payloadRoot.presetOverrides;
                }
            }
            if (!normalizedSettings._syncActivePresetId) {
                normalizedSettings._syncActivePresetId =
                    normalizedSettings.activePresetId ||
                    normalizedSettings.activePreset ||
                    payloadRoot.activePresetId ||
                    '';
            }
            if (!normalizedSettings._syncTheme && normalizedSettings.theme) {
                normalizedSettings._syncTheme = normalizedSettings.theme;
            }
            if (!normalizedSettings._syncAccentColor && normalizedSettings.accentColor) {
                normalizedSettings._syncAccentColor = normalizedSettings.accentColor;
            }

            if (targetSettings && typeof targetSettings === 'object') {
                Object.keys(targetSettings).forEach(k => {
                    if (k.startsWith('_sync') || k === 'syncedCloudSettings') return;
                    if (targetSettings[k] !== undefined && typeof uiStore.setSettingValue === 'function') {
                        uiStore.setSettingValue(k, targetSettings[k]);
                    }
                });
            }

            // Clear snapshot preset IDs from deleted tombstones so previously deleted presets restore cleanly
            clearDeletedPresetIdsForRestore(
                normalizedSettings._syncCustomPresets,
                [normalizedSettings._syncActivePresetId]
            );

            const localPresetsTs = parseTimestampMs((() => {
                try { return localStorage.getItem(PRESETS_UPDATED_AT_KEY); } catch (_) { return ''; }
            })());
            const restorePresetsTs = Math.max(Date.now(), localPresetsTs + 1);
            applySyncedUIPresetsAndTheme(normalizedSettings, restorePresetsTs);

            localSettingsDirty = true;
            localPresetsDirty = true;
            try {
                const ts = String(restorePresetsTs);
                localStorage.setItem(SETTINGS_UPDATED_AT_KEY, ts);
                localStorage.setItem(PRESETS_UPDATED_AT_KEY, ts);
            } catch (_) {}
        }

        // 2. Restore Vault Passwords (ignoring tombstones and forcing snapshot items)
        if (Array.isArray(targetVault)) {
            if (targetVault.length > 0) {
                const vaultState = useVaultStore.getState();
                const wasVaultUnlockedBefore = Boolean(vaultState.isUnlocked);
                if (!wasVaultUnlockedBefore && !vaultState.isInitialized && passToUse && passToUse !== 'qbrowse_local') {
                    try {
                        const unlocked = await vaultState.unlock(passToUse);
                        if (!unlocked) useVaultStore.setState({ error: null });
                    } catch (_) {}
                }
                if (useVaultStore.getState().isUnlocked) {
                    await get().mergeRemoteVault(targetVault, passToUse, [], { isSnapshotRestore: true });
                    await useVaultStore.getState().fetchPasswords?.();
                    if (!wasVaultUnlockedBefore) {
                        await useVaultStore.getState().lock?.();
                    }
                } else {
                    const cleanRestoreVault = targetVault.filter(item => item && !isRawCiphertextString(item.password));
                    if (cleanRestoreVault.length > 0) {
                        useVaultStore.setState({ cloudVaultBackup: cleanRestoreVault });
                    }
                }
            } else if (useVaultStore.getState().isUnlocked) {
                await useVaultStore.getState().fetchPasswords?.();
            }
        }

        // 3. Restore Custom Spaces & Space Order
        if ((Array.isArray(targetCustomSpaces) && targetCustomSpaces.length > 0) || Array.isArray(targetSpaceOrder)) {
            const uiPatch = {};
            const settingsPatch = {};
            if (Array.isArray(targetCustomSpaces) && targetCustomSpaces.length > 0) {
                uiPatch.customSpaces = targetCustomSpaces;
                settingsPatch.customSpaces = targetCustomSpaces;
            }
            if (Array.isArray(targetSpaceOrder)) {
                uiPatch.spaceOrder = targetSpaceOrder;
                settingsPatch.spaceOrder = targetSpaceOrder;
            }
            useUIStore.setState(state => ({
                ...uiPatch,
                settings: {
                    ...(state.settings || {}),
                    ...settingsPatch
                }
            }));
            const tabStore = useTabStore.getState();
            if (Array.isArray(targetCustomSpaces) && targetCustomSpaces.length > 0 && typeof tabStore.setCustomSpaces === 'function') {
                tabStore.setCustomSpaces(targetCustomSpaces);
            }
            localTabsDirty = true;
            try {
                localStorage.setItem(TABS_UPDATED_AT_KEY, String(Date.now()));
            } catch (_) {}
        }

        // 4. Restore Tabs (handles both structured object and legacy flat array)
        if (targetTabs) {
            if (Array.isArray(targetTabs.folders)) {
                useTabStore.getState().setFolders?.(targetTabs.folders);
            }
            applyRemoteOpenTabsToTabStore(targetTabs);
            localTabsDirty = true;
            try {
                localStorage.setItem(TABS_UPDATED_AT_KEY, String(Date.now()));
            } catch (_) {}
        }

        // 5. Restore History
        if (Array.isArray(targetHistory) && targetHistory.length > 0) {
            useHistoryStore.getState().mergeRemoteHistory(normalizeRemoteHistoryItems(targetHistory));
        }

        // 6. Restore Pinned Tabs
        if (Array.isArray(targetPinned)) {
            useTabStore.getState().setPinnedTabs(targetPinned);
            localTabsDirty = true;
            try {
                localStorage.setItem(TABS_UPDATED_AT_KEY, String(Date.now()));
            } catch (_) {}
        }

        // 7. Restore Annotations / Highlights & Notes
        if (Array.isArray(payloadRoot.annotations) && payloadRoot.annotations.length > 0) {
            useAnnotationStore.getState().mergeRemoteAnnotations?.(payloadRoot.annotations);
        }

        // 8. Restore Extensions (allow empty array so remote deletions propagate)
        if (Array.isArray(payloadRoot.extensions)) {
            useExtensionStore.getState().reconcileSyncedExtensions?.(payloadRoot.extensions, undefined, Date.now()).catch(() => {});
        }

        // 9. Restore Userscripts
        if (Array.isArray(payloadRoot.userscripts) && payloadRoot.userscripts.length > 0) {
            useUserscriptStore.getState().reconcileSyncedUserscripts?.(payloadRoot.userscripts).catch(() => {});
        }
    } finally {
        endRemoteApply(0);
    }
}

function setupLocalStoreWatchers() {
    if (storeUnsubscribers.length > 0) return;

    try {
        watchersArmed = false;
        if (watcherArmTimer) {
            clearTimeout(watcherArmTimer);
        }
        watcherArmTimer = setTimeout(() => {
            watcherArmTimer = null;
            refreshObservedWatcherSignatures();
            watchersArmed = true;
        }, 3500);

        refreshObservedWatcherSignatures();

        const unsubTabs = useTabStore.subscribe((state) => {
            if (!watchersArmed || isApplyingRemoteSync || isApplyingCloudUpdate) {
                lastObservedTabSig = computeTabsWatcherSignature(state);
                lastObservedSharedTabsMetaSig = computeSharedTabsMetaSignature(useUIStore.getState(), state);
                return;
            }
            const nextSig = computeTabsWatcherSignature(state);
            const nextSharedMetaSig = computeSharedTabsMetaSignature(useUIStore.getState(), state);
            if (nextSharedMetaSig !== lastObservedSharedTabsMetaSig) {
                lastObservedSharedTabsMetaSig = nextSharedMetaSig;
                localTabsDirty = true;
                try {
                    localStorage.setItem(TABS_UPDATED_AT_KEY, String(Date.now()));
                } catch (_) {}
            }
            if (nextSig !== lastObservedTabSig) {
                lastObservedTabSig = nextSig;
                const current = useSyncStore.getState();
                if (current.autoSyncEnabled && current.user && current.masterPassword) {
                    current.triggerDebouncedSync(30000);
                }
            }
        });

        const unsubVault = useVaultStore.subscribe((state) => {
            if (!watchersArmed || isApplyingRemoteSync || isApplyingCloudUpdate) {
                lastObservedVaultSig = computeVaultWatcherSignature(state);
                lastObservedVaultPrefsSig = computeVaultPrefsSignature(state);
                lastObservedVaultUnlocked = Boolean(state?.isUnlocked);
                if (lastObservedVaultUnlocked) {
                    lastObservedVaultMap = buildLocalVaultSnapshotMap(state?.passwords);
                }
                return;
            }
            const isNowUnlocked = Boolean(state?.isUnlocked);
            const nextMap = isNowUnlocked ? buildLocalVaultSnapshotMap(state?.passwords) : new Map();
            if (isNowUnlocked && lastObservedVaultUnlocked) {
                const deletedEntries = [];
                for (const [id, entry] of lastObservedVaultMap.entries()) {
                    if (!nextMap.has(id)) {
                        deletedEntries.push(entry);
                    }
                }
                if (deletedEntries.length > 0) {
                    recordLocalVaultDeletions(deletedEntries, state?.passwords || []);
                }
            }
            lastObservedVaultUnlocked = isNowUnlocked;
            if (isNowUnlocked) {
                lastObservedVaultMap = nextMap;
            }

            const nextPrefsSig = computeVaultPrefsSignature(state);
            if (nextPrefsSig !== lastObservedVaultPrefsSig) {
                lastObservedVaultPrefsSig = nextPrefsSig;
                localSettingsDirty = true;
                try { localStorage.setItem(SETTINGS_UPDATED_AT_KEY, String(Date.now())); } catch (_) {}
                const current = useSyncStore.getState();
                if (current.autoSyncEnabled && current.user && current.masterPassword) {
                    current.triggerDebouncedSync(15000);
                }
            }

            const nextSig = computeVaultWatcherSignature(state);
            if (nextSig !== lastObservedVaultSig) {
                lastObservedVaultSig = nextSig;
                const current = useSyncStore.getState();
                if (current.autoSyncEnabled && current.user && current.masterPassword) {
                    current.triggerDebouncedSync(12000);
                }
            }
        });

        const unsubAnnotations = useAnnotationStore.subscribe(() => {
            const nextSig = JSON.stringify(
                buildSanitizedAnnotationsPayload().map(a => `${a.id}|${a.updatedAt || ''}|${a.color || ''}|${a.note || ''}`)
            );
            if (!watchersArmed || isApplyingRemoteSync || isApplyingCloudUpdate) {
                lastObservedAnnotationSig = nextSig;
                return;
            }
            if (nextSig !== lastObservedAnnotationSig) {
                lastObservedAnnotationSig = nextSig;
                const current = useSyncStore.getState();
                if (current.autoSyncEnabled && current.user && current.masterPassword) {
                    current.triggerDebouncedSync(15000);
                }
            }
        });

        const unsubHistory = useHistoryStore.subscribe((state) => {
            const nextSig = JSON.stringify((state?.history || []).slice(0, 40).map(h => `${h.url}|${h.lastVisit || ''}`));
            if (!watchersArmed || isApplyingRemoteSync || isApplyingCloudUpdate) {
                lastObservedHistorySig = nextSig;
                return;
            }
            if (nextSig !== lastObservedHistorySig) {
                lastObservedHistorySig = nextSig;
                const current = useSyncStore.getState();
                if (current.autoSyncEnabled && current.user && current.masterPassword) {
                    current.triggerDebouncedSync(60000);
                }
            }
        });

        const unsubAI = useAIStore.subscribe(() => {
            if (!watchersArmed || isApplyingRemoteSync || isApplyingCloudUpdate) return;
            const nextSettingsSig = computeSettingsWatcherSignature(useUIStore.getState());
            if (nextSettingsSig !== lastObservedSettingsSig) {
                lastObservedSettingsSig = nextSettingsSig;
                localSettingsDirty = true;
                try { localStorage.setItem(SETTINGS_UPDATED_AT_KEY, String(Date.now())); } catch (_) {}
                const current = useSyncStore.getState();
                if (current.autoSyncEnabled && current.user && current.masterPassword) {
                    current.triggerDebouncedSync(15000);
                }
            }
        });

        const unsubUI = useUIStore.subscribe((state) => {
            if (!watchersArmed || isApplyingRemoteSync || isApplyingCloudUpdate) {
                lastObservedSettingsSig = computeSettingsWatcherSignature(state);
                lastObservedPresetsSig = computePresetsWatcherSignature(state);
                lastObservedPresetIds = new Set((state?.customPresets || []).map(p => p && String(p.id)).filter(Boolean));
                lastObservedSharedTabsMetaSig = computeSharedTabsMetaSignature(state, useTabStore.getState());
                return;
            }
            const nextSettingsSig = computeSettingsWatcherSignature(state);
            const nextPresetsSig = computePresetsWatcherSignature(state);
            const nextSharedMetaSig = computeSharedTabsMetaSignature(state, useTabStore.getState());
            let shouldSync = false;

            if (nextSettingsSig !== lastObservedSettingsSig) {
                lastObservedSettingsSig = nextSettingsSig;
                localSettingsDirty = true;
                shouldSync = true;
                try {
                    localStorage.setItem(SETTINGS_UPDATED_AT_KEY, String(Date.now()));
                } catch (_) {}
            }

            if (nextSharedMetaSig !== lastObservedSharedTabsMetaSig) {
                lastObservedSharedTabsMetaSig = nextSharedMetaSig;
                localTabsDirty = true;
                shouldSync = true;
                try {
                    localStorage.setItem(TABS_UPDATED_AT_KEY, String(Date.now()));
                } catch (_) {}
            }

            if (nextPresetsSig !== lastObservedPresetsSig) {
                lastObservedPresetsSig = nextPresetsSig;
                localPresetsDirty = true;
                shouldSync = true;
                const nextIds = new Set((state?.customPresets || []).map(p => p && String(p.id)).filter(Boolean));
                const nowMs = Date.now();
                const deletedMap = getLocalDeletedPresetIds();
                for (const prevId of lastObservedPresetIds) {
                    if (!nextIds.has(prevId)) {
                        deletedMap[prevId] = nowMs;
                    }
                }
                for (const nextId of nextIds) {
                    delete deletedMap[nextId];
                }
                saveLocalDeletedPresetIds(deletedMap);
                lastObservedPresetIds = nextIds;
                try {
                    localStorage.setItem(PRESETS_UPDATED_AT_KEY, String(nowMs));
                } catch (_) {}
            }

            if (shouldSync) {
                const current = useSyncStore.getState();
                if (current.autoSyncEnabled && current.user && current.masterPassword) {
                    current.triggerDebouncedSync(localSettingsDirty ? 2500 : 15000);
                }
            }
        });

        storeUnsubscribers.push(unsubTabs, unsubVault, unsubUI, unsubAnnotations, unsubHistory, unsubAI);
    } catch (e) {
        console.warn('[AutoSync] Notice on store subscribers:', e);
    }
}

const useSyncStore = create((set, get) => ({
    user: null,
    masterPassword: '',
    syncKeyError: false,
    isAuthInitialized: false,
    authError: null,
    pendingSignOutConfirm: false,
    isWipingOnSignOut: false,
    isSyncing: false,
    syncStatus: 'idle', // 'idle' | 'synced' | 'syncing' | 'permission-error' | 'error' | 'offline'
    lastSyncTime: localStorage.getItem('qbrowse_last_sync') || null,
    syncedItemsCount: 0,
    cloudBackups: [],
    isLoadingBackups: false,
    isCreatingBackup: false,
    isRestoringBackup: false,
    restoringBackupId: null,

    // Cross-Device Cloud Tabs Sync
    deviceId: getOrCreateDeviceId(),
    deviceName: getDeviceName(),
    deviceAliases: {},
    remoteDeviceTabs: [],
    isRefreshingTabs: false,

    // Auto-Sync Configuration
    autoSyncEnabled: localStorage.getItem('qbrowse_auto_sync') !== 'false',
    autoSyncIntervalMinutes: 15,

    syncCategories: (() => {
        const defaults = { vault: true, settings: true, tabs: true, history: true, extensions: true, userscripts: true };
        try {
            const stored = localStorage.getItem('qbrowse_sync_categories');
            if (stored) return { ...defaults, ...JSON.parse(stored) };
        } catch(e) {}
        return defaults;
    })(),

    toggleSyncCategory: (categoryKey) => {
        set((state) => {
            const next = { ...state.syncCategories, [categoryKey]: !state.syncCategories[categoryKey] };
            localStorage.setItem('qbrowse_sync_categories', JSON.stringify(next));
            return { syncCategories: next };
        });
    },

    setMasterPassword: (passphrase) => {
        if (get().masterPassword !== passphrase) {
            clearSyncDecryptCache();
        }
        set({ masterPassword: passphrase, syncKeyError: false });
        if (passphrase && get().user) {
            get().listenToCloudSync();
        }
        const wrapPromise = saveWrappedPassphrase(passphrase);
        if (passphrase && useVaultStore.getState().isUnlocked) {
            get().syncVaultOnUnlock?.().catch(() => {});
        }
        if (typeof window !== 'undefined' && window.__vaultStore) {
            window.__vaultStore.getState().syncVaultStatus?.().catch(() => {});
        }
        return wrapPromise;
    },

    receiveVaultMasterPassword: async (vaultMp) => {
        if (!vaultMp) return;
        const { user, masterPassword } = get();
        if (!user) return;
        if (!masterPassword) {
            set({ masterPassword: vaultMp, syncKeyError: false });
            await saveWrappedPassphrase(vaultMp);
            get().listenToCloudSync();
            get().syncNow({ silent: true }).catch(() => {});
        }
    },

    updateMasterPasswordAndResync: async (newPass) => {
        if (!newPass) return;
        set({ masterPassword: newPass, syncKeyError: false });
        await saveWrappedPassphrase(newPass);
        const { user, autoSyncEnabled, syncCategories } = get();
        if (user && (autoSyncEnabled || syncCategories?.vault !== false)) {
            await get().syncNow({ silent: true }).catch(() => {});
        }
    },

    unlockSyncVault: async (passphrase) => {
        if (!passphrase) return false;
        await get().setMasterPassword(passphrase);
        if (get().user) {
            if (unsubscribeCloudListeners.length === 0) {
                get().listenToCloudSync();
            }
            get().syncNow({ silent: true }).catch(() => {});
        }
        return true;
    },

    mergeRemoteVault: async (remoteVaultItems, masterPassword, remoteTombstonesInput = null, options = {}) => {
        if (masterPassword && typeof masterPassword === 'object' && remoteTombstonesInput === null) {
            remoteTombstonesInput = masterPassword;
            masterPassword = null;
        }
        const runMerge = async () => {
            const isSnapshotRestore = Boolean(options?.isSnapshotRestore);
            const rawRemote = Array.isArray(remoteVaultItems)
                ? remoteVaultItems
                : (remoteVaultItems && Array.isArray(remoteVaultItems.items) ? remoteVaultItems.items : []);
            const pass = masterPassword || get().masterPassword;
            const embeddedTombstones = (!Array.isArray(remoteVaultItems) && remoteVaultItems?.deletedIds)
                ? { deletedIds: remoteVaultItems.deletedIds, deletedKeys: remoteVaultItems.deletedKeys || {} }
                : null;
            const mergedTombstones = mergeVaultTombstones(
                getLocalVaultTombstones(),
                mergeVaultTombstones(embeddedTombstones, remoteTombstonesInput)
            );

            // Filter out any corrupted raw ciphertext passwords
            const cleanRemote = rawRemote.filter(item => item && !isRawCiphertextString(item.password));

            if (isSnapshotRestore && cleanRemote.length > 0) {
                for (const remoteItem of cleanRemote) {
                    if (remoteItem.id !== undefined && remoteItem.id !== null) {
                        delete mergedTombstones.deletedIds[String(remoteItem.id)];
                    }
                    const stableKey = getVaultStableKey(remoteItem);
                    if (stableKey) {
                        delete mergedTombstones.deletedKeys[stableKey];
                    }
                }
                saveLocalVaultTombstones(mergedTombstones);
            }

            const hasTombstones = Object.keys(mergedTombstones.deletedIds).length > 0
                || Object.keys(mergedTombstones.deletedKeys).length > 0;
            if (cleanRemote.length === 0 && (isSnapshotRestore || !hasTombstones)) {
                return { added: 0, updated: 0, deleted: 0 };
            }

            beginRemoteApply();
            try {
                const uiWasUnlocked = Boolean(useVaultStore.getState().isUnlocked);
                let canAccessElectronVault = uiWasUnlocked;

                if (!canAccessElectronVault && window.electronAPI) {
                    try {
                        const vaultStatus = await window.electronAPI.getVaultStatus?.();
                        if (vaultStatus?.isUnlocked) {
                            canAccessElectronVault = true;
                        }
                    } catch (_) {}
                }

                let localPasswords = [];
                if (canAccessElectronVault && window.electronAPI?.getPasswords) {
                    try {
                        localPasswords = (await window.electronAPI.getPasswords()) || [];
                    } catch (_) {}
                } else if (!window.electronAPI?.getPasswords && uiWasUnlocked) {
                    localPasswords = [...(useVaultStore.getState().passwords || [])];
                } else {
                    // Local vault isn't unlocked yet; stash in volatile RAM only without unlocking QVault
                    if (cleanRemote.length > 0) {
                        useVaultStore.setState({ cloudVaultBackup: cleanRemote });
                    }
                    try {
                        localStorage.removeItem('qbrowse_vault_cloud_pending');
                    } catch (_) {}
                    saveLocalVaultTombstones(mergedTombstones);
                    return { added: 0, updated: 0, deleted: 0 };
                }

                const norm = (s) => (s ? String(s).trim().toLowerCase() : '');
                const isNumericId = (v) => /^\d+$/.test(String(v || ''));
                let deletedCount = 0;
                let updatedCount = 0;
                let addedCount = 0;
                const deletedLocalIds = new Set();

                // 1. Apply deletion tombstones to existing local items (skipped during snapshot restore)
                if (!isSnapshotRestore && hasTombstones) {
                    for (const lp of localPasswords) {
                        if (!lp || lp.id === undefined || lp.id === null) continue;
                        const lpIdStr = String(lp.id);
                        const lpKey = getVaultStableKey(lp);
                        const idDelTs = mergedTombstones.deletedIds[lpIdStr] || 0;
                        const keyDelTs = lpKey ? (mergedTombstones.deletedKeys[lpKey] || 0) : 0;
                        const effectiveDelTs = Math.max(idDelTs, keyDelTs);
                        const localUpdated = parseTimestampMs(lp.updatedAt || lp.createdAt);
                        if (effectiveDelTs > 0 && effectiveDelTs > localUpdated) {
                            if (window.electronAPI?.deletePassword) {
                                try {
                                    const removed = await window.electronAPI.deletePassword(lp.id);
                                    if (removed !== false) {
                                        deletedLocalIds.add(lpIdStr);
                                        deletedCount++;
                                    }
                                } catch (err) {
                                    console.warn('[Sync] deletePassword during tombstone sync failed:', err);
                                }
                            } else {
                                deletedLocalIds.add(lpIdStr);
                                deletedCount++;
                            }
                        }
                    }
                }

                const activeLocalPasswords = localPasswords.filter(lp => lp && !deletedLocalIds.has(String(lp.id)));

                // 2. Merge remote items by id (and stable url/title/username fallback)
                for (const remoteItem of cleanRemote) {
                    const remoteMetaInfo = parseVaultItemMeta(remoteItem);
                    const remoteUrl = norm(remoteItem.url);
                    const remoteUser = norm(remoteItem.username);
                    const remoteTitle = norm(remoteMetaInfo.cleanBaseTitle);
                    const remoteIdStr = remoteItem.id !== undefined && remoteItem.id !== null ? String(remoteItem.id) : '';
                    const remoteKey = getVaultStableKey(remoteItem);
                    const remoteUpdated = parseTimestampMs(remoteItem.updatedAt || remoteItem.createdAt);

                    if (isSnapshotRestore) {
                        if (remoteIdStr) delete mergedTombstones.deletedIds[remoteIdStr];
                        if (remoteKey) delete mergedTombstones.deletedKeys[remoteKey];
                    } else {
                        const idTombstone = remoteIdStr ? (mergedTombstones.deletedIds[remoteIdStr] || 0) : 0;
                        const keyTombstone = remoteKey ? (mergedTombstones.deletedKeys[remoteKey] || 0) : 0;
                        const itemTombstone = Math.max(idTombstone, keyTombstone);

                        if (itemTombstone > 0) {
                            if (remoteUpdated > itemTombstone) {
                                if (remoteIdStr) delete mergedTombstones.deletedIds[remoteIdStr];
                                if (remoteKey) delete mergedTombstones.deletedKeys[remoteKey];
                            } else {
                                continue;
                            }
                        }
                    }

                    // Prefer id match (guarding numeric SQLite auto-increment collisions across distinct sites)
                    let localMatch = null;
                    if (remoteIdStr) {
                        localMatch = activeLocalPasswords.find(lp => {
                            if (lp.id === undefined || lp.id === null || String(lp.id) !== remoteIdStr) return false;
                            const lpUrl = norm(lp.url);
                            const lpTitle = norm(lp.title?.split('|||')[0]);
                            const lpUser = norm(lp.username);
                            const sameUser = lpUser === remoteUser;
                            const sameUrl = Boolean(remoteUrl && lpUrl && (lpUrl === remoteUrl || lpUrl.includes(remoteUrl) || remoteUrl.includes(lpUrl)));
                            const sameTitle = Boolean(remoteTitle && lpTitle && lpTitle === remoteTitle);
                            if (isNumericId(remoteIdStr) && remoteUrl && lpUrl && !sameUrl && !sameTitle && !sameUser) {
                                return false;
                            }
                            return true;
                        });
                    }

                    // Fallback match by normalized (username, url|title)
                    if (!localMatch) {
                        localMatch = activeLocalPasswords.find(lp => {
                            const lpUrl = norm(lp.url);
                            const lpUser = norm(lp.username);
                            const lpTitle = norm(lp.title?.split('|||')[0]);
                            const sameUser = (lpUser === remoteUser);
                            const sameUrl = (remoteUrl && lpUrl && (lpUrl === remoteUrl || lpUrl.includes(remoteUrl) || remoteUrl.includes(lpUrl)));
                            const sameTitle = (remoteTitle && lpTitle && lpTitle === remoteTitle);
                            return sameUser && (sameUrl || sameTitle);
                        });
                    }

                    if (localMatch) {
                        if (isSnapshotRestore) {
                            if (localMatch.id !== undefined && localMatch.id !== null) {
                                delete mergedTombstones.deletedIds[String(localMatch.id)];
                            }
                            const localMatchKey = getVaultStableKey(localMatch);
                            if (localMatchKey) delete mergedTombstones.deletedKeys[localMatchKey];
                        }

                        const localMetaInfo = parseVaultItemMeta(localMatch);
                        const effectiveTitle = remoteMetaInfo.cleanBaseTitle || localMetaInfo.cleanBaseTitle || '';
                        const serializedRemoteTitle = buildSerializedVaultTitle(remoteItem, localMetaInfo.cleanBaseTitle);
                        const serializedLocalTitle = buildSerializedVaultTitle(localMatch);

                        const localUpdated = parseTimestampMs(localMatch.updatedAt || localMatch.createdAt);
                        const hasChanges = (remoteItem.password && remoteItem.password !== localMatch.password)
                            || serializedRemoteTitle !== serializedLocalTitle
                            || ((remoteItem.url || '') !== (localMatch.url || ''))
                            || ((remoteItem.username || '') !== (localMatch.username || ''));

                        if (hasChanges && (isSnapshotRestore || remoteUpdated > localUpdated)) {
                            if (window.electronAPI?.updatePassword) {
                                try {
                                    await window.electronAPI.updatePassword(
                                        localMatch.id,
                                        serializedRemoteTitle,
                                        remoteItem.url ?? localMatch.url ?? '',
                                        remoteItem.username ?? localMatch.username ?? '',
                                        remoteItem.password || localMatch.password || ''
                                    );
                                    updatedCount++;
                                } catch (err) {
                                    console.warn('[Sync] updatePassword during mergeRemoteVault failed:', err);
                                }
                            } else {
                                Object.assign(localMatch, {
                                    title: effectiveTitle,
                                    url: remoteItem.url ?? localMatch.url ?? '',
                                    username: remoteItem.username ?? localMatch.username ?? '',
                                    password: remoteItem.password || localMatch.password || '',
                                    itemType: remoteMetaInfo.meta.type,
                                    notes: remoteMetaInfo.meta.notes,
                                    totpSecret: remoteMetaInfo.meta.totpSecret,
                                    passkeyData: remoteMetaInfo.meta.passkeyData,
                                    cardData: remoteMetaInfo.meta.cardData,
                                    addressData: remoteMetaInfo.meta.addressData,
                                    updatedAt: remoteItem.updatedAt || new Date(remoteUpdated || Date.now()).toISOString()
                                });
                                updatedCount++;
                            }
                        }
                    } else {
                        const serializedNewTitle = buildSerializedVaultTitle(remoteItem, 'Synced Account');
                        if (window.electronAPI?.addPassword) {
                            try {
                                const created = await window.electronAPI.addPassword(
                                    serializedNewTitle,
                                    remoteItem.url || '',
                                    remoteItem.username || '',
                                    remoteItem.password || ''
                                );
                                if (created) activeLocalPasswords.push(created);
                                addedCount++;
                            } catch (err) {
                                console.warn('[Sync] addPassword during mergeRemoteVault failed:', err);
                            }
                        } else {
                            activeLocalPasswords.push({
                                ...remoteItem,
                                id: remoteItem.id || `vault_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
                                title: remoteMetaInfo.cleanBaseTitle || 'Synced Account',
                                itemType: remoteMetaInfo.meta.type,
                                notes: remoteMetaInfo.meta.notes,
                                totpSecret: remoteMetaInfo.meta.totpSecret,
                                passkeyData: remoteMetaInfo.meta.passkeyData,
                                cardData: remoteMetaInfo.meta.cardData,
                                addressData: remoteMetaInfo.meta.addressData
                            });
                            addedCount++;
                        }
                    }
                }

                saveLocalVaultTombstones(mergedTombstones);
                try {
                    localStorage.removeItem('qbrowse_vault_cloud_pending');
                } catch (_) {}

                if (!window.electronAPI?.getPasswords && (addedCount > 0 || updatedCount > 0 || deletedCount > 0)) {
                    useVaultStore.setState({
                        passwords: activeLocalPasswords,
                        vaultItemCount: activeLocalPasswords.length
                    });
                }

                // After merging, refresh open QVault UI immediately
                if (useVaultStore.getState().isUnlocked) {
                    await useVaultStore.getState().fetchPasswords?.();
                }
                return { added: addedCount, updated: updatedCount, deleted: deletedCount };
            } catch (err) {
                console.warn('[Sync] mergeRemoteVault error:', err);
                return { added: 0, updated: 0, deleted: 0 };
            } finally {
                endRemoteApply(0);
            }
        };

        const chained = vaultMergeChain.then(runMerge, runMerge);
        vaultMergeChain = chained.catch(() => {});
        return chained;
    },

    syncVaultOnUnlock: async () => {
        if (vaultUnlockSyncInFlight) {
            return vaultUnlockSyncInFlight;
        }
        const { user, masterPassword, syncCategories } = get();
        const syncEnabled = syncCategories?.vault !== false;
        if (!user || !syncEnabled || !masterPassword) return;
        if (!useVaultStore.getState().isUnlocked) return;

        const runUnlockSync = async () => {
            const userRef = doc(db, 'users', user.uid);
            let existingData = null;
            let remoteFetchSucceeded = false;

            try {
                const docSnap = await getDoc(userRef);
                existingData = docSnap && docSnap.exists() ? docSnap.data() : null;
                remoteFetchSucceeded = true;
            } catch (fetchErr) {
                console.warn('[Sync] syncVaultOnUnlock getDoc notice:', fetchErr);
            }

            let remoteVaultRaw = null;
            let remoteVault = [];
            if (existingData?.vault?.encrypted) {
                try {
                    remoteVaultRaw = await decryptData(existingData.vault.encrypted, masterPassword);
                    const extracted = Array.isArray(remoteVaultRaw)
                        ? remoteVaultRaw
                        : (Array.isArray(remoteVaultRaw?.items) ? remoteVaultRaw.items : []);
                    remoteVault = extracted.filter(item => item && !isRawCiphertextString(item.password));
                } catch (_) {}
            }

            const pendingBackup = useVaultStore.getState().cloudVaultBackup;
            if (remoteVault.length === 0 && Array.isArray(pendingBackup) && pendingBackup.length > 0) {
                remoteVault = pendingBackup.filter(item => item && !isRawCiphertextString(item.password));
            }
            if (pendingBackup) {
                useVaultStore.setState({ cloudVaultBackup: null });
            }

            let remoteTombstones = null;
            if (existingData?.vaultDeletedIds?.encrypted) {
                try {
                    remoteTombstones = await decryptData(existingData.vaultDeletedIds.encrypted, masterPassword);
                } catch (_) {}
            } else if (existingData?.vaultDeletedIds && typeof existingData.vaultDeletedIds === 'object') {
                remoteTombstones = existingData.vaultDeletedIds;
            }

            const embeddedTombstones = (!Array.isArray(remoteVaultRaw) && remoteVaultRaw?.deletedIds)
                ? { deletedIds: remoteVaultRaw.deletedIds, deletedKeys: remoteVaultRaw.deletedKeys || {} }
                : null;
            const mergedVaultDeletedIds = mergeVaultTombstones(
                getLocalVaultTombstones(),
                mergeVaultTombstones(embeddedTombstones, remoteTombstones)
            );

            const hasTombstones = Object.keys(mergedVaultDeletedIds.deletedIds).length > 0
                || Object.keys(mergedVaultDeletedIds.deletedKeys).length > 0;

            if (remoteVault.length > 0 || hasTombstones) {
                await get().mergeRemoteVault(remoteVault, masterPassword, mergedVaultDeletedIds);
            } else {
                saveLocalVaultTombstones(mergedVaultDeletedIds);
            }

            await useVaultStore.getState().fetchPasswords?.();

            let finalPasswords = [];
            if (window.electronAPI?.getPasswords) {
                try {
                    const res = await window.electronAPI.getPasswords();
                    finalPasswords = Array.isArray(res) ? res : (useVaultStore.getState().passwords || []);
                } catch (_) {
                    finalPasswords = useVaultStore.getState().passwords || [];
                }
            } else {
                finalPasswords = useVaultStore.getState().passwords || [];
            }
            const cleanVault = (finalPasswords || []).filter(item => item && !isRawCiphertextString(item.password));
            useVaultStore.setState({ vaultItemCount: cleanVault.length });

            const finalTombstones = getLocalVaultTombstones();
            lastObservedVaultMap = buildLocalVaultSnapshotMap(cleanVault);
            lastObservedVaultSig = computeVaultWatcherSignature(useVaultStore.getState());

            if (!remoteFetchSucceeded) return;

            const vaultSig = JSON.stringify({
                items: cleanVault.map(v => ({
                    id: v.id,
                    u: v.username,
                    url: v.url,
                    p: v.password,
                    t: v.title,
                    it: v.itemType || v.type || 'login',
                    n: v.notes || '',
                    ts: v.totpSecret || null,
                    pk: v.passkeyData || null,
                    cd: v.cardData || null,
                    ad: v.addressData || null,
                    up: v.updatedAt
                })),
                tombstones: finalTombstones
            });

            const nowMs = Date.now();
            const nowIso = new Date(nowMs).toISOString();
            const currentDeviceId = getOrCreateDeviceId();
            const encrypted = await encryptData(cleanVault, masterPassword);
            const encryptedTombstones = await encryptData(finalTombstones, masterPassword);

            const prevLastLocalWriteIso = lastLocalWriteIso;
            lastLocalWriteIso = nowIso;
            try {
                await setDoc(userRef, {
                    vault: { encrypted, updatedAt: nowMs },
                    vaultDeletedIds: { encrypted: encryptedTombstones, updatedAt: nowMs },
                    lastSync: nowIso,
                    lastSyncDeviceId: currentDeviceId
                }, { merge: true });
                lastSyncedSignatures.vault = vaultSig;
            } catch (pushErr) {
                lastLocalWriteIso = prevLastLocalWriteIso;
                console.warn('[Sync] syncVaultOnUnlock push notice:', pushErr);
            }
        };

        vaultUnlockSyncInFlight = runUnlockSync().finally(() => {
            vaultUnlockSyncInFlight = null;
        });
        return vaultUnlockSyncInFlight;
    },

    startAutoSync: (intervalMinutes = 15) => {
        if (autoSyncIntervalTimer) {
            clearInterval(autoSyncIntervalTimer);
            autoSyncIntervalTimer = null;
        }
        setupLocalStoreWatchers();

        const ms = Math.max(5, intervalMinutes) * 60 * 1000;
        autoSyncIntervalTimer = setInterval(() => {
            if (!isBackgroundServiceAllowed(useUIStore.getState().settings, 'cloudSync')) return;
            const { autoSyncEnabled, user, masterPassword, isSyncing } = get();
            if (autoSyncEnabled && user && masterPassword && !isSyncing && !isApplyingCloudUpdate && !isApplyingRemoteSync) {
                get().syncNow({ silent: true }).catch(() => {});
            }
        }, ms);

        // Silent warm-up sync after 12 seconds if ready and not recently synced
        setTimeout(() => {
            if (!isBackgroundServiceAllowed(useUIStore.getState().settings, 'cloudSync')) return;
            const { autoSyncEnabled, user, masterPassword, isSyncing } = get();
            if (
                autoSyncEnabled &&
                user &&
                masterPassword &&
                !isSyncing &&
                !isApplyingCloudUpdate &&
                !isApplyingRemoteSync &&
                Date.now() - lastAutoSyncExecutedAt > MIN_AUTO_SYNC_COOLDOWN_MS
            ) {
                get().syncNow({ silent: true }).catch(() => {});
            }
        }, 12000);
    },

    stopAutoSync: () => {
        if (autoSyncIntervalTimer) {
            clearInterval(autoSyncIntervalTimer);
            autoSyncIntervalTimer = null;
        }
        if (debounceSyncTimer) {
            clearTimeout(debounceSyncTimer);
            debounceSyncTimer = null;
        }
    },

    triggerDebouncedSync: (delayMs = 25000) => {
        if (!isBackgroundServiceAllowed(useUIStore.getState().settings, 'cloudSync')) return;
        const { autoSyncEnabled, user, masterPassword, isSyncing } = get();
        if (!autoSyncEnabled || !user || !masterPassword || isSyncing || isApplyingCloudUpdate || isApplyingRemoteSync) {
            return;
        }
        if (debounceSyncTimer) {
            clearTimeout(debounceSyncTimer);
        }
        const elapsedSinceLast = Date.now() - lastAutoSyncExecutedAt;
        const cooldownRemaining = Math.max(0, MIN_AUTO_SYNC_COOLDOWN_MS - elapsedSinceLast);
        const effectiveDelay = Math.max(delayMs, cooldownRemaining, 10000);
        debounceSyncTimer = setTimeout(() => {
            debounceSyncTimer = null;
            if (!isBackgroundServiceAllowed(useUIStore.getState().settings, 'cloudSync')) return;
            const state = get();
            if (state.autoSyncEnabled && state.user && state.masterPassword && !state.isSyncing && !isApplyingCloudUpdate && !isApplyingRemoteSync) {
                state.syncNow({ silent: true }).catch(() => {});
            }
        }, effectiveDelay);
    },

    flushDebouncedSync: () => {
        if (debounceSyncTimer) {
            clearTimeout(debounceSyncTimer);
            debounceSyncTimer = null;
            if (!isBackgroundServiceAllowed(useUIStore.getState().settings, 'cloudSync')) return;
            const state = get();
            if (state.autoSyncEnabled && state.user && state.masterPassword && !state.isSyncing && !isApplyingCloudUpdate && !isApplyingRemoteSync) {
                state.syncNow({ silent: true }).catch(() => {});
            }
        }
    },

    toggleAutoSync: () => {
        const next = !get().autoSyncEnabled;
        set({ autoSyncEnabled: next });
        localStorage.setItem('qbrowse_auto_sync', next ? 'true' : 'false');
        if (next) {
            get().startAutoSync();
            useUIStore.getState().showToast(t('stores.sync.autoSyncActive', "Auto-Sync active (syncs periodically & on changes)"));
        } else {
            get().stopAutoSync();
            useUIStore.getState().showToast(t('stores.sync.autoSyncOff', "Auto-Sync turned off"));
        }
    },

    setAutoSyncEnabled: (enabled) => {
        set({ autoSyncEnabled: enabled });
        localStorage.setItem('qbrowse_auto_sync', enabled ? 'true' : 'false');
        if (enabled) {
            get().startAutoSync();
        } else {
            get().stopAutoSync();
        }
    },

    initAuth: () => {
        onAuthStateChanged(auth, async (user) => {
            if (user) {
                set({
                    user,
                    isAuthInitialized: true,
                    syncStatus: get().isSyncing ? get().syncStatus : 'idle'
                });
                try {
                    await user.getIdToken();
                } catch(e) {}

                // Load OS-wrapped passphrase if available (keep QVault locked until explicit unlock/login)
                let currentPass = get().masterPassword;
                if (!currentPass) {
                    currentPass = await loadWrappedPassphrase();
                    if (currentPass && !get().masterPassword) {
                        set({ masterPassword: currentPass, syncKeyError: false });
                        if (typeof window !== 'undefined' && window.__vaultStore) {
                            try { await window.__vaultStore.getState().syncVaultStatus?.(); } catch (_) {}
                        } else {
                            try { await useVaultStore.getState().syncVaultStatus?.(); } catch (_) {}
                        }
                    }
                }

                // Auto-heal any legacy bloated root document to stay strictly under the 1MB limit
                healBloatedRootDocument(user.uid).catch(() => {});

                setTimeout(() => {
                    if (!get().user || get().user.uid !== user.uid) return;
                    if (unsubscribeCloudListeners.length === 0 && get().masterPassword) {
                        get().listenToCloudSync();
                    }
                    get().fetchCloudBackups();
                    if (get().autoSyncEnabled) {
                        get().startAutoSync();
                    }
                }, 100);
            } else {
                hasSyncedThisSession = false;
                sessionSyncedUid = '';
                hasAppliedInitialCloudSnapshot = false;
                localSettingsDirty = false;
                localTabsDirty = false;
                localPresetsDirty = false;
                set({ user: null, isAuthInitialized: true, syncStatus: 'offline' });
                get().stopListening();
                get().stopAutoSync();
            }
        });
    },

    signUp: async (email, password, masterPass) => {
        set({ authError: null, isSyncing: true, syncStatus: 'syncing' });
        try {
            const userCred = await createUserWithEmailAndPassword(auth, email, password);
            const passToUse = masterPass || password;
            hasSyncedThisSession = false;
            sessionSyncedUid = '';
            hasAppliedInitialCloudSnapshot = false;
            set({ user: userCred.user });
            await get().setMasterPassword(passToUse);
            if (unsubscribeCloudListeners.length === 0) {
                get().listenToCloudSync();
            }
            set({ isSyncing: false });
            await get().syncNow(true);
            if (get().syncStatus !== 'offline' && get().syncStatus !== 'error') {
                set({ syncStatus: 'synced' });
            }
            useUIStore.getState().setSetupComplete(true);
            if (get().autoSyncEnabled) {
                get().startAutoSync();
            }
            useUIStore.getState().showToast(t('stores.sync.accountCreatedSyncActive', "Account Created & Cloud Sync Active!"));
            return true;
        } catch (error) {
            const formatted = formatAuthError(error);
            set({ authError: formatted, isSyncing: false, syncStatus: 'error' });
            return false;
        }
    },

    signIn: async (email, password, masterPass) => {
        set({ authError: null, isSyncing: true, syncStatus: 'syncing' });
        try {
            const userCred = await signInWithEmailAndPassword(auth, email, password);
            const passToUse = masterPass || password;
            hasSyncedThisSession = false;
            sessionSyncedUid = '';
            hasAppliedInitialCloudSnapshot = false;
            localSettingsDirty = false;
            localTabsDirty = false;
            localPresetsDirty = false;
            set({ user: userCred.user });
            await get().setMasterPassword(passToUse);
            set({ isSyncing: false });
            await get().syncNow({ isInitialLogin: true, silent: false });
            if (unsubscribeCloudListeners.length === 0) {
                get().listenToCloudSync();
            }
            await get().fetchCloudBackups();
            if (get().syncStatus !== 'offline' && get().syncStatus !== 'error') {
                set({ syncStatus: 'synced' });
            }
            useUIStore.getState().setSetupComplete(true);
            if (get().autoSyncEnabled) {
                get().startAutoSync();
            }
            useUIStore.getState().showToast(t('stores.sync.signedInCloudSync', "Signed In to QBrowse Cloud Sync"));
            return true;
        } catch (error) {
            const formatted = formatAuthError(error);
            set({ authError: formatted, isSyncing: false, syncStatus: 'error' });
            return false;
        }
    },

    requestLogoutWithWipeConfirm: () => set({ pendingSignOutConfirm: true }),
    cancelLogoutConfirm: () => set({ pendingSignOutConfirm: false }),

    logout: async (opts = {}) => {
        if (!opts || opts.confirmed !== true) {
            set({ pendingSignOutConfirm: true });
            return;
        }
        set({ isWipingOnSignOut: true });
        if (typeof window !== 'undefined') {
            window.__qbrowseWipingLocalData = true;
        }
        get().stopListening();
        get().stopAutoSync();
        clearSyncDecryptCache();
        lastSyncedSignatures = { settings: '', vault: '', tabs: '', pinnedTabs: '', history: '', presets: '', extensions: '', userscripts: '', annotations: '', profile: '', pwas: '' };
        lastLocalWriteIso = '';
        hasSyncedThisSession = false;
        sessionSyncedUid = '';
        hasAppliedInitialCloudSnapshot = false;
        localSettingsDirty = false;
        localTabsDirty = false;
        localPresetsDirty = false;
        const activeUser = get().user || auth.currentUser;
        const currentDeviceId = getOrCreateDeviceId();
        if (activeUser?.uid && currentDeviceId) {
            try {
                const docRef = doc(db, 'users', activeUser.uid);
                await updateDoc(docRef, {
                    [`devices.${currentDeviceId}`]: deleteField(),
                    [`deviceTabs.${currentDeviceId}`]: deleteField(),
                    [`deviceAliases.${currentDeviceId}`]: deleteField(),
                    [`deviceInbox.${currentDeviceId}`]: deleteField()
                });
            } catch (err) {
                console.warn('[QSync Logout] Could not remove device from cloud:', err?.message || err);
            }
        }
        try { await signOut(auth); } catch (_) {}
        try { await saveWrappedPassphrase(''); } catch (_) {}

        // Delete IndexedDB backup database
        try {
            if (typeof indexedDB !== 'undefined') {
                await new Promise((resolve) => {
                    const req = indexedDB.deleteDatabase('qbrowse_backups_db');
                    req.onsuccess = () => resolve();
                    req.onerror = () => resolve();
                    req.onblocked = () => resolve();
                    setTimeout(resolve, 1000);
                });
            }
        } catch (_) {}

        // Wipe localStorage & sessionStorage while preserving Firebase config & onboarding/tour completion flags
        try {
            if (typeof localStorage !== 'undefined') {
                const preservedKeys = new Set([
                    'qbrowse_firebase_config',
                    'firebase_config',
                    'qbrowse_tour_completed',
                    'qbrowse_setup_completed',
                    'qbrowse_onboarding_completed'
                ]);
                const preserved = [];
                for (let i = 0; i < localStorage.length; i++) {
                    const k = localStorage.key(i);
                    if (k && (preservedKeys.has(k) || k.startsWith('firebase:'))) {
                        preserved.push([k, localStorage.getItem(k)]);
                    }
                }
                localStorage.clear();
                for (const [k, v] of preserved) {
                    if (v != null) localStorage.setItem(k, v);
                }
            }
            if (typeof sessionStorage !== 'undefined') {
                sessionStorage.clear();
            }
        } catch (_) {}

        // Wipe SQLite DB, userData personal files, extensions, vault, and session cookies/storage via Electron IPC
        try {
            await qsyncWipeAllLocalData();
        } catch (err) {
            console.warn('[QSync Wipe] Electron wipe warning:', err?.message || err);
        }

        set({
            user: null,
            masterPassword: '',
            lastSyncTime: null,
            syncedItemsCount: 0,
            cloudBackups: [],
            remoteDeviceTabs: [],
            deviceAliases: {},
            syncStatus: 'offline',
            authError: null,
            pendingSignOutConfirm: false,
            isWipingOnSignOut: false
        });

        if (typeof window !== 'undefined' && typeof window.location?.reload === 'function') {
            window.location.reload();
        }
    },

    changePassword: async (currentPassword, newPassword) => {
        const { user } = get();
        if (!user || !user.email) throw new Error(t('stores.sync.noActiveUser', "No active user logged in"));
        try {
            const credential = EmailAuthProvider.credential(user.email, currentPassword);
            await reauthenticateWithCredential(user, credential);
            await updatePassword(user, newPassword);
            useUIStore.getState().showToast(t('stores.sync.accountPasswordUpdated', "Account password updated successfully!"));
            return true;
        } catch(error) {
            console.error("Change password error:", error);
            const msg = (error.code === 'auth/wrong-password' || error.code === 'auth/invalid-credential')
                ? t('stores.sync.incorrectCurrentPassword', "Incorrect current password")
                : error.message.replace(/^Firebase:\s*/, '');
            throw new Error(msg);
        }
    },

    stopListening: () => {
        unsubscribeCloudListeners.forEach(unsub => {
            try { unsub(); } catch(e) {}
        });
        unsubscribeCloudListeners = [];
    },

    syncDataToCloud: async (dataName, dataPayload) => {
        const { user, masterPassword, syncCategories } = get();
        if (!user) return;
        if (syncCategories && syncCategories[dataName] === false) {
            return;
        }
        if (!masterPassword) {
            console.warn('[Sync] Cannot sync to cloud: Master Password not set');
            throw new Error(t('stores.sync.masterPasswordRequired', "Master Password or Account Passphrase required for encryption"));
        }
        
        const prevLastLocalWriteIso = lastLocalWriteIso;
        try {
            const encrypted = await encryptData(dataPayload, masterPassword);
            const nowIso = new Date().toISOString();
            const currentDeviceId = getOrCreateDeviceId();
            const updateDocPayload = {
                [dataName]: {
                    encrypted,
                    updatedAt: nowIso
                },
                lastSync: nowIso,
                lastSyncDeviceId: currentDeviceId,
                userAgent: navigator.userAgent
            };

            if (dataName === 'vault' && Array.isArray(dataPayload)) {
                const nextIds = new Set(dataPayload.filter(Boolean).map(p => String(p.id)));
                const deletedEntries = [];
                for (const [id, entry] of lastObservedVaultMap.entries()) {
                    if (!nextIds.has(id)) {
                        deletedEntries.push(entry);
                    }
                }
                if (deletedEntries.length > 0) {
                    recordLocalVaultDeletions(deletedEntries, dataPayload);
                }
                lastObservedVaultMap = buildLocalVaultSnapshotMap(dataPayload);
                const tombstones = getLocalVaultTombstones();
                if (Object.keys(tombstones.deletedIds).length > 0 || Object.keys(tombstones.deletedKeys).length > 0) {
                    updateDocPayload.vaultDeletedIds = {
                        encrypted: await encryptData(tombstones, masterPassword),
                        updatedAt: nowIso
                    };
                }
            }

            lastLocalWriteIso = nowIso;

            const rootRef = doc(db, 'users', user.uid);
            try {
                await setDoc(rootRef, updateDocPayload, { merge: true });
            } catch(writeErr) {
                if (writeErr?.message && writeErr.message.includes('exceeds the maximum allowed size')) {
                    console.warn("[Sync] Document size limit detected during sync. Healing root document...");
                    await healBloatedRootDocument(user.uid);
                    await setDoc(rootRef, updateDocPayload, { merge: true });
                } else {
                    lastLocalWriteIso = prevLastLocalWriteIso;
                    throw writeErr;
                }
            }

            const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
            localStorage.setItem('qbrowse_last_sync', nowTime);
            set({ lastSyncTime: nowTime, syncStatus: 'synced', authError: null });
        } catch (error) {
            lastLocalWriteIso = prevLastLocalWriteIso;
            console.warn(`[Sync] Notice during ${dataName} cloud sync:`, error.message);
            set({ syncStatus: 'offline', authError: null });
            throw error;
        }
    },

    syncNow: async (options = false) => {
        const silent = typeof options === 'boolean' ? options : Boolean(options?.silent);
        if (silent && !isBackgroundServiceAllowed(useUIStore.getState().settings, 'cloudSync')) {
            return;
        }
        const isInitialLogin = typeof options === 'object' && options !== null ? Boolean(options.isInitialLogin) : false;
        const { user, masterPassword, syncCategories, isSyncing } = get();
        if (!user) {
            if (!silent) useUIStore.getState().showToast(t('stores.sync.signInToSync', "Sign in to sync your data"));
            return;
        }
        if (!masterPassword) {
            if (!silent) useUIStore.getState().showToast(t('stores.sync.encryptionKeyRequiredProfile', "Encryption key required. Please enter your account password in profile."));
            set({ syncStatus: 'error', authError: 'Master encryption passphrase missing.' });
            return;
        }
        if (isSyncing) return;

        if (vaultUnlockSyncInFlight) {
            try { await vaultUnlockSyncInFlight; } catch (_) {}
        }

        lastAutoSyncExecutedAt = Date.now();
        set({ isSyncing: true, syncStatus: 'syncing', authError: null });
        const prevLastLocalWriteIso = lastLocalWriteIso;
        try {
            let totalItems = 0;
            const nowIso = new Date().toISOString();
            const nowMs = new Date(nowIso).getTime();
            const rootBatchUpdate = {};
            const updatedSigs = {};
            const rootRef = doc(db, 'users', user.uid);
            const currentDeviceId = getOrCreateDeviceId();

            const startSettingsTsRaw = (() => { try { return localStorage.getItem(SETTINGS_UPDATED_AT_KEY); } catch (_) { return null; } })();
            const startTabsTsRaw = (() => { try { return localStorage.getItem(TABS_UPDATED_AT_KEY); } catch (_) { return null; } })();
            const startPresetsTsRaw = (() => { try { return localStorage.getItem(PRESETS_UPDATED_AT_KEY); } catch (_) { return null; } })();

            // Fetch current remote state BEFORE pushing so a fresh/stale client merges cloud data instead of overwriting it
            const existingRootSnap = await getDoc(rootRef);
            const existingData = existingRootSnap && existingRootSnap.exists() ? existingRootSnap.data() : null;
            let pulledRemoteHistory = [];
            let pulledRemoteSettings = false;
            let appliedRemoteChanges = false;

            if (existingData) {
                const localSettingsUpdatedAt = parseTimestampMs(startSettingsTsRaw);
                const localTabsUpdatedAt = parseTimestampMs(startTabsTsRaw);
                const localPresetsUpdatedAt = parseTimestampMs(startPresetsTsRaw);

                const remoteSettingsUpdatedAt = parseTimestampMs(existingData.settings?.updatedAt);
                const remoteTabsUpdatedAt = parseTimestampMs(existingData.tabs?.updatedAt);
                const remotePinnedUpdatedAt = parseTimestampMs(existingData.pinnedTabs?.updatedAt);
                const remoteEffectiveTabsUpdatedAt = Math.max(remoteTabsUpdatedAt, remotePinnedUpdatedAt);
                const remotePresetsUpdatedAt = parseTimestampMs(existingData.presets?.updatedAt) || remoteSettingsUpdatedAt;
                const remoteHistoryUpdatedAt = parseTimestampMs(existingData.history?.updatedAt);
                const remoteExtensionsUpdatedAt = parseTimestampMs(existingData.extensions?.updatedAt);
                const remoteUserscriptsUpdatedAt = parseTimestampMs(existingData.userscripts?.updatedAt);
                const remoteVaultUpdatedAt = Math.max(
                    parseTimestampMs(existingData.vault?.updatedAt),
                    parseTimestampMs(existingData.vaultDeletedIds?.updatedAt)
                );

                const isFirstSyncOfSession = !hasSyncedThisSession || sessionSyncedUid !== user.uid;
                const shouldInspectRemote = isInitialLogin
                    || isFirstSyncOfSession
                    || remoteSettingsUpdatedAt > localSettingsUpdatedAt
                    || remoteEffectiveTabsUpdatedAt > localTabsUpdatedAt
                    || remotePresetsUpdatedAt > localPresetsUpdatedAt
                    || remoteHistoryUpdatedAt > 0
                    || remoteExtensionsUpdatedAt > 0
                    || remoteUserscriptsUpdatedAt > 0
                    || remoteVaultUpdatedAt > 0;

                if (shouldInspectRemote) {
                    beginRemoteApply();
                    appliedRemoteChanges = true;
                    try {
                        let remoteSettings = null;
                        if ((syncCategories?.settings !== false) && existingData.settings?.encrypted) {
                            try {
                                remoteSettings = await decryptData(existingData.settings.encrypted, masterPassword);
                            } catch (_) {}
                        }

                        let remotePresetsPayload = null;
                        if ((syncCategories?.settings !== false) && existingData.presets?.encrypted) {
                            try {
                                remotePresetsPayload = await decryptData(existingData.presets.encrypted, masterPassword);
                            } catch (_) {}
                        }

                        // 0a. Settings LWW pull (unconditional on initial login, otherwise when remote is newer and local isn't dirty)
                        if (!isInitialLogin && localSettingsUpdatedAt > remoteSettingsUpdatedAt) {
                            localSettingsDirty = true;
                        }
                        if (
                            syncCategories?.settings !== false &&
                            remoteSettings &&
                            typeof remoteSettings === 'object' &&
                            shouldApplyRemoteSettings({
                                isInitialLogin,
                                isFirstSyncOfSession,
                                localSettingsDirty,
                                localSettingsUpdatedAt,
                                remoteSettingsUpdatedAt
                            })
                        ) {
                            applyRemoteSettingsToUIStore(remoteSettings, remoteSettingsUpdatedAt, { forceApply: isInitialLogin });
                            pulledRemoteSettings = true;
                            lastSyncedSignatures.settings = JSON.stringify(
                                buildSyncedSettingsPayload(useUIStore.getState(), useTabStore.getState(), useVaultStore.getState(), useAIStore.getState(), getLocalDeletedPresetIds())
                            );
                        }

                        // 0b. Presets non-destructive union merge + activePresetId timestamp check (unconditional on initial login)
                        if (syncCategories?.settings !== false && (remotePresetsPayload || remoteSettings)) {
                            const uiBeforePresets = useUIStore.getState();
                            const remoteCustomPresets = Array.isArray(remotePresetsPayload?.customPresets)
                                ? remotePresetsPayload.customPresets
                                : (Array.isArray(remoteSettings?._syncCustomPresets) ? remoteSettings._syncCustomPresets : []);
                            const remoteOverrides = (remotePresetsPayload?.presetOverrides && typeof remotePresetsPayload.presetOverrides === 'object')
                                ? remotePresetsPayload.presetOverrides
                                : ((remoteSettings?._syncPresetOverrides && typeof remoteSettings._syncPresetOverrides === 'object') ? remoteSettings._syncPresetOverrides : {});
                            const remoteActivePresetId = remotePresetsPayload?.activePresetId
                                || remoteSettings?._syncActivePresetId
                                || remoteSettings?._syncActivePreset
                                || '';
                            const remoteDeletedPresetIds = remotePresetsPayload?.deletedPresetIds
                                || remoteSettings?._syncDeletedPresetIds
                                || null;

                            const mergedPresets = mergePresetsAndOverrides({
                                localCustomPresets: uiBeforePresets.customPresets || [],
                                remoteCustomPresets,
                                localOverrides: uiBeforePresets.presetOverrides || {},
                                remoteOverrides,
                                localActivePresetId: uiBeforePresets.activePresetId || uiBeforePresets.activePreset || 'default',
                                remoteActivePresetId,
                                remoteDeletedPresetIds,
                                remotePresetsUpdatedAtMs: remotePresetsUpdatedAt,
                                localPresetsUpdatedAtMs: isInitialLogin ? 0 : localPresetsUpdatedAt,
                                localPresetsDirty: isInitialLogin ? false : localPresetsDirty
                            });
                            applyRemotePresetsToUIStore(mergedPresets, remotePresetsUpdatedAt, {
                                adoptRemoteTimestamp: isInitialLogin || (remotePresetsUpdatedAt > localPresetsUpdatedAt && !localPresetsDirty)
                            });
                        }

                        // 0c. Vault pull: merge only when unlocked; never unlock silently on periodic sync
                        if (syncCategories?.vault !== false && (existingData.vault?.encrypted || existingData.vaultDeletedIds?.encrypted)) {
                            try {
                                const remoteVaultRaw = existingData.vault?.encrypted
                                    ? await decryptData(existingData.vault.encrypted, masterPassword)
                                    : [];
                                const extractedRemoteVault = Array.isArray(remoteVaultRaw)
                                    ? remoteVaultRaw
                                    : (Array.isArray(remoteVaultRaw?.items) ? remoteVaultRaw.items : []);
                                const cleanRemoteVault = extractedRemoteVault.filter(item => item && !isRawCiphertextString(item.password));

                                let remoteTombstones = null;
                                if (existingData.vaultDeletedIds?.encrypted) {
                                    remoteTombstones = await decryptData(existingData.vaultDeletedIds.encrypted, masterPassword);
                                } else if (existingData.vaultDeletedIds && typeof existingData.vaultDeletedIds === 'object') {
                                    remoteTombstones = existingData.vaultDeletedIds;
                                }
                                const embeddedTombstones = (!Array.isArray(remoteVaultRaw) && remoteVaultRaw?.deletedIds)
                                    ? { deletedIds: remoteVaultRaw.deletedIds, deletedKeys: remoteVaultRaw.deletedKeys || {} }
                                    : null;
                                const combinedRemoteTombstones = mergeVaultTombstones(embeddedTombstones, remoteTombstones);
                                const mergedVaultDeletedIds = mergeVaultTombstones(getLocalVaultTombstones(), combinedRemoteTombstones);
                                const hasTombstones = Object.keys(mergedVaultDeletedIds.deletedIds).length > 0
                                    || Object.keys(mergedVaultDeletedIds.deletedKeys).length > 0;

                                const vaultNow = useVaultStore.getState();
                                if (vaultNow.isUnlocked) {
                                    if (cleanRemoteVault.length > 0 || hasTombstones) {
                                        await get().mergeRemoteVault(cleanRemoteVault, masterPassword, mergedVaultDeletedIds);
                                    }
                                } else if (cleanRemoteVault.length > 0) {
                                    // Keep QVault locked after login/sync; stash decrypted backup in RAM so unlocking QVault merges it immediately
                                    useVaultStore.setState({
                                        cloudVaultBackup: cleanRemoteVault,
                                        ...(vaultNow.vaultItemCount === 0 ? { vaultItemCount: cleanRemoteVault.length } : {})
                                    });
                                }
                            } catch (_) {}
                        }

                        // 0d. Remote devices tabs + shared pinnedTabs / customSpaces / spaceOrder pull
                        if (syncCategories?.tabs !== false) {
                            let remoteDevicesCount = 0;
                            try {
                                const remoteAliases = getEffectiveRemoteAliases(existingData);
                                const ownRemoteAlias = typeof remoteAliases[currentDeviceId] === 'string' ? remoteAliases[currentDeviceId].trim() : '';
                                if (ownRemoteAlias) {
                                    try { localStorage.setItem('qbrowse_custom_device_name', ownRemoteAlias); } catch (_) {}
                                    set({ deviceAliases: remoteAliases, deviceName: ownRemoteAlias });
                                } else {
                                    set({ deviceAliases: remoteAliases });
                                }
                                const remoteDevices = await parseRemoteDevicesFromSnapshot(existingData, masterPassword, currentDeviceId);
                                remoteDevicesCount = remoteDevices.length;
                                set({ remoteDeviceTabs: remoteDevices });
                                const aggregatedPrivate = [];
                                const aggregatedWork = [];
                                const aggregatedCustom = {};
                                remoteDevices.forEach(dev => {
                                    (dev.tabs || []).forEach(t => {
                                        if (t.spaceId === 'work') aggregatedWork.push(t);
                                        else if (t.spaceId && t.spaceId !== 'personal') {
                                            if (!aggregatedCustom[t.spaceId]) aggregatedCustom[t.spaceId] = [];
                                            aggregatedCustom[t.spaceId].push(t);
                                        } else {
                                            aggregatedPrivate.push(t);
                                        }
                                    });
                                });
                                useTabStore.getState().setCloudTabs({
                                    privateTabs: aggregatedPrivate,
                                    workTabs: aggregatedWork,
                                    customSpaceTabs: aggregatedCustom
                                });
                            } catch (_) {}

                            let remoteTabsData = null;
                            if (existingData.tabs?.encrypted) {
                                try {
                                    remoteTabsData = await decryptData(existingData.tabs.encrypted, masterPassword);
                                } catch (_) {}
                            }
                            let remotePinnedList = undefined;
                            if (existingData.pinnedTabs?.encrypted) {
                                try {
                                    const decPinned = await decryptData(existingData.pinnedTabs.encrypted, masterPassword);
                                    if (Array.isArray(decPinned)) {
                                        remotePinnedList = decPinned;
                                    }
                                } catch (_) {}
                            }
                            if (remotePinnedList === undefined && remoteTabsData && Array.isArray(remoteTabsData.pinnedTabs)) {
                                remotePinnedList = remoteTabsData.pinnedTabs;
                            }

                            const shouldApplyRemoteTabsMeta = isInitialLogin || (
                                !localTabsDirty && (
                                    remoteEffectiveTabsUpdatedAt > localTabsUpdatedAt ||
                                    (isFirstSyncOfSession && localTabsUpdatedAt === 0 && remoteEffectiveTabsUpdatedAt === 0)
                                )
                            );
                            if (shouldApplyRemoteTabsMeta && (remoteTabsData || remotePinnedList !== undefined)) {
                                applyRemoteTabsMetaToStores(remoteTabsData, {
                                    pinnedTabsOverride: remotePinnedList,
                                    remoteTabsUpdatedAtMs: remoteEffectiveTabsUpdatedAt,
                                    adoptRemoteTimestamp: isInitialLogin || (remoteEffectiveTabsUpdatedAt > localTabsUpdatedAt)
                                });
                            }
                            // Note: Open tabs from other devices are exposed via remoteDeviceTabs / cloudTabs
                            // in the "Tabs from Other Devices" restore section rather than auto-opening during sync.
                        }

                        // 0e. History union merge
                        if (syncCategories?.history !== false && existingData.history?.encrypted) {
                            try {
                                const remoteHistoryRaw = await decryptData(existingData.history.encrypted, masterPassword);
                                if (Array.isArray(remoteHistoryRaw)) {
                                    pulledRemoteHistory = normalizeRemoteHistoryItems(remoteHistoryRaw);
                                    useHistoryStore.getState().mergeRemoteHistory(pulledRemoteHistory);
                                }
                            } catch (_) {}
                        }

                        // 0f. Extensions sync pull (skip if local extensions were modified/removed more recently)
                        if (syncCategories?.extensions !== false && existingData.extensions?.encrypted) {
                            try {
                                const localExtUpdatedAt = (() => {
                                    try { return Number(localStorage.getItem('qbrowse_extensions_updated_at')) || 0; } catch (_) { return 0; }
                                })();
                                if (!remoteExtensionsUpdatedAt || remoteExtensionsUpdatedAt >= localExtUpdatedAt) {
                                    const remoteExtensions = await decryptData(existingData.extensions.encrypted, masterPassword);
                                    if (Array.isArray(remoteExtensions)) {
                                        await useExtensionStore.getState().reconcileSyncedExtensions?.(remoteExtensions, undefined, remoteExtensionsUpdatedAt);
                                    }
                                }
                            } catch (_) {}
                        }

                        // 0f-2. Userscripts sync pull
                        if (syncCategories?.userscripts !== false && existingData.userscripts?.encrypted) {
                            try {
                                const remoteScripts = await decryptData(existingData.userscripts.encrypted, masterPassword);
                                if (Array.isArray(remoteScripts)) {
                                    await useUserscriptStore.getState().reconcileSyncedUserscripts?.(remoteScripts);
                                }
                            } catch (_) {}
                        }

                        // 0g. Annotations / Highlights & Notes pull
                        if ((syncCategories?.settings !== false || syncCategories?.history !== false) && existingData.annotations?.encrypted) {
                            try {
                                const remoteAnnotations = await decryptData(existingData.annotations.encrypted, masterPassword);
                                if (Array.isArray(remoteAnnotations)) {
                                    useAnnotationStore.getState().mergeRemoteAnnotations?.(remoteAnnotations);
                                }
                            } catch (_) {}
                        }

                        // 0h. Installed PWAs sync pull (prompt user before installing missing web apps)
                        if (existingData.pwas?.encrypted) {
                            try {
                                const remotePwas = await decryptData(existingData.pwas.encrypted, masterPassword);
                                if (Array.isArray(remotePwas)) {
                                    const pwaStore = usePwaStore.getState();
                                    const missing = diffSyncedPwas(remotePwas, pwaStore.installedPwas, pwaStore.getDismissedSyncedPwaIds?.());
                                    if (missing.length > 0) {
                                        pwaStore.setPendingSyncedPwas?.(missing);
                                    }
                                }
                            } catch (_) {}
                        }
                    } finally {
                        endRemoteApply(0);
                    }
                }
            }

            // 1. Sync Settings & Presets
            if (syncCategories?.settings !== false) {
                const uiState = useUIStore.getState();
                const tabState = useTabStore.getState();
                const vaultState = useVaultStore.getState();
                const aiState = useAIStore.getState();
                const deletedPresetIds = getLocalDeletedPresetIds();
                const uiSettings = buildSyncedSettingsPayload(uiState, tabState, vaultState, aiState, deletedPresetIds);

                const settingsSig = JSON.stringify(uiSettings);
                totalItems += Object.keys(uiSettings).length;
                const cloudHasSettings = Boolean(existingData?.settings?.encrypted);
                if (!pulledRemoteSettings && (!cloudHasSettings || localSettingsDirty || settingsSig !== lastSyncedSignatures.settings)) {
                    const encrypted = await encryptData(uiSettings, masterPassword);
                    rootBatchUpdate.settings = { encrypted, updatedAt: nowIso };
                    updatedSigs.settings = settingsSig;
                }

                const presetsPayload = {
                    customPresets: uiState.customPresets || [],
                    presetOverrides: uiState.presetOverrides || {},
                    activePresetId: uiState.activePresetId || uiState.activePreset || 'default',
                    deletedPresetIds
                };
                const presetsSig = JSON.stringify(presetsPayload);
                if (!silent || presetsSig !== lastSyncedSignatures.presets) {
                    const encryptedPresets = await encryptData(presetsPayload, masterPassword);
                    rootBatchUpdate.presets = { encrypted: encryptedPresets, updatedAt: nowIso };
                    updatedSigs.presets = presetsSig;
                }
            }

            // 2. Sync Vault (Passwords, Passkeys, Cards, Addresses & Notes)
            if (syncCategories?.vault !== false && useVaultStore.getState().isUnlocked === true) {
                const vaultItems = await readLocalVaultForBackup(masterPassword);
                const vaultTombstones = getLocalVaultTombstones();
                const cleanVault = (vaultItems || []).filter(item => item && !isRawCiphertextString(item.password));
                const vaultSig = JSON.stringify({
                    items: cleanVault.map(v => ({
                        id: v.id,
                        u: v.username,
                        url: v.url,
                        p: v.password,
                        t: v.title,
                        it: v.itemType || v.type || 'login',
                        n: v.notes || '',
                        ts: v.totpSecret || null,
                        pk: v.passkeyData || null,
                        cd: v.cardData || null,
                        ad: v.addressData || null,
                        up: v.updatedAt
                    })),
                    tombstones: vaultTombstones
                });
                totalItems += cleanVault.length;
                if (!silent || vaultSig !== lastSyncedSignatures.vault) {
                    const encrypted = await encryptData(cleanVault, masterPassword);
                    rootBatchUpdate.vault = { encrypted, updatedAt: nowIso };
                    rootBatchUpdate.vaultDeletedIds = {
                        encrypted: await encryptData(vaultTombstones, masterPassword),
                        updatedAt: nowIso
                    };
                    updatedSigs.vault = vaultSig;
                }
            }

            // 3. Sync Tabs & Pinned Apps (Personal, Work & Custom Spaces)
            if (syncCategories?.tabs !== false) {
                const uiState = useUIStore.getState();
                const tabState = useTabStore.getState();
                const formatTab = (t) => ({
                    id: t.id,
                    title: getCleanTabTitle(t),
                    url: t.url,
                    folderId: t.folderId || null,
                    lastActiveAt: t.lastActiveAt || Date.now()
                });
                const formatSigTab = (t) => ({
                    id: t.id,
                    title: getCleanTabTitle(t),
                    url: t.url,
                    folderId: t.folderId || null
                });

                const validPrivateTabs = (tabState.privateTabs || [])
                    .filter(isValidSyncTab)
                    .map(formatTab);
                const validWorkTabs = (tabState.workTabs || [])
                    .filter(isValidSyncTab)
                    .map(formatTab);
                const validCustomSpaceTabs = {};
                const sigCustomSpaceTabs = {};
                Object.entries(tabState.customSpaceTabs || {}).forEach(([sId, list]) => {
                    const filtered = (list || []).filter(isValidSyncTab);
                    if (filtered.length > 0) {
                        validCustomSpaceTabs[sId] = filtered.map(formatTab);
                        sigCustomSpaceTabs[sId] = filtered.map(formatSigTab);
                    }
                });
                const pinnedTabsList = Array.isArray(tabState.pinnedTabs)
                    ? tabState.pinnedTabs.map(p => ({ ...p }))
                    : [];

                // Build space lookup map to preserve custom workspace names (customSpaces lives in useUIStore)
                const customSpacesList = getEffectiveCustomSpaces(uiState, tabState);
                const spaceOrderList = getEffectiveSpaceOrder(uiState, tabState);
                const spaceNameMap = { personal: 'Personal', work: 'Work' };
                customSpacesList.forEach(s => {
                    if (s && s.id) spaceNameMap[s.id] = s.name || s.id;
                });

                // Flat tabs list across all spaces with preserved space labels
                const flatTabsList = [
                    ...validPrivateTabs.map(t => ({ ...t, spaceId: 'personal', spaceName: 'Personal' })),
                    ...validWorkTabs.map(t => ({ ...t, spaceId: 'work', spaceName: 'Work' })),
                    ...Object.entries(validCustomSpaceTabs).flatMap(([sId, list]) => {
                        const sName = spaceNameMap[sId] || sId;
                        return (list || []).map(t => ({ ...t, spaceId: sId, spaceName: sName }));
                    })
                ];

                const hostInfo = getDeviceInfo();
                const currentDeviceName = getDeviceName();
                const syncTimestampMs = Date.now();

                const foldersList = Array.isArray(tabState.folders) ? tabState.folders : [];
                const tabsPayload = {
                    privateTabs: validPrivateTabs,
                    workTabs: validWorkTabs,
                    customSpaceTabs: validCustomSpaceTabs,
                    tabs: flatTabsList,
                    pinnedTabs: pinnedTabsList,
                    folders: foldersList,
                    customSpaces: customSpacesList,
                    spaceOrder: spaceOrderList,
                    deviceId: currentDeviceId,
                    deviceName: currentDeviceName,
                    platform: hostInfo.platform,
                    osLabel: hostInfo.osLabel,
                    hostname: hostInfo.hostname,
                    deviceType: 'desktop',
                    appVersion: hostInfo.appVersion,
                    lastSynced: syncTimestampMs
                };
                const tabsSig = JSON.stringify({
                    priv: (tabState.privateTabs || []).filter(isValidSyncTab).map(formatSigTab),
                    work: (tabState.workTabs || []).filter(isValidSyncTab).map(formatSigTab),
                    custom: sigCustomSpaceTabs,
                    pins: pinnedTabsList,
                    folders: foldersList,
                    customSpaces: customSpacesList,
                    spaceOrder: spaceOrderList,
                    devName: currentDeviceName
                });

                totalItems += (tabsPayload.privateTabs.length + tabsPayload.workTabs.length + pinnedTabsList.length);

                const hasOwnDeviceEntry = Boolean(existingData?.devices?.[currentDeviceId]?.platform);
                if (!silent || tabsSig !== lastSyncedSignatures.tabs || !hasOwnDeviceEntry) {
                    const encryptedTabs = await encryptData(tabsPayload, masterPassword);
                    rootBatchUpdate.tabs = { encrypted: encryptedTabs, updatedAt: nowIso };

                    // Preserve existing remote device entries alongside this device's entry (skip recently removed)
                    const preservedDevices = {};
                    const existingMerged = {
                        ...(existingData?.devices && typeof existingData.devices === 'object' ? existingData.devices : {}),
                        ...(existingData?.deviceTabs && typeof existingData.deviceTabs === 'object' ? existingData.deviceTabs : {})
                    };
                    Object.entries(existingMerged).forEach(([k, v]) => {
                        if (!isDeviceRecentlyRemoved(k)) preservedDevices[k] = v;
                    });
                    for (const remDev of (get().remoteDeviceTabs || [])) {
                        if (!remDev || !remDev.deviceId || remDev.deviceId === currentDeviceId || preservedDevices[remDev.deviceId] || isDeviceRecentlyRemoved(remDev.deviceId)) {
                            continue;
                        }
                        try {
                            const remEncrypted = await encryptData({
                                deviceId: remDev.deviceId,
                                deviceName: remDev.rawDeviceName || remDev.deviceName || 'Remote Device',
                                platform: remDev.platform || 'unknown',
                                osLabel: remDev.osLabel || getPlatformDisplayLabel(remDev.platform),
                                hostname: remDev.hostname || '',
                                deviceType: remDev.deviceType || 'desktop',
                                appVersion: remDev.appVersion || '',
                                lastSynced: remDev.lastSynced || syncTimestampMs,
                                tabs: Array.isArray(remDev.tabs) ? remDev.tabs : []
                            }, masterPassword);
                            preservedDevices[remDev.deviceId] = {
                                deviceId: remDev.deviceId,
                                deviceName: remDev.rawDeviceName || remDev.deviceName || 'Remote Device',
                                platform: remDev.platform || 'unknown',
                                osLabel: remDev.osLabel || getPlatformDisplayLabel(remDev.platform),
                                hostname: remDev.hostname || '',
                                deviceType: remDev.deviceType || 'desktop',
                                appVersion: remDev.appVersion || '',
                                lastSynced: remDev.lastSynced || syncTimestampMs,
                                encrypted: remEncrypted,
                                updatedAt: nowIso
                            };
                        } catch (_) {}
                    }

                    // Per-device payload prevents cross-device overwrites
                    const deviceEntry = {
                        deviceId: currentDeviceId,
                        deviceName: currentDeviceName,
                        platform: hostInfo.platform,
                        osLabel: hostInfo.osLabel,
                        hostname: hostInfo.hostname,
                        deviceType: 'desktop',
                        appVersion: hostInfo.appVersion,
                        lastSynced: syncTimestampMs,
                        encrypted: encryptedTabs,
                        updatedAt: nowIso
                    };
                    const mergedDevicesMap = {
                        ...preservedDevices,
                        [currentDeviceId]: deviceEntry
                    };
                    rootBatchUpdate.devices = mergedDevicesMap;
                    rootBatchUpdate.deviceTabs = mergedDevicesMap;
                    rootBatchUpdate.lastSyncDeviceId = currentDeviceId;
                    updatedSigs.tabs = tabsSig;
                }

                // Always sync pinnedTabs (including empty array [] when all tabs are unpinned)
                const pinsSig = JSON.stringify(pinnedTabsList);
                if (!silent || pinsSig !== lastSyncedSignatures.pinnedTabs) {
                    const encryptedPins = await encryptData(pinnedTabsList, masterPassword);
                    rootBatchUpdate.pinnedTabs = { encrypted: encryptedPins, updatedAt: nowIso };
                    updatedSigs.pinnedTabs = pinsSig;
                }
            }

            // 4. Sync History & Bookmarks (limited to 200 items to keep document lightweight)
            if (syncCategories?.history !== false) {
                const localHistoryList = useHistoryStore.getState().history || [];
                const historyPayload = mergeHistoryLists(localHistoryList, pulledRemoteHistory, 200);
                const historySig = JSON.stringify(historyPayload.map(h => `${h.url}|${h.lastVisit || h.timestamp || ''}|${h.visits || h.visitCount || 1}`));
                totalItems += historyPayload.length;
                if (!silent || historySig !== lastSyncedSignatures.history) {
                    const encryptedHistory = await encryptData(historyPayload, masterPassword);
                    rootBatchUpdate.history = { encrypted: encryptedHistory, updatedAt: nowIso };
                    updatedSigs.history = historySig;
                }
            }

            // 5. Sync CWS Extensions
            if (syncCategories?.extensions !== false) {
                const extensionsPayload = buildSyncedExtensionsPayload();
                const extensionsSig = JSON.stringify(extensionsPayload.map(e => `${e.id}|${e.enabled ? 1 : 0}|${e.pinned ? 1 : 0}|${e.version || ''}`));
                totalItems += extensionsPayload.length;
                if (!silent || extensionsSig !== lastSyncedSignatures.extensions) {
                    const encryptedExtensions = await encryptData(extensionsPayload, masterPassword);
                    rootBatchUpdate.extensions = { encrypted: encryptedExtensions, updatedAt: nowIso };
                    updatedSigs.extensions = extensionsSig;
                }
            }

            // 5b. Sync Built-in Userscripts
            if (syncCategories?.userscripts !== false) {
                const userscriptsPayload = buildSyncedUserscriptsPayload();
                const userscriptsSig = JSON.stringify(userscriptsPayload.map(s => `${s.id}|${s.enabled ? 1 : 0}|${s.updatedAt || 0}|${s.code.length}`));
                totalItems += userscriptsPayload.length;
                if (!silent || userscriptsSig !== lastSyncedSignatures.userscripts) {
                    const encryptedUserscripts = await encryptData(userscriptsPayload, masterPassword);
                    rootBatchUpdate.userscripts = { encrypted: encryptedUserscripts, updatedAt: nowIso };
                    updatedSigs.userscripts = userscriptsSig;
                }
            }

            // 6. Sync Annotations (Highlights & Web Notes)
            if (syncCategories?.settings !== false || syncCategories?.history !== false) {
                const annotationsPayload = buildSanitizedAnnotationsPayload();
                const annotationsSig = JSON.stringify(annotationsPayload.map(a => `${a.id}|${a.updatedAt || ''}|${a.color || ''}|${a.note || ''}`));
                totalItems += annotationsPayload.length;
                if (!silent || annotationsSig !== lastSyncedSignatures.annotations) {
                    const encryptedAnnotations = await encryptData(annotationsPayload, masterPassword);
                    rootBatchUpdate.annotations = { encrypted: encryptedAnnotations, updatedAt: nowIso };
                    updatedSigs.annotations = annotationsSig;
                }
            }

            // 7. Sync Profile (username, statusQuote, avatarPreset, customAvatarUrl)
            try {
                if (existingData?.profile?.encrypted) {
                    const remoteProfile = await decryptData(existingData.profile.encrypted, masterPassword);
                    applyRemoteProfileToLocal(remoteProfile, parseTimestampMs(existingData.profile?.updatedAt));
                }
                const localProf = getLocalProfileSyncPayload();
                const profSig = JSON.stringify({
                    u: localProf.username,
                    q: localProf.statusQuote,
                    a: localProf.avatarPreset,
                    url: localProf.customAvatarUrl
                });
                if (!silent || profSig !== lastSyncedSignatures.profile) {
                    const encryptedProf = await encryptData(localProf, masterPassword);
                    rootBatchUpdate.profile = { encrypted: encryptedProf, updatedAt: nowIso };
                    updatedSigs.profile = profSig;
                }
            } catch (_) {}

            // 8. Sync Installed PWAs metadata (other desktops prompt before installing)
            try {
                const localPwas = (usePwaStore.getState().installedPwas || [])
                    .filter((p) => p && p.startUrl)
                    .map((p) => ({
                        id: String(p.id || p.origin || p.startUrl),
                        name: p.name || p.shortName || '',
                        shortName: p.shortName || p.name || '',
                        startUrl: p.startUrl,
                        origin: p.origin || '',
                        scope: p.scope || '',
                        manifestUrl: p.manifestUrl || '',
                        iconUrl: p.iconUrl || '',
                        themeColor: p.themeColor || '',
                        backgroundColor: p.backgroundColor || '',
                        space: p.space || 'personal'
                    }))
                    .sort((a, b) => a.id.localeCompare(b.id));
                const pwasSig = JSON.stringify(localPwas);
                if ((!silent && localPwas.length > 0) || (localPwas.length > 0 && pwasSig !== lastSyncedSignatures.pwas)) {
                    const encryptedPwas = await encryptData(localPwas, masterPassword);
                    rootBatchUpdate.pwas = { encrypted: encryptedPwas, updatedAt: nowIso };
                    updatedSigs.pwas = pwasSig;
                }
            } catch (_) {}

            const changedCategoryKeys = Object.keys(rootBatchUpdate);
            if (changedCategoryKeys.length > 0) {
                lastLocalWriteIso = nowIso;
                rootBatchUpdate.lastSync = nowIso;
                rootBatchUpdate.lastSyncDeviceId = currentDeviceId;
                rootBatchUpdate.userAgent = navigator.userAgent;

                try {
                    await setDoc(rootRef, rootBatchUpdate, { merge: true });
                } catch(writeErr) {
                    if (writeErr?.message && writeErr.message.includes('exceeds the maximum allowed size')) {
                        await healBloatedRootDocument(user.uid);
                        await setDoc(rootRef, rootBatchUpdate, { merge: true });
                    } else {
                        lastLocalWriteIso = prevLastLocalWriteIso;
                        throw writeErr;
                    }
                }

                Object.assign(lastSyncedSignatures, updatedSigs);
                if (rootBatchUpdate.settings && (localSettingsDirty || !startSettingsTsRaw || !silent)) {
                    try {
                        localStorage.setItem(SETTINGS_UPDATED_AT_KEY, String(nowMs));
                    } catch (_) {}
                }
                if ((rootBatchUpdate.pinnedTabs || rootBatchUpdate.tabs) && (localTabsDirty || !startTabsTsRaw || !silent)) {
                    try {
                        localStorage.setItem(TABS_UPDATED_AT_KEY, String(nowMs));
                    } catch (_) {}
                }
                if (rootBatchUpdate.presets && (localPresetsDirty || !startPresetsTsRaw || !silent)) {
                    try {
                        localStorage.setItem(PRESETS_UPDATED_AT_KEY, String(nowMs));
                    } catch (_) {}
                }
            }

            hasSyncedThisSession = true;
            sessionSyncedUid = user.uid;

            // Clear dirty flags only if no newer local edits landed while syncNow was awaiting I/O
            try {
                const endSettingsTs = localStorage.getItem(SETTINGS_UPDATED_AT_KEY);
                if (!localSettingsDirty || endSettingsTs === startSettingsTsRaw || endSettingsTs === String(nowMs)) {
                    localSettingsDirty = false;
                }
                const endTabsTs = localStorage.getItem(TABS_UPDATED_AT_KEY);
                if (!localTabsDirty || endTabsTs === startTabsTsRaw || endTabsTs === String(nowMs)) {
                    localTabsDirty = false;
                }
                const endPresetsTs = localStorage.getItem(PRESETS_UPDATED_AT_KEY);
                if (!localPresetsDirty || endPresetsTs === startPresetsTsRaw || endPresetsTs === String(nowMs)) {
                    localPresetsDirty = false;
                }
            } catch (_) {
                localSettingsDirty = false;
                localTabsDirty = false;
                localPresetsDirty = false;
            }
            if (appliedRemoteChanges) {
                refreshObservedWatcherSignatures();
            }

            const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
            localStorage.setItem('qbrowse_last_sync', nowTime);
            set({ isSyncing: false, syncStatus: 'synced', lastSyncTime: nowTime, syncedItemsCount: totalItems, authError: null });
            if (!silent) {
                useUIStore.getState().showToast(t('stores.sync.cloudSyncComplete', { count: totalItems }, `Cloud Sync Complete! (${totalItems} items encrypted)`));
            }
        } catch(e) {
            lastLocalWriteIso = prevLastLocalWriteIso;
            console.warn("[Sync] syncNow notice:", e);
            set({ 
                isSyncing: false, 
                syncStatus: 'offline', 
                authError: null 
            });
            if (!silent) {
                useUIStore.getState().showToast(t('stores.sync.cloudSyncPausedSavedLocal', "Cloud sync paused. Changes saved locally."));
            }
        }
    },

    sendTabToDevices: async (tabOverride = null, targetDevice = null) => {
        const { user, masterPassword } = get();
        if (!user || !masterPassword) {
            useUIStore.getState().showToast('Sign in to QSync with your passphrase to send tabs');
            return false;
        }
        const route = resolvePushWriteTarget(targetDevice);
        if (route.mode === 'invalid') {
            useUIStore.getState().showToast('Could not identify target device — please refresh Connected Devices');
            return false;
        }
        const tabState = useTabStore.getState();
        const activeList = typeof tabState.getActiveList === 'function' ? (tabState.getActiveList() || []) : [];
        const activeId = tabState.activeTabId;
        const allTabs = [
            ...(tabState.privateTabs || []),
            ...(tabState.workTabs || []),
            ...Object.values(tabState.customSpaceTabs || {}).flat()
        ];
        const targetTab = tabOverride
            || (typeof tabState.getActiveTab === 'function' ? tabState.getActiveTab() : null)
            || activeList.find(t => t && t.active && !t.isClosing)
            || allTabs.find(t => t && t.active && !t.isClosing)
            || allTabs.find(t => t && t.id === activeId);
        const targetUrl = String(targetTab?.url || '').trim();
        if (!targetUrl || !/^https?:\/\//i.test(targetUrl)) {
            useUIStore.getState().showToast('Open a web page to send it to your other devices');
            return false;
        }
        try {
            const nowMs = Date.now();
            const nowIso = new Date(nowMs).toISOString();
            const currentDeviceId = getOrCreateDeviceId();
            const spaceId = tabState.activeSpace === 'work' ? 'work' : 'personal';
            const payload = {
                tabs: [{
                    id: `push_${nowMs}`,
                    title: getCleanTabTitle(targetTab) || targetUrl,
                    url: targetUrl,
                    spaceId
                }],
                deviceName: getDeviceName(),
                fromPlatform: getDeviceInfo().platform,
                fromDeviceId: currentDeviceId,
                targetDeviceId: route.targetDeviceId,
                targetDeviceName: route.mode === 'device' ? (targetDevice?.deviceName || null) : null,
                lastSynced: nowMs
            };
            const encrypted = await encryptData(payload, masterPassword);
            if (route.mode === 'device') {
                await setDoc(doc(db, 'users', user.uid), {
                    deviceInbox: {
                        [route.targetDeviceId]: { updatedAt: nowIso, encrypted }
                    },
                    lastSync: nowIso,
                    lastSyncDeviceId: currentDeviceId
                }, { merge: true });
            } else {
                await setDoc(doc(db, 'users', user.uid), {
                    pushedTabs: { updatedAt: nowIso, encrypted },
                    lastSync: nowIso,
                    lastSyncDeviceId: currentDeviceId
                }, { merge: true });
            }
            const destLabel = route.mode === 'device'
                ? (targetDevice?.deviceName || route.targetDeviceId)
                : 'all QBrowse devices';
            useUIStore.getState().showToast(`Sent tab to ${destLabel}`);
            return true;
        } catch (e) {
            console.warn('[Sync] sendTabToDevices error:', e);
            useUIStore.getState().showToast('Failed to send tab');
            return false;
        }
    },

    setCurrentDeviceName: async (rawName) => {
        const cleaned = String(rawName || '').trim().slice(0, 60);
        const currentDeviceId = getOrCreateDeviceId();
        try {
            if (cleaned) {
                localStorage.setItem('qbrowse_custom_device_name', cleaned);
            } else {
                localStorage.removeItem('qbrowse_custom_device_name');
            }
        } catch (_) {}
        const resolvedName = cleaned || buildDefaultDeviceName(getDeviceInfo());
        const nextAliases = { ...(get().deviceAliases || {}) };
        if (cleaned) nextAliases[currentDeviceId] = cleaned;
        else delete nextAliases[currentDeviceId];
        set({ deviceName: resolvedName, deviceAliases: nextAliases });

        const { user } = get();
        if (user) {
            try {
                const docRef = doc(db, 'users', user.uid);
                await updateDoc(docRef, {
                    [`deviceAliases.${currentDeviceId}`]: cleaned ? cleaned : deleteField(),
                    [`devices.${currentDeviceId}.deviceName`]: resolvedName,
                    [`deviceTabs.${currentDeviceId}.deviceName`]: resolvedName
                }).catch(async () => {
                    const patch = {
                        deviceAliases: cleaned ? { [currentDeviceId]: cleaned } : {},
                        devices: { [currentDeviceId]: { deviceName: resolvedName, deviceId: currentDeviceId, platform: getDeviceInfo().platform, osLabel: getDeviceInfo().osLabel, hostname: getDeviceInfo().hostname } }
                    };
                    await setDoc(docRef, patch, { merge: true });
                });
            } catch (e) {
                console.warn('[Sync] setCurrentDeviceName remote update notice:', e);
            }
        }
        useUIStore.getState().showToast(cleaned ? `Renamed this device to "${resolvedName}"` : `Reset device name to "${resolvedName}"`);
        return resolvedName;
    },

    renameDevice: async (targetDeviceId, rawName) => {
        if (!targetDeviceId) return false;
        const currentDeviceId = getOrCreateDeviceId();
        if (targetDeviceId === currentDeviceId) {
            await get().setCurrentDeviceName(rawName);
            return true;
        }
        const cleaned = String(rawName || '').trim().slice(0, 60);
        const nextAliases = { ...(get().deviceAliases || {}) };
        if (cleaned) nextAliases[targetDeviceId] = cleaned;
        else delete nextAliases[targetDeviceId];
        const nextRemote = (get().remoteDeviceTabs || []).map(d => {
            if (!d || d.deviceId !== targetDeviceId) return d;
            const nextName = cleaned || d.rawDeviceName || 'QBrowse Device';
            return { ...d, deviceName: nextName };
        });
        set({ deviceAliases: nextAliases, remoteDeviceTabs: nextRemote });

        const { user } = get();
        if (user) {
            try {
                const docRef = doc(db, 'users', user.uid);
                await updateDoc(docRef, {
                    [`deviceAliases.${targetDeviceId}`]: cleaned ? cleaned : deleteField()
                }).catch(async () => {
                    if (cleaned) {
                        await setDoc(docRef, { deviceAliases: { [targetDeviceId]: cleaned } }, { merge: true });
                    }
                });
            } catch (e) {
                console.warn('[Sync] renameDevice remote update notice:', e);
            }
        }
        useUIStore.getState().showToast(cleaned ? `Renamed device to "${cleaned}"` : 'Reset device name to default');
        return true;
    },

    removeSyncedDevice: async (targetDeviceId) => {
        if (!targetDeviceId || targetDeviceId === getOrCreateDeviceId()) return false;
        markDeviceRecentlyRemoved(targetDeviceId);
        const target = (get().remoteDeviceTabs || []).find(d => d && d.deviceId === targetDeviceId);
        const nextRemote = (get().remoteDeviceTabs || []).filter(d => d && d.deviceId !== targetDeviceId);
        const nextAliases = { ...(get().deviceAliases || {}) };
        delete nextAliases[targetDeviceId];
        set({ remoteDeviceTabs: nextRemote, deviceAliases: nextAliases });

        const { user } = get();
        if (user) {
            try {
                const docRef = doc(db, 'users', user.uid);
                await updateDoc(docRef, {
                    [`devices.${targetDeviceId}`]: deleteField(),
                    [`deviceTabs.${targetDeviceId}`]: deleteField(),
                    [`deviceAliases.${targetDeviceId}`]: deleteField(),
                    [`deviceInbox.${targetDeviceId}`]: deleteField()
                });
            } catch (e) {
                console.warn('[Sync] removeSyncedDevice notice:', e);
            }
        }
        useUIStore.getState().showToast(`Removed ${target?.deviceName || 'device'} from QSync`);
        return true;
    },

    removeStaleDevices: async (maxAgeDays = 14) => {
        const cutoff = Date.now() - maxAgeDays * 24 * 60 * 60 * 1000;
        const stale = (get().remoteDeviceTabs || []).filter(d => d && d.deviceId && (d.lastSynced || 0) > 0 && d.lastSynced < cutoff);
        if (stale.length === 0) {
            useUIStore.getState().showToast('No stale devices found');
            return 0;
        }
        for (const dev of stale) {
            await get().removeSyncedDevice(dev.deviceId);
        }
        useUIStore.getState().showToast(`Removed ${stale.length} inactive device${stale.length === 1 ? '' : 's'}`);
        return stale.length;
    },

    // MANUAL BACKUP PUSH
    pushManualBackup: async (customLabel = '') => {
        const { user, masterPassword } = get();
        if (!user) {
            useUIStore.getState().showToast(t('stores.sync.signInToPushBackup', "Sign in to push a cloud backup"));
            return false;
        }
        if (!masterPassword) {
            useUIStore.getState().showToast(t('stores.sync.encryptionPassphraseRequired', "Encryption passphrase required"));
            return false;
        }

        const vaultBeforeBackup = useVaultStore.getState();
        if (vaultBeforeBackup.isInitialized && !vaultBeforeBackup.isUnlocked) {
            const errMsg = t('stores.sync.unlockVaultBeforeSnapshot', 'Please unlock QVault with your PIN or Master Password before creating a cloud snapshot.');
            useUIStore.getState().showToast(errMsg);
            throw new Error(errMsg);
        }

        set({ isCreatingBackup: true, authError: null });
        try {
            if (vaultUnlockSyncInFlight) {
                try { await vaultUnlockSyncInFlight; } catch (_) {}
            }

            // 1. Clean settings to avoid huge base64 wallpaper bloating payload
            const uiState = useUIStore.getState();
            const tabState = useTabStore.getState();
            const vaultState = useVaultStore.getState();
            const aiState = useAIStore.getState();
            const cleanSettings = buildSyncedSettingsPayload(uiState, tabState, vaultState, aiState);
            const cleanCustomSpaceTabs = {};
            Object.entries(tabState.customSpaceTabs || {}).forEach(([sId, list]) => {
                const filtered = (list || []).filter(isValidSyncTab).map(t => ({ ...t, title: getCleanTabTitle(t) }));
                if (filtered.length > 0) cleanCustomSpaceTabs[sId] = filtered;
            });

            // Read unlocked QVault items directly without triggering silent unlock
            let unlockedPasswords = [];
            if (useVaultStore.getState().isUnlocked) {
                if (window.electronAPI?.getPasswords) {
                    try {
                        const res = await window.electronAPI.getPasswords();
                        unlockedPasswords = Array.isArray(res) ? res : (useVaultStore.getState().passwords || []);
                    } catch (_) {
                        unlockedPasswords = useVaultStore.getState().passwords || [];
                    }
                } else {
                    unlockedPasswords = useVaultStore.getState().passwords || [];
                }
            }
            const cleanVaultList = (unlockedPasswords || []).filter(item => item && !isRawCiphertextString(item.password));

            // 2. Gather browser state (with safe bounds on history)
            const payload = {
                version: "1.3.5",
                createdAt: new Date().toISOString(),
                label: customLabel.trim() || `Manual Backup (${new Date().toLocaleDateString()} ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})`,
                settings: cleanSettings,
                vault: cleanVaultList,
                tabs: {
                    privateTabs: (tabState.privateTabs || [])
                        .filter(isValidSyncTab)
                        .map(t => ({ ...t, title: getCleanTabTitle(t) })),
                    workTabs: (tabState.workTabs || [])
                        .filter(isValidSyncTab)
                        .map(t => ({ ...t, title: getCleanTabTitle(t) })),
                    customSpaceTabs: cleanCustomSpaceTabs,
                    folders: Array.isArray(tabState.folders) ? tabState.folders : [],
                    customSpaces: getEffectiveCustomSpaces(uiState, tabState),
                    spaceOrder: getEffectiveSpaceOrder(uiState, tabState)
                },
                history: (useHistoryStore.getState().history || []).slice(0, 200),
                pinnedTabs: tabState.pinnedTabs || [],
                annotations: buildSanitizedAnnotationsPayload(),
                extensions: buildSyncedExtensionsPayload(),
                userscripts: buildSyncedUserscriptsPayload()
            };

            const customTabsCount = Object.values(cleanCustomSpaceTabs).reduce(
                (acc, list) => acc + (Array.isArray(list) ? list.length : 0),
                0
            );
            const totalTabsCount = (payload.tabs?.privateTabs?.length || 0)
                + (payload.tabs?.workTabs?.length || 0)
                + customTabsCount;

            // 3. Encrypt entire payload with AES-GCM
            const encrypted = await encryptData(payload, masterPassword);

            const backupId = `bk_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
            const fullBackupRecord = {
                id: backupId,
                label: payload.label,
                createdAt: payload.createdAt,
                stats: {
                    passwords: cleanVaultList.length,
                    tabs: totalTabsCount,
                    history: payload.history?.length || 0
                },
                encrypted
            };

            const backupMetadata = {
                id: backupId,
                label: payload.label,
                createdAt: payload.createdAt,
                stats: fullBackupRecord.stats
            };

            // 4. Save full backup to local storage & IndexedDB as an immediate offline safeguard
            try {
                const localBackups = JSON.parse(localStorage.getItem('qbrowse_local_backups') || '[]');
                const nextLocal = [fullBackupRecord, ...localBackups.filter(b => b.id !== backupId)].slice(0, 8);
                localStorage.setItem('qbrowse_local_backups', JSON.stringify(nextLocal));
            } catch(lsErr) {
                console.warn("[Sync] localStorage backup write notice:", lsErr);
            }
            try {
                localStorage.setItem(`qbrowse_backup_${backupId}`, JSON.stringify(fullBackupRecord));
            } catch (_) {}
            saveIndexedDBBackup(fullBackupRecord).catch(() => {});

            // 5. Save full encrypted backup to backups subcollection
            let subcollectionSaved = false;
            if (user) {
                try {
                    await setDoc(doc(db, 'users', user.uid, 'backups', backupId), fullBackupRecord);
                    subcollectionSaved = true;
                } catch(subErr) {
                    console.warn("[Sync] Subcollection backup write notice (falling back to root doc payload):", subErr);
                }
            }

            // 6. Save to user's root document (ensuring at least the newest 2 backups retain full encrypted payloads)
            let rootSaved = false;
            if (user) {
                const rootRef = doc(db, 'users', user.uid);
                let existingBackups = [];
                try {
                    const userSnap = await getDoc(rootRef);
                    if (userSnap.exists()) {
                        const rootData = userSnap.data() || {};
                        if (Array.isArray(rootData.manual_backups)) {
                            existingBackups = rootData.manual_backups;
                        }
                    }
                } catch(e) {}

                const allMerged = [
                    fullBackupRecord,
                    ...existingBackups.filter(b => b && b.id !== backupId)
                ].slice(0, 5);

                const updatedForRoot = allMerged.map((b, idx) => {
                    const enc = extractEncryptedPayload(b);
                    // Keep encrypted payload for top 2 backups, or all if subcollection wasn't saved
                    if (enc && (!subcollectionSaved || idx < 2)) {
                        return {
                            id: b.id,
                            label: b.label || 'Snapshot',
                            createdAt: b.createdAt || new Date().toISOString(),
                            stats: b.stats || {},
                            encrypted: enc
                        };
                    }
                    return {
                        id: b.id,
                        label: b.label || 'Snapshot',
                        createdAt: b.createdAt || new Date().toISOString(),
                        stats: b.stats || {}
                    };
                });

                try {
                    await setDoc(rootRef, { manual_backups: updatedForRoot }, { merge: true });
                    rootSaved = true;
                } catch(rootErr) {
                    console.warn("[Sync] Root doc backup save notice, attempting self-heal:", rootErr);
                    try {
                        await updateDoc(rootRef, { manual_backups: deleteField() });
                        await setDoc(rootRef, { manual_backups: updatedForRoot }, { merge: true });
                        rootSaved = true;
                    } catch(healErr) {
                        console.warn("[Sync] Root doc heal during backup notice:", healErr);
                    }
                }
            }

            const cloudSaved = subcollectionSaved || rootSaved;

            // In local Zustand state, keep fullBackupRecord available for instant restore
            const currentList = get().cloudBackups || [];
            const nextCloudList = [fullBackupRecord, ...currentList.filter(b => b.id !== backupId)].slice(0, 8);

            set(state => ({
                isCreatingBackup: false,
                cloudBackups: nextCloudList,
                syncStatus: cloudSaved ? 'synced' : 'offline'
            }));

            if (cloudSaved) {
                useUIStore.getState().showToast(t('stores.sync.snapshotPushedSuccess', { label: payload.label }, `Cloud Snapshot "${payload.label}" pushed successfully!`));
                return true;
            } else {
                useUIStore.getState().showToast(t('stores.sync.snapshotSavedOffline', "Snapshot saved to local storage (cloud sync offline)."));
                return true;
            }
        } catch(e) {
            console.warn("[Sync] pushManualBackup notice:", e);
            set({ 
                isCreatingBackup: false, 
                syncStatus: 'offline', 
                authError: null 
            });
            const errMsg = e?.message ? e.message.replace(/^Firebase:\s*/, '') : t('stores.sync.networkOrSizeIssue', "Network or size issue");
            useUIStore.getState().showToast(t('stores.sync.backupNotice', { error: errMsg }, `Backup notice: ${errMsg}`));
            return false;
        }
    },

    // Fetch existing manual backups
    fetchCloudBackups: async () => {
        const { user, masterPassword } = get();
        set({ isLoadingBackups: true });
        try {
            let backups = [];
            if (user) {
                // 1. Fetch from subcollection where full encrypted payloads reside
                try {
                    const subSnap = await getDocs(collection(db, 'users', user.uid, 'backups'));
                    subSnap.forEach(d => {
                        if (d.exists()) {
                            const dData = d.data() || {};
                            const enc = extractEncryptedPayload(dData);
                            backups.push({
                                id: d.id,
                                ...dData,
                                ...(enc ? { encrypted: enc } : {})
                            });
                        }
                    });
                } catch(e) {
                    console.warn("[Sync] Subcollection fetch notice:", e);
                }

                // 2. Fetch metadata & inline backups from root document and merge
                const rootRef = doc(db, 'users', user.uid);
                try {
                    const userSnap = await getDoc(rootRef);
                    if (userSnap.exists()) {
                        const rootData = userSnap.data() || {};
                        const rootList = Array.isArray(rootData.manual_backups) ? rootData.manual_backups : (Array.isArray(rootData.backups) ? rootData.backups : []);
                        for (const r of rootList) {
                            if (!r) continue;
                            const existingIdx = backups.findIndex(b => b.id === r.id);
                            const enc = extractEncryptedPayload(r);
                            if (existingIdx >= 0) {
                                if (enc && !extractEncryptedPayload(backups[existingIdx])) {
                                    backups[existingIdx].encrypted = enc;
                                }
                            } else {
                                backups.push({
                                    id: r.id || `bk_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
                                    ...r,
                                    ...(enc ? { encrypted: enc } : {})
                                });
                            }
                        }
                    }
                } catch(e) {
                    console.warn("[Sync] Root doc backups fetch notice:", e);
                }
            }

            // 3. Merge local offline backups (localStorage & IndexedDB)
            try {
                const localB = JSON.parse(localStorage.getItem('qbrowse_local_backups') || '[]');
                if (Array.isArray(localB)) {
                    for (const lb of localB) {
                        if (!lb) continue;
                        const enc = extractEncryptedPayload(lb);
                        const existingIdx = backups.findIndex(b => b.id === lb.id || (b.createdAt && b.createdAt === lb.createdAt));
                        if (existingIdx >= 0) {
                            if (enc && !extractEncryptedPayload(backups[existingIdx])) {
                                backups[existingIdx].encrypted = enc;
                                // Auto-heal backfill: if cloud copy was stripped, re-upload to cloud!
                                if (user) {
                                    try {
                                        setDoc(doc(db, 'users', user.uid, 'backups', backups[existingIdx].id), {
                                            ...backups[existingIdx],
                                            encrypted: enc
                                        }).catch(() => {});
                                    } catch (_) {}
                                }
                            }
                        } else {
                            backups.push({
                                ...lb,
                                ...(enc ? { encrypted: enc } : {})
                            });
                        }
                    }
                }
            } catch(e) {}

            // Check IndexedDB
            try {
                const idbBackups = await getAllIndexedDBBackups();
                if (Array.isArray(idbBackups)) {
                    for (const ib of idbBackups) {
                        if (!ib) continue;
                        const enc = extractEncryptedPayload(ib);
                        const existingIdx = backups.findIndex(b => b.id === ib.id || (b.createdAt && b.createdAt === ib.createdAt));
                        if (existingIdx >= 0) {
                            if (enc && !extractEncryptedPayload(backups[existingIdx])) {
                                backups[existingIdx].encrypted = enc;
                            }
                        } else {
                            backups.push({
                                ...ib,
                                ...(enc ? { encrypted: enc } : {})
                            });
                        }
                    }
                }
            } catch (_) {}

            // 4. Hydrate missing/zero password & tab stats from encrypted payloads when key is available
            const passToUse = masterPassword || useVaultStore.getState().masterPassword;
            if (passToUse) {
                for (let i = 0; i < backups.length; i++) {
                    const bk = backups[i];
                    const enc = extractEncryptedPayload(bk);
                    if (enc && (!bk.stats || typeof bk.stats.passwords !== 'number' || bk.stats.passwords === 0)) {
                        try {
                            const dec = await decryptData(enc, passToUse);
                            if (dec && typeof dec === 'object') {
                                const decPasswordsCount = Array.isArray(dec.vault)
                                    ? dec.vault.length
                                    : (Array.isArray(dec.vault?.items) ? dec.vault.items.length : (bk.stats?.passwords || 0));
                                const decTabsObj = dec.tabs && typeof dec.tabs === 'object' ? dec.tabs : null;
                                const decCustomTabsCount = decTabsObj && decTabsObj.customSpaceTabs && typeof decTabsObj.customSpaceTabs === 'object'
                                    ? Object.values(decTabsObj.customSpaceTabs).reduce((acc, list) => acc + (Array.isArray(list) ? list.length : 0), 0)
                                    : 0;
                                const decTabsCount = decTabsObj
                                    ? ((decTabsObj.privateTabs?.length || 0) + (decTabsObj.workTabs?.length || 0) + decCustomTabsCount)
                                    : (bk.stats?.tabs || 0);
                                const decHistoryCount = Array.isArray(dec.history) ? dec.history.length : (bk.stats?.history || 0);
                                backups[i] = {
                                    ...bk,
                                    stats: {
                                        ...(bk.stats || {}),
                                        passwords: decPasswordsCount,
                                        tabs: decTabsCount,
                                        history: decHistoryCount
                                    }
                                };
                            }
                        } catch (_) {}
                    }
                }
            }

            backups.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
            set({ cloudBackups: backups, isLoadingBackups: false });
        } catch(e) {
            console.warn("[Sync] fetchCloudBackups error:", e);
            set({ isLoadingBackups: false });
        }
    },

    // Restore from a selected manual cloud backup
    restoreCloudBackup: async (backupItem) => {
        const { user, masterPassword } = get();
        if (!backupItem) return false;
        set({ isRestoringBackup: true, restoringBackupId: backupItem.id || 'current' });

        let passToUse = masterPassword;
        if (!passToUse) {
            try { passToUse = await loadWrappedPassphrase(); } catch (_) {}
        }
        if (!passToUse) {
            try { passToUse = useVaultStore.getState().masterPassword; } catch (_) {}
        }
        if (!passToUse && !user) {
            passToUse = 'qbrowse_local';
        }

        if (!passToUse) {
            set({ isRestoringBackup: false, restoringBackupId: null });
            useUIStore.getState().showToast(t('stores.sync.enterKeyToRestoreSnapshot', "Enter encryption key in Account Security to restore snapshot"));
            return false;
        }

        if (!masterPassword && passToUse && passToUse !== 'qbrowse_local') {
            set({ masterPassword: passToUse });
        }

        const targetId = backupItem.id;
        const targetCreatedAt = backupItem.createdAt;
        const targetLabel = backupItem.label || backupItem.name;

        try {
            let encryptedPayload = extractEncryptedPayload(backupItem);

            // Step 1: In-memory cloudBackups
            if (!encryptedPayload) {
                const memoryBackups = get().cloudBackups || [];
                const memoryMatch = memoryBackups.find(b =>
                    (targetId && b.id === targetId) ||
                    (targetCreatedAt && b.createdAt === targetCreatedAt) ||
                    (targetLabel && b.label === targetLabel)
                );
                if (memoryMatch) {
                    encryptedPayload = extractEncryptedPayload(memoryMatch);
                }
            }

            // Step 2: Firestore Subcollection direct doc ID
            if (!encryptedPayload && user && targetId) {
                try {
                    const subDoc = await getDoc(doc(db, 'users', user.uid, 'backups', targetId));
                    if (subDoc.exists()) {
                        encryptedPayload = extractEncryptedPayload(subDoc.data());
                    }
                } catch(subErr) {
                    console.warn("[Sync] Subcollection getDoc notice:", subErr);
                }
            }

            // Step 3: Scan Firestore Subcollection docs
            if (!encryptedPayload && user) {
                try {
                    const subSnap = await getDocs(collection(db, 'users', user.uid, 'backups'));
                    subSnap.forEach(d => {
                        if (encryptedPayload || !d.exists()) return;
                        const dData = d.data() || {};
                        if (
                            d.id === targetId ||
                            dData.id === targetId ||
                            (targetCreatedAt && dData.createdAt === targetCreatedAt) ||
                            (targetLabel && dData.label === targetLabel)
                        ) {
                            const found = extractEncryptedPayload(dData) || extractEncryptedPayload({ ...dData, id: d.id });
                            if (found) encryptedPayload = found;
                        }
                    });
                } catch(allSubErr) {
                    console.warn("[Sync] Subcollection scan notice:", allSubErr);
                }
            }

            // Step 4: Check Firestore Root Document
            if (!encryptedPayload && user) {
                try {
                    const rootDoc = await getDoc(doc(db, 'users', user.uid));
                    if (rootDoc.exists()) {
                        const rData = rootDoc.data() || {};
                        const candidateLists = [
                            rData.manual_backups,
                            rData.backups,
                            rData.snapshots,
                            rData.cloudBackups
                        ].filter(Array.isArray);

                        for (const list of candidateLists) {
                            if (encryptedPayload) break;
                            for (const item of list) {
                                if (!item) continue;
                                if (
                                    (targetId && item.id === targetId) ||
                                    (targetCreatedAt && item.createdAt === targetCreatedAt) ||
                                    (targetLabel && item.label === targetLabel)
                                ) {
                                    const found = extractEncryptedPayload(item);
                                    if (found) {
                                        encryptedPayload = found;
                                        break;
                                    }
                                }
                            }
                        }

                        if (!encryptedPayload) {
                            encryptedPayload = extractEncryptedPayload(rData.latestBackup) ||
                                               extractEncryptedPayload(rData.backupPayload) ||
                                               extractEncryptedPayload(rData.backup);
                        }
                    }
                } catch(rootErr) {
                    console.warn("[Sync] Root doc backup search notice:", rootErr);
                }
            }

            // Step 5: Check Local Storage
            if (!encryptedPayload) {
                const localKeys = [
                    'qbrowse_local_backups',
                    'qbrowse_backups',
                    'qbrowse_manual_backups',
                    'qbrowse_snapshots'
                ];

                for (const key of localKeys) {
                    if (encryptedPayload) break;
                    try {
                        const raw = localStorage.getItem(key);
                        if (!raw) continue;
                        const parsed = JSON.parse(raw);
                        if (Array.isArray(parsed)) {
                            for (const item of parsed) {
                                if (!item) continue;
                                if (
                                    (targetId && item.id === targetId) ||
                                    (targetCreatedAt && item.createdAt === targetCreatedAt) ||
                                    (targetLabel && item.label === targetLabel)
                                ) {
                                    const found = extractEncryptedPayload(item);
                                    if (found) {
                                        encryptedPayload = found;
                                        break;
                                    }
                                }
                            }
                        } else if (typeof parsed === 'object') {
                            const found = extractEncryptedPayload(parsed);
                            if (found) encryptedPayload = found;
                        }
                    } catch (_) {}
                }
            }

            // Step 6: Check individual localStorage backup keys
            if (!encryptedPayload && targetId) {
                try {
                    const individualKeys = [
                        `qbrowse_backup_${targetId}`,
                        `qbrowse_snapshot_${targetId}`,
                        `qbrowse_backup_${targetId.replace(/^bk_/, '')}`
                    ];
                    for (const ik of individualKeys) {
                        const raw = localStorage.getItem(ik);
                        if (raw) {
                            const found = extractEncryptedPayload(JSON.parse(raw));
                            if (found) {
                                encryptedPayload = found;
                                break;
                            }
                        }
                    }
                } catch (_) {}
            }

            // Step 7: Check IndexedDB offline backup store
            if (!encryptedPayload) {
                try {
                    const idbPayload = await getIndexedDBBackup(targetId, targetCreatedAt);
                    if (idbPayload) {
                        encryptedPayload = extractEncryptedPayload(idbPayload);
                    }
                } catch (_) {}
            }

            // Step 8: Single local backup fallback
            if (!encryptedPayload) {
                try {
                    const raw = localStorage.getItem('qbrowse_local_backups');
                    if (raw) {
                        const list = JSON.parse(raw);
                        if (Array.isArray(list) && list.length === 1) {
                            encryptedPayload = extractEncryptedPayload(list[0]);
                        }
                    }
                } catch (_) {}
            }

            if (!encryptedPayload) {
                throw new Error(t('stores.sync.backupDataNotFound', "Backup encrypted data not found in cloud or local cache"));
            }

            // Decrypt backup payload with master key
            const decrypted = await decryptData(encryptedPayload, passToUse);
            if (!decrypted) throw new Error(t('stores.sync.couldNotDecryptBackup', "Could not decrypt backup payload"));

            // Cache the retrieved encrypted payload back into memory and localStorage for immediate subsequent restores
            if (targetId) {
                try {
                    const currentCloud = get().cloudBackups || [];
                    const updatedCloud = currentCloud.map(b => (b.id === targetId ? { ...b, encrypted: encryptedPayload } : b));
                    set({ cloudBackups: updatedCloud });

                    const localB = JSON.parse(localStorage.getItem('qbrowse_local_backups') || '[]');
                    const updatedLocal = localB.map(b => (b.id === targetId ? { ...b, encrypted: encryptedPayload } : b));
                    if (!updatedLocal.some(b => b.id === targetId)) {
                        updatedLocal.unshift({
                            id: targetId,
                            label: targetLabel || 'Snapshot',
                            createdAt: targetCreatedAt || new Date().toISOString(),
                            encrypted: encryptedPayload
                        });
                    }
                    localStorage.setItem('qbrowse_local_backups', JSON.stringify(updatedLocal.slice(0, 8)));
                    saveIndexedDBBackup({
                        id: targetId,
                        label: targetLabel || 'Snapshot',
                        createdAt: targetCreatedAt || new Date().toISOString(),
                        encrypted: encryptedPayload
                    }).catch(() => {});
                } catch (_) {}
            }

            // Normalize payload root across schema versions (e.g. 1.2.x, 1.3.x, wrapped payload)
            const payloadRoot = decrypted.payload || decrypted.data || decrypted;
            await applySnapshotPayload(get, payloadRoot, passToUse);

            // Trigger debounced cloud sync to broadcast the restored state
            get().triggerDebouncedSync(1500);

            const displayLabel = backupItem.label || backupItem.name || t('stores.sync.snapshotDefault', 'Snapshot');
            useUIStore.getState().showToast(t('stores.sync.successfullyRestored', { label: displayLabel }, `Successfully restored "${displayLabel}"!`));
            set({ isRestoringBackup: false, restoringBackupId: null });
            return true;
        } catch(e) {
            console.error("[Sync] restoreCloudBackup error:", e);
            set({ isRestoringBackup: false, restoringBackupId: null });
            useUIStore.getState().showToast(t('stores.sync.restoreFailed', { error: e.message }, `Restore failed: ${e.message}`));
            return false;
        }
    },

    // Delete a cloud backup
    deleteCloudBackup: async (backupId) => {
        const { user, cloudBackups } = get();
        if (!backupId) return;
        try {
            const nextBackups = cloudBackups.filter(b => b.id !== backupId);
            set({ cloudBackups: nextBackups });

            try {
                const localBackups = JSON.parse(localStorage.getItem('qbrowse_local_backups') || '[]');
                const nextLocal = localBackups.filter(b => b.id !== backupId);
                localStorage.setItem('qbrowse_local_backups', JSON.stringify(nextLocal));
            } catch(e) {}

            try {
                localStorage.removeItem(`qbrowse_backup_${backupId}`);
            } catch (_) {}

            try {
                await deleteIndexedDBBackup(backupId);
            } catch (_) {}

            if (user) {
                try {
                    const rootRef = doc(db, 'users', user.uid);
                    const remainingRoot = nextBackups.slice(0, 5).map((b, idx) => {
                        const enc = extractEncryptedPayload(b);
                        if (enc && idx < 2) {
                            return { ...b, encrypted: enc };
                        }
                        return {
                            id: b.id,
                            label: b.label || 'Snapshot',
                            createdAt: b.createdAt,
                            stats: b.stats || {}
                        };
                    });
                    await setDoc(rootRef, { manual_backups: remainingRoot }, { merge: true });
                } catch(e) {}

                try {
                    await deleteDoc(doc(db, 'users', user.uid, 'backups', backupId));
                } catch(e) {}
            }

            useUIStore.getState().showToast(t('stores.sync.backupDeleted', "Backup deleted"));
        } catch(e) {
            console.error("[Sync] deleteCloudBackup error:", e);
        }
    },

    // Cross-Device Remote Tabs Refresh
    refreshCloudTabs: async (showToastNotice = true) => {
        const { user, masterPassword } = get();
        if (!user || !masterPassword) {
            if (showToastNotice) useUIStore.getState().showToast(t('stores.sync.signInToSyncRemoteTabs', "Sign in to sync remote tabs"));
            return;
        }

        try {
            set({ isRefreshingTabs: true });
            const rootRef = doc(db, 'users', user.uid);
            const snap = await getDoc(rootRef);
            if (!snap.exists()) {
                set({ isRefreshingTabs: false });
                return;
            }
            const data = snap.data();
            const currentDeviceId = getOrCreateDeviceId();
            const remoteAliases = getEffectiveRemoteAliases(data);
            const ownRemoteAlias = typeof remoteAliases[currentDeviceId] === 'string' ? remoteAliases[currentDeviceId].trim() : '';
            if (ownRemoteAlias) {
                try { localStorage.setItem('qbrowse_custom_device_name', ownRemoteAlias); } catch (_) {}
                set({ deviceAliases: remoteAliases, deviceName: ownRemoteAlias });
            } else {
                set({ deviceAliases: remoteAliases });
            }
            const remoteDevices = await parseRemoteDevicesFromSnapshot(data, masterPassword, currentDeviceId);

            set({ remoteDeviceTabs: remoteDevices, isRefreshingTabs: false });

            // Mirror to useTabStore cloudTabs for backward compatibility
            const aggregatedPrivate = [];
            const aggregatedWork = [];
            const aggregatedCustom = {};
            remoteDevices.forEach(dev => {
                (dev.tabs || []).forEach(t => {
                    if (t.spaceId === 'work') aggregatedWork.push(t);
                    else if (t.spaceId && t.spaceId !== 'personal') {
                        if (!aggregatedCustom[t.spaceId]) aggregatedCustom[t.spaceId] = [];
                        aggregatedCustom[t.spaceId].push(t);
                    } else {
                        aggregatedPrivate.push(t);
                    }
                });
            });
            useTabStore.getState().setCloudTabs({
                privateTabs: aggregatedPrivate,
                workTabs: aggregatedWork,
                customSpaceTabs: aggregatedCustom
            });

            if (showToastNotice) {
                const count = remoteDevices.reduce((acc, d) => acc + (d.tabs?.length || 0), 0);
                const devCount = remoteDevices.length;
                useUIStore.getState().showToast(
                    devCount === 1
                        ? t('stores.sync.cloudTabsRefreshedSingleDevice', { count }, `Cloud tabs refreshed (${count} tabs from 1 device)`)
                        : t('stores.sync.cloudTabsRefreshedMultiDevice', { count, devices: devCount }, `Cloud tabs refreshed (${count} tabs from ${devCount} devices)`)
                );
            }
        } catch (e) {
            console.warn('[Sync] refreshCloudTabs notice:', e);
            set({ isRefreshingTabs: false });
        }
    },

    // Offline / Local File Backup Export
    exportLocalBackup: async () => {
        const { masterPassword } = get();
        let passToUse = masterPassword;
        if (!passToUse) {
            try { passToUse = await loadWrappedPassphrase(); } catch (_) {}
        }
        if (!passToUse) passToUse = 'qbrowse_local';
        const vaultPass = masterPassword || useVaultStore.getState().masterPassword || (passToUse !== 'qbrowse_local' ? passToUse : '');
        try {
            const uiState = useUIStore.getState();
            const tabState = useTabStore.getState();
            const vaultState = useVaultStore.getState();
            const aiState = useAIStore.getState();
            const cleanSettings = buildSyncedSettingsPayload(uiState, tabState, vaultState, aiState);
            const cleanCustomSpaceTabs = {};
            Object.entries(tabState.customSpaceTabs || {}).forEach(([sId, list]) => {
                const filtered = (list || []).filter(isValidSyncTab).map(t => ({ ...t, title: getCleanTabTitle(t) }));
                if (filtered.length > 0) cleanCustomSpaceTabs[sId] = filtered;
            });

            const payload = {
                app: "QBrowse",
                version: "1.3.5",
                exportedAt: new Date().toISOString(),
                settings: cleanSettings,
                vault: (await readLocalVaultForBackup(vaultPass)).filter(item => item && !isRawCiphertextString(item.password)),
                tabs: {
                    privateTabs: (tabState.privateTabs || [])
                        .filter(isValidSyncTab)
                        .map(t => ({ ...t, title: getCleanTabTitle(t) })),
                    workTabs: (tabState.workTabs || [])
                        .filter(isValidSyncTab)
                        .map(t => ({ ...t, title: getCleanTabTitle(t) })),
                    customSpaceTabs: cleanCustomSpaceTabs,
                    folders: Array.isArray(tabState.folders) ? tabState.folders : [],
                    customSpaces: getEffectiveCustomSpaces(uiState, tabState),
                    spaceOrder: getEffectiveSpaceOrder(uiState, tabState)
                },
                history: (useHistoryStore.getState().history || []).slice(0, 300),
                pinnedTabs: tabState.pinnedTabs || [],
                annotations: buildSanitizedAnnotationsPayload(),
                extensions: buildSyncedExtensionsPayload(),
                userscripts: buildSyncedUserscriptsPayload()
            };
            const encrypted = await encryptData(payload, passToUse);
            const blob = new Blob([JSON.stringify(encrypted, null, 2)], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `qbrowse_backup_${new Date().toISOString().slice(0, 10)}.qsync`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
            useUIStore.getState().showToast(t('stores.sync.exportedBackupFile', "Encrypted backup exported to file (.qsync)"));
        } catch(e) {
            console.error("Export backup error:", e);
            useUIStore.getState().showToast(t('stores.sync.exportFailed', { error: e.message }, "Export failed: " + e.message));
        }
    },

    // Offline / Local File Backup Import
    importLocalBackup: async (fileJsonStr, passphrase) => {
        const { masterPassword } = get();
        const candidatePasses = [];
        if (passphrase) {
            candidatePasses.push(passphrase);
        } else {
            if (masterPassword) candidatePasses.push(masterPassword);
            try {
                const wrapped = await loadWrappedPassphrase();
                if (wrapped && !candidatePasses.includes(wrapped)) candidatePasses.push(wrapped);
            } catch (_) {}
            try {
                const vaultMp = useVaultStore.getState().masterPassword;
                if (vaultMp && !candidatePasses.includes(vaultMp)) candidatePasses.push(vaultMp);
            } catch (_) {}
            if (!candidatePasses.includes('qbrowse_local')) candidatePasses.push('qbrowse_local');
        }

        try {
            const parsedObj = JSON.parse(fileJsonStr);
            const encryptedPayload = extractEncryptedPayload(parsedObj) || parsedObj;
            let data = null;
            let usedPass = candidatePasses[0] || 'qbrowse_local';
            let lastDecryptErr = null;
            for (const candidate of candidatePasses) {
                try {
                    data = await decryptData(encryptedPayload, candidate);
                    usedPass = candidate;
                    break;
                } catch (decErr) {
                    lastDecryptErr = decErr;
                }
            }
            if (!data) throw lastDecryptErr || new Error(t('stores.sync.invalidFormat', "Invalid format"));

            const payloadRoot = data.payload || data.data || data;
            await applySnapshotPayload(get, payloadRoot, usedPass);

            useUIStore.getState().showToast(t('stores.sync.backupImported', "Backup imported successfully!"));
            get().triggerDebouncedSync(1500);
            return true;
        } catch(e) {
            console.error("Import backup error:", e);
            useUIStore.getState().showToast(t('stores.sync.importFailedCheck', "Import failed: check password or file format"));
            return false;
        }
    },

    listenToCloudSync: () => {
        if (!isBackgroundServiceAllowed(useUIStore.getState().settings, 'cloudSync')) return;
        const { user, masterPassword, syncCategories } = get();
        if (!user || !masterPassword) return;

        get().stopListening();

        // 1. Single Root User Document Listener (Handles standard match /users/{userId} rule!)
        const rootDocRef = doc(db, 'users', user.uid);
        const unsubRoot = onSnapshot(rootDocRef, async (docSnap) => {
            if (!docSnap.exists()) return;
            const data = docSnap.data();
            const currentDeviceId = getOrCreateDeviceId();

            // Skip self-echo snapshots produced by our own recent write ONLY after initial cloud snapshot & for our device
            if (
                hasAppliedInitialCloudSnapshot &&
                data.lastSync &&
                lastLocalWriteIso &&
                data.lastSync === lastLocalWriteIso &&
                (!data.lastSyncDeviceId || data.lastSyncDeviceId === currentDeviceId)
            ) {
                return;
            }

            beginRemoteApply();
            try {
                // Handle manual backups update (preserve any in-memory encrypted payload & computed stats references)
                if (Array.isArray(data.manual_backups)) {
                    const currentBackups = get().cloudBackups || [];
                    const merged = data.manual_backups.map(mb => {
                        const existing = currentBackups.find(b => b.id === mb.id);
                        const existingEnc = existing ? extractEncryptedPayload(existing) : null;
                        const mbEnc = extractEncryptedPayload(mb);
                        const resolvedEnc = mbEnc || existingEnc;
                        const resolvedStats = (mb.stats && typeof mb.stats.passwords === 'number' && mb.stats.passwords > 0)
                            ? mb.stats
                            : ((existing?.stats && typeof existing.stats.passwords === 'number' && existing.stats.passwords > 0) ? existing.stats : (mb.stats || existing?.stats));
                        return {
                            ...mb,
                            ...(resolvedEnc ? { encrypted: resolvedEnc } : {}),
                            ...(resolvedStats ? { stats: resolvedStats } : {})
                        };
                    });
                    for (const cb of currentBackups) {
                        if (!merged.some(m => m.id === cb.id)) {
                            merged.push(cb);
                        }
                    }
                    merged.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
                    set({ cloudBackups: merged });
                }

                // Sync Settings & Presets with Last-Write-Wins & Union Merge
                let remoteDecryptedSettings = null;
                let remoteSettingsUpdatedAtMs = 0;
                const localSettingsUpdatedAt = parseTimestampMs((() => {
                    try { return localStorage.getItem(SETTINGS_UPDATED_AT_KEY); } catch (_) { return ''; }
                })());

                if (syncCategories?.settings !== false && data.settings?.encrypted) {
                    try {
                        remoteSettingsUpdatedAtMs = parseTimestampMs(data.settings?.updatedAt);
                        remoteDecryptedSettings = await decryptData(data.settings.encrypted, masterPassword);
                        if (remoteDecryptedSettings && typeof remoteDecryptedSettings === 'object') {
                            if (!localSettingsDirty && (remoteSettingsUpdatedAtMs > localSettingsUpdatedAt || localSettingsUpdatedAt === 0)) {
                                applyRemoteSettingsToUIStore(remoteDecryptedSettings, remoteSettingsUpdatedAtMs);
                                lastSyncedSignatures.settings = JSON.stringify(
                                    buildSyncedSettingsPayload(useUIStore.getState(), useTabStore.getState(), useVaultStore.getState(), useAIStore.getState(), getLocalDeletedPresetIds())
                                );
                            }
                        }
                    } catch(e) {}
                }

                let remotePresetsPayload = null;
                if (syncCategories?.settings !== false && data.presets?.encrypted) {
                    try {
                        remotePresetsPayload = await decryptData(data.presets.encrypted, masterPassword);
                    } catch(e) {}
                }

                if (syncCategories?.settings !== false && (remotePresetsPayload || remoteDecryptedSettings)) {
                    try {
                        const uiStoreState = useUIStore.getState();
                        const localPresetsUpdatedAt = parseTimestampMs((() => {
                            try { return localStorage.getItem(PRESETS_UPDATED_AT_KEY); } catch (_) { return ''; }
                        })());
                        const remotePresetsUpdatedAtMs = parseTimestampMs(data.presets?.updatedAt) || remoteSettingsUpdatedAtMs;
                        const remoteCustomPresets = Array.isArray(remotePresetsPayload?.customPresets)
                            ? remotePresetsPayload.customPresets
                            : (Array.isArray(remoteDecryptedSettings?._syncCustomPresets) ? remoteDecryptedSettings._syncCustomPresets : []);
                        const remoteOverrides = (remotePresetsPayload?.presetOverrides && typeof remotePresetsPayload.presetOverrides === 'object')
                            ? remotePresetsPayload.presetOverrides
                            : ((remoteDecryptedSettings?._syncPresetOverrides && typeof remoteDecryptedSettings._syncPresetOverrides === 'object') ? remoteDecryptedSettings._syncPresetOverrides : {});
                        const remoteActivePresetId = remotePresetsPayload?.activePresetId
                            || remoteDecryptedSettings?._syncActivePresetId
                            || remoteDecryptedSettings?._syncActivePreset
                            || '';
                        const remoteDeletedPresetIds = remotePresetsPayload?.deletedPresetIds
                            || remoteDecryptedSettings?._syncDeletedPresetIds
                            || null;

                        const mergedPresets = mergePresetsAndOverrides({
                            localCustomPresets: uiStoreState.customPresets || [],
                            remoteCustomPresets,
                            localOverrides: uiStoreState.presetOverrides || {},
                            remoteOverrides,
                            localActivePresetId: uiStoreState.activePresetId || uiStoreState.activePreset || 'default',
                            remoteActivePresetId,
                            remoteDeletedPresetIds,
                            remotePresetsUpdatedAtMs,
                            localPresetsUpdatedAtMs: localPresetsUpdatedAt,
                            localPresetsDirty
                        });
                        applyRemotePresetsToUIStore(mergedPresets, remotePresetsUpdatedAtMs, {
                            adoptRemoteTimestamp: remotePresetsUpdatedAtMs > localPresetsUpdatedAt && !localPresetsDirty
                        });
                    } catch(e) {}
                }

                // Sync Vault (including deletion tombstones)
                if (syncCategories?.vault !== false && (data.vault?.encrypted || data.vaultDeletedIds?.encrypted)) {
                    try {
                        const remoteVault = data.vault?.encrypted
                            ? await decryptData(data.vault.encrypted, masterPassword)
                            : [];
                        const remoteTombstones = data.vaultDeletedIds?.encrypted
                            ? await decryptData(data.vaultDeletedIds.encrypted, masterPassword)
                            : null;
                        if (Array.isArray(remoteVault) || remoteVault?.items || remoteTombstones) {
                            await get().mergeRemoteVault(remoteVault || [], masterPassword, remoteTombstones);
                        }
                    } catch(e) {}
                }

                // Sync Cross-Device Remote Tabs, Custom Spaces, Space Order & Pinned Apps
                if (syncCategories?.tabs !== false) {
                    try {
                        const remoteAliases = getEffectiveRemoteAliases(data);
                        const ownRemoteAlias = typeof remoteAliases[currentDeviceId] === 'string' ? remoteAliases[currentDeviceId].trim() : '';
                        if (ownRemoteAlias) {
                            try { localStorage.setItem('qbrowse_custom_device_name', ownRemoteAlias); } catch (_) {}
                            set({ deviceAliases: remoteAliases, deviceName: ownRemoteAlias });
                        } else {
                            set({ deviceAliases: remoteAliases });
                        }
                        const remoteDevices = await parseRemoteDevicesFromSnapshot(data, masterPassword, currentDeviceId);
                        set({ remoteDeviceTabs: remoteDevices });

                        // Mirror to useTabStore cloudTabs for backward compatibility
                        const aggregatedPrivate = [];
                        const aggregatedWork = [];
                        const aggregatedCustom = {};
                        remoteDevices.forEach(dev => {
                            (dev.tabs || []).forEach(t => {
                                if (t.spaceId === 'work') aggregatedWork.push(t);
                                else if (t.spaceId && t.spaceId !== 'personal') {
                                    if (!aggregatedCustom[t.spaceId]) aggregatedCustom[t.spaceId] = [];
                                    aggregatedCustom[t.spaceId].push(t);
                                } else {
                                    aggregatedPrivate.push(t);
                                }
                            });
                        });
                        useTabStore.getState().setCloudTabs({
                            privateTabs: aggregatedPrivate,
                            workTabs: aggregatedWork,
                            customSpaceTabs: aggregatedCustom
                        });

                        let tabsData = null;
                        if (data.tabs?.encrypted) {
                            try {
                                tabsData = await decryptData(data.tabs.encrypted, masterPassword);
                            } catch (_) {}
                        }

                        let resolvedPinned = undefined;
                        if (data.pinnedTabs?.encrypted) {
                            try {
                                const decPinned = await decryptData(data.pinnedTabs.encrypted, masterPassword);
                                if (Array.isArray(decPinned)) {
                                    resolvedPinned = decPinned;
                                }
                            } catch (_) {}
                        }
                        if (resolvedPinned === undefined && tabsData && Array.isArray(tabsData.pinnedTabs)) {
                            resolvedPinned = tabsData.pinnedTabs;
                        }

                        const remoteTabsUpdatedAtMs = Math.max(
                            parseTimestampMs(data.tabs?.updatedAt),
                            parseTimestampMs(data.pinnedTabs?.updatedAt)
                        );
                        const localTabsUpdatedAt = parseTimestampMs((() => {
                            try { return localStorage.getItem(TABS_UPDATED_AT_KEY); } catch (_) { return ''; }
                        })());

                        if (!localTabsDirty && (remoteTabsUpdatedAtMs >= localTabsUpdatedAt || localTabsUpdatedAt === 0)) {
                            if (tabsData || Array.isArray(resolvedPinned)) {
                                applyRemoteTabsMetaToStores(tabsData, {
                                    pinnedTabsOverride: resolvedPinned,
                                    remoteTabsUpdatedAtMs,
                                    adoptRemoteTimestamp: remoteTabsUpdatedAtMs > 0
                                });
                                if (Array.isArray(resolvedPinned)) {
                                    lastSyncedSignatures.pinnedTabs = JSON.stringify(resolvedPinned);
                                }
                            }
                        }
                    } catch(e) {
                        console.warn('[Sync] Notice processing remote tabs in snapshot:', e);
                    }
                }

                // Sync History
                if (syncCategories?.history !== false && data.history?.encrypted) {
                    try {
                        const remoteHistory = await decryptData(data.history.encrypted, masterPassword);
                        if (Array.isArray(remoteHistory)) {
                            useHistoryStore.getState().mergeRemoteHistory(normalizeRemoteHistoryItems(remoteHistory));
                        }
                    } catch(e) {}
                }

                // Sync Extensions
                if (syncCategories?.extensions !== false && data.extensions?.encrypted) {
                    try {
                        const remoteExtUpdatedAt = parseTimestampMs(data.extensions?.updatedAt);
                        const localExtUpdatedAt = (() => {
                            try { return Number(localStorage.getItem('qbrowse_extensions_updated_at')) || 0; } catch (_) { return 0; }
                        })();
                        if (!remoteExtUpdatedAt || remoteExtUpdatedAt >= localExtUpdatedAt) {
                            const remoteExtensions = await decryptData(data.extensions.encrypted, masterPassword);
                            if (Array.isArray(remoteExtensions)) {
                                await useExtensionStore.getState().reconcileSyncedExtensions?.(remoteExtensions, undefined, remoteExtUpdatedAt);
                            }
                        }
                    } catch(e) {}
                }

                // Sync Userscripts
                if (syncCategories?.userscripts !== false && data.userscripts?.encrypted) {
                    try {
                        const remoteScripts = await decryptData(data.userscripts.encrypted, masterPassword);
                        if (Array.isArray(remoteScripts)) {
                            await useUserscriptStore.getState().reconcileSyncedUserscripts?.(remoteScripts);
                        }
                    } catch(e) {}
                }

                // Sync Annotations (Highlights & Web Notes)
                if ((syncCategories?.settings !== false || syncCategories?.history !== false) && data.annotations?.encrypted) {
                    try {
                        const remoteAnnotations = await decryptData(data.annotations.encrypted, masterPassword);
                        if (Array.isArray(remoteAnnotations)) {
                            useAnnotationStore.getState().mergeRemoteAnnotations?.(remoteAnnotations);
                        }
                    } catch(e) {}
                }

                // Sync Profile
                if (data.profile?.encrypted) {
                    try {
                        const remoteProfile = await decryptData(data.profile.encrypted, masterPassword);
                        applyRemoteProfileToLocal(remoteProfile, parseTimestampMs(data.profile?.updatedAt));
                    } catch(e) {}
                }

                // Handle incoming targeted deviceInbox & broadcast pushedTabs from Mobile / other Desktops
                const inboxEntry = data.deviceInbox && typeof data.deviceInbox === 'object'
                    ? data.deviceInbox[currentDeviceId]
                    : null;
                if (inboxEntry?.encrypted) {
                    try {
                        const inboxPayload = await decryptData(inboxEntry.encrypted, masterPassword);
                        handleIncomingPushedTabsPayload(inboxPayload, currentDeviceId);
                    } catch (e) {}
                }
                if (data.pushedTabs?.encrypted) {
                    try {
                        const pushedPayload = await decryptData(data.pushedTabs.encrypted, masterPassword);
                        handleIncomingPushedTabsPayload(pushedPayload, currentDeviceId);
                    } catch (e) {}
                }

                // Sync Installed PWAs (prompt user before installing any missing web apps)
                if (data.pwas?.encrypted) {
                    try {
                        const remotePwas = await decryptData(data.pwas.encrypted, masterPassword);
                        if (Array.isArray(remotePwas)) {
                            const pwaStore = usePwaStore.getState();
                            const missing = diffSyncedPwas(remotePwas, pwaStore.installedPwas, pwaStore.getDismissedSyncedPwaIds?.());
                            if (missing.length > 0) {
                                pwaStore.setPendingSyncedPwas?.(missing);
                            }
                        }
                    } catch(e) {}
                }

                hasAppliedInitialCloudSnapshot = true;

                // Update local watcher signatures so incoming cloud changes never echo back a sync
                refreshObservedWatcherSignatures();

                set({ syncStatus: 'synced', authError: null });
            } finally {
                endRemoteApply(2000);
            }
        }, (err) => {
            console.warn("[Sync] Root user listener notice:", err.message);
            set({ syncStatus: 'offline', authError: null });
        });

        unsubscribeCloudListeners.push(unsubRoot);
    },

    serializeCurrentProfileSync: (profileId) => {
        try {
            const syncKey = (!profileId || profileId === 'default') ? 'qbrowse_last_sync' : `qbrowse_last_sync_${profileId}`;
            const catKey = (!profileId || profileId === 'default') ? 'qbrowse_sync_categories' : `qbrowse_sync_categories_${profileId}`;

            if (get().masterPassword) {
                saveWrappedPassphrase(get().masterPassword);
            }
            if (get().lastSyncTime) localStorage.setItem(syncKey, get().lastSyncTime);
            localStorage.setItem(catKey, JSON.stringify(get().syncCategories));
        } catch (e) {
            console.error('Failed to serialize profile sync data', e);
        }
    },

    loadProfileSync: async (profileId) => {
        try {
            const syncKey = (!profileId || profileId === 'default') ? 'qbrowse_last_sync' : `qbrowse_last_sync_${profileId}`;
            const catKey = (!profileId || profileId === 'default') ? 'qbrowse_sync_categories' : `qbrowse_sync_categories_${profileId}`;

            hasSyncedThisSession = false;
            sessionSyncedUid = '';
            hasAppliedInitialCloudSnapshot = false;
            localSettingsDirty = false;
            localTabsDirty = false;
            localPresetsDirty = false;
            lastObservedVaultMap = new Map();

            const masterPass = await loadWrappedPassphrase();
            const lastSync = localStorage.getItem(syncKey) || null;
            let cats = { vault: true, settings: true, tabs: true, history: true, extensions: true, userscripts: true };
            try {
                const storedCats = localStorage.getItem(catKey);
                if (storedCats) cats = { ...cats, ...JSON.parse(storedCats) };
            } catch(e) {}

            set({
                masterPassword: masterPass,
                lastSyncTime: lastSync,
                syncCategories: cats,
                cloudBackups: [],
                isLoadingBackups: false
            });

            if (typeof window !== 'undefined' && window.__vaultStore) {
                try { await window.__vaultStore.getState().syncVaultStatus?.(); } catch (_) {}
            }

            // If user is authenticated, refresh cloud backups and listener for this profile
            if (get().user) {
                get().stopListening();
                setTimeout(() => {
                    get().listenToCloudSync();
                    get().fetchCloudBackups();
                }, 50);
            }
        } catch (e) {
            console.error('Failed to load profile sync data', e);
        }
    }
}));

// Initialize Firebase auth observer and arm startup store watchers safely
registerStore('sync', useSyncStore);
useSyncStore.getState().initAuth();
setupLocalStoreWatchers();

if (typeof window !== 'undefined') {
    window.__syncStore = useSyncStore;
}

export default useSyncStore;
