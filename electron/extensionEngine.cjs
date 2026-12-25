const path = require('path');
const fs = require('fs/promises');
const fsSync = require('fs');
const crypto = require('crypto');
const { ipcMain, session, Notification, webContents, BrowserWindow, screen } = require('electron');
const extensionDnrEngine = require('./extensionDnrEngine.cjs');

const CWS_ID_RE = /^[a-p]{32}$/;

const SHIM_FILENAME = 'qbrowse_mv3_shim.js';
const SW_ENTRY_FILENAME = 'qbrowse_sw_entry.js';
const ORIG_MANIFEST_FILENAME = 'qbrowse_orig_manifest.json';
const LEGACY_SHIM_FILENAME = '_qbrowse_mv3_shim.js';
const LEGACY_SW_ENTRY_FILENAME = '_qbrowse_sw_entry.js';
const LEGACY_ORIG_MANIFEST_FILENAME = '_qbrowse_orig_manifest.json';
const ELECTRON_UNSUPPORTED_PERMISSIONS = new Set([
  'contextMenus',
  'sidePanel',
  'webNavigation',
  'notifications',
  'privacy',
  'bookmarks',
  'history',
  'downloads',
  'browsingData',
  'sessions',
  'tabGroups',
  'identity',
  'declarativeContent',
  'userScripts',
  'topSites',
  'readingList',
  'search',
  'fontSettings',
  'contentSettings',
  'favicon',
  'declarativeNetRequest',
  'declarativeNetRequestWithHostAccess',
  'declarativeNetRequestFeedback',
  'webRequestBlocking',
  'cookies',
  'chrome://favicon/',
  'chrome://favicon/*'
]);

class ExtensionEngine {
  constructor() {
    this.app = null;
    this.rustBridge = null;
    this.helpers = null;
    this.initialized = false;
    this.ipcRegistered = false;

    this.registryPath = '';
    this.registry = {}; // { [profileId]: { [extId]: entry } }

    this.configuredPartitions = new Set();
    this.runtimeIdToEntry = new Map(); // runtimeId -> { profileId, extId }
    this.extKeyToRuntimeId = new Map(); // `${profileId}:${extId}` -> runtimeId

    this.tabsByWindow = new Map(); // windowId -> tab[]
    this.lastFocusedWindowId = null;

    this.actionStates = new Map(); // `${profileId}:${extId}` -> actionState
    this.contextMenus = new Map(); // `${profileId}:${extId}` -> Map<menuItemId, item>
    this.grantedPermissions = new Map(); // `${profileId}:${extId}` -> { permissions: Set, origins: Set }
    this.dynamicScripts = new Map(); // `${profileId}:${extId}` -> Map<id, scriptDef>
    this.userScripts = new Map(); // `${profileId}:${extId}` -> Map<id, userScriptDef>
    this.userScriptWorlds = new Map(); // `${profileId}:${extId}` -> Map<worldId, worldConfig>
    this.developerMode = false;
    this.userScriptsPath = '';
    this.stagedPaths = new Map(); // extId -> { resolvedDir, stagingParent }
    this.extensionPopoutWindows = new Map(); // winId -> { inApp?, win?, shellWin?, extId, runtimeId, profileId, url, tabId, webContentsId? }
    this.attachedServiceWorkers = new WeakSet();
    this.nextPopoutWinId = 900001;
    this.nextPopoutTabId = 950001;
  }

  buildShellWindowInfo(win, populate = false, enrichTab = null) {
    if (!win || win.isDestroyed()) return null;
    const bounds = win.getBounds();
    const info = {
      id: win.id,
      focused: win.isFocused(),
      top: bounds.y,
      left: bounds.x,
      width: bounds.width,
      height: bounds.height,
      type: 'normal',
      state: win.isMinimized() ? 'minimized' : (win.isMaximized() ? 'maximized' : 'normal'),
      incognito: false,
      alwaysOnTop: win.isAlwaysOnTop()
    };
    if (populate) {
      const mapper = typeof enrichTab === 'function' ? enrichTab : (t) => t;
      info.tabs = this.getAllTabs().filter((t) => t.windowId === win.id).map(mapper);
    }
    return info;
  }

  buildPopoutTabInfo(rec, active = true) {
    if (!rec) return null;
    if (rec.inApp) {
      if (rec.shellWin && rec.shellWin.isDestroyed()) return null;
      let liveUrl = rec.url || '';
      let liveTitle = '';
      if (rec.webContentsId) {
        try {
          const wc = webContents.fromId(rec.webContentsId);
          if (wc && !wc.isDestroyed()) {
            liveUrl = wc.getURL() || liveUrl;
            liveTitle = wc.getTitle() || '';
          }
        } catch (_) {}
      }
      return {
        id: rec.webContentsId || rec.tabId,
        windowId: rec.winId,
        index: 0,
        active,
        highlighted: active,
        pinned: false,
        url: liveUrl,
        title: liveTitle || rec.name || rec.extId || 'Extension',
        status: 'complete'
      };
    }
    if (!rec.win || rec.win.isDestroyed()) return null;
    let liveUrl = rec.url || '';
    let liveTitle = '';
    try {
      const wc = rec.win.webContents;
      if (wc && !wc.isDestroyed()) {
        liveUrl = wc.getURL() || liveUrl;
        liveTitle = wc.getTitle() || '';
      }
    } catch (_) {}
    return {
      id: rec.tabId,
      windowId: rec.win.id,
      index: 0,
      active,
      highlighted: active,
      pinned: false,
      url: liveUrl,
      title: liveTitle || rec.extId || 'Extension',
      status: 'complete'
    };
  }

  buildPopoutWindowInfo(rec, populate = true) {
    if (!rec) return null;
    if (rec.inApp) {
      if (rec.shellWin && rec.shellWin.isDestroyed()) return null;
      const width = rec.width || 400;
      const height = rec.height || 580;
      let left = rec.left ?? 100;
      let top = rec.top ?? 100;
      if (rec.shellWin && !rec.shellWin.isDestroyed()) {
        try {
          const b = rec.shellWin.getBounds();
          left = Math.round(b.x + (b.width - width) / 2);
          top = Math.round(b.y + (b.height - height) / 2);
        } catch (_) {}
      }
      const info = {
        id: rec.winId,
        focused: rec.focused !== false,
        top,
        left,
        width,
        height,
        type: 'popup',
        state: 'normal',
        incognito: false,
        alwaysOnTop: true
      };
      if (populate) {
        const tab = this.buildPopoutTabInfo(rec, rec.focused !== false);
        info.tabs = tab ? [tab] : [];
      }
      return info;
    }
    if (!rec.win || rec.win.isDestroyed()) return null;
    const bounds = rec.win.getBounds();
    const info = {
      id: rec.win.id,
      focused: rec.win.isFocused(),
      top: bounds.y,
      left: bounds.x,
      width: bounds.width,
      height: bounds.height,
      type: 'popup',
      state: rec.win.isMinimized() ? 'minimized' : (rec.win.isMaximized() ? 'maximized' : 'normal'),
      incognito: false,
      alwaysOnTop: rec.win.isAlwaysOnTop()
    };
    if (populate) {
      const tab = this.buildPopoutTabInfo(rec, true);
      info.tabs = tab ? [tab] : [];
    }
    return info;
  }

  registerInAppPopoutWebContents(winId, webContentsId) {
    const rec = this.extensionPopoutWindows.get(Number(winId));
    if (!rec || !rec.inApp || !webContentsId) return;
    const wcId = Number(webContentsId);
    rec.webContentsId = wcId;
    rec.tabId = wcId;
    try {
      const wc = webContents.fromId(wcId);
      if (wc && !wc.isDestroyed()) {
        wc.once('destroyed', () => {
          this.closeInAppPopout(rec.winId, { notifyRenderer: false });
        });
      }
    } catch (_) {}
  }

  closeInAppPopout(winId, { notifyRenderer = true } = {}) {
    const numId = Number(winId);
    const rec = this.extensionPopoutWindows.get(numId);
    if (!rec || !rec.inApp) return false;
    this.extensionPopoutWindows.delete(numId);

    if (notifyRenderer) {
      if (rec.shellWin && !rec.shellWin.isDestroyed()) {
        try { rec.shellWin.webContents.send('ext-popout-close', { winId: rec.winId }); } catch (_) {}
      } else {
        this.broadcastToShells('ext-popout-close', { winId: rec.winId });
      }
    }

    this.dispatchEventToExtension(rec.runtimeId, 'windows.onRemoved', [rec.winId]);
    console.log(`[ExtensionEngine] Closed in-app extension popout winId=${rec.winId} ext=${rec.extId}`);
    return true;
  }

  closeExtensionPopouts(extId) {
    if (!extId) return;
    for (const [winId, rec] of Array.from(this.extensionPopoutWindows.entries())) {
      if (rec && rec.extId === extId) {
        if (rec.inApp) {
          this.closeInAppPopout(winId, { notifyRenderer: true });
        } else {
          try {
            if (rec.win && !rec.win.isDestroyed()) rec.win.close();
          } catch (_) {}
          this.extensionPopoutWindows.delete(winId);
        }
      }
    }
  }

  isPathInsideDir(parentDir, childPath) {
    if (!parentDir || !childPath) return false;
    const resolveReal = (p) => {
      const abs = path.resolve(String(p));
      try {
        return typeof fsSync.realpathSync.native === 'function'
          ? fsSync.realpathSync.native(abs)
          : fsSync.realpathSync(abs);
      } catch {
        return abs;
      }
    };
    let normParent = resolveReal(parentDir);
    let normChild = resolveReal(childPath);
    if (process.platform === 'win32') {
      normParent = normParent.toLowerCase();
      normChild = normChild.toLowerCase();
    }
    const rel = path.relative(normParent, normChild);
    return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
  }

  normalizeProfileId(profileId) {
    const raw = typeof profileId === 'string' ? profileId.trim() : '';
    if (!raw) return 'default';
    if (raw === 'ghost' || raw === 'tor' || raw === 'defaultSession') {
      throw new Error(`Extensions are strictly forbidden in ${raw} session.`);
    }
    return raw.replace(/[^a-zA-Z0-9_-]/g, '_') || 'default';
  }

  extKey(profileId, extId) {
    return `${this.normalizeProfileId(profileId)}:${String(extId)}`;
  }

  getProfilePartition(profileId) {
    return `persist:profile_${this.normalizeProfileId(profileId)}`;
  }

  getProfileSession(profileId) {
    const pid = this.normalizeProfileId(profileId);
    const partition = this.getProfilePartition(pid);
    const ses = session.fromPartition(partition);
    extensionDnrEngine.bindSessionProfile(ses, pid);
    this.ensureSessionPreloads(ses, partition);
    return ses;
  }

  ensureSessionPreloads(ses, partition) {
    if (!ses || this.configuredPartitions.has(partition)) return;
    this.configuredPartitions.add(partition);

    const swPreloadPath = path.join(__dirname, 'extension_sw_preload.cjs');
    const framePreloadPath = path.join(__dirname, 'extension_page_preload.cjs');

    try {
      if (typeof ses.registerPreloadScript === 'function') {
        const existing = typeof ses.getPreloadScripts === 'function' ? ses.getPreloadScripts() : [];
        const existingIds = new Set((existing || []).map((s) => s && s.id));
        if (!existingIds.has('qbrowse-ext-sw')) {
          ses.registerPreloadScript({
            id: 'qbrowse-ext-sw',
            type: 'service-worker',
            filePath: swPreloadPath
          });
        }
        if (!existingIds.has('qbrowse-ext-frame')) {
          ses.registerPreloadScript({
            id: 'qbrowse-ext-frame',
            type: 'frame',
            filePath: framePreloadPath
          });
        }
      }
    } catch (err) {
      console.warn(`[ExtensionEngine] registerPreloadScript warning for ${partition}:`, err.message);
    }

    const fallbackProfileId = partition.startsWith('persist:profile_')
      ? partition.slice('persist:profile_'.length)
      : 'default';

    try {
      if (ses.serviceWorkers) {
        if (typeof ses.serviceWorkers.on === 'function') {
          ses.serviceWorkers.on('running-status-changed', (details, maybeDetails) => {
            const d = (maybeDetails && typeof maybeDetails === 'object') ? maybeDetails : details;
            if (d && (d.runningStatus === 'starting' || d.runningStatus === 'running') && d.versionId !== undefined) {
              this.attachExtensionServiceWorkerIpc(ses, d.versionId, fallbackProfileId);
            }
          });
          ses.serviceWorkers.on('registration-completed', (details, maybeDetails) => {
            const d = (maybeDetails && typeof maybeDetails === 'object') ? maybeDetails : details;
            if (d && d.versionId !== undefined) {
              this.attachExtensionServiceWorkerIpc(ses, d.versionId, fallbackProfileId);
            }
          });
          ses.serviceWorkers.on('console-message', (_ev, details) => {
            if (!details || Number(details.level) < 3) return;
            const srcUrl = String(details.sourceUrl || '');
            if (!srcUrl.startsWith('chrome-extension://')) return;
            const msg = String(details.message || '');
            if (
              msg.includes('Could not establish connection. Receiving end does not exist.') ||
              msg.includes('The message port closed before a response was received.') ||
              msg.includes('No handler registered for')
            ) {
              return;
            }
            console.warn(`[ExtensionEngine:SW:err] ${msg}`);
          });
        }
        this.attachAllRunningServiceWorkers(ses, fallbackProfileId);
      }
    } catch (err) {
      console.warn(`[ExtensionEngine] serviceWorkers setup warning for ${partition}:`, err.message);
    }

    try {
      if (ses.protocol && typeof ses.protocol.handle === 'function') {
        const alreadyHandled = typeof ses.protocol.isProtocolHandled === 'function'
          ? ses.protocol.isProtocolHandled('qbrowse-ext-rpc')
          : false;
        if (!alreadyHandled) {
          ses.protocol.handle('qbrowse-ext-rpc', async (request) => {
            const originHeader = request.headers.get('origin') || request.headers.get('referer') || '';
            const explicitExtId = request.headers.get('x-qbrowse-ext-id') || '';

            // Reject non-extension web origins (http://, https://, file://, etc.)
            if (originHeader && !originHeader.startsWith('chrome-extension://')) {
              return new Response(JSON.stringify({ ok: false, error: 'Forbidden' }), {
                status: 403,
                headers: { 'content-type': 'application/json' }
              });
            }

            let runtimeId = null;
            if (originHeader.startsWith('chrome-extension://')) {
              try {
                const parsed = new URL(originHeader);
                if (parsed.protocol === 'chrome-extension:' && parsed.hostname) {
                  runtimeId = parsed.hostname;
                }
              } catch (_) {}
            } else if (/^[a-p]{32}$/.test(explicitExtId)) {
              runtimeId = explicitExtId;
            }

            let isKnownExt = Boolean(runtimeId && this.runtimeIdToEntry.has(runtimeId));
            if (!isKnownExt && runtimeId) {
              try {
                const loaded = ses.extensions && typeof ses.extensions.getAllExtensions === 'function'
                  ? ses.extensions.getAllExtensions()
                  : [];
                isKnownExt = Array.isArray(loaded) && loaded.some((e) => e && e.id === runtimeId);
              } catch (_) {}
            }

            if (!runtimeId || !isKnownExt) {
              return new Response(JSON.stringify({ ok: false, error: 'Forbidden' }), {
                status: 403,
                headers: { 'content-type': 'application/json' }
              });
            }

            const corsHeaders = {
              'access-control-allow-origin': originHeader.startsWith('chrome-extension://')
                ? `chrome-extension://${runtimeId}`
                : '*',
              'access-control-allow-methods': 'POST, OPTIONS',
              'access-control-allow-headers': 'content-type, x-qbrowse-ext-id',
              'content-type': 'application/json'
            };

            if (request.method === 'OPTIONS') {
              return new Response(null, { status: 204, headers: corsHeaders });
            }

            try {
              const bodyText = await request.text();
              const parsed = bodyText ? JSON.parse(bodyText) : {};
              const method = String(parsed?.method || '');
              const args = Array.isArray(parsed?.args) ? parsed.args : [];
              const result = await this.handleExtensionApiCall(runtimeId, method, args);
              return new Response(JSON.stringify({ ok: true, result: result === undefined ? null : result }), {
                status: 200,
                headers: corsHeaders
              });
            } catch (err) {
              return new Response(JSON.stringify({ ok: false, error: err?.message || String(err) }), {
                status: 500,
                headers: corsHeaders
              });
            }
          });
        }
      }
    } catch (err) {
      console.warn(`[ExtensionEngine] qbrowse-ext-rpc protocol handle warning for ${partition}:`, err.message);
    }
  }

  async init(app, rustBridge, helpers = {}) {
    this.app = app;
    this.rustBridge = rustBridge;
    this.helpers = helpers;

    this.developerMode = Boolean(helpers?.getDeveloperMode?.());

    const extensionsRoot = path.join(app.getPath('userData'), 'extensions');
    await fs.mkdir(extensionsRoot, { recursive: true });
    extensionDnrEngine.setStateRootDir(path.join(app.getPath('userData'), 'extensions_dnr'));
    this.registryPath = path.join(extensionsRoot, 'registry.json');
    this.userScriptsPath = path.join(extensionsRoot, 'user_scripts.json');

    await this.loadRegistry();
    await this.loadUserScripts();
    this.registerExtensionApiIpc();
    await this.initProfileExtensions('default');
    this.initialized = true;
  }

  async loadUserScripts() {
    try {
      if (this.userScriptsPath && fsSync.existsSync(this.userScriptsPath)) {
        const raw = await fs.readFile(this.userScriptsPath, 'utf8');
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          if (parsed.scripts && typeof parsed.scripts === 'object') {
            for (const [k, arr] of Object.entries(parsed.scripts)) {
              if (Array.isArray(arr)) {
                const map = new Map();
                arr.forEach((s) => { if (s && s.id) map.set(String(s.id), s); });
                this.userScripts.set(k, map);
              }
            }
          }
          if (parsed.worlds && typeof parsed.worlds === 'object') {
            for (const [k, arr] of Object.entries(parsed.worlds)) {
              if (Array.isArray(arr)) {
                const map = new Map();
                arr.forEach((w) => { if (w && typeof w === 'object') map.set(String(w.worldId || ''), w); });
                this.userScriptWorlds.set(k, map);
              }
            }
          }
        }
      }
    } catch (err) {
      console.warn('[ExtensionEngine] Failed to load user_scripts.json:', err.message);
    }
  }

  async saveUserScripts() {
    if (!this.userScriptsPath) return;
    try {
      const scriptsObj = {};
      for (const [k, map] of this.userScripts.entries()) {
        scriptsObj[k] = Array.from(map.values());
      }
      const worldsObj = {};
      for (const [k, map] of this.userScriptWorlds.entries()) {
        worldsObj[k] = Array.from(map.values());
      }
      const tmp = `${this.userScriptsPath}.tmp`;
      await fs.writeFile(tmp, JSON.stringify({ scripts: scriptsObj, worlds: worldsObj }, null, 2), 'utf8');
      await fs.rename(tmp, this.userScriptsPath);
    } catch (err) {
      console.warn('[ExtensionEngine] Failed to save user_scripts.json:', err.message);
    }
  }

  setDeveloperMode(enabled) {
    this.developerMode = Boolean(enabled);
    try {
      this.helpers?.setDeveloperMode?.(this.developerMode);
    } catch (_) {}
    this.broadcastToShells('ext-dev-mode-changed', { developerMode: this.developerMode });
    if (this.developerMode) {
      for (const pid of Object.keys(this.registry || {})) {
        const reg = this.getProfileRegistry(pid);
        for (const [extId, entry] of Object.entries(reg)) {
          if (entry && entry.enabled !== false && (entry.permissions || []).includes('userScripts')) {
            this.reloadExtension(extId, pid).catch(() => {});
          }
        }
      }
    }
    return { ok: true, developerMode: this.developerMode };
  }

  async setAllowUserScripts(extId, allow, profileId = 'default') {
    const pid = this.normalizeProfileId(profileId);
    const profileReg = this.getProfileRegistry(pid);
    const entry = profileReg[extId];
    if (!entry) return { ok: false, error: 'Extension not found' };
    entry.allowUserScripts = Boolean(allow);
    await this.saveRegistry();
    const list = await this.listExtensions(pid);
    this.broadcastToShells('ext-list-changed', { profileId: pid, extensions: list });
    return { ok: true, allowUserScripts: entry.allowUserScripts };
  }

  async inspectExtensionServiceWorker(extId, profileId = 'default') {
    const pid = this.normalizeProfileId(profileId);
    const key = this.extKey(pid, extId);
    const runtimeId = this.extKeyToRuntimeId.get(key) || this.getProfileRegistry(pid)[extId]?.runtimeId;
    const ses = this.getProfileSession(pid);
    if (!runtimeId) return { ok: false, error: 'Extension is not active' };
    try {
      const allWc = webContents.getAllWebContents();
      for (const wc of allWc) {
        if (wc.isDestroyed()) continue;
        const u = wc.getURL() || '';
        if (u.startsWith(`chrome-extension://${runtimeId}/`)) {
          wc.openDevTools({ mode: 'detach' });
          return { ok: true, inspected: u };
        }
      }
      if (ses?.serviceWorkers && typeof ses.serviceWorkers.getAllRunning === 'function') {
        const running = ses.serviceWorkers.getAllRunning();
        for (const [vid, info] of Object.entries(running || {})) {
          if (info?.scope && info.scope.includes(runtimeId)) {
            if (typeof ses.serviceWorkers.startWorkerForScope === 'function') {
              await ses.serviceWorkers.startWorkerForScope(info.scope).catch(() => {});
            }
            // Open options or popup in a small window with DevTools if SW cannot be directly opened
            break;
          }
        }
      }
      const optUrl = this.getOptionsUrl(extId, pid) || this.getPopupUrl(extId, pid);
      if (optUrl) {
        const devWin = new BrowserWindow({
          width: 820,
          height: 600,
          title: `Inspect: ${extId}`,
          webPreferences: { session: ses }
        });
        await devWin.loadURL(optUrl);
        devWin.webContents.openDevTools({ mode: 'right' });
        return { ok: true, inspected: optUrl };
      }
      return { ok: false, error: 'No inspectable extension page or service worker active' };
    } catch (e) {
      return { ok: false, error: e.message };
    }
  }

  async loadRegistry() {
    try {
      if (fsSync.existsSync(this.registryPath)) {
        const raw = await fs.readFile(this.registryPath, 'utf8');
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          this.registry = parsed;
          return;
        }
      }
    } catch (err) {
      console.warn('[ExtensionEngine] Failed to load registry.json:', err.message);
    }
    this.registry = { default: {} };
  }

  async saveRegistry() {
    if (!this.registryPath) return;
    const run = async () => {
      const dir = path.dirname(this.registryPath);
      await fs.mkdir(dir, { recursive: true });
      const data = JSON.stringify(this.registry, null, 2);
      const tmpPath = `${this.registryPath}.tmp`;
      try {
        await fs.writeFile(tmpPath, data, 'utf8');
        await fs.rename(tmpPath, this.registryPath);
      } catch (err) {
        if (err && (err.code === 'EPERM' || err.code === 'EBUSY' || err.code === 'EACCES')) {
          await fs.writeFile(this.registryPath, data, 'utf8');
          await fs.unlink(tmpPath).catch(() => {});
        } else {
          await fs.unlink(tmpPath).catch(() => {});
          throw err;
        }
      }
    };
    const next = (this._saveRegistryChain || Promise.resolve()).then(run, run);
    this._saveRegistryChain = next.catch(() => {});
    return next;
  }

  getProfileRegistry(profileId) {
    const pid = this.normalizeProfileId(profileId);
    if (!this.registry[pid] || typeof this.registry[pid] !== 'object') {
      this.registry[pid] = {};
    }
    return this.registry[pid];
  }

  broadcastToShells(channel, payload) {
    try {
      const wins = typeof this.helpers?.getBrowserWindows === 'function'
        ? Array.from(this.helpers.getBrowserWindows() || [])
        : [];
      for (const win of wins) {
        if (win && !win.isDestroyed() && win.webContents && !win.webContents.isDestroyed()) {
          win.webContents.send(channel, payload);
        }
      }
    } catch (err) {
      console.warn(`[ExtensionEngine] Broadcast ${channel} failed:`, err.message);
    }
  }

  getActiveShellWindow() {
    try {
      const wins = typeof this.helpers?.getBrowserWindows === 'function'
        ? Array.from(this.helpers.getBrowserWindows() || [])
        : [];
      const focused = wins.find((w) => w && !w.isDestroyed() && w.isFocused());
      if (focused) return focused;
      const mainWin = typeof this.helpers?.getMainWindow === 'function' ? this.helpers.getMainWindow() : null;
      if (mainWin && !mainWin.isDestroyed()) return mainWin;
      return wins.find((w) => w && !w.isDestroyed()) || null;
    } catch {
      return null;
    }
  }

  async readManifest(dirPath) {
    const manifestPath = path.join(dirPath, 'manifest.json');
    const raw = await fs.readFile(manifestPath, 'utf8');
    const manifest = JSON.parse(raw);
    if (!manifest || typeof manifest !== 'object') {
      throw new Error('Invalid manifest.json');
    }
    return manifest;
  }

  resolveLocalizedName(dirPath, rawName, defaultLocale) {
    if (typeof rawName !== 'string') return '';
    const match = rawName.match(/^__MSG_([a-zA-Z0-9_@]+)__$/);
    if (!match) return rawName;
    const msgKey = match[1];
    const localesToTry = [defaultLocale, 'en', 'en_US'].filter(Boolean);
    for (const loc of localesToTry) {
      try {
        const msgFile = path.join(dirPath, '_locales', loc, 'messages.json');
        if (fsSync.existsSync(msgFile)) {
          const msgs = JSON.parse(fsSync.readFileSync(msgFile, 'utf8'));
          const entry = msgs[msgKey] || msgs[msgKey.toLowerCase()];
          if (entry && entry.message) return entry.message;
        }
      } catch (_) {}
    }
    return rawName;
  }

  async resolveIconDataUrl(dirPath, manifest) {
    try {
      const icons = manifest.icons || manifest.action?.default_icon || manifest.browser_action?.default_icon;
      let relIcon = '';
      if (typeof icons === 'string') {
        relIcon = icons;
      } else if (icons && typeof icons === 'object') {
        const preferred = ['128', '64', '48', '32', '16'];
        for (const size of preferred) {
          if (icons[size]) {
            relIcon = icons[size];
            break;
          }
        }
        if (!relIcon) {
          const vals = Object.values(icons).filter((v) => typeof v === 'string');
          relIcon = vals[0] || '';
        }
      }
      if (!relIcon) return null;
      const fullPath = path.resolve(dirPath, relIcon.replace(/^\/+/, ''));
      if (!fullPath.startsWith(path.resolve(dirPath))) return null;
      const buf = await fs.readFile(fullPath);
      const ext = path.extname(fullPath).toLowerCase();
      const mime = ext === '.svg' ? 'image/svg+xml' : ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : 'image/png';
      return `data:${mime};base64,${buf.toString('base64')}`;
    } catch {
      return null;
    }
  }

  getDefaultActionState(manifest, enabled = true) {
    const action = manifest.action || manifest.browser_action || {};
    return {
      badgeText: '',
      badgeBgColor: '#3b82f6',
      badgeTextColor: '#ffffff',
      title: action.default_title || manifest.name || '',
      popup: action.default_popup || '',
      enabled: Boolean(enabled)
    };
  }

  async copyDirFiltered(srcDir, destDir) {
    await fs.mkdir(destDir, { recursive: true });
    const entries = await fs.readdir(srcDir, { withFileTypes: true });
    for (const ent of entries) {
      if (ent.name === 'node_modules' || ent.name === '.git') continue;
      const srcPath = path.join(srcDir, ent.name);
      const destPath = path.join(destDir, ent.name);
      if (ent.isDirectory()) {
        await this.copyDirFiltered(srcPath, destPath);
      } else if (ent.isFile()) {
        await fs.copyFile(srcPath, destPath);
      }
    }
  }

  async collectHtmlFiles(rootDir, out = []) {
    try {
      const entries = await fs.readdir(rootDir, { withFileTypes: true });
      for (const ent of entries) {
        if (ent.name === 'node_modules' || ent.name === '.git') continue;
        const full = path.join(rootDir, ent.name);
        if (ent.isDirectory()) {
          await this.collectHtmlFiles(full, out);
        } else if (ent.isFile() && /\.(html|htm)$/i.test(ent.name)) {
          out.push(full);
        }
      }
    } catch (_) {}
    return out;
  }

  async ensureMv3CompatShim(entry) {
    const emptyResult = { hasServiceWorker: false, migratedLegacySw: false, shimUpdated: false, loadPath: entry?.installPath || '', origManifest: null };
    if (!entry || !entry.installPath || !this.app) return emptyResult;

    const extensionsRoot = path.join(this.app.getPath('userData'), 'extensions');
    let installDir = entry.installPath;

    // Stage unpacked extensions into userData/extensions/staged_<id> so we can apply MV3/DNR shims without mutating the user's source folder
    if (entry.source === 'unpacked') {
      const safeId = String(entry.id || 'unpacked').replace(/[^a-zA-Z0-9._-]/g, '_');
      const stagedDir = path.join(extensionsRoot, `staged_${safeId}`);
      try {
        await fs.rm(stagedDir, { recursive: true, force: true }).catch(() => {});
        await this.copyDirFiltered(entry.installPath, stagedDir);
        installDir = stagedDir;
      } catch (err) {
        console.warn(`[ExtensionEngine] Failed to stage unpacked extension ${entry.id}:`, err.message);
        return emptyResult;
      }
    }

    if (!this.isPathInsideDir(extensionsRoot, installDir)) return emptyResult;

    const origManifestPath = path.join(installDir, ORIG_MANIFEST_FILENAME);
    const legacyOrigManifestPath = path.join(installDir, LEGACY_ORIG_MANIFEST_FILENAME);
    const legacyShimPath = path.join(installDir, LEGACY_SHIM_FILENAME);
    const legacySwEntryPath = path.join(installDir, LEGACY_SW_ENTRY_FILENAME);
    const manifestPath = path.join(installDir, 'manifest.json');

    const migratedLegacySw = (
      fsSync.existsSync(legacySwEntryPath) ||
      fsSync.existsSync(legacyOrigManifestPath) ||
      fsSync.existsSync(legacyShimPath)
    );
    let hasServiceWorker = false;

    // 1. Migrate legacy backup manifest first (before cleaning up legacy files)
    try {
      const hasLegacyOrig = fsSync.existsSync(legacyOrigManifestPath);
      const hasOrig = fsSync.existsSync(origManifestPath);
      if (hasLegacyOrig && !hasOrig) {
        try {
          await fs.rename(legacyOrigManifestPath, origManifestPath);
        } catch {
          const rawLegacy = await fs.readFile(legacyOrigManifestPath, 'utf8');
          await fs.writeFile(origManifestPath, rawLegacy, 'utf8');
          await fs.rm(legacyOrigManifestPath, { force: true }).catch(() => {});
        }
      } else if (hasLegacyOrig && hasOrig) {
        await fs.rm(legacyOrigManifestPath, { force: true }).catch(() => {});
      } else if (!hasOrig && fsSync.existsSync(manifestPath)) {
        const rawCurrent = await fs.readFile(manifestPath, 'utf8');
        await fs.writeFile(origManifestPath, rawCurrent, 'utf8');
      }
    } catch (err) {
      console.warn(`[ExtensionEngine] Failed to backup/migrate manifest for ${entry.id}:`, err.message);
    }

    // 2. Clean up legacy underscore-prefixed shim/entry files
    await Promise.all([
      fs.rm(legacyShimPath, { force: true }).catch(() => {}),
      fs.rm(legacySwEntryPath, { force: true }).catch(() => {})
    ]);

    // 3. Copy shim to non-underscore filename
    const shimSrcPath = path.join(__dirname, 'extension_mv3_shim.js');
    const shimDestPath = path.join(installDir, SHIM_FILENAME);
    let shimUpdated = false;
    try {
      const shimContent = await fs.readFile(shimSrcPath, 'utf8');
      let shouldWriteShim = true;
      if (fsSync.existsSync(shimDestPath)) {
        try {
          const existing = await fs.readFile(shimDestPath, 'utf8');
          if (existing === shimContent) shouldWriteShim = false;
        } catch (_) {}
      }
      if (shouldWriteShim) {
        await fs.writeFile(shimDestPath, shimContent, 'utf8');
        shimUpdated = true;
      }
    } catch (err) {
      console.warn(`[ExtensionEngine] Failed to copy MV3 shim for ${entry.id}:`, err.message);
      return { hasServiceWorker: false, migratedLegacySw, shimUpdated: false, loadPath: installDir, origManifest: null };
    }

    let origManifest;
    try {
      const sourcePath = fsSync.existsSync(origManifestPath) ? origManifestPath : manifestPath;
      origManifest = JSON.parse(await fs.readFile(sourcePath, 'utf8'));
    } catch (err) {
      console.warn(`[ExtensionEngine] Failed to parse manifest for ${entry.id}:`, err.message);
      return { hasServiceWorker: false, migratedLegacySw, shimUpdated, loadPath: installDir, origManifest: null };
    }
    if (!origManifest || typeof origManifest !== 'object') {
      return { hasServiceWorker: false, migratedLegacySw, shimUpdated, loadPath: installDir, origManifest: null };
    }

    // 4. Build and write patched manifest.json (strip Electron-unsupported permissions + wrap SW)
    const patchedManifest = { ...origManifest };
    const isUnsupportedPerm = (p) => ELECTRON_UNSUPPORTED_PERMISSIONS.has(p) || String(p || '').startsWith('chrome://favicon');
    if (Array.isArray(origManifest.permissions)) {
      patchedManifest.permissions = origManifest.permissions.filter((p) => !isUnsupportedPerm(p));
    }
    if (Array.isArray(origManifest.optional_permissions)) {
      patchedManifest.optional_permissions = origManifest.optional_permissions.filter((p) => !isUnsupportedPerm(p));
    }
    // Strip declarative_net_request from Chromium's manifest since we stripped DNR permissions above and evaluate rulesets in extensionDnrEngine
    delete patchedManifest.declarative_net_request;

    const swPath = origManifest.background && typeof origManifest.background.service_worker === 'string'
      ? origManifest.background.service_worker.trim()
      : '';
    if (swPath && path.posix.basename(swPath.replace(/\\/g, '/')) === SW_ENTRY_FILENAME) {
      hasServiceWorker = true;
    } else if (swPath && swPath !== LEGACY_SW_ENTRY_FILENAME) {
      hasServiceWorker = true;
      const cleanRelSw = swPath.replace(/^[./\\]+/, '').replace(/\\/g, '/');
      const swSubdir = path.posix.dirname(cleanRelSw);
      const swBase = path.posix.basename(cleanRelSw);
      const wrapperRelPath = swSubdir && swSubdir !== '.' ? `${swSubdir}/${SW_ENTRY_FILENAME}` : SW_ENTRY_FILENAME;
      const relToRootShim = swSubdir && swSubdir !== '.'
        ? path.posix.relative(swSubdir, SHIM_FILENAME)
        : `./${SHIM_FILENAME}`;
      const isModule = origManifest.background.type === 'module';
      const wrapperCode = isModule
        ? `import '${relToRootShim.startsWith('.') ? relToRootShim : './' + relToRootShim}';\nimport './${swBase}';\n`
        : `try { importScripts('${relToRootShim.startsWith('.') ? relToRootShim : './' + relToRootShim}'); } catch (e) { console.error('[QBrowse MV3 Shim]', e); }\nimportScripts('./${swBase}');\n`;
      const wrapperPath = path.join(installDir, wrapperRelPath);
      let shouldWriteWrapper = true;
      if (fsSync.existsSync(wrapperPath)) {
        try {
          const existingWrapper = await fs.readFile(wrapperPath, 'utf8');
          if (existingWrapper === wrapperCode) shouldWriteWrapper = false;
        } catch (_) {}
      }
      if (shouldWriteWrapper) {
        await fs.mkdir(path.dirname(wrapperPath), { recursive: true });
        await fs.writeFile(wrapperPath, wrapperCode, 'utf8');
        shimUpdated = true;
      }

      patchedManifest.background = {
        ...origManifest.background,
        service_worker: wrapperRelPath
      };
    }

    const nextManifestStr = JSON.stringify(patchedManifest, null, 2);
    let shouldWriteManifest = true;
    if (fsSync.existsSync(manifestPath)) {
      try {
        const existingManifestStr = await fs.readFile(manifestPath, 'utf8');
        if (existingManifestStr === nextManifestStr) shouldWriteManifest = false;
      } catch (_) {}
    }
    if (shouldWriteManifest) {
      await fs.writeFile(manifestPath, nextManifestStr, 'utf8');
    }

    // 5. Recursively inject <script src="/qbrowse_mv3_shim.js"></script> into all extension HTML pages
    const htmlFiles = await this.collectHtmlFiles(installDir);
    for (const htmlPath of htmlFiles) {
      try {
        if (!this.isPathInsideDir(installDir, htmlPath) || !fsSync.existsSync(htmlPath)) continue;
        const html = await fs.readFile(htmlPath, 'utf8');

        let patchedHtml = html.split(LEGACY_SHIM_FILENAME).join(SHIM_FILENAME);
        if (!patchedHtml.includes('/' + SHIM_FILENAME)) {
          if (/<head(?:\s[^>]*)?>/i.test(patchedHtml)) {
            patchedHtml = patchedHtml.replace(/<head(?:\s[^>]*)?>/i, (m) => `${m}<script src="/${SHIM_FILENAME}"></script>`);
          } else if (/<html(?:\s[^>]*)?>/i.test(patchedHtml)) {
            patchedHtml = patchedHtml.replace(/<html(?:\s[^>]*)?>/i, (m) => `${m}<head><script src="/${SHIM_FILENAME}"></script></head>`);
          } else {
            patchedHtml = `<script src="/${SHIM_FILENAME}"></script>${patchedHtml}`;
          }
        }
        if (patchedHtml !== html) {
          await fs.writeFile(htmlPath, patchedHtml, 'utf8');
        }
      } catch (_) {}
    }

    return { hasServiceWorker, migratedLegacySw, shimUpdated, loadPath: installDir, origManifest };
  }

  async loadSingleExtension(entry, profileId) {
    const pid = this.normalizeProfileId(profileId);
    const ses = this.getProfileSession(pid);
    if (!entry || !entry.installPath || !fsSync.existsSync(entry.installPath)) {
      throw new Error(`Extension directory not found: ${entry?.installPath}`);
    }

    const shimInfo = await this.ensureMv3CompatShim(entry);
    const loadDir = shimInfo?.loadPath || entry.installPath;
    entry.loadedInstallPath = loadDir;

    const prevRuntimeId = entry.runtimeId || null;
    const needsSwReset = Boolean(
      entry.source !== 'unpacked' &&
      shimInfo?.hasServiceWorker &&
      (shimInfo.migratedLegacySw || shimInfo.shimUpdated || entry.swEntryScript !== SW_ENTRY_FILENAME)
    );

    if (needsSwReset && prevRuntimeId && typeof ses.clearStorageData === 'function') {
      try {
        await ses.clearStorageData({
          origin: `chrome-extension://${prevRuntimeId}`,
          storages: ['serviceworkers']
        });
      } catch (err) {
        console.warn(`[ExtensionEngine] Failed to clear stale SW cache for ${entry.id}:`, err.message);
      }
    }

    if (entry.runtimeId) {
      this.runtimeIdToEntry.set(entry.runtimeId, { profileId: pid, extId: entry.id });
      this.extKeyToRuntimeId.set(this.extKey(pid, entry.id), entry.runtimeId);
    }

    const doLoadExtension = () => (
      ses.extensions && typeof ses.extensions.loadExtension === 'function'
        ? ses.extensions.loadExtension(loadDir, { allowFileAccess: false })
        : ses.loadExtension(loadDir, { allowFileAccess: false })
    );

    let loaded = await doLoadExtension();

    if (needsSwReset && loaded?.id && loaded.id !== prevRuntimeId && typeof ses.clearStorageData === 'function') {
      try {
        if (ses.extensions && typeof ses.extensions.removeExtension === 'function') {
          ses.extensions.removeExtension(loaded.id);
        } else if (typeof ses.removeExtension === 'function') {
          ses.removeExtension(loaded.id);
        }
        await ses.clearStorageData({
          origin: `chrome-extension://${loaded.id}`,
          storages: ['serviceworkers']
        });
        loaded = await doLoadExtension();
      } catch (err) {
        console.warn(`[ExtensionEngine] Failed post-load SW cache reset for ${entry.id}:`, err.message);
      }
    }

    const runtimeId = loaded.id;
    let shouldSaveRegistry = false;
    if (entry.runtimeId !== runtimeId) {
      entry.runtimeId = runtimeId;
      shouldSaveRegistry = true;
    }
    if (shimInfo?.hasServiceWorker && entry.swEntryScript !== SW_ENTRY_FILENAME) {
      entry.swEntryScript = SW_ENTRY_FILENAME;
      shouldSaveRegistry = true;
    }
    this.runtimeIdToEntry.set(runtimeId, { profileId: pid, extId: entry.id });
    this.extKeyToRuntimeId.set(this.extKey(pid, entry.id), runtimeId);

    if (shouldSaveRegistry) {
      await this.saveRegistry().catch(() => {});
    }

    const key = this.extKey(pid, entry.id);
    let origManifest = shimInfo?.origManifest || {};
    if (!origManifest || Object.keys(origManifest).length === 0) {
      try {
        origManifest = await this.readManifest(loadDir);
      } catch (_) {}
    }

    extensionDnrEngine.registerExtension(pid, entry.id, loadDir, origManifest, ses);

    if (!this.actionStates.has(key)) {
      this.actionStates.set(key, this.getDefaultActionState(origManifest, entry.enabled !== false));
    } else {
      const state = this.actionStates.get(key);
      state.enabled = entry.enabled !== false;
    }

    this.attachAllRunningServiceWorkers(ses, pid);
    setTimeout(() => this.attachAllRunningServiceWorkers(ses, pid), 150);
    setTimeout(() => this.attachAllRunningServiceWorkers(ses, pid), 600);

    return loaded;
  }

  attachAllRunningServiceWorkers(ses, fallbackProfileId = 'default') {
    try {
      if (ses?.serviceWorkers && typeof ses.serviceWorkers.getAllRunning === 'function') {
        const running = ses.serviceWorkers.getAllRunning() || {};
        for (const vid of Object.keys(running)) {
          this.attachExtensionServiceWorkerIpc(ses, Number(vid), fallbackProfileId);
        }
      }
    } catch (_) {}
  }

  async unloadSingleExtension(entry, profileId) {
    const pid = this.normalizeProfileId(profileId);
    const ses = this.getProfileSession(pid);
    const key = this.extKey(pid, entry.id);
    extensionDnrEngine.unregisterExtension(pid, entry.id);
    this.grantedPermissions.delete(key);
    this.dynamicScripts.delete(key);
    this.userScripts.delete(key);
    this.userScriptWorlds.delete(key);
    const runtimeId = this.extKeyToRuntimeId.get(key) || entry.runtimeId;
    const removeFromSession = (rid) => {
      if (!rid) return;
      try {
        if (ses.extensions && typeof ses.extensions.removeExtension === 'function') {
          ses.extensions.removeExtension(rid);
        } else if (typeof ses.removeExtension === 'function') {
          ses.removeExtension(rid);
        }
      } catch (err) {
        console.warn(`[ExtensionEngine] removeExtension warning (${rid}):`, err.message);
      }
    };
    removeFromSession(runtimeId);
    // Also catch any loaded session extension whose path or name/id matches entry.id
    try {
      const getAll = (ses.extensions && typeof ses.extensions.getAllExtensions === 'function')
        ? () => ses.extensions.getAllExtensions()
        : (typeof ses.getAllExtensions === 'function' ? () => ses.getAllExtensions() : null);
      if (getAll) {
        const entryIdLower = String(entry.id || '').toLowerCase();
        const entryPath = entry.loadedInstallPath || entry.installPath || '';
        const normalizedEntryPath = entryPath ? path.resolve(entryPath).toLowerCase() : '';
        for (const loaded of getAll() || []) {
          const loadedId = loaded?.id;
          const loadedPath = loaded?.path ? path.resolve(loaded.path).toLowerCase() : '';
          if (!loadedId || loadedId === runtimeId) continue;
          if (
            String(loadedId).toLowerCase() === entryIdLower ||
            (normalizedEntryPath && loadedPath && (loadedPath === normalizedEntryPath || loadedPath.startsWith(normalizedEntryPath)))
          ) {
            removeFromSession(loadedId);
            this.runtimeIdToEntry.delete(loadedId);
          }
        }
      }
    } catch (_) {}
    if (runtimeId) {
      this.runtimeIdToEntry.delete(runtimeId);
      this.extKeyToRuntimeId.delete(key);
    }
    this.contextMenus.delete(key);
    this.actionStates.delete(key);
  }

  async initProfileExtensions(profileId = 'default') {
    const pid = this.normalizeProfileId(profileId);
    this.getProfileSession(pid); // Ensure preloads registered even if 0 extensions
    const profileReg = this.getProfileRegistry(pid);

    for (const extId of Object.keys(profileReg)) {
      const entry = profileReg[extId];
      if (!entry || entry.enabled === false) continue;
      try {
        await this.loadSingleExtension(entry, pid);
      } catch (err) {
        console.warn(`[ExtensionEngine] Failed to load extension ${extId} for profile ${pid}:`, err.message);
      }
    }
  }

  buildExtensionView(entry, profileId) {
    const pid = this.normalizeProfileId(profileId);
    const key = this.extKey(pid, entry.id);
    const runtimeId = this.extKeyToRuntimeId.get(key) || entry.runtimeId || null;
    const actionState = this.actionStates.get(key) || {
      badgeText: '',
      badgeBgColor: '#3b82f6',
      badgeTextColor: '#ffffff',
      title: entry.name || '',
      popup: entry.defaultPopup || '',
      enabled: entry.enabled !== false
    };
    const menusMap = this.contextMenus.get(key);
    const contextMenus = menusMap ? Array.from(menusMap.values()) : [];

    const popupPath = actionState.popup || entry.defaultPopup || '';
    const popupUrl = runtimeId && popupPath
      ? `chrome-extension://${runtimeId}/${String(popupPath).replace(/^\/+/, '')}`
      : null;
    const optionsUrl = runtimeId && entry.optionsPage
      ? `chrome-extension://${runtimeId}/${String(entry.optionsPage).replace(/^\/+/, '')}`
      : null;

    return {
      ...entry,
      iconUrl: entry.iconDataUrl || null,
      isUnpacked: entry.source === 'unpacked',
      allowUserScripts: Boolean(entry.allowUserScripts),
      hasUserScriptsPermission: Boolean((entry.permissions || []).includes('userScripts')),
      profileId: pid,
      runtimeId,
      actionState,
      contextMenus,
      popupUrl,
      optionsUrl
    };
  }

  async listExtensions(profileId = 'default') {
    const pid = this.normalizeProfileId(profileId);
    const profileReg = this.getProfileRegistry(pid);
    return Object.values(profileReg).map((entry) => this.buildExtensionView(entry, pid));
  }

  extractCwsId(input) {
    const str = String(input || '').trim();
    if (CWS_ID_RE.test(str)) return str;
    const match = str.match(/\/([a-p]{32})(?:[/?#]|$)/);
    if (match && match[1]) return match[1];
    throw new Error('Invalid Chrome Web Store extension ID');
  }

  async previewCwsExtension(rawExtId, profileId = 'default') {
    this.normalizeProfileId(profileId); // validates not ghost/tor
    const extId = this.extractCwsId(rawExtId);
    if (!this.rustBridge || typeof this.rustBridge.extDownloadAndUnpackCws !== 'function') {
      throw new Error('Rust CWS extension unpacker is not available');
    }

    const stagingRoot = path.join(this.app.getPath('userData'), 'extensions', '_staging');
    const stagedDir = path.join(stagingRoot, `${extId}_${Date.now()}`);
    await fs.mkdir(stagedDir, { recursive: true });

    const chromeVersion = (process.versions && process.versions.chrome)
      ? String(process.versions.chrome)
      : '136.0.0.0';
    const unpackRes = await this.rustBridge.extDownloadAndUnpackCws(extId, chromeVersion, stagedDir);
    const resolvedDir = (unpackRes && typeof unpackRes === 'object' && (unpackRes.path || unpackRes.unpackedPath))
      ? (unpackRes.path || unpackRes.unpackedPath)
      : (typeof unpackRes === 'string' ? unpackRes : stagedDir);

    const manifest = await this.readManifest(resolvedDir);
    const name = this.resolveLocalizedName(resolvedDir, manifest.name, manifest.default_locale) || extId;
    const description = this.resolveLocalizedName(resolvedDir, manifest.description, manifest.default_locale) || '';
    const iconDataUrl = (unpackRes && typeof unpackRes === 'object' && unpackRes.iconDataUrl)
      ? unpackRes.iconDataUrl
      : await this.resolveIconDataUrl(resolvedDir, manifest);

    this.stagedPaths.set(extId, { resolvedDir, stagingParent: stagedDir });

    return {
      extId,
      stagedPath: resolvedDir,
      name,
      version: String(manifest.version || '0.0.0'),
      description,
      manifestVersion: Number(manifest.manifest_version || 3),
      permissions: Array.isArray(manifest.permissions) ? manifest.permissions : [],
      hostPermissions: Array.isArray(manifest.host_permissions) ? manifest.host_permissions : [],
      iconDataUrl,
      iconUrl: iconDataUrl
    };
  }

  async copyDirRecursive(src, dest) {
    await fs.mkdir(dest, { recursive: true });
    const entries = await fs.readdir(src, { withFileTypes: true });
    for (const entry of entries) {
      const srcPath = path.join(src, entry.name);
      const destPath = path.join(dest, entry.name);
      if (entry.isDirectory()) {
        await this.copyDirRecursive(srcPath, destPath);
      } else if (entry.isFile()) {
        await fs.copyFile(srcPath, destPath);
      }
    }
  }

  async confirmInstallCws(rawExtId, stagedPath, profileId = 'default') {
    const pid = this.normalizeProfileId(profileId);
    const extId = this.extractCwsId(rawExtId);
    const stagingRoot = path.join(this.app.getPath('userData'), 'extensions', '_staging');
    const cachedStage = this.stagedPaths.get(extId);
    const candidateStage = stagedPath || cachedStage?.resolvedDir || '';
    const resolvedStage = candidateStage ? path.resolve(String(candidateStage)) : '';

    if (!resolvedStage || !this.isPathInsideDir(stagingRoot, resolvedStage) || !fsSync.existsSync(resolvedStage)) {
      throw new Error('Invalid or expired extension staging path');
    }

    const manifest = await this.readManifest(resolvedStage);
    const safeVersion = String(manifest.version || '0.0.0').replace(/[^a-zA-Z0-9._-]/g, '_') || '0.0.0';
    const destDir = path.join(this.app.getPath('userData'), 'extensions', pid, extId, safeVersion);

    const profileReg = this.getProfileRegistry(pid);
    if (profileReg[extId]) {
      await this.unloadSingleExtension(profileReg[extId], pid);
    }

    await fs.rm(destDir, { recursive: true, force: true });
    await fs.mkdir(path.dirname(destDir), { recursive: true });
    try {
      await fs.rename(resolvedStage, destDir);
    } catch {
      await this.copyDirRecursive(resolvedStage, destDir);
      await fs.rm(resolvedStage, { recursive: true, force: true }).catch(() => {});
    }

    if (cachedStage?.stagingParent && this.isPathInsideDir(stagingRoot, cachedStage.stagingParent)) {
      await fs.rm(cachedStage.stagingParent, { recursive: true, force: true }).catch(() => {});
    }
    this.stagedPaths.delete(extId);

    const entry = await this.buildRegistryEntry(extId, destDir, manifest, 'cws');
    profileReg[extId] = entry;
    await this.loadSingleExtension(entry, pid);
    await this.saveRegistry();

    const list = await this.listExtensions(pid);
    this.broadcastToShells('ext-list-changed', { profileId: pid, extensions: list });
    return this.buildExtensionView(entry, pid);
  }

  async installCwsDirect(rawExtId, opts = {}, profileId = 'default') {
    const pid = this.normalizeProfileId(profileId);
    const extId = this.extractCwsId(rawExtId);
    const preview = await this.previewCwsExtension(extId, pid);
    let view = await this.confirmInstallCws(extId, preview.stagedPath, pid);
    if (opts && typeof opts === 'object') {
      if (typeof opts.enabled === 'boolean' && opts.enabled === false) {
        view = await this.setExtensionEnabled(extId, false, pid);
      }
      if (typeof opts.pinned === 'boolean') {
        view = await this.setExtensionPinned(extId, opts.pinned, pid);
      }
    }
    return view;
  }

  async buildRegistryEntry(extId, installPath, manifest, source) {
    const name = this.resolveLocalizedName(installPath, manifest.name, manifest.default_locale) || extId;
    const description = this.resolveLocalizedName(installPath, manifest.description, manifest.default_locale) || '';
    const iconDataUrl = await this.resolveIconDataUrl(installPath, manifest);
    const action = manifest.action || manifest.browser_action || {};
    const optionsPage = manifest.options_ui?.page || manifest.options_page || '';

    return {
      id: extId,
      runtimeId: null,
      name,
      version: String(manifest.version || '0.0.0'),
      description,
      manifestVersion: Number(manifest.manifest_version || 3),
      enabled: true,
      pinned: false,
      source,
      installPath,
      permissions: Array.isArray(manifest.permissions) ? manifest.permissions : [],
      hostPermissions: Array.isArray(manifest.host_permissions) ? manifest.host_permissions : [],
      iconDataUrl,
      defaultPopup: action.default_popup || '',
      defaultTitle: action.default_title || name,
      optionsPage,
      installedAt: Date.now()
    };
  }

  async installUnpackedExtension(dirPath, profileId = 'default') {
    const pid = this.normalizeProfileId(profileId);
    const resolvedDir = path.resolve(String(dirPath || ''));
    const manifest = await this.readManifest(resolvedDir);

    const ses = this.getProfileSession(pid);
    const loaded = ses.extensions && typeof ses.extensions.loadExtension === 'function'
      ? await ses.extensions.loadExtension(resolvedDir, { allowFileAccess: false })
      : await ses.loadExtension(resolvedDir, { allowFileAccess: false });

    const extId = loaded.id;
    const profileReg = this.getProfileRegistry(pid);
    const entry = await this.buildRegistryEntry(extId, resolvedDir, manifest, 'unpacked');
    entry.runtimeId = extId;

    profileReg[extId] = entry;
    this.runtimeIdToEntry.set(extId, { profileId: pid, extId });
    this.extKeyToRuntimeId.set(this.extKey(pid, extId), extId);
    this.actionStates.set(this.extKey(pid, extId), this.getDefaultActionState(manifest, true));

    await this.saveRegistry();
    const list = await this.listExtensions(pid);
    this.broadcastToShells('ext-list-changed', { profileId: pid, extensions: list });
    return this.buildExtensionView(entry, pid);
  }

  async setExtensionEnabled(extId, enabled, profileId = 'default') {
    const pid = this.normalizeProfileId(profileId);
    const profileReg = this.getProfileRegistry(pid);
    const entry = profileReg[extId];
    if (!entry) throw new Error(`Extension not found: ${extId}`);

    const nextEnabled = Boolean(enabled);
    entry.enabled = nextEnabled;

    if (nextEnabled) {
      await this.loadSingleExtension(entry, pid);
    } else {
      this.closeExtensionPopouts(extId);
    await this.unloadSingleExtension(entry, pid);
      entry.runtimeId = null;
    }

    await this.saveRegistry();
    const list = await this.listExtensions(pid);
    this.broadcastToShells('ext-list-changed', { profileId: pid, extensions: list });
    return this.buildExtensionView(entry, pid);
  }

  async setExtensionPinned(extId, pinned, profileId = 'default') {
    const pid = this.normalizeProfileId(profileId);
    const profileReg = this.getProfileRegistry(pid);
    const entry = profileReg[extId];
    if (!entry) throw new Error(`Extension not found: ${extId}`);

    entry.pinned = Boolean(pinned);
    await this.saveRegistry();
    const list = await this.listExtensions(pid);
    this.broadcastToShells('ext-list-changed', { profileId: pid, extensions: list });
    return this.buildExtensionView(entry, pid);
  }

  async reloadExtension(extId, profileId = 'default') {
    const pid = this.normalizeProfileId(profileId);
    const profileReg = this.getProfileRegistry(pid);
    const entry = profileReg[extId];
    if (!entry) throw new Error(`Extension not found: ${extId}`);

    this.closeExtensionPopouts(extId);
    await this.unloadSingleExtension(entry, pid);
    if (entry.enabled !== false) {
      const manifest = await this.readManifest(entry.installPath);
      entry.version = String(manifest.version || entry.version);
      entry.name = this.resolveLocalizedName(entry.installPath, manifest.name, manifest.default_locale) || entry.name;
      await this.loadSingleExtension(entry, pid);
    }

    await this.saveRegistry();
    const list = await this.listExtensions(pid);
    this.broadcastToShells('ext-list-changed', { profileId: pid, extensions: list });
    return this.buildExtensionView(entry, pid);
  }

  async removeExtension(extId, profileId = 'default') {
    let targetPid = this.normalizeProfileId(profileId);
    let profileReg = this.getProfileRegistry(targetPid);
    let targetKey = extId;
    let entry = profileReg[targetKey];

    if (!entry && extId) {
      const lower = String(extId).toLowerCase();
      for (const [k, v] of Object.entries(profileReg)) {
        if (String(k).toLowerCase() === lower || String(v?.runtimeId || '').toLowerCase() === lower) {
          targetKey = k;
          entry = v;
          break;
        }
      }
    }

    if (!entry && extId) {
      const lower = String(extId).toLowerCase();
      for (const pidCandidate of Object.keys(this.registry || {})) {
        const reg = this.registry[pidCandidate];
        if (!reg || typeof reg !== 'object') continue;
        for (const [k, v] of Object.entries(reg)) {
          if (String(k).toLowerCase() === lower || String(v?.runtimeId || '').toLowerCase() === lower) {
            targetPid = pidCandidate;
            profileReg = reg;
            targetKey = k;
            entry = v;
            break;
          }
        }
        if (entry) break;
      }
    }

    if (!entry) return { removed: false };

    const runtimeIdToClear = this.extKeyToRuntimeId.get(this.extKey(targetPid, targetKey)) || entry.runtimeId || null;
    this.closeExtensionPopouts(targetKey);
    await this.unloadSingleExtension(entry, targetPid);
    delete profileReg[targetKey];
    const lowerTargetKey = String(targetKey || '').toLowerCase();
    for (const k of Object.keys(profileReg)) {
      if (String(k).toLowerCase() === lowerTargetKey) {
        delete profileReg[k];
      }
    }

    if (runtimeIdToClear) {
      try {
        const ses = this.getProfileSession(targetPid);
        if (typeof ses.clearStorageData === 'function') {
          await ses.clearStorageData({
            origin: `chrome-extension://${runtimeIdToClear}`,
            storages: ['serviceworkers']
          }).catch(() => {});
        }
      } catch (_) {}
    }

    const managedBase = path.resolve(path.join(this.app.getPath('userData'), 'extensions', targetPid));
    const managedRoot = path.resolve(path.join(managedBase, targetKey));
    const candidateDirs = new Set();
    if (entry.installPath) {
      const resolvedInstall = path.resolve(entry.installPath);
      if (resolvedInstall.startsWith(managedBase)) {
        candidateDirs.add(resolvedInstall.startsWith(managedRoot) ? managedRoot : resolvedInstall);
      }
    }
    if (entry.source === 'cws') {
      candidateDirs.add(managedRoot);
    }
    for (const dirToRemove of candidateDirs) {
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          await fs.rm(dirToRemove, { recursive: true, force: true });
          break;
        } catch (err) {
          if (attempt < 2 && (err?.code === 'EBUSY' || err?.code === 'EPERM' || err?.code === 'ENOTEMPTY')) {
            await new Promise((r) => setTimeout(r, 150 * (attempt + 1)));
          } else {
            console.warn(`[ExtensionEngine] rm warning (${dirToRemove}):`, err?.message || err);
            break;
          }
        }
      }
    }

    await this.saveRegistry();
    const list = await this.listExtensions(targetPid);
    this.broadcastToShells('ext-list-changed', { profileId: targetPid, extensions: list });
    console.log(`[ExtensionEngine] Removed extension ${targetKey} from profile ${targetPid}`);
    return { removed: true };
  }

  getPopupUrl(extId, profileId = 'default') {
    const pid = this.normalizeProfileId(profileId);
    const profileReg = this.getProfileRegistry(pid);
    const entry = profileReg[extId];
    if (!entry) return null;
    const key = this.extKey(pid, extId);
    const runtimeId = this.extKeyToRuntimeId.get(key) || entry.runtimeId;
    if (!runtimeId) return null;
    const state = this.actionStates.get(key);
    const popup = (state && state.popup) || entry.defaultPopup || '';
    if (!popup) return null;
    return `chrome-extension://${runtimeId}/${String(popup).replace(/^\/+/, '')}`;
  }

  getOptionsUrl(extId, profileId = 'default') {
    const pid = this.normalizeProfileId(profileId);
    const profileReg = this.getProfileRegistry(pid);
    const entry = profileReg[extId];
    if (!entry) return null;
    const key = this.extKey(pid, extId);
    const runtimeId = this.extKeyToRuntimeId.get(key) || entry.runtimeId;
    if (!runtimeId) return null;
    let optPage = entry.optionsPage || '';
    if (!optPage) {
      const baseDir = entry.loadedInstallPath || entry.installPath;
      if (baseDir) {
        for (const mfName of [ORIG_MANIFEST_FILENAME, 'manifest.json']) {
          try {
            const mfPath = path.join(baseDir, mfName);
            if (fsSync.existsSync(mfPath)) {
              const parsed = JSON.parse(fsSync.readFileSync(mfPath, 'utf8'));
              optPage = parsed?.options_ui?.page || parsed?.options_page || '';
              if (optPage) {
                entry.optionsPage = optPage;
                break;
              }
            }
          } catch (_) {}
        }
      }
    }
    if (!optPage) return null;
    return `chrome-extension://${runtimeId}/${String(optPage).replace(/^\/+/, '')}`;
  }

  dispatchEventToExtension(runtimeId, eventName, args) {
    if (!runtimeId) return;
    const prefix = `chrome-extension://${runtimeId}/`;
    const payload = { eventName, args: Array.isArray(args) ? args : [] };
    try {
      for (const wc of webContents.getAllWebContents()) {
        if (!wc || wc.isDestroyed()) continue;
        const url = wc.getURL() || '';
        if (url.startsWith(prefix)) {
          wc.send('qbrowse-ext-event', payload);
        }
      }
    } catch (_) {}
    try {
      const mapped = this.runtimeIdToEntry.get(runtimeId);
      if (mapped && mapped.profileId) {
        const ses = this.getProfileSession(mapped.profileId);
        if (ses && ses.serviceWorkers && typeof ses.serviceWorkers.getAllRunning === 'function') {
          const running = ses.serviceWorkers.getAllRunning() || {};
          for (const [vid, info] of Object.entries(running)) {
            const scope = (info && (info.scope || info.scriptUrl)) || '';
            if (scope.startsWith(prefix)) {
              const swMain = typeof ses.serviceWorkers.getWorkerFromVersionID === 'function'
                ? ses.serviceWorkers.getWorkerFromVersionID(Number(vid))
                : null;
              if (swMain && !(typeof swMain.isDestroyed === 'function' && swMain.isDestroyed()) && typeof swMain.send === 'function') {
                swMain.send('qbrowse-ext-event', payload);
              }
            }
          }
        }
      }
    } catch (_) {}
  }

  broadcastExtensionEvent(eventName, payload, profileId = null) {
    if (!eventName) return;
    const args = Array.isArray(payload)
      ? payload
      : (payload && Array.isArray(payload.args) ? payload.args : (payload !== undefined ? [payload] : []));
    const msg = { eventName, args };

    let allowedRuntimeIds = null;
    if (profileId) {
      try {
        const pid = this.normalizeProfileId(profileId);
        allowedRuntimeIds = new Set();
        for (const [rtId, entry] of this.runtimeIdToEntry.entries()) {
          if (entry && entry.profileId === pid) allowedRuntimeIds.add(rtId);
        }
      } catch (_) {
        return;
      }
    }

    const matchesRuntime = (url) => {
      if (typeof url !== 'string' || !url.startsWith('chrome-extension://')) return false;
      if (!allowedRuntimeIds) return true;
      try {
        const host = new URL(url).hostname;
        return allowedRuntimeIds.has(host);
      } catch (_) {
        return false;
      }
    };

    try {
      for (const wc of webContents.getAllWebContents()) {
        if (!wc || wc.isDestroyed()) continue;
        const url = wc.getURL() || '';
        if (matchesRuntime(url)) {
          wc.send('qbrowse-ext-event', msg);
        }
      }
    } catch (_) {}

    try {
      const profileIds = profileId ? [this.normalizeProfileId(profileId)] : Object.keys(this.registry || {});
      for (const pid of profileIds) {
        const ses = this.getProfileSession(pid);
        if (ses && ses.serviceWorkers && typeof ses.serviceWorkers.getAllRunning === 'function') {
          const running = ses.serviceWorkers.getAllRunning() || {};
          for (const [vid, info] of Object.entries(running)) {
            const scope = (info && (info.scope || info.scriptUrl)) || '';
            if (matchesRuntime(scope)) {
              const swMain = typeof ses.serviceWorkers.getWorkerFromVersionID === 'function'
                ? ses.serviceWorkers.getWorkerFromVersionID(Number(vid))
                : null;
              if (swMain && !(typeof swMain.isDestroyed === 'function' && swMain.isDestroyed()) && typeof swMain.send === 'function') {
                swMain.send('qbrowse-ext-event', msg);
              }
            }
          }
        }
      }
    } catch (_) {}
  }

  notifyNavigation(profileId, eventType, details = {}) {
    if (!eventType) return;
    let pid = null;
    if (profileId) {
      try {
        pid = this.normalizeProfileId(profileId);
      } catch (_) {
        return;
      }
    }

    const eventMap = {
      'did-start-navigation': 'webNavigation.onBeforeNavigate',
      'before-navigate': 'webNavigation.onBeforeNavigate',
      'onBeforeNavigate': 'webNavigation.onBeforeNavigate',
      'did-navigate': 'webNavigation.onCommitted',
      'committed': 'webNavigation.onCommitted',
      'onCommitted': 'webNavigation.onCommitted',
      'dom-ready': 'webNavigation.onDOMContentLoaded',
      'onDOMContentLoaded': 'webNavigation.onDOMContentLoaded',
      'did-finish-load': 'webNavigation.onCompleted',
      'completed': 'webNavigation.onCompleted',
      'onCompleted': 'webNavigation.onCompleted',
      'did-navigate-in-page': 'webNavigation.onHistoryStateUpdated',
      'history-state-updated': 'webNavigation.onHistoryStateUpdated',
      'onHistoryStateUpdated': 'webNavigation.onHistoryStateUpdated'
    };

    const webNavEvent = eventMap[eventType];
    const url = String(details.url || '');
    const tabId = details.tabId ?? -1;
    const navDetails = {
      tabId,
      url,
      frameId: details.frameId ?? 0,
      parentFrameId: details.parentFrameId ?? -1,
      processId: details.processId ?? -1,
      timeStamp: Date.now(),
      transitionType: details.transitionType || 'link',
      transitionQualifiers: Array.isArray(details.transitionQualifiers) ? details.transitionQualifiers : []
    };

    if (webNavEvent) {
      this.broadcastExtensionEvent(webNavEvent, [navDetails], pid);
    }

    let changeInfo = null;
    if (eventType === 'did-start-navigation' || eventType === 'before-navigate' || eventType === 'did-navigate' || eventType === 'committed') {
      changeInfo = { status: 'loading', ...(url ? { url } : {}) };
    } else if (eventType === 'did-finish-load' || eventType === 'completed') {
      changeInfo = { status: 'complete', ...(url ? { url } : {}) };
    } else if (eventType === 'did-navigate-in-page' || eventType === 'history-state-updated') {
      changeInfo = { ...(url ? { url } : {}) };
    }

    if (changeInfo) {
      const matchedTab = this.getAllTabs().find((t) => t.id === tabId || (url && t.url === url)) || {
        id: tabId,
        index: 0,
        windowId: 1,
        active: true,
        pinned: false,
        url,
        title: '',
        status: changeInfo.status || 'complete'
      };
      this.broadcastExtensionEvent('tabs.onUpdated', [matchedTab.id, changeInfo, matchedTab], pid);
    }

    if (url && tabId > 0) {
      if (eventType === 'did-navigate' || eventType === 'committed') {
        this.injectDynamicAndUserScripts(pid, tabId, url, 'document_start').catch(() => {});
      } else if (eventType === 'dom-ready' || eventType === 'onDOMContentLoaded') {
        this.injectDynamicAndUserScripts(pid, tabId, url, 'document_end').catch(() => {});
      } else if (eventType === 'did-finish-load' || eventType === 'completed') {
        this.injectDynamicAndUserScripts(pid, tabId, url, 'document_idle').catch(() => {});
      } else if (eventType === 'did-navigate-in-page' || eventType === 'history-state-updated') {
        this.injectDynamicAndUserScripts(pid, tabId, url, 'document_idle').catch(() => {});
      }
    }
  }

  matchPatternToRegex(pattern) {
    if (!pattern || typeof pattern !== 'string') return null;
    if (pattern === '<all_urls>') return /^(https?|file|ftp):\/\/.*/i;
    const mp = pattern.match(/^(\*|https?|file|ftp):\/\/([^/]*)(\/.*)$/i);
    if (!mp) return null;
    const scheme = mp[1] === '*' ? 'https?' : mp[1];
    const host = mp[2];
    let hostRegex = '';
    if (host === '*') hostRegex = '[^/]+';
    else if (host.startsWith('*.')) {
      const rest = host.slice(2).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      hostRegex = `(?:[^/]+\\.)?${rest}`;
    } else {
      hostRegex = host.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }
    const pathRegex = mp[3].replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\\\*/g, '.*');
    try {
      return new RegExp(`^${scheme}://${hostRegex}${pathRegex}$`, 'i');
    } catch (_) {
      return null;
    }
  }

  globPatternToRegex(glob) {
    if (!glob || typeof glob !== 'string') return null;
    const escaped = glob.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.');
    try {
      return new RegExp(`^${escaped}$`, 'i');
    } catch (_) {
      return null;
    }
  }

  scriptMatchesUrl(def, url) {
    if (!def || !url) return false;
    const lower = url.toLowerCase();
    if (lower.startsWith('chrome://') || lower.startsWith('qbrowse://') || lower.startsWith('devtools://') || lower.startsWith('about:')) {
      return false;
    }
    if (Array.isArray(def.excludeMatches)) {
      for (const pat of def.excludeMatches) {
        const re = this.matchPatternToRegex(pat);
        if (re && re.test(url)) return false;
      }
    }
    if (Array.isArray(def.excludeGlobs)) {
      for (const g of def.excludeGlobs) {
        const re = this.globPatternToRegex(g);
        if (re && re.test(url)) return false;
      }
    }
    let matched = false;
    if (Array.isArray(def.matches) && def.matches.length > 0) {
      for (const pat of def.matches) {
        const re = this.matchPatternToRegex(pat);
        if (re && re.test(url)) { matched = true; break; }
      }
    }
    if (!matched && Array.isArray(def.includeGlobs) && def.includeGlobs.length > 0) {
      for (const g of def.includeGlobs) {
        const re = this.globPatternToRegex(g);
        if (re && re.test(url)) { matched = true; break; }
      }
    } else if (matched && Array.isArray(def.includeGlobs) && def.includeGlobs.length > 0) {
      let globOk = false;
      for (const g of def.includeGlobs) {
        const re = this.globPatternToRegex(g);
        if (re && re.test(url)) { globOk = true; break; }
      }
      matched = globOk;
    }
    return matched;
  }

  async injectDynamicAndUserScripts(pid, tabId, url, phase) {
    const wc = webContents.fromId(tabId);
    if (!wc || wc.isDestroyed()) return;
    const profileReg = this.getProfileRegistry(pid);

    const runScriptDef = async (entry, def, isUserScript) => {
      const runAt = def.runAt || 'document_idle';
      if (runAt !== phase) return;
      if (!this.scriptMatchesUrl(def, url)) return;
      const baseDir = entry?.loadedInstallPath || entry?.installPath || '';
      const world = def.world || (isUserScript ? 'USER_SCRIPT' : 'ISOLATED');

      const sources = [];
      if (Array.isArray(def.js)) {
        for (const item of def.js) {
          if (typeof item === 'string') {
            if (!baseDir) continue;
            const full = path.resolve(baseDir, item.replace(/^\/+/, ''));
            if (this.isPathInsideDir(baseDir, full) && fsSync.existsSync(full)) {
              sources.push(await fs.readFile(full, 'utf8'));
            }
          } else if (item && typeof item.code === 'string') {
            sources.push(item.code);
          } else if (item && typeof item.file === 'string' && baseDir) {
            const full = path.resolve(baseDir, item.file.replace(/^\/+/, ''));
            if (this.isPathInsideDir(baseDir, full) && fsSync.existsSync(full)) {
              sources.push(await fs.readFile(full, 'utf8'));
            }
          }
        }
      }
      if (sources.length === 0) return;
      const combined = sources.join('\n;\n');
      try {
        if (world === 'MAIN') {
          await wc.executeJavaScript(combined, true);
        } else {
          // Wrap in IIFE in main world so scoped variables stay isolated while DOM/CustomEvent
          // bridges (used by Tampermonkey MV3) can communicate seamlessly with content scripts.
          await wc.executeJavaScript(`(() => {\n${combined}\n})();`, true);
        }
      } catch (_) {}
    };

    for (const [extId, entry] of Object.entries(profileReg)) {
      if (!entry || entry.enabled === false) continue;
      const key = this.extKey(pid, extId);
      const dynMap = this.dynamicScripts.get(key);
      if (dynMap) {
        for (const def of dynMap.values()) {
          await runScriptDef(entry, def, false);
        }
      }
      const hasUsPerm = Array.isArray(entry.permissions) && entry.permissions.includes('userScripts');
      const allowUs = entry.allowUserScripts === true || (hasUsPerm && entry.allowUserScripts !== false) || this.developerMode;
      if (allowUs) {
        const usMap = this.userScripts.get(key);
        if (usMap) {
          for (const def of usMap.values()) {
            await runScriptDef(entry, def, true);
          }
        }
      }
    }
  }

  async triggerActionClick(extId, tabInfo = {}, profileId = 'default') {
    const pid = this.normalizeProfileId(profileId);
    const popupUrl = this.getPopupUrl(extId, pid);
    const runtimeId = this.extKeyToRuntimeId.get(this.extKey(pid, extId));
    if (popupUrl) {
      return { hasPopup: true, popupUrl, extId, runtimeId };
    }
    if (runtimeId) {
      const tab = tabInfo && typeof tabInfo === 'object' ? tabInfo : {};
      this.dispatchEventToExtension(runtimeId, 'action.onClicked', [tab]);
    }
    return { hasPopup: false, extId, runtimeId };
  }

  async triggerContextMenuClick(extId, menuItemId, info = {}, profileId = 'default') {
    const pid = this.normalizeProfileId(profileId);
    const runtimeId = this.extKeyToRuntimeId.get(this.extKey(pid, extId));
    if (runtimeId) {
      const activeTab = this.getAllTabs()[0] || null;
      this.dispatchEventToExtension(runtimeId, 'contextMenus.onClicked', [{ ...info, menuItemId }, activeTab]);
    }
    return { dispatched: Boolean(runtimeId) };
  }

  syncTabs(windowId, tabs) {
    const winKey = String(windowId ?? 'default');
    this.tabsByWindow.set(winKey, Array.isArray(tabs) ? tabs : []);
    this.lastFocusedWindowId = winKey;
    return { ok: true };
  }

  getAllTabs() {
    const all = [];
    for (const [winId, tabs] of this.tabsByWindow.entries()) {
      for (let i = 0; i < tabs.length; i++) {
        const t = tabs[i];
        if (!t) continue;
        all.push({
          id: t.id,
          index: typeof t.index === 'number' ? t.index : i,
          windowId: t.windowId ?? (Number(winId) || 1),
          active: Boolean(t.active),
          pinned: Boolean(t.pinned),
          url: String(t.url || ''),
          title: String(t.title || ''),
          favIconUrl: t.favIconUrl || t.favicon || '',
          incognito: Boolean(t.incognito || t.isGhost || t.isTor),
          status: t.isLoading ? 'loading' : 'complete'
        });
      }
    }
    return all;
  }

  extractExtensionSender(event) {
    const candidates = [
      event?.senderFrame?.url,
      typeof event?.sender?.getURL === 'function' ? event.sender.getURL() : null,
      event?.sender?.scope,
      event?.sender?.url
    ];
    for (const raw of candidates) {
      if (typeof raw === 'string' && raw.startsWith('chrome-extension://')) {
        try {
          const parsed = new URL(raw);
          if (parsed.protocol === 'chrome-extension:' && parsed.hostname) {
            return { originUrl: raw, runtimeId: parsed.hostname };
          }
        } catch (_) {}
      }
    }
    return null;
  }

  attachExtensionServiceWorkerIpc(ses, versionId, fallbackProfileId = 'default') {
    if (!ses || !ses.serviceWorkers || typeof ses.serviceWorkers.getWorkerFromVersionID !== 'function') return;
    const sw = ses.serviceWorkers.getWorkerFromVersionID(Number(versionId));
    if (!sw || (typeof sw.isDestroyed === 'function' && sw.isDestroyed()) || this.attachedServiceWorkers.has(sw)) return;

    const scope = String(sw.scope || '');
    if (!scope.startsWith('chrome-extension://')) return;
    let runtimeId = null;
    try {
      const parsed = new URL(scope);
      if (parsed.protocol === 'chrome-extension:' && parsed.hostname) {
        runtimeId = parsed.hostname;
      }
    } catch (_) {}
    if (!runtimeId) return;

    this.attachedServiceWorkers.add(sw);
    if (sw.ipc && typeof sw.ipc.handle === 'function') {
      sw.ipc.handle('qbrowse-ext-api', async (_event, payload = {}) => {
        let isKnownExt = this.runtimeIdToEntry.has(runtimeId);
        if (!isKnownExt) {
          try {
            const loaded = ses.extensions && typeof ses.extensions.getAllExtensions === 'function'
              ? ses.extensions.getAllExtensions()
              : [];
            isKnownExt = Array.isArray(loaded) && loaded.some((e) => e && e.id === runtimeId);
          } catch (_) {}
        }
        if (!isKnownExt) {
          throw new Error('Unauthorized SW IPC sender');
        }
        const method = String(payload?.method || '');
        const args = Array.isArray(payload?.args) ? payload.args : [];
        return await this.handleExtensionApiCall(runtimeId, method, args, fallbackProfileId);
      });
    }
  }

  resolveSenderExtension(runtimeId, fallbackProfileId = 'default') {
    const mapped = this.runtimeIdToEntry.get(runtimeId);
    if (mapped) return mapped;
    return { profileId: fallbackProfileId || 'default', extId: runtimeId };
  }

  sendTabCommand(command) {
    const targetWin = this.getActiveShellWindow();
    if (targetWin && !targetWin.isDestroyed()) {
      targetWin.webContents.send('ext-tab-command', command);
    }
  }

  async handleExtensionApiCall(runtimeId, method, args = [], fallbackProfileId = 'default', senderMeta = null) {
    const { profileId, extId } = this.resolveSenderExtension(runtimeId, fallbackProfileId);
    const ses = this.getProfileSession(profileId);
    const key = this.extKey(profileId, extId);
    const safeArgs = Array.isArray(args) ? args : [];

    const enrichTab = (t) => {
      if (!t || typeof t !== 'object') return t;
      if (typeof t.id === 'number') {
        try {
          const wc = webContents.fromId(t.id);
          if (wc && !wc.isDestroyed()) {
            const liveUrl = wc.getURL();
            const liveTitle = wc.getTitle();
            return {
              ...t,
              url: liveUrl || t.url,
              title: liveTitle || t.title
            };
          }
        } catch (_) {}
      }
      return t;
    };

    switch (String(method || '')) {
      case 'tabs.query': {
        const q = (safeArgs[0] && typeof safeArgs[0] === 'object') ? safeArgs[0] : {};
        const popoutTabs = [];
        for (const rec of this.extensionPopoutWindows.values()) {
          const isFocused = rec.inApp ? (rec.focused !== false) : (rec.win && !rec.win.isDestroyed() ? rec.win.isFocused() : false);
          const t = this.buildPopoutTabInfo(rec, isFocused);
          if (t) popoutTabs.push(t);
        }
        let tabs = [...this.getAllTabs().map(enrichTab), ...popoutTabs];
        if (typeof q.active === 'boolean') tabs = tabs.filter((t) => t.active === q.active);
        if (typeof q.pinned === 'boolean') tabs = tabs.filter((t) => t.pinned === q.pinned);
        if (typeof q.windowId === 'number' && q.windowId >= 0) tabs = tabs.filter((t) => t.windowId === q.windowId);
        if (q.currentWindow) {
          const winId = Number(this.lastFocusedWindowId) || 1;
          tabs = tabs.filter((t) => t.windowId === winId);
        }
        if (typeof q.url === 'string') {
          const pattern = q.url.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
          const re = new RegExp(`^${pattern}$`);
          tabs = tabs.filter((t) => re.test(t.url));
        }
        return tabs;
      }
      case 'tabs.get': {
        const tabId = safeArgs[0];
        for (const rec of this.extensionPopoutWindows.values()) {
          if (rec.tabId === tabId || (rec.webContentsId && rec.webContentsId === tabId)) {
            return this.buildPopoutTabInfo(rec, true);
          }
        }
        const found = this.getAllTabs().find((t) => t.id === tabId);
        return found ? enrichTab(found) : null;
      }
      case 'tabs.create': {
        const props = (safeArgs[0] && typeof safeArgs[0] === 'object') ? safeArgs[0] : {};
        const resolvedProps = { ...props };
        if (resolvedProps.url && typeof resolvedProps.url === 'string' && !/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(resolvedProps.url) && runtimeId) {
          resolvedProps.url = `chrome-extension://${runtimeId}/${resolvedProps.url.replace(/^\/+/, '')}`;
        }
        const tempId = crypto.randomInt(100000, 9999999);
        this.sendTabCommand({ type: 'create', action: 'create', ...resolvedProps, extId, tempId });
        return { id: tempId, url: resolvedProps.url || 'qbrowse://newtab', active: resolvedProps.active !== false };
      }
      case 'tabs.update': {
        const tabId = typeof safeArgs[0] === 'number' || typeof safeArgs[0] === 'string' ? safeArgs[0] : null;
        const rawProps = (tabId !== null ? safeArgs[1] : safeArgs[0]) || {};
        const props = { ...rawProps };
        if (props.url && typeof props.url === 'string' && !/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(props.url) && runtimeId) {
          props.url = `chrome-extension://${runtimeId}/${props.url.replace(/^\/+/, '')}`;
        }
        for (const rec of this.extensionPopoutWindows.values()) {
          if (rec.tabId === tabId || (rec.webContentsId && rec.webContentsId === tabId)) {
            if (rec.inApp) {
              if (props.url) {
                rec.url = String(props.url);
                let navigated = false;
                if (rec.webContentsId) {
                  try {
                    const wc = webContents.fromId(rec.webContentsId);
                    if (wc && !wc.isDestroyed()) {
                      wc.loadURL(rec.url).catch(() => {});
                      navigated = true;
                    }
                  } catch (_) {}
                }
                if (!navigated && rec.shellWin && !rec.shellWin.isDestroyed()) {
                  rec.shellWin.webContents.send('ext-popout-update', { winId: rec.winId, url: rec.url });
                }
              }
              return this.buildPopoutTabInfo(rec, true);
            }
            if (rec.win && !rec.win.isDestroyed()) {
              if (props.url) rec.win.loadURL(String(props.url)).catch(() => {});
              if (props.active) { rec.win.show(); rec.win.focus(); }
              return this.buildPopoutTabInfo(rec, true);
            }
          }
        }
        this.sendTabCommand({ type: 'update', action: 'update', tabId, ...props, extId });
        return this.getAllTabs().find((t) => t.id === tabId) || { id: tabId, ...props };
      }
      case 'tabs.remove': {
        const tabIds = Array.isArray(safeArgs[0]) ? safeArgs[0] : [safeArgs[0]];
        const remainingTabIds = [];
        for (const tid of tabIds) {
          let handledPopout = false;
          for (const rec of this.extensionPopoutWindows.values()) {
            if (rec.tabId === tid || (rec.webContentsId && rec.webContentsId === tid)) {
              handledPopout = true;
              if (rec.inApp) {
                this.closeInAppPopout(rec.winId, { notifyRenderer: true });
              } else {
                try {
                  if (rec.win && !rec.win.isDestroyed()) rec.win.close();
                } catch (_) {}
              }
              break;
            }
          }
          if (!handledPopout) remainingTabIds.push(tid);
        }
        if (remainingTabIds.length > 0) {
          this.sendTabCommand({ type: 'remove', action: 'remove', tabIds: remainingTabIds, extId });
        }
        return undefined;
      }
      case 'tabs.reload': {
        const tabId = safeArgs[0] ?? null;
        const reloadProps = safeArgs[1] || {};
        this.sendTabCommand({ type: 'reload', action: 'reload', tabId, ...reloadProps, extId });
        return undefined;
      }

      case 'windows.get': {
        const winId = Number(safeArgs[0]);
        const getInfo = (safeArgs[1] && typeof safeArgs[1] === 'object') ? safeArgs[1] : {};
        const populate = Boolean(getInfo.populate);
        const popRec = this.extensionPopoutWindows.get(winId);
        if (popRec && (popRec.inApp || (popRec.win && !popRec.win.isDestroyed()))) {
          return this.buildPopoutWindowInfo(popRec, populate);
        }
        const wins = typeof this.helpers?.getBrowserWindows === 'function'
          ? Array.from(this.helpers.getBrowserWindows() || [])
          : [];
        const shellWin = Number.isFinite(winId) && winId > 0
          ? wins.find((w) => w && !w.isDestroyed() && w.id === winId)
          : null;
        if (shellWin) {
          return this.buildShellWindowInfo(shellWin, populate, enrichTab);
        }
        const fallbackWin = this.getActiveShellWindow() || wins.find((w) => w && !w.isDestroyed()) || null;
        if (fallbackWin) {
          return this.buildShellWindowInfo(fallbackWin, populate, enrichTab);
        }
        return {
          id: 1,
          focused: true,
          left: 100,
          top: 100,
          width: 1280,
          height: 800,
          type: 'normal',
          state: 'normal',
          incognito: false,
          ...(populate ? { tabs: this.getAllTabs().map(enrichTab) } : {})
        };
      }
      case 'windows.getCurrent': {
        const getInfo = (safeArgs[0] && typeof safeArgs[0] === 'object') ? safeArgs[0] : {};
        const populate = Boolean(getInfo.populate);
        if (senderMeta) {
          for (const rec of this.extensionPopoutWindows.values()) {
            const matchesWc = Boolean(senderMeta.webContentsId && (rec.webContentsId === senderMeta.webContentsId || rec.tabId === senderMeta.webContentsId));
            const matchesUrl = Boolean(rec.inApp && rec.runtimeId === runtimeId && senderMeta.url && (senderMeta.url === rec.url || senderMeta.url.includes('uilocation=popout')));
            if (matchesWc || matchesUrl) {
              const info = this.buildPopoutWindowInfo(rec, populate);
              if (info) return info;
            }
          }
        }
        const win = this.getActiveShellWindow();
        if (win) {
          return this.buildShellWindowInfo(win, populate, enrichTab);
        }
        return {
          id: 1,
          focused: true,
          left: 100,
          top: 100,
          width: 1280,
          height: 800,
          type: 'normal',
          state: 'normal',
          incognito: false,
          ...(populate ? { tabs: this.getAllTabs().map(enrichTab) } : {})
        };
      }
      case 'windows.getLastFocused': {
        const getInfo = (safeArgs[0] && typeof safeArgs[0] === 'object') ? safeArgs[0] : {};
        const populate = Boolean(getInfo.populate);
        const win = this.getActiveShellWindow();
        if (win) {
          return this.buildShellWindowInfo(win, populate, enrichTab);
        }
        return {
          id: 1,
          focused: true,
          left: 100,
          top: 100,
          width: 1280,
          height: 800,
          type: 'normal',
          state: 'normal',
          incognito: false,
          ...(populate ? { tabs: this.getAllTabs().map(enrichTab) } : {})
        };
      }
      case 'windows.getAll': {
        const getInfo = (safeArgs[0] && typeof safeArgs[0] === 'object') ? safeArgs[0] : {};
        const populate = Boolean(getInfo.populate);
        const wins = typeof this.helpers?.getBrowserWindows === 'function'
          ? Array.from(this.helpers.getBrowserWindows() || [])
          : [];
        const shellList = wins
          .filter((w) => w && !w.isDestroyed())
          .map((w) => this.buildShellWindowInfo(w, populate, enrichTab))
          .filter(Boolean);
        const popoutList = [];
        for (const rec of this.extensionPopoutWindows.values()) {
          const info = this.buildPopoutWindowInfo(rec, populate);
          if (info) popoutList.push(info);
        }
        return [...shellList, ...popoutList];
      }
      case 'windows.create': {
        const createData = (safeArgs[0] && typeof safeArgs[0] === 'object') ? safeArgs[0] : {};
        const rawUrl = Array.isArray(createData.url) ? createData.url[0] : createData.url;
        const rawUrlStr = typeof rawUrl === 'string' ? rawUrl.trim() : '';
        const isExtUrl = rawUrlStr.startsWith('chrome-extension://');
        const isRelativePopup = Boolean(
          rawUrlStr &&
          !/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(rawUrlStr) &&
          (createData.type === 'popup' || createData.type === 'panel')
        );

        if (isExtUrl || isRelativePopup) {
          const targetUrl = isExtUrl
            ? rawUrlStr
            : `chrome-extension://${runtimeId}/${rawUrlStr.replace(/^\/+/, '')}`;
          const activeShell = this.getActiveShellWindow();

          if (activeShell && !activeShell.isDestroyed()) {
            const winId = this.nextPopoutWinId++;
            const tabId = this.nextPopoutTabId++;
            const width = Math.min(Math.max(Number(createData.width) || 400, 360), 760);
            const height = Math.min(Math.max(Number(createData.height) || 580, 420), 760);

            let extName = extId;
            let extIconUrl = null;
            try {
              const entry = this.getProfileRegistry(profileId)?.[extId];
              if (entry) {
                const view = this.buildExtensionView(entry, profileId);
                extName = view?.name || entry.name || extId;
                extIconUrl = view?.iconUrl || null;
              }
            } catch (_) {}

            let x = 100;
            let y = 100;
            try {
              const b = activeShell.getBounds();
              x = Math.round(b.x + (b.width - width) / 2);
              y = Math.round(b.y + (b.height - height) / 2);
            } catch (_) {}

            const rec = {
              inApp: true,
              winId,
              shellWin: activeShell,
              extId,
              runtimeId,
              profileId,
              name: extName,
              iconUrl: extIconUrl,
              url: targetUrl,
              width,
              height,
              left: x,
              top: y,
              focused: createData.focused !== false,
              tabId,
              webContentsId: null
            };
            this.extensionPopoutWindows.set(winId, rec);

            activeShell.webContents.send('ext-popout-open', {
              winId,
              extId,
              runtimeId,
              profileId,
              name: extName,
              iconUrl: extIconUrl,
              url: targetUrl,
              width,
              height
            });
            if (createData.focused !== false) {
              try { activeShell.focus(); } catch (_) {}
            }
            try {
              const u = new URL(targetUrl);
              console.log(`[ExtensionEngine] Opened in-app extension popout winId=${winId} ext=${extId} url=${u.origin}${u.pathname}${u.hash || ''}`);
            } catch (_) {}
            return this.buildPopoutWindowInfo(rec, true);
          }

          const width = Math.min(Math.max(Number(createData.width) || 400, 320), 900);
          const height = Math.min(Math.max(Number(createData.height) || 600, 420), 900);

          let x;
          let y;
          if (typeof createData.left === 'number' && typeof createData.top === 'number' && Number.isFinite(createData.left) && Number.isFinite(createData.top)) {
            x = Math.round(createData.left);
            y = Math.round(createData.top);
          } else if (activeShell && !activeShell.isDestroyed()) {
            const b = activeShell.getBounds();
            x = Math.round(b.x + (b.width - width) / 2);
            y = Math.round(b.y + (b.height - height) / 2);
          }
          if (typeof x === 'number' && typeof y === 'number') {
            try {
              const disp = screen.getDisplayMatching({ x, y, width, height });
              const wa = disp?.workArea || { x: 0, y: 0, width: 1280, height: 800 };
              x = Math.min(Math.max(x, wa.x), Math.max(wa.x, wa.x + wa.width - width));
              y = Math.min(Math.max(y, wa.y), Math.max(wa.y, wa.y + wa.height - height));
            } catch (_) {}
          }

          const popoutWin = new BrowserWindow({
            width,
            height,
            ...(typeof x === 'number' && typeof y === 'number' ? { x, y } : {}),
            autoHideMenuBar: true,
            backgroundColor: '#12131a',
            show: true,
            focusable: true,
            minimizable: false,
            webPreferences: {
              session: ses,
              contextIsolation: true,
              nodeIntegration: false,
              sandbox: false
            }
          });

          const rec = {
            win: popoutWin,
            extId,
            runtimeId,
            profileId,
            url: targetUrl,
            tabId: popoutWin.webContents.id
          };
          this.extensionPopoutWindows.set(popoutWin.id, rec);

          const winId = popoutWin.id;
          popoutWin.webContents.on('dom-ready', () => {
            try {
              if (!popoutWin.isDestroyed()) {
                popoutWin.webContents.executeJavaScript(`try{window.__QBROWSE_POPOUT_WIN_ID__=${winId};}catch(_){}`).catch(() => {});
              }
            } catch (_) {}
          });

          popoutWin.webContents.setWindowOpenHandler(({ url }) => {
            if (/^https?:\/\//i.test(url)) {
              this.sendTabCommand({ type: 'create', action: 'create', url, active: true, extId });
            }
            return { action: 'deny' };
          });

          popoutWin.on('closed', () => {
            this.extensionPopoutWindows.delete(winId);
            this.dispatchEventToExtension(runtimeId, 'windows.onRemoved', [winId]);
            console.log(`[ExtensionEngine] Closed extension popout winId=${winId} ext=${extId}`);
            const shellWin = this.getActiveShellWindow();
            if (shellWin && !shellWin.isDestroyed()) {
              try { shellWin.focus(); } catch (_) {}
            }
          });

          popoutWin.loadURL(targetUrl).catch(() => {});
          if (createData.focused !== false) {
            try { popoutWin.show(); popoutWin.focus(); } catch (_) {}
          }
          try {
            const u = new URL(targetUrl);
            console.log(`[ExtensionEngine] Opened extension popout winId=${winId} ext=${extId} url=${u.origin}${u.pathname}${u.hash || ''}`);
          } catch (_) {}
          return this.buildPopoutWindowInfo(rec, true);
        }

        this.sendTabCommand({ type: 'windows.create', action: 'windows.create', ...createData, extId });
        return { id: Date.now(), type: 'normal', tabs: [] };
      }
      case 'windows.update': {
        const winId = Number(safeArgs[0]);
        const updateInfo = (safeArgs[1] && typeof safeArgs[1] === 'object') ? safeArgs[1] : {};
        const popRec = this.extensionPopoutWindows.get(winId);
        if (popRec && popRec.inApp) {
          if (typeof updateInfo.width === 'number') {
            popRec.width = Math.min(Math.max(Number(updateInfo.width), 360), 760);
          }
          if (typeof updateInfo.height === 'number') {
            popRec.height = Math.min(Math.max(Number(updateInfo.height), 420), 760);
          }
          if (typeof updateInfo.focused === 'boolean') {
            popRec.focused = updateInfo.focused;
            if (updateInfo.focused && popRec.shellWin && !popRec.shellWin.isDestroyed()) {
              try { popRec.shellWin.focus(); } catch (_) {}
            }
          }
          if (popRec.shellWin && !popRec.shellWin.isDestroyed()) {
            try {
              popRec.shellWin.webContents.send('ext-popout-update', {
                winId: popRec.winId,
                width: popRec.width,
                height: popRec.height
              });
            } catch (_) {}
          }
          return this.buildPopoutWindowInfo(popRec, true);
        }
        if (popRec && popRec.win && !popRec.win.isDestroyed()) {
          if (typeof updateInfo.width === 'number' || typeof updateInfo.height === 'number') {
            const cur = popRec.win.getBounds();
            popRec.win.setSize(
              Math.min(Math.max(Number(updateInfo.width) || cur.width, 280), 1000),
              Math.min(Math.max(Number(updateInfo.height) || cur.height, 320), 1000)
            );
          }
          if (typeof updateInfo.left === 'number' && typeof updateInfo.top === 'number') {
            popRec.win.setPosition(Math.round(updateInfo.left), Math.round(updateInfo.top));
          }
          if (updateInfo.focused) {
            popRec.win.show();
            popRec.win.focus();
          }
          return this.buildPopoutWindowInfo(popRec, true);
        }
        const wins = typeof this.helpers?.getBrowserWindows === 'function'
          ? Array.from(this.helpers.getBrowserWindows() || [])
          : [];
        const shellWin = wins.find((w) => w && !w.isDestroyed() && w.id === winId);
        if (shellWin && updateInfo.focused) {
          try { shellWin.focus(); } catch (_) {}
        }
        return { id: winId, ...updateInfo };
      }
      case 'windows.remove': {
        const winId = Number(safeArgs[0]);
        const popRec = this.extensionPopoutWindows.get(winId);
        if (popRec && popRec.inApp) {
          this.closeInAppPopout(winId, { notifyRenderer: true });
          return undefined;
        }
        if (popRec && popRec.win && !popRec.win.isDestroyed()) {
          popRec.win.close();
        }
        return undefined;
      }
      case 'debug.log': {
        const tag = String(safeArgs[0] || 'ext').slice(0, 32);
        const msg = String(safeArgs[1] || '').slice(0, 300);
        if (tag === 'fido2') {
          console.log(`[Passkey:Ext] ${msg}`);
        } else {
          console.log(`[ExtensionEngine:${tag}] ${msg}`);
        }
        return true;
      }

      case 'action.setBadgeText': {
        const details = safeArgs[0] || {};
        const state = this.actionStates.get(key) || this.getDefaultActionState({}, true);
        state.badgeText = String(details.text ?? '');
        this.actionStates.set(key, state);
        this.broadcastToShells('ext-action-state-changed', { profileId, extId, actionState: state });
        return undefined;
      }
      case 'action.getBadgeText': {
        const state = this.actionStates.get(key);
        return state ? state.badgeText : '';
      }
      case 'action.setBadgeBackgroundColor': {
        const details = safeArgs[0] || {};
        const state = this.actionStates.get(key) || this.getDefaultActionState({}, true);
        state.badgeBgColor = Array.isArray(details.color)
          ? `rgba(${details.color[0]},${details.color[1]},${details.color[2]},${(details.color[3] ?? 255) / 255})`
          : String(details.color || '#3b82f6');
        this.actionStates.set(key, state);
        this.broadcastToShells('ext-action-state-changed', { profileId, extId, actionState: state });
        return undefined;
      }
      case 'action.setBadgeTextColor': {
        const details = safeArgs[0] || {};
        const state = this.actionStates.get(key) || this.getDefaultActionState({}, true);
        state.badgeTextColor = Array.isArray(details.color)
          ? `rgba(${details.color[0]},${details.color[1]},${details.color[2]},${(details.color[3] ?? 255) / 255})`
          : String(details.color || '#ffffff');
        this.actionStates.set(key, state);
        this.broadcastToShells('ext-action-state-changed', { profileId, extId, actionState: state });
        return undefined;
      }
      case 'action.setTitle': {
        const details = safeArgs[0] || {};
        const state = this.actionStates.get(key) || this.getDefaultActionState({}, true);
        state.title = String(details.title ?? '');
        this.actionStates.set(key, state);
        this.broadcastToShells('ext-action-state-changed', { profileId, extId, actionState: state });
        return undefined;
      }
      case 'action.setPopup': {
        const details = safeArgs[0] || {};
        const state = this.actionStates.get(key) || this.getDefaultActionState({}, true);
        state.popup = String(details.popup ?? '');
        this.actionStates.set(key, state);
        this.broadcastToShells('ext-action-state-changed', { profileId, extId, actionState: state });
        return undefined;
      }
      case 'action.getPopup': {
        const state = this.actionStates.get(key);
        return state ? state.popup : '';
      }

      case 'cookies.get': {
        const details = safeArgs[0] || {};
        const cookies = await ses.cookies.get({ url: details.url, name: details.name });
        return cookies[0] || null;
      }
      case 'cookies.getAll': {
        const details = safeArgs[0] || {};
        return await ses.cookies.get(details);
      }
      case 'cookies.set': {
        const details = safeArgs[0] || {};
        await ses.cookies.set(details);
        const cookies = await ses.cookies.get({ url: details.url, name: details.name });
        return cookies[0] || null;
      }
      case 'cookies.remove': {
        const details = safeArgs[0] || {};
        await ses.cookies.remove(details.url, details.name);
        return { url: details.url, name: details.name };
      }

      case 'contextMenus.create': {
        const props = safeArgs[0] || {};
        const menuMap = this.contextMenus.get(key) || new Map();
        const menuId = String(props.id || `menu_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
        menuMap.set(menuId, { ...props, id: menuId });
        this.contextMenus.set(key, menuMap);
        this.broadcastToShells('ext-context-menus-changed', {
          profileId,
          extId,
          contextMenus: Array.from(menuMap.values())
        });
        return menuId;
      }
      case 'contextMenus.update': {
        const menuId = String(safeArgs[0]);
        const props = safeArgs[1] || {};
        const menuMap = this.contextMenus.get(key);
        if (menuMap && menuMap.has(menuId)) {
          menuMap.set(menuId, { ...menuMap.get(menuId), ...props, id: menuId });
          this.broadcastToShells('ext-context-menus-changed', {
            profileId,
            extId,
            contextMenus: Array.from(menuMap.values())
          });
        }
        return undefined;
      }
      case 'contextMenus.remove': {
        const menuId = String(safeArgs[0]);
        const menuMap = this.contextMenus.get(key);
        if (menuMap) {
          menuMap.delete(menuId);
          this.broadcastToShells('ext-context-menus-changed', {
            profileId,
            extId,
            contextMenus: Array.from(menuMap.values())
          });
        }
        return undefined;
      }
      case 'contextMenus.removeAll': {
        this.contextMenus.delete(key);
        this.broadcastToShells('ext-context-menus-changed', {
          profileId,
          extId,
          contextMenus: []
        });
        return undefined;
      }

      case 'notifications.create': {
        const notifId = typeof safeArgs[0] === 'string' ? safeArgs[0] : `notif_${Date.now()}`;
        const opts = typeof safeArgs[0] === 'object' ? safeArgs[0] : (safeArgs[1] || {});
        try {
          if (Notification.isSupported()) {
            const n = new Notification({
              title: String(opts.title || 'QBrowse Extension'),
              body: String(opts.message || '')
            });
            n.show();
          }
        } catch (_) {}
        return notifId;
      }
      case 'notifications.clear': {
        return true;
      }

      case 'runtime.openOptionsPage': {
        const optionsUrl = this.getOptionsUrl(extId, profileId);
        if (optionsUrl) {
          this.sendTabCommand({ type: 'create', action: 'create', url: optionsUrl, active: true, extId });
        }
        return undefined;
      }

      case 'declarativeNetRequest.updateEnabledRulesets': {
        extensionDnrEngine.updateEnabledRulesets(profileId, extId, safeArgs[0] || {});
        return undefined;
      }
      case 'declarativeNetRequest.getEnabledRulesets': {
        return extensionDnrEngine.getEnabledRulesets(profileId, extId);
      }
      case 'declarativeNetRequest.updateDynamicRules': {
        extensionDnrEngine.updateDynamicRules(profileId, extId, safeArgs[0] || {});
        return undefined;
      }
      case 'declarativeNetRequest.getDynamicRules': {
        return extensionDnrEngine.getDynamicRules(profileId, extId);
      }
      case 'declarativeNetRequest.updateSessionRules': {
        extensionDnrEngine.updateSessionRules(profileId, extId, safeArgs[0] || {});
        return undefined;
      }
      case 'declarativeNetRequest.getSessionRules': {
        return extensionDnrEngine.getSessionRules(profileId, extId);
      }
      case 'declarativeNetRequest.setExtensionActionOptions': {
        extensionDnrEngine.setExtensionActionOptions(profileId, extId, safeArgs[0] || {});
        return undefined;
      }
      case 'declarativeNetRequest.getMatchedRules': {
        return extensionDnrEngine.getMatchedRules(profileId, extId, safeArgs[0] || {});
      }
      case 'declarativeNetRequest.isRegexSupported': {
        const opts = safeArgs[0] || {};
        try {
          new RegExp(opts.regex || '', opts.isCaseSensitive ? '' : 'i');
          return { isSupported: true };
        } catch (e) {
          return { isSupported: false, reason: 'syntaxError' };
        }
      }
      case 'declarativeNetRequest.getAvailableStaticRuleCount': {
        return extensionDnrEngine.getAvailableStaticRuleCount(profileId, extId);
      }

      case 'permissions.getAll':
      case 'permissions.contains':
      case 'permissions.request':
      case 'permissions.remove': {
        let permRec = this.grantedPermissions.get(key);
        if (!permRec) {
          const entry = this.getProfileRegistry(profileId)[extId];
          const manifestDir = entry?.loadedInstallPath || entry?.installPath;
          let manifest = {};
          try { if (manifestDir) manifest = await this.readManifest(manifestDir); } catch (_) {}
          permRec = {
            permissions: new Set(Array.isArray(manifest.permissions) ? manifest.permissions : []),
            origins: new Set(Array.isArray(manifest.host_permissions) ? manifest.host_permissions : [])
          };
          this.grantedPermissions.set(key, permRec);
        }
        const req = safeArgs[0] || {};
        const reqPerms = Array.isArray(req.permissions) ? req.permissions : [];
        const reqOrigins = Array.isArray(req.origins) ? req.origins : [];
        if (method === 'permissions.getAll') {
          return { permissions: Array.from(permRec.permissions), origins: Array.from(permRec.origins) };
        }
        if (method === 'permissions.contains') {
          return reqPerms.every((p) => permRec.permissions.has(p)) && reqOrigins.every((o) => permRec.origins.has(o) || permRec.origins.has('<all_urls>'));
        }
        if (method === 'permissions.request') {
          reqPerms.forEach((p) => permRec.permissions.add(p));
          reqOrigins.forEach((o) => permRec.origins.add(o));
          return true;
        }
        if (method === 'permissions.remove') {
          reqPerms.forEach((p) => permRec.permissions.delete(p));
          reqOrigins.forEach((o) => permRec.origins.delete(o));
          return true;
        }
        return true;
      }

      case 'scripting.registerContentScripts':
      case 'scripting.updateContentScripts':
      case 'scripting.unregisterContentScripts':
      case 'scripting.getRegisteredContentScripts': {
        if (!this.dynamicScripts.has(key)) this.dynamicScripts.set(key, new Map());
        const scriptMap = this.dynamicScripts.get(key);
        if (method === 'scripting.getRegisteredContentScripts') {
          const filterIds = Array.isArray(safeArgs[0]?.ids) ? new Set(safeArgs[0].ids) : null;
          const all = Array.from(scriptMap.values());
          return filterIds ? all.filter((s) => filterIds.has(s.id)) : all;
        }
        if (method === 'scripting.unregisterContentScripts') {
          const ids = Array.isArray(safeArgs[0]?.ids) ? safeArgs[0].ids : null;
          if (!ids) scriptMap.clear();
          else ids.forEach((id) => scriptMap.delete(String(id)));
          return undefined;
        }
        const scripts = Array.isArray(safeArgs[0]) ? safeArgs[0] : [];
        for (const s of scripts) {
          if (s && s.id) scriptMap.set(String(s.id), { ...s });
        }
        return undefined;
      }

      case 'scripting.executeScript':
      case 'scripting.insertCSS':
      case 'scripting.removeCSS': {
        const injection = safeArgs[0] || {};
        const tabId = Number(injection.target?.tabId);
        const wc = Number.isFinite(tabId) ? webContents.fromId(tabId) : null;
        if (!wc || wc.isDestroyed()) return [];
        const entry = this.getProfileRegistry(profileId)[extId];
        const baseDir = entry?.loadedInstallPath || entry?.installPath || '';
        const files = Array.isArray(injection.files) ? injection.files : [];
        if (method === 'scripting.executeScript') {
          const results = [];
          for (const rel of files) {
            if (!baseDir) continue;
            const full = path.resolve(baseDir, String(rel).replace(/^\/+/, ''));
            if (!this.isPathInsideDir(baseDir, full) || !fsSync.existsSync(full)) continue;
            const code = await fs.readFile(full, 'utf8');
            const res = await wc.executeJavaScript(code, true).catch(() => null);
            results.push({ frameId: 0, result: res });
          }
          if (typeof injection.func === 'string' && injection.func.trim()) {
            const argsJson = JSON.stringify(Array.isArray(injection.args) ? injection.args : []);
            const code = `(${injection.func}).apply(null, ${argsJson})`;
            const res = await wc.executeJavaScript(code, true).catch(() => null);
            results.push({ frameId: 0, result: res });
          }
          return results;
        }
        if (method === 'scripting.insertCSS') {
          let cssText = typeof injection.css === 'string' ? injection.css : '';
          for (const rel of files) {
            if (!baseDir) continue;
            const full = path.resolve(baseDir, String(rel).replace(/^\/+/, ''));
            if (!this.isPathInsideDir(baseDir, full) || !fsSync.existsSync(full)) continue;
            cssText += '\n' + (await fs.readFile(full, 'utf8'));
          }
          if (cssText.trim()) await wc.insertCSS(cssText).catch(() => {});
          return undefined;
        }
        return undefined;
      }

      case 'tabs.executeScript':
      case 'tabs.insertCSS': {
        const reqTabId = typeof safeArgs[0] === 'number' ? safeArgs[0] : null;
        const details = (safeArgs[1] && typeof safeArgs[1] === 'object') ? safeArgs[1] : {};
        let wc = reqTabId !== null ? webContents.fromId(reqTabId) : null;
        if (!wc || wc.isDestroyed()) {
          const active = this.getAllTabs().find((t) => t.active) || this.getAllTabs()[0];
          if (active && typeof active.id === 'number') {
            wc = webContents.fromId(active.id);
          }
        }
        if (!wc || wc.isDestroyed()) return [];
        const entry = this.getProfileRegistry(profileId)[extId];
        const baseDir = entry?.loadedInstallPath || entry?.installPath || '';
        let content = typeof details.code === 'string' ? details.code : '';
        if (!content && typeof details.file === 'string' && baseDir) {
          const full = path.resolve(baseDir, String(details.file).replace(/^\/+/, ''));
          if (this.isPathInsideDir(baseDir, full) && fsSync.existsSync(full)) {
            content = await fs.readFile(full, 'utf8');
          }
        }
        if (!content) return [];
        if (method === 'tabs.executeScript') {
          const res = await wc.executeJavaScript(content, true).catch(() => null);
          return [res];
        }
        await wc.insertCSS(content).catch(() => {});
        return undefined;
      }

      case 'userScripts.register':
      case 'userScripts.update':
      case 'userScripts.unregister':
      case 'userScripts.getScripts':
      case 'userScripts.configureWorld':
      case 'userScripts.resetWorldConfiguration':
      case 'userScripts.getWorldConfigurations': {
        const entry = this.getProfileRegistry(profileId)[extId];
        const hasUsPerm = Array.isArray(entry?.permissions) && entry.permissions.includes('userScripts');
        const allowUs = entry?.allowUserScripts === true || (hasUsPerm && entry?.allowUserScripts !== false) || this.developerMode;
        if (!allowUs) {
          throw new Error('User Scripts API is not enabled. Enable Developer Mode or Allow User Scripts in QBrowse Settings.');
        }
        if (!this.userScripts.has(key)) this.userScripts.set(key, new Map());
        if (!this.userScriptWorlds.has(key)) this.userScriptWorlds.set(key, new Map());
        const scriptMap = this.userScripts.get(key);
        const worldMap = this.userScriptWorlds.get(key);

        if (method === 'userScripts.getScripts') {
          const filterIds = Array.isArray(safeArgs[0]?.ids) ? new Set(safeArgs[0].ids) : null;
          const all = Array.from(scriptMap.values());
          return filterIds ? all.filter((s) => filterIds.has(s.id)) : all;
        }
        if (method === 'userScripts.unregister') {
          const ids = Array.isArray(safeArgs[0]?.ids) ? safeArgs[0].ids : null;
          if (!ids) scriptMap.clear();
          else ids.forEach((id) => scriptMap.delete(String(id)));
          await this.saveUserScripts();
          return undefined;
        }
        if (method === 'userScripts.register') {
          const scripts = Array.isArray(safeArgs[0]) ? safeArgs[0] : [];
          for (const s of scripts) {
            if (s && s.id) scriptMap.set(String(s.id), { ...s });
          }
          await this.saveUserScripts();
          return undefined;
        }
        if (method === 'userScripts.update') {
          const scripts = Array.isArray(safeArgs[0]) ? safeArgs[0] : [];
          for (const s of scripts) {
            if (s && s.id) {
              const id = String(s.id);
              const prev = scriptMap.get(id) || {};
              scriptMap.set(id, { ...prev, ...s });
            }
          }
          await this.saveUserScripts();
          return undefined;
        }
        if (method === 'userScripts.configureWorld') {
          const props = safeArgs[0] && typeof safeArgs[0] === 'object' ? safeArgs[0] : {};
          const wid = String(props.worldId || '');
          worldMap.set(wid, { ...props });
          await this.saveUserScripts();
          return undefined;
        }
        if (method === 'userScripts.resetWorldConfiguration') {
          const wid = String(safeArgs[0] || '');
          worldMap.delete(wid);
          await this.saveUserScripts();
          return undefined;
        }
        if (method === 'userScripts.getWorldConfigurations') {
          return Array.from(worldMap.values());
        }
        return undefined;
      }

      default:
        throw new Error(`Unsupported qbrowse-ext-api method: ${method}`);
    }
  }

  registerExtensionApiIpc() {
    if (this.ipcRegistered) return;
    this.ipcRegistered = true;

    ipcMain.handle('qbrowse-ext-api', async (event, payload = {}) => {
      const senderInfo = this.extractExtensionSender(event);
      if (!senderInfo) {
        throw new Error('Unauthorized IPC sender: chrome-extension:// origin required');
      }

      const method = String(payload.method || '');
      const args = Array.isArray(payload.args) ? payload.args : [];
      const senderMeta = {
        webContentsId: event?.sender?.id ?? null,
        url: senderInfo.originUrl
      };
      return await this.handleExtensionApiCall(senderInfo.runtimeId, method, args, 'default', senderMeta);
    });
  }
}

module.exports = new ExtensionEngine();
