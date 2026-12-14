const path = require('path');
const fs = require('fs/promises');
const fsSync = require('fs');
const crypto = require('crypto');
const { ipcMain, dialog, clipboard, net, webContents } = require('electron');

const DEFAULT_SCRIPT_TEMPLATE = `// ==UserScript==
// @name         New QBrowse Script
// @namespace    https://qbrowse.app/
// @version      1.0.0
// @description  Describe what this script does
// @match        https://*/*
// @grant        GM_addStyle
// @run-at       document-end
// ==/UserScript==

(function() {
    'use strict';
    // Your code here...
})();
`;

function parseUserscriptMetadata(code = '') {
    const meta = {
        name: 'Untitled Script',
        namespace: '',
        version: '1.0.0',
        description: '',
        author: '',
        icon: '',
        homepageURL: '',
        supportURL: '',
        updateURL: '',
        downloadURL: '',
        matches: [],
        includes: [],
        excludes: [],
        grants: [],
        requires: [],
        resources: {},
        runAt: 'document-end'
    };
    const match = String(code).match(/\/\/\s*==UserScript==([\s\S]*?)\/\/\s*==\/UserScript==/);
    if (!match) return meta;
    const lines = match[1].split(/\r?\n/);
    for (const rawLine of lines) {
        const line = rawLine.trim();
        const m = line.match(/^\/\/\s*@([a-zA-Z0-9_-]+)\s+(.*)$/);
        if (!m) continue;
        const key = m[1].toLowerCase();
        const val = m[2].trim();
        if (!val) continue;
        switch (key) {
            case 'name': meta.name = val; break;
            case 'namespace': meta.namespace = val; break;
            case 'version': meta.version = val; break;
            case 'description': meta.description = val; break;
            case 'author': meta.author = val; break;
            case 'icon':
            case 'icon64': if (!meta.icon) meta.icon = val; break;
            case 'homepage':
            case 'homepageurl':
            case 'website': if (!meta.homepageURL) meta.homepageURL = val; break;
            case 'supporturl': if (!meta.supportURL) meta.supportURL = val; break;
            case 'updateurl': if (!meta.updateURL) meta.updateURL = val; break;
            case 'downloadurl':
            case 'installurl': if (!meta.downloadURL) meta.downloadURL = val; break;
            case 'match': meta.matches.push(val); break;
            case 'include': meta.includes.push(val); break;
            case 'exclude': meta.excludes.push(val); break;
            case 'grant': meta.grants.push(val); break;
            case 'require': meta.requires.push(val); break;
            case 'resource': {
                const rm = val.match(/^(\S+)\s+(.+)$/);
                if (rm) meta.resources[rm[1]] = rm[2].trim();
                break;
            }
            case 'run-at': meta.runAt = val.toLowerCase(); break;
            default: break;
        }
    }
    return meta;
}

function globOrRegexToRegExp(pattern) {
    if (!pattern) return null;
    if (pattern === '<all_urls>' || pattern === '*') return /^https?:\/\/.*/i;
    if (pattern.startsWith('/') && pattern.endsWith('/') && pattern.length > 2) {
        try {
            return new RegExp(pattern.slice(1, -1), 'i');
        } catch (_) {
            return null;
        }
    }
    const mp = pattern.match(/^(\*|https?|file|ftp):\/\/([^/]*)(\/.*)$/i);
    if (mp) {
        const scheme = mp[1] === '*' ? 'https?' : mp[1].replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const host = mp[2];
        let hostRegex = '';
        if (host === '*') {
            hostRegex = '[^/]+';
        } else if (host.startsWith('*.')) {
            const rest = host.slice(2).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            hostRegex = `(?:[^/]+\\.)?${rest}`;
        } else {
            hostRegex = host.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\\\*/g, '[^/]*');
        }
        const pathRegex = mp[3].replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\\\*/g, '.*');
        try {
            return new RegExp(`^${scheme}://${hostRegex}${pathRegex}$`, 'i');
        } catch (_) {
            return null;
        }
    }
    const escaped = pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
    try {
        return new RegExp(`^${escaped}$`, 'i');
    } catch (_) {
        return null;
    }
}

function doesUserscriptMatchUrl(script, url) {
    if (!url || typeof url !== 'string') return false;
    const lower = url.toLowerCase();
    if (
        lower.startsWith('chrome://') ||
        lower.startsWith('chrome-extension://') ||
        lower.startsWith('qbrowse://') ||
        lower.startsWith('devtools://') ||
        lower.startsWith('about:')
    ) {
        return false;
    }
    const meta = script.meta || {};
    const allExcludes = [...(meta.excludes || []), ...(Array.isArray(script.customExcludes) ? script.customExcludes : [])];
    for (const ex of allExcludes) {
        const re = globOrRegexToRegExp(ex);
        if (re && re.test(url)) return false;
    }
    const positives = [
        ...(meta.matches || []),
        ...(meta.includes || []),
        ...(Array.isArray(script.customMatches) ? script.customMatches : [])
    ];
    if (positives.length === 0) return false;
    for (const pat of positives) {
        const re = globOrRegexToRegExp(pat);
        if (re && re.test(url)) return true;
    }
    return false;
}

async function fetchTextUrl(targetUrl, timeoutMs = 12000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        const res = await net.fetch(targetUrl, {
            method: 'GET',
            redirect: 'follow',
            signal: controller.signal,
            headers: { 'Accept': 'text/javascript, application/javascript, text/plain, */*' }
        });
        if (!res.ok) {
            throw new Error(`HTTP ${res.status} ${res.statusText}`);
        }
        return await res.text();
    } finally {
        clearTimeout(timer);
    }
}

class UserscriptEngine {
    constructor() {
        this.app = null;
        this.helpers = null;
        this.scriptsDir = '';
        this.scriptsPath = '';
        this.storagePath = '';
        this.configPath = '';
        this.scripts = [];
        this.storage = {}; // { [scriptId]: { [key]: value } }
        this.tabData = new Map(); // `${scriptId}:${wcId}` -> tabObj
        this._trackedWcIds = new Set();
        this._saveStorageTimer = null;
        this._saveStorageInFlight = false;
        this._saveStorageDirty = false;
        this.config = {
            enabled: true,
            allowInPrivate: false,
            interceptInstall: true,
            installTarget: 'builtin' // 'builtin' | 'extension' | 'ask'
        };
        this.ipcRegistered = false;
    }

    async init(app, helpers = {}) {
        this.app = app;
        this.helpers = helpers;
        this.scriptsDir = path.join(app.getPath('userData'), 'userscripts');
        this.scriptsPath = path.join(this.scriptsDir, 'scripts.json');
        this.storagePath = path.join(this.scriptsDir, 'storage.json');
        this.configPath = path.join(this.scriptsDir, 'config.json');
        await fs.mkdir(this.scriptsDir, { recursive: true });
        await this.load();
        this.registerIpc();
    }

    async load() {
        try {
            if (fsSync.existsSync(this.scriptsPath)) {
                const raw = await fs.readFile(this.scriptsPath, 'utf8');
                const parsed = JSON.parse(raw);
                if (Array.isArray(parsed)) this.scripts = parsed;
            }
        } catch (_) {
            this.scripts = [];
        }
        try {
            if (fsSync.existsSync(this.storagePath)) {
                const raw = await fs.readFile(this.storagePath, 'utf8');
                const parsed = JSON.parse(raw);
                if (parsed && typeof parsed === 'object') this.storage = parsed;
            }
        } catch (_) {
            this.storage = {};
        }
        try {
            if (fsSync.existsSync(this.configPath)) {
                const raw = await fs.readFile(this.configPath, 'utf8');
                const parsed = JSON.parse(raw);
                if (parsed && typeof parsed === 'object') {
                    const validTargets = ['builtin', 'extension', 'ask'];
                    const installTarget = validTargets.includes(parsed.installTarget)
                        ? parsed.installTarget
                        : (parsed.interceptInstall === false ? 'extension' : 'builtin');
                    this.config = {
                        enabled: parsed.enabled !== false,
                        allowInPrivate: Boolean(parsed.allowInPrivate),
                        interceptInstall: installTarget !== 'extension',
                        installTarget
                    };
                }
            }
        } catch (_) {}
    }

    async saveScripts() {
        await fs.mkdir(this.scriptsDir, { recursive: true });
        const tmp = `${this.scriptsPath}.tmp`;
        await fs.writeFile(tmp, JSON.stringify(this.scripts, null, 2), 'utf8');
        await fs.rename(tmp, this.scriptsPath);
        this.broadcastChanged();
    }

    async saveStorage() {
        await fs.mkdir(this.scriptsDir, { recursive: true });
        const tmp = `${this.storagePath}.tmp`;
        await fs.writeFile(tmp, JSON.stringify(this.storage, null, 2), 'utf8');
        await fs.rename(tmp, this.storagePath);
    }

    scheduleSaveStorage() {
        this._saveStorageDirty = true;
        if (this._saveStorageTimer) clearTimeout(this._saveStorageTimer);
        this._saveStorageTimer = setTimeout(() => {
            this._saveStorageTimer = null;
            this._flushSaveStorage().catch(() => {});
        }, 150);
    }

    async _flushSaveStorage() {
        if (this._saveStorageInFlight) return;
        this._saveStorageInFlight = true;
        try {
            while (this._saveStorageDirty) {
                this._saveStorageDirty = false;
                await this.saveStorage().catch(() => {});
            }
        } finally {
            this._saveStorageInFlight = false;
        }
    }

    trackWebContentsCleanup(wc) {
        if (!wc || wc.isDestroyed()) return;
        const wcId = wc.id;
        if (this._trackedWcIds.has(wcId)) return;
        this._trackedWcIds.add(wcId);
        wc.once('destroyed', () => {
            this._trackedWcIds.delete(wcId);
            const suffix = `:${wcId}`;
            for (const key of this.tabData.keys()) {
                if (key.endsWith(suffix)) {
                    this.tabData.delete(key);
                }
            }
        });
    }

    broadcastGmValueChanged(scriptId, key, oldValue, newValue, deleted, senderWcId) {
        try {
            const allWcs = webContents.getAllWebContents();
            for (const wc of allWcs) {
                if (!wc || wc.isDestroyed() || wc.getType() !== 'webview') continue;
                try {
                    wc.send('userscript-gm-value-changed', {
                        scriptId,
                        key,
                        oldValue,
                        newValue,
                        deleted: Boolean(deleted),
                        senderWcId
                    });
                } catch (_) {}
            }
        } catch (_) {}
    }

    async saveConfig() {
        await fs.mkdir(this.scriptsDir, { recursive: true });
        const tmp = `${this.configPath}.tmp`;
        await fs.writeFile(tmp, JSON.stringify(this.config, null, 2), 'utf8');
        await fs.rename(tmp, this.configPath);
        this.broadcastConfigChanged();
    }

    getConfig() {
        return { ...this.config };
    }

    async setConfig(patch = {}) {
        const validTargets = ['builtin', 'extension', 'ask'];
        let installTarget = this.config.installTarget || 'builtin';
        let interceptInstall = this.config.interceptInstall !== false;
        if (validTargets.includes(patch.installTarget)) {
            installTarget = patch.installTarget;
            interceptInstall = installTarget !== 'extension';
        } else if (patch.interceptInstall !== undefined) {
            interceptInstall = Boolean(patch.interceptInstall);
            installTarget = interceptInstall
                ? (installTarget === 'extension' ? 'builtin' : installTarget)
                : 'extension';
        }
        this.config = {
            enabled: patch.enabled !== undefined ? Boolean(patch.enabled) : this.config.enabled,
            allowInPrivate: patch.allowInPrivate !== undefined ? Boolean(patch.allowInPrivate) : this.config.allowInPrivate,
            interceptInstall,
            installTarget
        };
        await this.saveConfig();
        return this.getConfig();
    }

    broadcastChanged() {
        try {
            const wins = typeof this.helpers?.getBrowserWindows === 'function'
                ? Array.from(this.helpers.getBrowserWindows() || [])
                : [];
            const list = this.listScripts();
            for (const win of wins) {
                if (win && !win.isDestroyed() && win.webContents && !win.webContents.isDestroyed()) {
                    win.webContents.send('userscripts-changed', list);
                }
            }
        } catch (_) {}
    }

    broadcastConfigChanged() {
        try {
            const wins = typeof this.helpers?.getBrowserWindows === 'function'
                ? Array.from(this.helpers.getBrowserWindows() || [])
                : [];
            const cfg = this.getConfig();
            for (const win of wins) {
                if (win && !win.isDestroyed() && win.webContents && !win.webContents.isDestroyed()) {
                    win.webContents.send('userscripts-config-changed', cfg);
                }
            }
        } catch (_) {}
    }

    listScripts() {
        return this.scripts.map((s) => ({
            id: s.id,
            code: s.code,
            enabled: s.enabled !== false,
            sourceUrl: s.sourceUrl || '',
            customMatches: Array.isArray(s.customMatches) ? s.customMatches : [],
            customExcludes: Array.isArray(s.customExcludes) ? s.customExcludes : [],
            runAtOverride: s.runAtOverride || 'auto',
            createdAt: s.createdAt || Date.now(),
            updatedAt: s.updatedAt || Date.now(),
            meta: parseUserscriptMetadata(s.code),
            storageCount: Object.keys(this.storage[s.id] || {}).length
        }));
    }

    async fetchDependenciesForMeta(meta) {
        const requiredCodes = [];
        for (const reqUrl of meta.requires || []) {
            if (!/^https?:\/\//i.test(reqUrl)) continue;
            try {
                const txt = await fetchTextUrl(reqUrl, 10000);
                if (txt) requiredCodes.push(txt);
            } catch (_) {}
        }
        const resources = {};
        for (const [resName, resUrl] of Object.entries(meta.resources || {})) {
            if (!/^https?:\/\//i.test(resUrl)) continue;
            try {
                const txt = await fetchTextUrl(resUrl, 10000);
                resources[resName] = { url: resUrl, text: txt };
            } catch (_) {}
        }
        return { requiredCodes, resources };
    }

    async saveScript({ id, code, enabled, sourceUrl, customMatches, customExcludes, runAtOverride } = {}) {
        const cleanCode = String(code || '').trim() ? String(code) : DEFAULT_SCRIPT_TEMPLATE;
        const meta = parseUserscriptMetadata(cleanCode);
        const now = Date.now();
        const deps = await this.fetchDependenciesForMeta(meta);

        let targetId = id || null;
        if (!targetId) {
            const existing = this.scripts.find((s) => {
                const m = parseUserscriptMetadata(s.code);
                return (sourceUrl && s.sourceUrl === sourceUrl) || (m.name === meta.name && m.namespace === meta.namespace);
            });
            if (existing) targetId = existing.id;
        }

        if (targetId) {
            const idx = this.scripts.findIndex((s) => s.id === targetId);
            if (idx >= 0) {
                const prev = this.scripts[idx];
                this.scripts[idx] = {
                    ...prev,
                    code: cleanCode,
                    enabled: typeof enabled === 'boolean' ? enabled : prev.enabled !== false,
                    sourceUrl: sourceUrl !== undefined ? sourceUrl : (prev.sourceUrl || ''),
                    customMatches: Array.isArray(customMatches) ? customMatches : (prev.customMatches || []),
                    customExcludes: Array.isArray(customExcludes) ? customExcludes : (prev.customExcludes || []),
                    runAtOverride: runAtOverride !== undefined ? runAtOverride : (prev.runAtOverride || 'auto'),
                    requiredCodes: deps.requiredCodes,
                    resources: deps.resources,
                    updatedAt: now
                };
                await this.saveScripts();
                return { ok: true, script: { ...this.scripts[idx], meta } };
            }
        }
        const newScript = {
            id: `us_${now}_${crypto.randomBytes(3).toString('hex')}`,
            code: cleanCode,
            enabled: typeof enabled === 'boolean' ? enabled : true,
            sourceUrl: sourceUrl || '',
            customMatches: Array.isArray(customMatches) ? customMatches : [],
            customExcludes: Array.isArray(customExcludes) ? customExcludes : [],
            runAtOverride: runAtOverride || 'auto',
            requiredCodes: deps.requiredCodes,
            resources: deps.resources,
            createdAt: now,
            updatedAt: now
        };
        this.scripts.unshift(newScript);
        await this.saveScripts();
        return { ok: true, script: { ...newScript, meta } };
    }

    async fetchScriptFromUrl(url) {
        try {
            const code = await fetchTextUrl(url, 12000);
            if (!/\/\/\s*==UserScript==/.test(code)) {
                return { ok: false, error: 'URL does not contain a valid ==UserScript== header' };
            }
            const meta = parseUserscriptMetadata(code);
            const existing = this.scripts.find((s) => {
                const m = parseUserscriptMetadata(s.code);
                return s.sourceUrl === url || (m.name === meta.name && m.namespace === meta.namespace);
            });
            return {
                ok: true,
                url,
                code,
                meta,
                existingId: existing ? existing.id : null,
                existingVersion: existing ? parseUserscriptMetadata(existing.code).version : null
            };
        } catch (err) {
            return { ok: false, error: err.message || 'Failed to fetch userscript' };
        }
    }

    async updateScript(id) {
        const idx = this.scripts.findIndex((s) => s.id === id);
        if (idx < 0) return { ok: false, error: 'Script not found' };
        const script = this.scripts[idx];
        const meta = parseUserscriptMetadata(script.code);
        const fetchUrl = meta.downloadURL || meta.updateURL || script.sourceUrl;
        if (!fetchUrl) return { ok: false, error: 'No @downloadURL, @updateURL, or source URL available' };
        const fetched = await this.fetchScriptFromUrl(fetchUrl);
        if (!fetched.ok) return fetched;
        const oldVersion = meta.version;
        const newVersion = fetched.meta?.version;
        await this.saveScript({ id: script.id, code: fetched.code, sourceUrl: fetchUrl });
        return { ok: true, updated: fetched.code !== script.code, oldVersion, newVersion };
    }

    async updateScriptSettings(id, { customMatches, customExcludes, runAtOverride } = {}) {
        const idx = this.scripts.findIndex((s) => s.id === id);
        if (idx < 0) return { ok: false, error: 'Script not found' };
        if (Array.isArray(customMatches)) this.scripts[idx].customMatches = customMatches;
        if (Array.isArray(customExcludes)) this.scripts[idx].customExcludes = customExcludes;
        if (typeof runAtOverride === 'string') this.scripts[idx].runAtOverride = runAtOverride;
        this.scripts[idx].updatedAt = Date.now();
        await this.saveScripts();
        return { ok: true };
    }

    getScriptStorage(id) {
        return { ...(this.storage[id] || {}) };
    }

    async clearScriptStorage(id) {
        if (this.storage[id]) {
            const prevEntries = Object.entries(this.storage[id]);
            delete this.storage[id];
            await this.saveStorage().catch(() => {});
            for (const [k, oldVal] of prevEntries) {
                this.broadcastGmValueChanged(id, k, oldVal, undefined, true, 0);
            }
        }
        this.broadcastChanged();
        return { ok: true };
    }

    async toggleScript(id, enabled) {
        const idx = this.scripts.findIndex((s) => s.id === id);
        if (idx < 0) return { ok: false, error: 'Script not found' };
        this.scripts[idx].enabled = Boolean(enabled);
        this.scripts[idx].updatedAt = Date.now();
        await this.saveScripts();
        return { ok: true };
    }

    async deleteScript(id) {
        const next = this.scripts.filter((s) => s.id !== id);
        if (next.length === this.scripts.length) return { ok: false, error: 'Script not found' };
        this.scripts = next;
        if (this.storage[id]) {
            delete this.storage[id];
            await this.saveStorage().catch(() => {});
        }
        await this.saveScripts();
        return { ok: true };
    }

    async importFromFile(parentWin) {
        const res = await dialog.showOpenDialog(parentWin || undefined, {
            title: 'Import Userscript (.user.js)',
            filters: [{ name: 'Userscripts', extensions: ['js'] }],
            properties: ['openFile']
        });
        if (res.canceled || !res.filePaths?.[0]) return { ok: false, canceled: true };
        const code = await fs.readFile(res.filePaths[0], 'utf8');
        return await this.saveScript({ code, enabled: true });
    }

    async exportScriptToFile(id, parentWin) {
        const script = this.scripts.find((s) => s.id === id);
        if (!script) return { ok: false, error: 'Script not found' };
        const meta = parseUserscriptMetadata(script.code);
        const safeName = (meta.name || 'script').replace(/[<>:"/\\|?*\x00-\x1f]/g, '_');
        const res = await dialog.showSaveDialog(parentWin || undefined, {
            title: 'Export Userscript',
            defaultPath: `${safeName}.user.js`,
            filters: [{ name: 'Userscripts', extensions: ['user.js', 'js'] }]
        });
        if (res.canceled || !res.filePath) return { ok: false, canceled: true };
        await fs.writeFile(res.filePath, script.code, 'utf8');
        return { ok: true, filePath: res.filePath };
    }

    getMatchedScriptsForUrl(url) {
        if (!this.config.enabled) return [];
        return this.listScripts().filter((s) => s.enabled && doesUserscriptMatchUrl(s, url));
    }

    buildInjectedCode(rawScript, wcId = 0) {
        const meta = parseUserscriptMetadata(rawScript.code);
        const initialStore = this.storage[rawScript.id] || {};
        const initialTabObj = this.tabData.get(`${rawScript.id}:${wcId}`) || {};
        const resources = rawScript.resources || {};
        const requiredCodes = Array.isArray(rawScript.requiredCodes) ? rawScript.requiredCodes : [];
        const metaHeaderMatch = String(rawScript.code || '').match(/\/\/\s*==UserScript==[\s\S]*?\/\/\s*==\/UserScript==/);
        const scriptMetaStr = metaHeaderMatch ? metaHeaderMatch[0] : '';
        return `(() => {
            try {
                const __usId = ${JSON.stringify(rawScript.id)};
                window.__qbrowseUsRan = window.__qbrowseUsRan || Object.create(null);
                if (window.__qbrowseUsRan[__usId]) return;
                window.__qbrowseUsRan[__usId] = true;

                const __myWcId = ${JSON.stringify(wcId || 0)};
                const __gmStore = ${JSON.stringify(initialStore)};
                let __myTabObj = ${JSON.stringify(initialTabObj)};
                const __gmResources = ${JSON.stringify(resources)};
                const __clone = (v) => {
                    if (v === undefined || v === null || typeof v !== 'object') return v;
                    if (typeof structuredClone === 'function') {
                        try { return structuredClone(v); } catch (_) {}
                    }
                    try { return JSON.parse(JSON.stringify(v)); } catch (_) { return v; }
                };
                const __gmSend = (action, payload) => {
                    try {
                        window.postMessage({ __qbrowseUsGm: true, scriptId: __usId, action, payload }, '*');
                    } catch (_) {}
                };
                const __valListeners = new Map();
                let __nextValListenerId = 1;
                const __notifyValListeners = (key, oldVal, newVal, remote) => {
                    for (const entry of __valListeners.values()) {
                        if (entry && entry.name === key && typeof entry.cb === 'function') {
                            try {
                                entry.cb(key, __clone(oldVal), __clone(newVal), Boolean(remote));
                            } catch (cbErr) {
                                console.warn('[QBrowse Userscripts] ValueChangeListener error:', cbErr);
                            }
                        }
                    }
                };
                window.addEventListener('message', (ev) => {
                    if (!ev || ev.source !== window || !ev.data || !ev.data.__qbrowseUsGmValChanged) return;
                    if (ev.data.scriptId !== __usId) return;
                    if (ev.data.senderWcId === __myWcId) return;
                    const key = ev.data.key;
                    const prev = Object.prototype.hasOwnProperty.call(__gmStore, key) ? __clone(__gmStore[key]) : undefined;
                    if (ev.data.deleted) {
                        delete __gmStore[key];
                        __notifyValListeners(key, prev, undefined, true);
                    } else {
                        __gmStore[key] = __clone(ev.data.newValue);
                        __notifyValListeners(key, prev, ev.data.newValue, true);
                    }
                });

                const unsafeWindow = window;
                const GM_info = {
                    script: ${JSON.stringify({
                        name: meta.name,
                        namespace: meta.namespace,
                        version: meta.version,
                        description: meta.description,
                        author: meta.author,
                        matches: meta.matches,
                        includes: meta.includes,
                        excludes: meta.excludes,
                        grant: meta.grants,
                        'run-at': meta.runAt
                    })},
                    scriptMetaStr: ${JSON.stringify(scriptMetaStr)},
                    scriptHandler: 'QBrowse Userscripts',
                    version: '1.2.0'
                };
                const GM_log = (...args) => console.log('[Userscript:' + GM_info.script.name + ']', ...args);
                const GM_getValue = (key, defVal) => Object.prototype.hasOwnProperty.call(__gmStore, key) ? __clone(__gmStore[key]) : defVal;
                const GM_setValue = (key, val) => {
                    const oldVal = Object.prototype.hasOwnProperty.call(__gmStore, key) ? __clone(__gmStore[key]) : undefined;
                    __gmStore[key] = __clone(val);
                    __gmSend('setValue', { key, val });
                    __notifyValListeners(key, oldVal, val, false);
                };
                const GM_deleteValue = (key) => {
                    const oldVal = Object.prototype.hasOwnProperty.call(__gmStore, key) ? __clone(__gmStore[key]) : undefined;
                    delete __gmStore[key];
                    __gmSend('deleteValue', { key });
                    __notifyValListeners(key, oldVal, undefined, false);
                };
                const GM_listValues = () => Object.keys(__gmStore);
                const GM_getValues = (keysOrDefaults) => {
                    if (Array.isArray(keysOrDefaults)) {
                        const out = {};
                        for (const k of keysOrDefaults) {
                            if (Object.prototype.hasOwnProperty.call(__gmStore, k)) out[k] = __clone(__gmStore[k]);
                        }
                        return out;
                    }
                    if (keysOrDefaults && typeof keysOrDefaults === 'object') {
                        const out = {};
                        for (const [k, defVal] of Object.entries(keysOrDefaults)) {
                            out[k] = GM_getValue(k, defVal);
                        }
                        return out;
                    }
                    const out = {};
                    for (const k of Object.keys(__gmStore)) out[k] = __clone(__gmStore[k]);
                    return out;
                };
                const GM_setValues = (obj) => {
                    if (!obj || typeof obj !== 'object') return;
                    const cleanEntries = {};
                    for (const [k, v] of Object.entries(obj)) {
                        const oldVal = Object.prototype.hasOwnProperty.call(__gmStore, k) ? __clone(__gmStore[k]) : undefined;
                        __gmStore[k] = __clone(v);
                        cleanEntries[k] = v;
                        __notifyValListeners(k, oldVal, v, false);
                    }
                    __gmSend('setValues', { entries: cleanEntries });
                };
                const GM_deleteValues = (keys) => {
                    if (!Array.isArray(keys)) return;
                    for (const k of keys) {
                        const oldVal = Object.prototype.hasOwnProperty.call(__gmStore, k) ? __clone(__gmStore[k]) : undefined;
                        delete __gmStore[k];
                        __notifyValListeners(k, oldVal, undefined, false);
                    }
                    __gmSend('deleteValues', { keys });
                };
                const GM_addValueChangeListener = (name, cb) => {
                    const id = __nextValListenerId++;
                    __valListeners.set(id, { name: String(name), cb });
                    return id;
                };
                const GM_removeValueChangeListener = (id) => {
                    __valListeners.delete(id);
                };
                const GM_getTab = (cb) => {
                    const copy = __clone(__myTabObj);
                    if (typeof cb === 'function') {
                        try { cb(copy); } catch (_) {}
                    }
                    return copy;
                };
                const GM_saveTab = (tabObj, cb) => {
                    __myTabObj = (tabObj && typeof tabObj === 'object') ? __clone(tabObj) : {};
                    __gmSend('saveTab', { tabObj: __myTabObj });
                    if (typeof cb === 'function') {
                        try { cb(); } catch (_) {}
                    }
                };
                const GM_getTabs = (cb) => new Promise((resolve) => {
                    const reqId = 'tabs_' + Date.now() + '_' + Math.random().toString(36).slice(2);
                    const onMsg = (ev) => {
                        if (!ev || ev.source !== window || !ev.data || !ev.data.__qbrowseUsGmTabsRes || ev.data.reqId !== reqId) return;
                        window.removeEventListener('message', onMsg);
                        const tabs = ev.data.tabs && typeof ev.data.tabs === 'object' ? ev.data.tabs : {};
                        if (typeof cb === 'function') {
                            try { cb(tabs); } catch (_) {}
                        }
                        resolve(tabs);
                    };
                    window.addEventListener('message', onMsg);
                    window.postMessage({ __qbrowseUsGmTabsReq: true, reqId, scriptId: __usId }, '*');
                });
                const GM_addStyle = (css) => {
                    const st = document.createElement('style');
                    st.textContent = String(css || '');
                    (document.head || document.documentElement).appendChild(st);
                    return st;
                };
                const GM_addElement = (parentOrTag, tagOrAttrs, maybeAttrs) => {
                    let parent = document.head || document.documentElement;
                    let tagName = parentOrTag;
                    let attrs = tagOrAttrs;
                    if (typeof parentOrTag !== 'string' && parentOrTag && parentOrTag.appendChild) {
                        parent = parentOrTag;
                        tagName = tagOrAttrs;
                        attrs = maybeAttrs;
                    }
                    const el = document.createElement(String(tagName));
                    if (attrs && typeof attrs === 'object') {
                        for (const [k, v] of Object.entries(attrs)) {
                            if (k === 'textContent') el.textContent = String(v);
                            else el.setAttribute(k, String(v));
                        }
                    }
                    parent.appendChild(el);
                    return el;
                };
                const GM_getResourceText = (name) => (__gmResources[name] && __gmResources[name].text) || '';
                const GM_getResourceURL = (name) => (__gmResources[name] && __gmResources[name].url) || '';
                const GM_setClipboard = (text) => { __gmSend('setClipboard', { text: String(text || '') }); };
                const GM_openInTab = (url, opts) => {
                    const active = typeof opts === 'boolean' ? !opts : (opts && opts.active !== false);
                    window.open(url, '_blank', active ? '' : 'noopener');
                };
                const GM_registerMenuCommand = () => 0;
                const GM_unregisterMenuCommand = () => {};
                const GM_notification = (details, ondone) => {
                    const title = typeof details === 'string' ? details : (details?.title || GM_info.script.name);
                    const body = typeof details === 'string' ? '' : (details?.text || '');
                    __gmSend('notify', { title, body });
                    if (typeof ondone === 'function') setTimeout(ondone, 50);
                };
                const GM_download = (urlOrOpts, name) => {
                    const url = typeof urlOrOpts === 'string' ? urlOrOpts : urlOrOpts?.url;
                    const filename = typeof urlOrOpts === 'string' ? name : urlOrOpts?.name;
                    if (!url) return;
                    const a = document.createElement('a');
                    a.href = url;
                    if (filename) a.download = filename;
                    a.click();
                };
                const GM_xmlhttpRequest = (details) => {
                    if (!details || !details.url) return;
                    const reqId = 'xhr_' + Date.now() + '_' + Math.random().toString(36).slice(2);
                    const onMsg = (ev) => {
                        if (!ev || ev.source !== window || !ev.data || !ev.data.__qbrowseUsGmXhrRes || ev.data.reqId !== reqId) return;
                        window.removeEventListener('message', onMsg);
                        if (ev.data.ok) {
                            details.onload && details.onload(ev.data.response);
                        } else {
                            details.onerror && details.onerror(new Error(ev.data.error || 'Request failed'));
                        }
                    };
                    window.addEventListener('message', onMsg);
                    window.postMessage({
                        __qbrowseUsGmXhrReq: true,
                        reqId,
                        details: {
                            url: details.url,
                            method: details.method || 'GET',
                            headers: details.headers || {},
                            data: typeof details.data === 'string' ? details.data : undefined
                        }
                    }, '*');
                };
                const __wrapXhrResponse = (details) => {
                    if (!details) return details;
                    const origOnload = details.onload;
                    const origOnloadend = details.onloadend;
                    const origOnReady = details.onreadystatechange;
                    return {
                        ...details,
                        onload: (res) => {
                            if (typeof origOnReady === 'function') {
                                try { origOnReady(res); } catch (_) {}
                            }
                            if (typeof origOnload === 'function') {
                                try { origOnload(res); } catch (_) {}
                            }
                            if (typeof origOnloadend === 'function') {
                                try { origOnloadend(res); } catch (_) {}
                            }
                        }
                    };
                };
                const GM_xmlhttpRequestWrapped = (details) => GM_xmlhttpRequest(__wrapXhrResponse(details));
                const GM = {
                    info: GM_info,
                    getValue: async (k, d) => GM_getValue(k, d),
                    setValue: async (k, v) => GM_setValue(k, v),
                    deleteValue: async (k) => GM_deleteValue(k),
                    listValues: async () => GM_listValues(),
                    getValues: async (k) => GM_getValues(k),
                    setValues: async (o) => GM_setValues(o),
                    deleteValues: async (k) => GM_deleteValues(k),
                    addValueChangeListener: async (n, cb) => GM_addValueChangeListener(n, cb),
                    removeValueChangeListener: async (id) => GM_removeValueChangeListener(id),
                    getTab: async () => GM_getTab(),
                    saveTab: async (t) => GM_saveTab(t),
                    getTabs: async () => GM_getTabs(),
                    addStyle: async (c) => GM_addStyle(c),
                    addElement: async (p, t, a) => GM_addElement(p, t, a),
                    getResourceText: async (n) => GM_getResourceText(n),
                    getResourceUrl: async (n) => GM_getResourceURL(n),
                    setClipboard: async (t) => GM_setClipboard(t),
                    openInTab: async (u, o) => GM_openInTab(u, o),
                    registerMenuCommand: async () => 0,
                    notification: async (d) => GM_notification(d),
                    xmlHttpRequest: GM_xmlhttpRequestWrapped
                };
                ${requiredCodes.join('\n;\n')}
                ${rawScript.code}
            } catch (err) {
                console.warn('[QBrowse Userscripts] Error in', ${JSON.stringify(meta.name)}, err);
            }
        })();`;
    }

    async injectForWebContents(wc, url, phase = 'document-end', { isPrivateSpace = false } = {}) {
        if (!this.config.enabled) return;
        if (isPrivateSpace && !this.config.allowInPrivate) return;
        if (!wc || wc.isDestroyed() || !url) return;

        this.trackWebContentsCleanup(wc);

        const matched = this.scripts.filter((raw) => {
            if (raw.enabled === false) return false;
            const meta = parseUserscriptMetadata(raw.code);
            const view = { ...raw, meta };
            if (!doesUserscriptMatchUrl(view, url)) return false;
            const effectiveRunAt = (raw.runAtOverride && raw.runAtOverride !== 'auto')
                ? raw.runAtOverride
                : (meta.runAt || 'document-end').toLowerCase();
            if (phase === 'document-start') return effectiveRunAt === 'document-start';
            if (phase === 'document-end') return effectiveRunAt === 'document-end' || effectiveRunAt === 'document-body' || effectiveRunAt === 'document-start' || effectiveRunAt !== 'document-idle';
            if (phase === 'document-idle') return effectiveRunAt === 'document-idle';
            return false;
        });

        for (const rawScript of matched) {
            try {
                await wc.executeJavaScript(this.buildInjectedCode(rawScript, wc.id), true);
            } catch (_) {}
        }
    }

    registerIpc() {
        if (this.ipcRegistered) return;
        this.ipcRegistered = true;

        ipcMain.handle('userscripts-list', () => this.listScripts());
        ipcMain.handle('userscripts-get-for-url', (event, url) => this.getMatchedScriptsForUrl(url));
        ipcMain.handle('userscripts-get-config', () => this.getConfig());
        ipcMain.handle('userscripts-set-config', async (event, patch) => {
            this.helpers?.assertTrustedAppShell?.(event, 'userscripts-set-config');
            return await this.setConfig(patch);
        });
        ipcMain.handle('userscripts-fetch-url', async (event, url) => {
            this.helpers?.assertTrustedAppShell?.(event, 'userscripts-fetch-url');
            return await this.fetchScriptFromUrl(url);
        });
        ipcMain.handle('userscripts-save', async (event, payload) => {
            this.helpers?.assertTrustedAppShell?.(event, 'userscripts-save');
            return await this.saveScript(payload);
        });
        ipcMain.handle('userscripts-update-script', async (event, id) => {
            this.helpers?.assertTrustedAppShell?.(event, 'userscripts-update-script');
            return await this.updateScript(id);
        });
        ipcMain.handle('userscripts-update-settings', async (event, { id, ...settings } = {}) => {
            this.helpers?.assertTrustedAppShell?.(event, 'userscripts-update-settings');
            return await this.updateScriptSettings(id, settings);
        });
        ipcMain.handle('userscripts-get-storage', (event, id) => {
            this.helpers?.assertTrustedAppShell?.(event, 'userscripts-get-storage');
            return this.getScriptStorage(id);
        });
        ipcMain.handle('userscripts-clear-storage', async (event, id) => {
            this.helpers?.assertTrustedAppShell?.(event, 'userscripts-clear-storage');
            return await this.clearScriptStorage(id);
        });
        ipcMain.handle('userscripts-toggle', async (event, { id, enabled } = {}) => {
            this.helpers?.assertTrustedAppShell?.(event, 'userscripts-toggle');
            return await this.toggleScript(id, enabled);
        });
        ipcMain.handle('userscripts-delete', async (event, id) => {
            this.helpers?.assertTrustedAppShell?.(event, 'userscripts-delete');
            return await this.deleteScript(id);
        });
        ipcMain.handle('userscripts-import-file', async (event) => {
            this.helpers?.assertTrustedAppShell?.(event, 'userscripts-import-file');
            const win = this.helpers?.getMainWindow?.();
            return await this.importFromFile(win);
        });
        ipcMain.handle('userscripts-export-file', async (event, id) => {
            this.helpers?.assertTrustedAppShell?.(event, 'userscripts-export-file');
            const win = this.helpers?.getMainWindow?.();
            return await this.exportScriptToFile(id, win);
        });
        ipcMain.handle('userscript-gm-xhr', async (event, details = {}) => {
            try {
                if (!details || !details.url || !/^https?:\/\//i.test(details.url)) {
                    return { ok: false, error: 'Invalid URL' };
                }
                const controller = new AbortController();
                const timer = setTimeout(() => controller.abort(), 15000);
                try {
                    const res = await net.fetch(details.url, {
                        method: String(details.method || 'GET').toUpperCase(),
                        headers: details.headers && typeof details.headers === 'object' ? details.headers : {},
                        body: typeof details.data === 'string' ? details.data : undefined,
                        redirect: 'follow',
                        signal: controller.signal
                    });
                    const responseText = await res.text();
                    let responseHeaders = '';
                    try {
                        const pairs = [];
                        res.headers.forEach((v, k) => pairs.push(`${k}: ${v}`));
                        responseHeaders = pairs.join('\r\n');
                    } catch (_) {}
                    return {
                        ok: true,
                        response: {
                            status: res.status,
                            statusText: res.statusText,
                            responseText,
                            response: responseText,
                            responseHeaders,
                            readyState: 4,
                            finalUrl: res.url
                        }
                    };
                } finally {
                    clearTimeout(timer);
                }
            } catch (err) {
                return { ok: false, error: err.message || 'XHR failed' };
            }
        });
        ipcMain.handle('userscript-gm-get-tabs', (event, scriptId) => {
            if (!scriptId) return {};
            const liveIds = new Set();
            try {
                for (const wc of webContents.getAllWebContents()) {
                    if (wc && !wc.isDestroyed() && wc.getType() === 'webview') {
                        liveIds.add(wc.id);
                    }
                }
            } catch (_) {}
            const prefix = `${scriptId}:`;
            const out = {};
            for (const [k, tabObj] of this.tabData.entries()) {
                if (!k.startsWith(prefix)) continue;
                const wcIdStr = k.slice(prefix.length);
                const wcIdNum = Number(wcIdStr);
                if (!liveIds.has(wcIdNum)) {
                    this.tabData.delete(k);
                    continue;
                }
                out[wcIdStr] = tabObj;
            }
            return out;
        });
        ipcMain.on('userscript-gm-action', (event, { scriptId, action, payload } = {}) => {
            if (!scriptId || !action) return;
            const senderWcId = event.sender?.id || 0;
            if (action === 'setValue' && payload?.key !== undefined) {
                if (!this.storage[scriptId]) this.storage[scriptId] = {};
                const oldVal = Object.prototype.hasOwnProperty.call(this.storage[scriptId], payload.key)
                    ? this.storage[scriptId][payload.key]
                    : undefined;
                this.storage[scriptId][payload.key] = payload.val;
                this.broadcastGmValueChanged(scriptId, payload.key, oldVal, payload.val, false, senderWcId);
                this.scheduleSaveStorage();
            } else if (action === 'deleteValue' && payload?.key !== undefined) {
                if (this.storage[scriptId]) {
                    const oldVal = Object.prototype.hasOwnProperty.call(this.storage[scriptId], payload.key)
                        ? this.storage[scriptId][payload.key]
                        : undefined;
                    delete this.storage[scriptId][payload.key];
                    this.broadcastGmValueChanged(scriptId, payload.key, oldVal, undefined, true, senderWcId);
                    this.scheduleSaveStorage();
                }
            } else if (action === 'setValues' && payload?.entries && typeof payload.entries === 'object') {
                if (!this.storage[scriptId]) this.storage[scriptId] = {};
                for (const [k, v] of Object.entries(payload.entries)) {
                    const oldVal = Object.prototype.hasOwnProperty.call(this.storage[scriptId], k)
                        ? this.storage[scriptId][k]
                        : undefined;
                    this.storage[scriptId][k] = v;
                    this.broadcastGmValueChanged(scriptId, k, oldVal, v, false, senderWcId);
                }
                this.scheduleSaveStorage();
            } else if (action === 'deleteValues' && Array.isArray(payload?.keys)) {
                if (this.storage[scriptId]) {
                    for (const k of payload.keys) {
                        const oldVal = Object.prototype.hasOwnProperty.call(this.storage[scriptId], k)
                            ? this.storage[scriptId][k]
                            : undefined;
                        delete this.storage[scriptId][k];
                        this.broadcastGmValueChanged(scriptId, k, oldVal, undefined, true, senderWcId);
                    }
                    this.scheduleSaveStorage();
                }
            } else if (action === 'saveTab') {
                if (event.sender && !event.sender.isDestroyed()) {
                    this.trackWebContentsCleanup(event.sender);
                }
                this.tabData.set(`${scriptId}:${senderWcId}`, (payload?.tabObj && typeof payload.tabObj === 'object') ? payload.tabObj : {});
            } else if (action === 'setClipboard' && payload?.text !== undefined) {
                try { clipboard.writeText(String(payload.text)); } catch (_) {}
            } else if (action === 'notify' && payload?.title) {
                try {
                    const { Notification } = require('electron');
                    if (Notification.isSupported()) {
                        new Notification({ title: String(payload.title), body: String(payload.body || '') }).show();
                    }
                } catch (_) {}
            }
        });
    }
}

module.exports = new UserscriptEngine();
module.exports.DEFAULT_SCRIPT_TEMPLATE = DEFAULT_SCRIPT_TEMPLATE;
module.exports.parseUserscriptMetadata = parseUserscriptMetadata;
