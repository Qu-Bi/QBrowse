(function () {
  'use strict';

  if (typeof globalThis === 'undefined' || globalThis.__QBROWSE_MV3_SHIM__) {
    return;
  }
  globalThis.__QBROWSE_MV3_SHIM__ = true;

  if (typeof globalThis.addEventListener === 'function') {
    globalThis.addEventListener('unhandledrejection', (event) => {
      try {
        const reason = event && event.reason;
        const msg = typeof reason === 'string'
          ? reason
          : (reason && typeof reason.message === 'string' ? reason.message : '');
        if (
          msg.includes('Could not establish connection. Receiving end does not exist.') ||
          msg.includes('The message port closed before a response was received.')
        ) {
          event.preventDefault();
        }
      } catch (_) {}
    });
  }

  if (!globalThis.chrome || typeof globalThis.chrome !== 'object') {
    globalThis.chrome = {};
  }
  const chrome = globalThis.chrome;

  if (!chrome.runtime || typeof chrome.runtime !== 'object') {
    chrome.runtime = {};
  }

  function makeEvent() {
    const listeners = new Set();
    return {
      addListener(fn) {
        if (typeof fn === 'function') listeners.add(fn);
      },
      removeListener(fn) {
        listeners.delete(fn);
      },
      hasListener(fn) {
        return listeners.has(fn);
      },
      hasListeners() {
        return listeners.size > 0;
      },
      dispatch() {
        const args = arguments;
        for (const fn of Array.from(listeners)) {
          try {
            fn.apply(null, args);
          } catch (_) {}
        }
      }
    };
  }

  function safeDefine(obj, key, value) {
    if (!obj || (typeof obj !== 'object' && typeof obj !== 'function')) return false;
    try {
      obj[key] = value;
      if (obj[key] === value) return true;
    } catch (_) {}
    try {
      Object.defineProperty(obj, key, {
        value,
        writable: true,
        configurable: true,
        enumerable: true
      });
      return obj[key] === value;
    } catch (_) {
      return false;
    }
  }

  function safeWrapEvent(parentObj, propName, wrapListener) {
    try {
      const ev = parentObj && parentObj[propName];
      if (!ev || typeof ev.addListener !== 'function') return false;
      if (ev.__qbrowseWrapped) return true;
      const origAdd = ev.addListener.bind(ev);
      const origRemove = typeof ev.removeListener === 'function' ? ev.removeListener.bind(ev) : null;
      const origHas = typeof ev.hasListener === 'function' ? ev.hasListener.bind(ev) : null;
      const wrappers = new WeakMap();

      const wrappedAdd = function (fn) {
        if (typeof fn !== 'function') return origAdd(fn);
        let wrapped = wrappers.get(fn);
        if (!wrapped) {
          wrapped = wrapListener(fn);
          wrappers.set(fn, wrapped);
        }
        return origAdd(wrapped);
      };
      const wrappedRemove = origRemove ? function (fn) {
        return origRemove(wrappers.get(fn) || fn);
      } : undefined;
      const wrappedHas = origHas ? function (fn) {
        return origHas(wrappers.get(fn) || fn);
      } : undefined;

      if (safeDefine(ev, 'addListener', wrappedAdd)) {
        if (wrappedRemove) safeDefine(ev, 'removeListener', wrappedRemove);
        if (wrappedHas) safeDefine(ev, 'hasListener', wrappedHas);
        safeDefine(ev, '__qbrowseWrapped', true);
        return true;
      }

      const proxyEvent = {
        addListener: wrappedAdd,
        removeListener: wrappedRemove || (() => {}),
        hasListener: wrappedHas || (() => false),
        hasListeners: typeof ev.hasListeners === 'function' ? ev.hasListeners.bind(ev) : (() => false),
        __qbrowseWrapped: true
      };
      return safeDefine(parentObj, propName, proxyEvent);
    } catch (_) {
      return false;
    }
  }

  const hookStatus = { onMsg: false, onConn: false, sendMsg: false, tabsSend: false, regScripts: false };

  function ensureProp(obj, key, factory) {
    if (!obj || (typeof obj !== 'object' && typeof obj !== 'function')) return undefined;
    if (typeof obj[key] === 'undefined') {
      const val = typeof factory === 'function' ? factory() : factory;
      safeDefine(obj, key, val);
    }
    return obj[key];
  }

  function resolveWithCallback(valueOrFn, args) {
    const arr = Array.prototype.slice.call(args || []);
    const cb = arr.length > 0 && typeof arr[arr.length - 1] === 'function' ? arr[arr.length - 1] : null;
    try {
      const result = typeof valueOrFn === 'function' ? valueOrFn() : valueOrFn;
      if (result && typeof result.then === 'function') {
        return result.then(
          (val) => {
            if (cb) {
              try {
                chrome.runtime.lastError = undefined;
                cb(val);
              } catch (_) {}
            }
            return val;
          },
          (err) => {
            if (cb) {
              try {
                chrome.runtime.lastError = { message: err?.message || String(err) };
                cb(undefined);
              } catch (_) {}
              return undefined;
            }
            throw err;
          }
        );
      }
      if (cb) {
        queueMicrotask(() => {
          try {
            chrome.runtime.lastError = undefined;
            cb(result);
          } catch (_) {}
        });
      }
      return Promise.resolve(result);
    } catch (err) {
      if (cb) {
        queueMicrotask(() => {
          try {
            chrome.runtime.lastError = { message: err?.message || String(err) };
            cb(undefined);
          } catch (_) {}
        });
        return Promise.resolve(undefined);
      }
      return Promise.reject(err);
    }
  }

  const shimmedNamespaces = Object.create(null);
  const OVERRIDE_BROWSER_NS = new Set(['permissions', 'declarativeNetRequest', 'userScripts', 'scripting', 'storage', 'extension', 'cookies']);

  function ensureNamespace(name) {
    let ns = null;
    try {
      const existing = chrome[name];
      if (existing && (typeof existing === 'object' || typeof existing === 'function')) {
        ns = existing;
      }
    } catch (_) {}
    if (!ns) {
      ns = {};
      safeDefine(chrome, name, ns);
    }
    shimmedNamespaces[name] = ns;
    try {
      if (globalThis.browser && globalThis.browser !== chrome && (typeof globalThis.browser[name] === 'undefined' || OVERRIDE_BROWSER_NS.has(name))) {
        safeDefine(globalThis.browser, name, ns);
      }
    } catch (_) {}
    return ns;
  }

  function ensureEvent(ns, eventName) {
    return ensureProp(ns, eventName, makeEvent);
  }

  function ensureAsyncMethod(ns, methodName, impl) {
    if (typeof ns[methodName] === 'undefined') {
      safeDefine(ns, methodName, function () {
        const args = arguments;
        return resolveWithCallback(() => impl.apply(null, args), args);
      });
    }
  }

  const extEventsChannel = (() => {
    try {
      return typeof BroadcastChannel === 'function' ? new BroadcastChannel('qbrowse-ext-events') : null;
    } catch (_) {
      return null;
    }
  })();

  let cachedTabs = [];
  let cachedActiveWindowId = 1;

  async function callBridge(method, args) {
    const safeArgs = Array.isArray(args) ? args : [];
    const nativeBridge = globalThis.__qbrowseExtBridge;
    if (nativeBridge && typeof nativeBridge.call === 'function') {
      let timer = null;
      try {
        return await Promise.race([
          nativeBridge.call(method, safeArgs),
          new Promise((_, reject) => {
            timer = setTimeout(() => reject(new Error(`Bridge IPC timeout: ${method}`)), 5000);
          })
        ]);
      } catch (err) {
        const msg = err?.message || String(err || '');
        if (
          !msg.includes('No handler registered') &&
          !msg.includes('Bridge IPC timeout') &&
          !msg.includes('reply was never sent')
        ) {
          throw err;
        }
        // Fall through to qbrowse-ext-rpc:// HTTP-style bridge when SW IPC isn't attached yet
      } finally {
        if (timer !== null) clearTimeout(timer);
      }
    }

    if (typeof fetch !== 'function') {
      throw new Error('fetch unavailable');
    }
    const headers = { 'content-type': 'application/json' };
    if (chrome.runtime && chrome.runtime.id) {
      headers['x-qbrowse-ext-id'] = String(chrome.runtime.id);
    }
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => {
      try { controller.abort(); } catch (_) {}
    }, 5000) : null;
    try {
      const res = await fetch('qbrowse-ext-rpc://bridge/call', {
        method: 'POST',
        headers,
        body: JSON.stringify({ method, args: safeArgs }),
        ...(controller ? { signal: controller.signal } : {})
      });
      const data = await res.json();
      if (!data || data.ok === false) {
        throw new Error((data && data.error) || 'Bridge call failed');
      }
      return data.result;
    } finally {
      if (timer !== null) clearTimeout(timer);
    }
  }

  function bindBridgeMethod(ns, methodName, rpcMethod, fallbackImpl) {
    safeDefine(ns, methodName, function () {
      const raw = Array.prototype.slice.call(arguments);
      const hasCb = raw.length > 0 && typeof raw[raw.length - 1] === 'function';
      const argsForRpc = hasCb ? raw.slice(0, -1) : raw;
      return resolveWithCallback(async () => {
        try {
          return await callBridge(rpcMethod, argsForRpc);
        } catch (err) {
          if (typeof fallbackImpl === 'function') {
            return fallbackImpl.apply(null, argsForRpc);
          }
          throw err;
        }
      }, raw);
    });
  }

  // chrome.runtime missing events & shims
  const runtime = ensureNamespace('runtime');
  [
    'onInstalled',
    'onStartup',
    'onSuspend',
    'onSuspendCanceled',
    'onUpdateAvailable',
    'onRestartRequired',
    'onMessage',
    'onConnect',
    'onMessageExternal',
    'onConnectExternal'
  ].forEach((ev) => ensureEvent(runtime, ev));

  const findMatchingCachedTab = (senderUrl) => {
    let origin = '';
    try { origin = new URL(senderUrl).origin; } catch (_) {}
    const exact = cachedTabs.find((t) => t && t.url === senderUrl);
    if (exact) return exact;
    if (origin) {
      const byOrigin = cachedTabs.find((t) => {
        try { return t && t.url && new URL(t.url).origin === origin; } catch (_) { return false; }
      });
      if (byOrigin) return byOrigin;
    }
    return cachedTabs.find((t) => t && t.active) || cachedTabs[0] || null;
  };

  const normalizeSender = (sender) => {
    if (!sender || typeof sender !== 'object') return sender;
    const senderUrl = typeof sender.url === 'string' ? sender.url : '';
    if (!/^https?:\/\//i.test(senderUrl)) return sender;
    const rawTab = sender.tab && typeof sender.tab === 'object' ? sender.tab : null;
    const needsTabFix = !rawTab || typeof rawTab.id !== 'number' || rawTab.windowId == null || rawTab.windowId < 0;
    if (!needsTabFix) return sender;
    const matched = findMatchingCachedTab(senderUrl);
    const tabId = (rawTab && typeof rawTab.id === 'number' && rawTab.id >= 0)
      ? rawTab.id
      : (matched && typeof matched.id === 'number' ? matched.id : 1);
    const windowId = (rawTab && typeof rawTab.windowId === 'number' && rawTab.windowId > 0)
      ? rawTab.windowId
      : (matched && typeof matched.windowId === 'number' && matched.windowId > 0 ? matched.windowId : (cachedActiveWindowId || 1));
    const normalizedTab = {
      ...(matched || {}),
      ...(rawTab || {}),
      id: tabId,
      windowId,
      url: (rawTab && rawTab.url) || senderUrl,
      active: rawTab && typeof rawTab.active === 'boolean' ? rawTab.active : true,
      index: rawTab && typeof rawTab.index === 'number' ? rawTab.index : 0,
      incognito: Boolean(rawTab ? rawTab.incognito : matched?.incognito),
      status: (rawTab && rawTab.status) || 'complete'
    };
    return { ...sender, tab: normalizedTab };
  };

  hookStatus.onMsg = safeWrapEvent(runtime, 'onMessage', (fn) => function (message, sender, sendResponse) {
    const hadTab = Boolean(sender && sender.tab);
    const normSender = normalizeSender(sender);
    const cmd = message && typeof message === 'object' ? message.command : '';
    const isFido2Cmd = cmd === 'fido2RegisterCredentialRequest' || cmd === 'fido2GetCredentialRequest' || cmd === 'fido2AbortRequest';
    if (isFido2Cmd) {
      let host = '-';
      try { host = normSender?.url ? new URL(normSender.url).hostname : '-'; } catch (_) {}
      callBridge('debug.log', ['fido2', `cmd=${cmd} hadTab=${hadTab} tabId=${normSender?.tab?.id ?? '-'} winId=${normSender?.tab?.windowId ?? '-'} host=${host}`]).catch(() => {});
    }
    let wrappedSendResponse = sendResponse;
    if (isFido2Cmd && typeof sendResponse === 'function') {
      wrappedSendResponse = function (resp) {
        const outcome = resp === undefined ? 'undefined' : (resp && resp.error ? `error:${resp.error.name || resp.error.message || 'err'}` : 'ok');
        callBridge('debug.log', ['fido2', `resp=${cmd} outcome=${outcome}`]).catch(() => {});
        return sendResponse(resp);
      };
    }
    return fn.call(this, message, normSender, wrappedSendResponse);
  });

  hookStatus.onConn = safeWrapEvent(runtime, 'onConnect', (fn) => function (port) {
    if (port && port.name === 'fido2-injected-content-script-port') {
      let host = '-';
      try { host = port.sender?.url ? new URL(port.sender.url).hostname : '-'; } catch (_) {}
      const hasTab = Boolean(port.sender && port.sender.tab);
      callBridge('debug.log', ['fido2', `onConnect port=fido2 host=${host} hasTab=${hasTab}`]).catch(() => {});
    }
    return fn.call(this, port);
  });

  try {
    if (typeof runtime.sendMessage === 'function' && !runtime.sendMessage.__qbrowseWrapped) {
      const origSendMessage = runtime.sendMessage.bind(runtime);
      const BENIGN_LAST_ERRORS = [
        'The message port closed before a response was received.',
        'Could not establish connection. Receiving end does not exist.'
      ];
      const wrappedSendMessage = function () {
        const rawArgs = Array.prototype.slice.call(arguments);
        const lastArg = rawArgs.length > 0 ? rawArgs[rawArgs.length - 1] : null;
        if (typeof lastArg === 'function') {
          const origCb = lastArg;
          rawArgs[rawArgs.length - 1] = function () {
            try {
              return origCb.apply(this, arguments);
            } finally {
              try {
                const err = runtime.lastError;
                if (err && typeof err.message === 'string' && BENIGN_LAST_ERRORS.some((m) => err.message.includes(m))) {
                  void err.message;
                }
              } catch (_) {}
            }
          };
          return origSendMessage.apply(this, rawArgs);
        }
        const ret = origSendMessage.apply(this, rawArgs);
        if (ret && typeof ret.catch === 'function') {
          return ret.catch((err) => {
            const msg = err && typeof err.message === 'string' ? err.message : '';
            if (BENIGN_LAST_ERRORS.some((m) => msg.includes(m))) {
              return undefined;
            }
            throw err;
          });
        }
        return ret;
      };
      safeDefine(wrappedSendMessage, '__qbrowseWrapped', true);
      hookStatus.sendMsg = safeDefine(runtime, 'sendMessage', wrappedSendMessage);
    }
  } catch (_) {}

  const openOptionsImpl = function (cb) {
    return resolveWithCallback(
      () => callBridge('runtime.openOptionsPage', []).catch(() => undefined),
      typeof cb === 'function' ? [cb] : []
    );
  };
  safeDefine(runtime, 'openOptionsPage', openOptionsImpl);
  try {
    if (globalThis.browser?.runtime && globalThis.browser.runtime !== runtime) {
      safeDefine(globalThis.browser.runtime, 'openOptionsPage', openOptionsImpl);
    }
  } catch (_) {}
  ensureAsyncMethod(runtime, 'setUninstallURL', () => undefined);
  ensureAsyncMethod(runtime, 'getPlatformInfo', () => ({ os: 'win', arch: 'x86-64', nacl_arch: 'x86-64' }));
  ensureAsyncMethod(runtime, 'getBrowserInfo', () => ({ name: 'QBrowse', vendor: 'QBrowse', version: '136.0.0.0', buildID: 'qbrowse' }));
  // Always override getContexts to avoid Electron C++ NOTREACHED hit in runtime_api.cc:904
  // and return realistic BACKGROUND / POPUP / TAB contexts so Bitwarden never throws "No SW".
  safeDefine(runtime, 'getContexts', function (filter, cb) {
    const actualFilter = typeof filter === 'function' ? {} : (filter || {});
    const actualCb = typeof filter === 'function' ? filter : cb;
    return resolveWithCallback(() => {
      const extId = runtime.id || 'extension';
      const origin = `chrome-extension://${extId}`;
      const contexts = [
        {
          contextType: 'BACKGROUND',
          contextId: `sw-${extId}`,
          documentOrigin: origin,
          frameId: -1,
          incognito: false,
          tabId: -1,
          windowId: -1
        }
      ];
      if (typeof window !== 'undefined' && window.location && window.location.protocol === 'chrome-extension:') {
        const pathname = String(window.location.pathname || '');
        const ctxType = /popup/i.test(pathname) ? 'POPUP' : 'TAB';
        contexts.push({
          contextType: ctxType,
          contextId: `doc-${extId}`,
          documentOrigin: window.location.origin || origin,
          documentUrl: window.location.href || `${origin}/`,
          frameId: 0,
          incognito: false,
          tabId: -1,
          windowId: 1
        });
      }
      return contexts.filter((ctx) => {
        if (Array.isArray(actualFilter.contextTypes) && actualFilter.contextTypes.length > 0) {
          if (!actualFilter.contextTypes.includes(ctx.contextType)) return false;
        }
        if (Array.isArray(actualFilter.documentUrls) && actualFilter.documentUrls.length > 0) {
          if (!ctx.documentUrl || !actualFilter.documentUrls.includes(ctx.documentUrl)) return false;
        }
        return true;
      });
    }, typeof actualCb === 'function' ? [actualCb] : []);
  });
  if (typeof runtime.connectNative === 'undefined') {
    const connectNativeImpl = function (application) {
      const onMessage = makeEvent();
      const onDisconnect = makeEvent();
      const port = {
        name: String(application || ''),
        postMessage() {},
        disconnect() {},
        onMessage,
        onDisconnect
      };
      return port;
    };
    try {
      runtime.connectNative = connectNativeImpl;
    } catch (_) {
      try {
        Object.defineProperty(runtime, 'connectNative', { value: connectNativeImpl, configurable: true, writable: true });
      } catch (_) {}
    }
  }
  if (typeof runtime.sendNativeMessage === 'undefined') {
    const sendNativeMessageImpl = function (_application, _message, cb) {
      const errMsg = 'Specified native messaging host not found.';
      if (typeof cb === 'function') {
        queueMicrotask(() => {
          try {
            runtime.lastError = { message: errMsg };
            cb(undefined);
          } finally {
            runtime.lastError = undefined;
          }
        });
        return undefined;
      }
      return Promise.reject(new Error(errMsg));
    };
    try {
      runtime.sendNativeMessage = sendNativeMessageImpl;
    } catch (_) {
      try {
        Object.defineProperty(runtime, 'sendNativeMessage', { value: sendNativeMessageImpl, configurable: true, writable: true });
      } catch (_) {}
    }
  }
  if (typeof runtime.getURL === 'undefined') {
    safeDefine(runtime, 'getURL', (p) => `chrome-extension://${runtime.id || 'extension'}/${String(p || '').replace(/^\/+/, '')}`);
  }

  // chrome.extension (MV2/MV3 compat — Violentmonkey 2.50.0 calls extension.isAllowedIncognitoAccess on startup)
  (() => {
    let nativeExt = null;
    try {
      if (chrome.extension && typeof chrome.extension === 'object') nativeExt = chrome.extension;
    } catch (_) {}
    const isAllowedIncognitoImpl = (cb) => resolveWithCallback(() => false, typeof cb === 'function' ? [cb] : []);
    const isAllowedFileImpl = (cb) => resolveWithCallback(() => false, typeof cb === 'function' ? [cb] : []);
    const getUrlImpl = (p) => runtime.getURL(p);
    const getViewsImpl = () => [];
    const getBgImpl = () => null;

    if (nativeExt) {
      if (typeof nativeExt.isAllowedIncognitoAccess !== 'function') safeDefine(nativeExt, 'isAllowedIncognitoAccess', isAllowedIncognitoImpl);
      if (typeof nativeExt.isAllowedFileSchemeAccess !== 'function') safeDefine(nativeExt, 'isAllowedFileSchemeAccess', isAllowedFileImpl);
      if (typeof nativeExt.getURL !== 'function') safeDefine(nativeExt, 'getURL', getUrlImpl);
      if (typeof nativeExt.getViews !== 'function') safeDefine(nativeExt, 'getViews', getViewsImpl);
      if (typeof nativeExt.getBackgroundPage !== 'function') safeDefine(nativeExt, 'getBackgroundPage', getBgImpl);
      if (typeof nativeExt.inIncognitoContext === 'undefined') safeDefine(nativeExt, 'inIncognitoContext', false);
    }

    const fallbackExt = {
      isAllowedIncognitoAccess: isAllowedIncognitoImpl,
      isAllowedFileSchemeAccess: isAllowedFileImpl,
      getURL: getUrlImpl,
      getViews: getViewsImpl,
      getBackgroundPage: getBgImpl,
      inIncognitoContext: false,
      get lastError() { return runtime.lastError; }
    };

    let exposedExt = nativeExt;
    if (!nativeExt || typeof nativeExt.isAllowedIncognitoAccess !== 'function') {
      exposedExt = nativeExt
        ? new Proxy(nativeExt, {
            get(target, prop, receiver) {
              if (Object.prototype.hasOwnProperty.call(fallbackExt, prop)) {
                try {
                  const val = Reflect.get(target, prop, receiver);
                  return typeof val !== 'undefined' ? val : fallbackExt[prop];
                } catch (_) {
                  return fallbackExt[prop];
                }
              }
              try {
                const val = Reflect.get(target, prop, receiver);
                return typeof val === 'function' ? val.bind(target) : val;
              } catch (_) {
                return undefined;
              }
            }
          })
        : fallbackExt;
      safeDefine(chrome, 'extension', exposedExt);
    }
    shimmedNamespaces.extension = exposedExt;
    try {
      if (globalThis.browser && globalThis.browser !== chrome) {
        safeDefine(globalThis.browser, 'extension', exposedExt);
      }
    } catch (_) {}
  })();

  // chrome.cookies
  const cookiesNs = ensureNamespace('cookies');
  ensureAsyncMethod(cookiesNs, 'get', () => null);
  ensureAsyncMethod(cookiesNs, 'getAll', () => []);
  ensureAsyncMethod(cookiesNs, 'set', (details) => details || null);
  ensureAsyncMethod(cookiesNs, 'remove', (details) => details || null);
  ensureAsyncMethod(cookiesNs, 'getAllCookieStores', () => [{ id: '0', tabIds: [] }]);
  ensureEvent(cookiesNs, 'onChanged');

  // chrome.webNavigation
  const webNavigation = ensureNamespace('webNavigation');
  [
    'onBeforeNavigate',
    'onCommitted',
    'onDOMContentLoaded',
    'onCompleted',
    'onErrorOccurred',
    'onHistoryStateUpdated',
    'onReferenceFragmentUpdated',
    'onTabReplaced',
    'onCreatedNavigationTarget'
  ].forEach((ev) => ensureEvent(webNavigation, ev));
  ensureAsyncMethod(webNavigation, 'getFrame', () => null);
  ensureAsyncMethod(webNavigation, 'getAllFrames', () => []);

  // chrome.sidePanel
  const sidePanel = ensureNamespace('sidePanel');
  let sidePanelOptions = { enabled: false };
  let sidePanelBehavior = { openPanelOnActionClick: false };
  ensureAsyncMethod(sidePanel, 'setOptions', (opts) => {
    if (opts && typeof opts === 'object') sidePanelOptions = { ...sidePanelOptions, ...opts };
    return undefined;
  });
  ensureAsyncMethod(sidePanel, 'getOptions', () => ({ ...sidePanelOptions }));
  ensureAsyncMethod(sidePanel, 'setPanelBehavior', (behavior) => {
    if (behavior && typeof behavior === 'object') sidePanelBehavior = { ...sidePanelBehavior, ...behavior };
    return undefined;
  });
  ensureAsyncMethod(sidePanel, 'getPanelBehavior', () => ({ ...sidePanelBehavior }));
  ensureAsyncMethod(sidePanel, 'open', () => undefined);

  // chrome.privacy
  const privacy = ensureNamespace('privacy');
  function makePrivacySetting(defaultValue) {
    let val = defaultValue;
    const onChange = makeEvent();
    return {
      get(_details, cb) {
        const res = { value: val, levelOfControl: 'controllable_by_this_extension' };
        if (typeof cb === 'function') {
          queueMicrotask(() => cb(res));
          return undefined;
        }
        return Promise.resolve(res);
      },
      set(details, cb) {
        if (details && typeof details === 'object' && 'value' in details) {
          val = details.value;
          onChange.dispatch({ value: val, levelOfControl: 'controlled_by_this_extension' });
        }
        if (typeof cb === 'function') {
          queueMicrotask(() => cb());
          return undefined;
        }
        return Promise.resolve();
      },
      clear(_details, cb) {
        val = defaultValue;
        onChange.dispatch({ value: val, levelOfControl: 'controllable_by_this_extension' });
        if (typeof cb === 'function') {
          queueMicrotask(() => cb());
          return undefined;
        }
        return Promise.resolve();
      },
      onChange
    };
  }
  const privacyServices = ensureProp(privacy, 'services', () => ({}));
  ['passwordSavingEnabled', 'autofillEnabled', 'autofillAddressEnabled', 'autofillCreditCardEnabled'].forEach((k) => {
    ensureProp(privacyServices, k, () => makePrivacySetting(true));
  });
  const privacyNetwork = ensureProp(privacy, 'network', () => ({}));
  ensureProp(privacyNetwork, 'networkPredictionEnabled', () => makePrivacySetting(true));
  ensureProp(privacyNetwork, 'webRTCIPHandlingPolicy', () => makePrivacySetting('default'));
  const privacyWebsites = ensureProp(privacy, 'websites', () => ({}));
  ['hyperlinkAuditingEnabled', 'referrersEnabled', 'thirdPartyCookiesAllowed'].forEach((k) => {
    ensureProp(privacyWebsites, k, () => makePrivacySetting(true));
  });

  // chrome.idle
  const idle = ensureNamespace('idle');
  let idleDetectionInterval = 60;
  ensureEvent(idle, 'onStateChanged');
  ensureAsyncMethod(idle, 'queryState', () => 'active');
  ensureAsyncMethod(idle, 'getAutoLockDelay', () => 0);
  if (typeof idle.setDetectionInterval === 'undefined') {
    safeDefine(idle, 'setDetectionInterval', (intervalInSeconds) => {
      if (typeof intervalInSeconds === 'number' && intervalInSeconds >= 15) {
        idleDetectionInterval = intervalInSeconds;
      }
      return idleDetectionInterval;
    });
  }

  // chrome.commands
  const commands = ensureNamespace('commands');
  ensureEvent(commands, 'onCommand');
  ensureAsyncMethod(commands, 'getAll', () => []);

  // chrome.offscreen
  const offscreen = ensureNamespace('offscreen');
  let hasOffscreenDoc = false;
  ensureProp(offscreen, 'Reason', () => ({
    TESTING: 'TESTING',
    AUDIO_PLAYBACK: 'AUDIO_PLAYBACK',
    IFRAME_SCRIPTING: 'IFRAME_SCRIPTING',
    DOM_SCRAPING: 'DOM_SCRAPING',
    BLOBS: 'BLOBS',
    DOM_PARSER: 'DOM_PARSER',
    USER_MEDIA: 'USER_MEDIA',
    DISPLAY_MEDIA: 'DISPLAY_MEDIA',
    WEB_RTC: 'WEB_RTC',
    CLIPBOARD: 'CLIPBOARD',
    LOCAL_STORAGE: 'LOCAL_STORAGE',
    WORKERS: 'WORKERS',
    BATTERY_STATUS: 'BATTERY_STATUS',
    MATCH_MEDIA: 'MATCH_MEDIA',
    GEOLOCATION: 'GEOLOCATION'
  }));
  ensureAsyncMethod(offscreen, 'createDocument', () => {
    hasOffscreenDoc = true;
    return undefined;
  });
  ensureAsyncMethod(offscreen, 'closeDocument', () => {
    hasOffscreenDoc = false;
    return undefined;
  });
  ensureAsyncMethod(offscreen, 'hasDocument', () => hasOffscreenDoc);

  // chrome.permissions
  const permissions = ensureNamespace('permissions');
  ensureEvent(permissions, 'onAdded');
  ensureEvent(permissions, 'onRemoved');
  safeDefine(permissions, 'contains', function (details, cb) {
    return resolveWithCallback(async () => {
      try {
        return await callBridge('permissions.contains', [details || {}]);
      } catch (_) {
        return true;
      }
    }, typeof cb === 'function' ? [cb] : []);
  });
  safeDefine(permissions, 'request', function (details, cb) {
    return resolveWithCallback(async () => {
      try {
        const granted = await callBridge('permissions.request', [details || {}]);
        if (granted) permissions.onAdded?.dispatch?.(details || {});
        return Boolean(granted);
      } catch (_) {
        return true;
      }
    }, typeof cb === 'function' ? [cb] : []);
  });
  safeDefine(permissions, 'remove', function (details, cb) {
    return resolveWithCallback(async () => {
      try {
        const removed = await callBridge('permissions.remove', [details || {}]);
        if (removed) permissions.onRemoved?.dispatch?.(details || {});
        return Boolean(removed);
      } catch (_) {
        return true;
      }
    }, typeof cb === 'function' ? [cb] : []);
  });
  safeDefine(permissions, 'getAll', function (cb) {
    return resolveWithCallback(async () => {
      try {
        return await callBridge('permissions.getAll', []);
      } catch (_) {
        try {
          const m = typeof runtime.getManifest === 'function' ? runtime.getManifest() : {};
          return {
            permissions: Array.isArray(m?.permissions) ? m.permissions : [],
            origins: Array.isArray(m?.host_permissions) ? m.host_permissions : []
          };
        } catch (__) {
          return { permissions: [], origins: [] };
        }
      }
    }, typeof cb === 'function' ? [cb] : []);
  });

  // chrome.declarativeNetRequest (uBlock Origin Lite & MV3 content blockers)
  const dnr = ensureNamespace('declarativeNetRequest');
  ensureProp(dnr, 'MAX_NUMBER_OF_DYNAMIC_AND_SESSION_RULES', () => 30000);
  ensureProp(dnr, 'MAX_NUMBER_OF_DYNAMIC_RULES', () => 30000);
  ensureProp(dnr, 'MAX_NUMBER_OF_SESSION_RULES', () => 5000);
  ensureProp(dnr, 'MAX_NUMBER_OF_ENABLED_STATIC_RULESETS', () => 50);
  ensureProp(dnr, 'MAX_NUMBER_OF_STATIC_RULESETS', () => 100);
  ensureProp(dnr, 'GUARANTEED_MINIMUM_STATIC_RULES', () => 30000);
  ensureProp(dnr, 'MAX_NUMBER_OF_REGEX_RULES', () => 1000);
  ensureProp(dnr, 'RuleActionType', () => ({
    BLOCK: 'block',
    REDIRECT: 'redirect',
    ALLOW: 'allow',
    UPGRADE_SCHEME: 'upgradeScheme',
    MODIFY_HEADERS: 'modifyHeaders',
    ALLOW_ALL_REQUESTS: 'allowAllRequests'
  }));
  ensureProp(dnr, 'ResourceType', () => ({
    MAIN_FRAME: 'main_frame',
    SUB_FRAME: 'sub_frame',
    STYLESHEET: 'stylesheet',
    SCRIPT: 'script',
    IMAGE: 'image',
    FONT: 'font',
    OBJECT: 'object',
    XMLHTTPREQUEST: 'xmlhttprequest',
    PING: 'ping',
    CSP_REPORT: 'csp_report',
    MEDIA: 'media',
    WEBSOCKET: 'websocket',
    WEBTRANSPORT: 'webtransport',
    WEBBUNDLE: 'webbundle',
    OTHER: 'other'
  }));
  ensureProp(dnr, 'DomainType', () => ({
    FIRST_PARTY: 'firstParty',
    THIRD_PARTY: 'thirdParty'
  }));
  ensureProp(dnr, 'HeaderOperation', () => ({
    APPEND: 'append',
    SET: 'set',
    REMOVE: 'remove'
  }));
  ensureEvent(dnr, 'onRuleMatchedDebug');
  for (const [methodName, fallback] of [
    ['updateEnabledRulesets', undefined],
    ['getEnabledRulesets', []],
    ['updateDynamicRules', undefined],
    ['getDynamicRules', []],
    ['updateSessionRules', undefined],
    ['getSessionRules', []],
    ['setExtensionActionOptions', undefined],
    ['getMatchedRules', { rulesMatchedInfo: [] }],
    ['isRegexSupported', { isSupported: true }],
    ['getAvailableStaticRuleCount', 30000]
  ]) {
    safeDefine(dnr, methodName, function (...args) {
      const cb = typeof args[args.length - 1] === 'function' ? args.pop() : null;
      return resolveWithCallback(async () => {
        try {
          return await callBridge(`declarativeNetRequest.${methodName}`, args);
        } catch (_) {
          return fallback;
        }
      }, cb ? [cb] : []);
    });
  }

  // chrome.storage.session & storage.managed (preserve native storage.local/sync/onChanged)
  // Always override storage.managed so Electron's stub never spams "managed is not available" lastError
  const storage = ensureNamespace('storage');
  ensureEvent(storage, 'onChanged');
  safeDefine(storage, 'managed', {
    get(_keys, cb) {
      return resolveWithCallback(() => ({}), typeof cb === 'function' ? [cb] : []);
    },
    getBytesInUse(_keys, cb) {
      return resolveWithCallback(() => 0, typeof cb === 'function' ? [cb] : []);
    }
  });
  if (!storage.session || typeof storage.session !== 'object') {
    const sessionData = new Map();
    const sessionChanged = makeEvent();
    const cloneVal = (v) => {
      try {
        return typeof structuredClone === 'function' ? structuredClone(v) : JSON.parse(JSON.stringify(v));
      } catch (_) {
        return v;
      }
    };
    storage.session = {
      QUOTA_BYTES: 10485760,
      onChanged: sessionChanged,
      get(keys, cb) {
        return resolveWithCallback(() => {
          const out = {};
          if (keys === null || typeof keys === 'undefined') {
            for (const [k, v] of sessionData.entries()) out[k] = cloneVal(v);
          } else if (typeof keys === 'string') {
            if (sessionData.has(keys)) out[keys] = cloneVal(sessionData.get(keys));
          } else if (Array.isArray(keys)) {
            for (const k of keys) {
              if (sessionData.has(k)) out[k] = cloneVal(sessionData.get(k));
            }
          } else if (typeof keys === 'object') {
            for (const k of Object.keys(keys)) {
              out[k] = sessionData.has(k) ? cloneVal(sessionData.get(k)) : keys[k];
            }
          }
          return out;
        }, typeof cb === 'function' ? [cb] : []);
      },
      set(items, cb) {
        return resolveWithCallback(() => {
          if (!items || typeof items !== 'object') return undefined;
          const changes = {};
          for (const k of Object.keys(items)) {
            const oldValue = sessionData.has(k) ? cloneVal(sessionData.get(k)) : undefined;
            const newValue = cloneVal(items[k]);
            sessionData.set(k, newValue);
            changes[k] = { oldValue, newValue };
          }
          if (Object.keys(changes).length > 0) {
            sessionChanged.dispatch(changes, 'session');
            storage.onChanged?.dispatch?.(changes, 'session');
          }
          return undefined;
        }, typeof cb === 'function' ? [cb] : []);
      },
      remove(keys, cb) {
        return resolveWithCallback(() => {
          const arr = Array.isArray(keys) ? keys : [keys];
          const changes = {};
          for (const k of arr) {
            if (sessionData.has(k)) {
              changes[k] = { oldValue: cloneVal(sessionData.get(k)), newValue: undefined };
              sessionData.delete(k);
            }
          }
          if (Object.keys(changes).length > 0) {
            sessionChanged.dispatch(changes, 'session');
            storage.onChanged?.dispatch?.(changes, 'session');
          }
          return undefined;
        }, typeof cb === 'function' ? [cb] : []);
      },
      clear(cb) {
        return resolveWithCallback(() => {
          const changes = {};
          for (const [k, v] of sessionData.entries()) {
            changes[k] = { oldValue: cloneVal(v), newValue: undefined };
          }
          sessionData.clear();
          if (Object.keys(changes).length > 0) {
            sessionChanged.dispatch(changes, 'session');
            storage.onChanged?.dispatch?.(changes, 'session');
          }
          return undefined;
        }, typeof cb === 'function' ? [cb] : []);
      },
      getBytesInUse(keys, cb) {
        const callback = typeof keys === 'function' ? keys : cb;
        return resolveWithCallback(() => {
          let total = 0;
          for (const [k, v] of sessionData.entries()) {
            if (!keys || typeof keys === 'function' || keys === k || (Array.isArray(keys) && keys.includes(k))) {
              total += String(k).length + JSON.stringify(v ?? null).length;
            }
          }
          return total;
        }, typeof callback === 'function' ? [callback] : []);
      },
      setAccessLevel(_accessOptions, cb) {
        return resolveWithCallback(() => undefined, typeof cb === 'function' ? [cb] : []);
      }
    };
  }

  // chrome.alarms (timer-backed)
  const alarms = ensureNamespace('alarms');
  const alarmEvent = ensureEvent(alarms, 'onAlarm');
  const alarmStore = new Map();
  const alarmTimers = new Map();
  function clearAlarmTimer(name) {
    const t = alarmTimers.get(name);
    if (t) {
      clearTimeout(t);
      clearInterval(t);
      alarmTimers.delete(name);
    }
  }
  function scheduleAlarm(name, info) {
    clearAlarmTimer(name);
    const delayMs = Math.max(0, (info.scheduledTime || Date.now()) - Date.now());
    const timer = setTimeout(() => {
      const current = alarmStore.get(name);
      if (!current) return;
      alarmEvent.dispatch({ ...current });
      if (current.periodInMinutes && current.periodInMinutes > 0) {
        current.scheduledTime = Date.now() + current.periodInMinutes * 60000;
        scheduleAlarm(name, current);
      } else {
        alarmStore.delete(name);
        alarmTimers.delete(name);
      }
    }, Math.min(delayMs, 2147483647));
    alarmTimers.set(name, timer);
  }
  if (typeof alarms.create === 'undefined') {
    alarms.create = function (nameOrInfo, alarmInfo) {
      let name = '';
      let info = alarmInfo;
      if (typeof nameOrInfo === 'string') {
        name = nameOrInfo;
      } else {
        info = nameOrInfo || {};
      }
      info = info || {};
      const periodInMinutes = typeof info.periodInMinutes === 'number' ? info.periodInMinutes : undefined;
      let scheduledTime = Date.now();
      if (typeof info.when === 'number') {
        scheduledTime = info.when;
      } else if (typeof info.delayInMinutes === 'number') {
        scheduledTime = Date.now() + info.delayInMinutes * 60000;
      } else if (typeof periodInMinutes === 'number') {
        scheduledTime = Date.now() + periodInMinutes * 60000;
      }
      const entry = { name, scheduledTime, periodInMinutes };
      alarmStore.set(name, entry);
      scheduleAlarm(name, entry);
      return Promise.resolve();
    };
  }
  ensureAsyncMethod(alarms, 'get', (name) => {
    const k = typeof name === 'string' ? name : '';
    return alarmStore.has(k) ? { ...alarmStore.get(k) } : undefined;
  });
  ensureAsyncMethod(alarms, 'getAll', () => Array.from(alarmStore.values()).map((a) => ({ ...a })));
  ensureAsyncMethod(alarms, 'clear', (name) => {
    const k = typeof name === 'string' ? name : '';
    clearAlarmTimer(k);
    return alarmStore.delete(k);
  });
  ensureAsyncMethod(alarms, 'clearAll', () => {
    for (const k of Array.from(alarmTimers.keys())) clearAlarmTimer(k);
    alarmStore.clear();
    return true;
  });

  // chrome.contextMenus
  const contextMenus = ensureNamespace('contextMenus');
  ensureEvent(contextMenus, 'onClicked');
  if (typeof contextMenus.create === 'undefined') {
    contextMenus.create = function (createProperties, cb) {
      const id = createProperties?.id || `menu_${Math.random().toString(36).slice(2, 10)}`;
      callBridge('contextMenus.create', [{ ...(createProperties || {}), id }])
        .then(() => { if (typeof cb === 'function') cb(); })
        .catch(() => { if (typeof cb === 'function') cb(); });
      return id;
    };
  }
  bindBridgeMethod(contextMenus, 'update', 'contextMenus.update', () => undefined);
  bindBridgeMethod(contextMenus, 'remove', 'contextMenus.remove', () => undefined);
  bindBridgeMethod(contextMenus, 'removeAll', 'contextMenus.removeAll', () => undefined);

  // chrome.notifications
  const notifications = ensureNamespace('notifications');
  ensureEvent(notifications, 'onClicked');
  ensureEvent(notifications, 'onClosed');
  ensureEvent(notifications, 'onButtonClicked');
  bindBridgeMethod(notifications, 'create', 'notifications.create', (id) => (typeof id === 'string' && id ? id : `notif_${Date.now()}`));
  ensureAsyncMethod(notifications, 'update', () => true);
  bindBridgeMethod(notifications, 'clear', 'notifications.clear', () => true);
  ensureAsyncMethod(notifications, 'getAll', () => ({}));

  // chrome.action & chrome.browserAction
  ['action', 'browserAction'].forEach((nsName) => {
    const act = ensureNamespace(nsName);
    ensureEvent(act, 'onClicked');
    bindBridgeMethod(act, 'setBadgeText', 'action.setBadgeText', () => undefined);
    bindBridgeMethod(act, 'getBadgeText', 'action.getBadgeText', () => '');
    bindBridgeMethod(act, 'setBadgeBackgroundColor', 'action.setBadgeBackgroundColor', () => undefined);
    ensureAsyncMethod(act, 'getBadgeBackgroundColor', () => [0, 0, 0, 0]);
    bindBridgeMethod(act, 'setBadgeTextColor', 'action.setBadgeTextColor', () => undefined);
    bindBridgeMethod(act, 'setTitle', 'action.setTitle', () => undefined);
    ensureAsyncMethod(act, 'getTitle', () => '');
    ensureAsyncMethod(act, 'setIcon', () => undefined);
    bindBridgeMethod(act, 'setPopup', 'action.setPopup', () => undefined);
    bindBridgeMethod(act, 'getPopup', 'action.getPopup', () => '');
    ensureAsyncMethod(act, 'enable', () => undefined);
    ensureAsyncMethod(act, 'disable', () => undefined);
    ensureAsyncMethod(act, 'openPopup', () => undefined);
  });

  // chrome.tabs (bridge query/get/create/update/remove/reload to QBrowse; preserve native sendMessage/connect)
  const tabs = ensureNamespace('tabs');
  ensureProp(tabs, 'TAB_ID_NONE', -1);
  const origTabsQuery = typeof tabs.query === 'function' ? tabs.query.bind(tabs) : null;
  const origTabsGet = typeof tabs.get === 'function' ? tabs.get.bind(tabs) : null;
  const origTabsSendMessage = typeof tabs.sendMessage === 'function' ? tabs.sendMessage.bind(tabs) : null;
  [
    'onCreated',
    'onUpdated',
    'onRemoved',
    'onActivated',
    'onReplaced',
    'onMoved',
    'onDetached',
    'onAttached',
    'onHighlighted',
    'onZoomChange'
  ].forEach((ev) => ensureEvent(tabs, ev));

  safeDefine(tabs, 'query', function () {
    const raw = Array.prototype.slice.call(arguments);
    const hasCb = raw.length > 0 && typeof raw[raw.length - 1] === 'function';
    const argsForRpc = hasCb ? raw.slice(0, -1) : raw;
    return resolveWithCallback(async () => {
      let res;
      try {
        res = await callBridge('tabs.query', argsForRpc);
      } catch (err) {
        res = origTabsQuery ? await origTabsQuery(argsForRpc[0] || {}) : [];
      }
      if (Array.isArray(res) && (!argsForRpc[0] || Object.keys(argsForRpc[0]).length === 0)) {
        cachedTabs = res;
        const activeTab = res.find((t) => t && t.active && typeof t.windowId === 'number' && t.windowId > 0);
        if (activeTab) cachedActiveWindowId = activeTab.windowId;
      }
      return res;
    }, raw);
  });
  bindBridgeMethod(tabs, 'get', 'tabs.get', (tabId) => (origTabsGet ? origTabsGet(tabId) : null));
  bindBridgeMethod(tabs, 'create', 'tabs.create', (props) => ({ id: Date.now(), url: props?.url || 'about:blank', active: props?.active !== false }));
  bindBridgeMethod(tabs, 'update', 'tabs.update', (tabId, props) => ({ id: tabId || 1, ...(props || {}) }));
  bindBridgeMethod(tabs, 'remove', 'tabs.remove', () => undefined);
  bindBridgeMethod(tabs, 'reload', 'tabs.reload', () => undefined);
  ensureAsyncMethod(tabs, 'executeScript', (tabIdOrDetails, maybeDetails) => {
    const tabId = typeof tabIdOrDetails === 'number' ? tabIdOrDetails : null;
    const details = typeof tabIdOrDetails === 'object' ? tabIdOrDetails : (maybeDetails || {});
    return callBridge('tabs.executeScript', [tabId, details]).catch(() => []);
  });
  ensureAsyncMethod(tabs, 'insertCSS', (tabIdOrDetails, maybeDetails) => {
    const tabId = typeof tabIdOrDetails === 'number' ? tabIdOrDetails : null;
    const details = typeof tabIdOrDetails === 'object' ? tabIdOrDetails : (maybeDetails || {});
    return callBridge('tabs.insertCSS', [tabId, details]).catch(() => undefined);
  });
  ensureAsyncMethod(tabs, 'duplicate', () => null);
  ensureAsyncMethod(tabs, 'discard', () => null);
  ensureAsyncMethod(tabs, 'getZoom', () => 1);
  ensureAsyncMethod(tabs, 'setZoom', () => undefined);
  ensureAsyncMethod(tabs, 'detectLanguage', () => 'en');
  ensureAsyncMethod(tabs, 'captureVisibleTab', () => '');
  if (origTabsSendMessage) {
    const wrappedTabsSendMessage = function (tabId, message, optionsOrCb, maybeCb) {
      const cb = typeof optionsOrCb === 'function' ? optionsOrCb : (typeof maybeCb === 'function' ? maybeCb : null);
      const opts = (optionsOrCb && typeof optionsOrCb === 'object') ? optionsOrCb : undefined;
      const isCloseNotif = Boolean(message && typeof message === 'object' && message.command === 'closeNotificationBar');

      const invokeWithSafeCb = (done) => {
        let settled = false;
        let timeoutId = null;
        const finish = (val) => {
          if (settled) return;
          settled = true;
          if (timeoutId !== null) clearTimeout(timeoutId);
          try {
            done(val);
          } catch (_) {}
        };
        if (isCloseNotif) {
          timeoutId = setTimeout(() => finish(undefined), 2500);
        }
        try {
          const invokeCb = (resp) => {
            try { void chrome.runtime?.lastError?.message; } catch (_) {}
            finish(resp);
          };
          const ret = opts !== undefined
            ? origTabsSendMessage(tabId, message, opts, invokeCb)
            : origTabsSendMessage(tabId, message, invokeCb);
          if (ret && typeof ret.then === 'function') {
            ret.then(
              (val) => finish(val),
              () => finish(undefined)
            );
          }
        } catch (_) {
          finish(undefined);
        }
      };

      if (cb) {
        invokeWithSafeCb(cb);
        return undefined;
      }
      return new Promise((resolve) => invokeWithSafeCb(resolve));
    };
    hookStatus.tabsSend = safeDefine(tabs, 'sendMessage', wrappedTabsSendMessage);
  } else {
    ensureAsyncMethod(tabs, 'sendMessage', () => undefined);
  }
  if (typeof tabs.connect === 'undefined') {
    safeDefine(tabs, 'connect', () => ({
      name: '',
      postMessage() {},
      disconnect() {},
      onMessage: makeEvent(),
      onDisconnect: makeEvent()
    }));
  }

  // chrome.windows
  const windowsNs = ensureNamespace('windows');
  ensureProp(windowsNs, 'WINDOW_ID_NONE', -1);
  ensureProp(windowsNs, 'WINDOW_ID_CURRENT', -2);
  ['onCreated', 'onRemoved', 'onFocusChanged', 'onBoundsChanged'].forEach((ev) => ensureEvent(windowsNs, ev));

  const recentlyRemovedWins = new Set();
  function dispatchWindowRemoved(winId) {
    if (typeof winId !== 'number') return;
    if (recentlyRemovedWins.has(winId)) return;
    recentlyRemovedWins.add(winId);
    setTimeout(() => recentlyRemovedWins.delete(winId), 500);
    if (windowsNs.onRemoved && typeof windowsNs.onRemoved.dispatch === 'function') {
      windowsNs.onRemoved.dispatch(winId);
    }
  }

  if (extEventsChannel) {
    try {
      extEventsChannel.addEventListener('message', (ev) => {
        const d = ev && ev.data;
        if (d && d.type === 'windows.onRemoved' && typeof d.winId === 'number') {
          dispatchWindowRemoved(d.winId);
        }
      });
    } catch (_) {}
    try {
      if (typeof window !== 'undefined' && window.location && window.location.protocol === 'chrome-extension:' && String(window.location.search || '').includes('uilocation=popout')) {
        let notifiedClose = false;
        const notifyPopoutClosed = () => {
          if (notifiedClose) return;
          if (typeof window.__QBROWSE_POPOUT_WIN_ID__ === 'number') {
            notifiedClose = true;
            try { extEventsChannel.postMessage({ type: 'windows.onRemoved', winId: window.__QBROWSE_POPOUT_WIN_ID__ }); } catch (_) {}
          }
        };
        window.addEventListener('pagehide', notifyPopoutClosed);
        window.addEventListener('beforeunload', notifyPopoutClosed);
      }
    } catch (_) {}
  }
  bindBridgeMethod(windowsNs, 'get', 'windows.get', (id) => ({ id: id || 1, focused: true, left: 100, top: 100, width: 1280, height: 800, type: 'normal', state: 'normal', tabs: [] }));
  safeDefine(windowsNs, 'getCurrent', function () {
    const raw = Array.prototype.slice.call(arguments);
    const hasCb = raw.length > 0 && typeof raw[raw.length - 1] === 'function';
    const argsForRpc = hasCb ? raw.slice(0, -1) : raw;
    return resolveWithCallback(async () => {
      try {
        if (typeof window !== 'undefined' && typeof window.__QBROWSE_POPOUT_WIN_ID__ === 'number') {
          return await callBridge('windows.get', [window.__QBROWSE_POPOUT_WIN_ID__, ...argsForRpc]);
        }
        return await callBridge('windows.getCurrent', argsForRpc);
      } catch (_) {
        return { id: 1, focused: true, left: 100, top: 100, width: 1280, height: 800, type: 'normal', state: 'normal', tabs: [] };
      }
    }, raw);
  });
  bindBridgeMethod(windowsNs, 'getLastFocused', 'windows.getLastFocused', () => ({ id: 1, focused: true, left: 100, top: 100, width: 1280, height: 800, type: 'normal', state: 'normal', tabs: [] }));
  bindBridgeMethod(windowsNs, 'getAll', 'windows.getAll', () => [{ id: 1, focused: true, left: 100, top: 100, width: 1280, height: 800, type: 'normal', state: 'normal', tabs: [] }]);
  safeDefine(windowsNs, 'create', function () {
    const args = Array.prototype.slice.call(arguments);
    const cb = args.length > 0 && typeof args[args.length - 1] === 'function' ? args.pop() : null;
    const callArgs = cb ? [...args, cb] : args;
    return resolveWithCallback(async () => {
      try {
        const res = await callBridge('windows.create', args);
        if (res && typeof res.id === 'number' && res.id > 0) {
          try {
            if (windowsNs.onCreated && typeof windowsNs.onCreated.dispatch === 'function') {
              windowsNs.onCreated.dispatch(res);
            }
          } catch (_) {}
        }
        return res;
      } catch (_) {
        return { id: Date.now(), focused: true, left: 100, top: 100, width: 1280, height: 800, type: 'normal', state: 'normal', tabs: [] };
      }
    }, callArgs);
  });
  bindBridgeMethod(windowsNs, 'update', 'windows.update', (id) => ({ id: id || 1, focused: true, type: 'normal', state: 'normal' }));
  bindBridgeMethod(windowsNs, 'remove', 'windows.remove', () => undefined);

  // chrome.tabGroups
  const tabGroups = ensureNamespace('tabGroups');
  ensureProp(tabGroups, 'TAB_GROUP_ID_NONE', -1);
  ['onCreated', 'onUpdated', 'onRemoved', 'onMoved'].forEach((ev) => ensureEvent(tabGroups, ev));
  ensureAsyncMethod(tabGroups, 'get', () => null);
  ensureAsyncMethod(tabGroups, 'query', () => []);
  ensureAsyncMethod(tabGroups, 'update', () => null);
  ensureAsyncMethod(tabGroups, 'move', () => null);

  // chrome.userScripts
  const userScripts = ensureNamespace('userScripts');
  ensureProp(userScripts, 'ExecutionWorld', { MAIN: 'MAIN', USER_SCRIPT: 'USER_SCRIPT' });
  ensureAsyncMethod(userScripts, 'register', (scripts) => callBridge('userScripts.register', [scripts]));
  ensureAsyncMethod(userScripts, 'unregister', (filter) => callBridge('userScripts.unregister', [filter]));
  ensureAsyncMethod(userScripts, 'update', (scripts) => callBridge('userScripts.update', [scripts]));
  ensureAsyncMethod(userScripts, 'getScripts', (filter) => callBridge('userScripts.getScripts', [filter]));
  ensureAsyncMethod(userScripts, 'configureWorld', (properties) => callBridge('userScripts.configureWorld', [properties]));
  ensureAsyncMethod(userScripts, 'resetWorldConfiguration', (worldId) => callBridge('userScripts.resetWorldConfiguration', [worldId]));
  ensureAsyncMethod(userScripts, 'getWorldConfigurations', () => callBridge('userScripts.getWorldConfigurations', []));

  // chrome.declarativeContent
  const declarativeContent = ensureNamespace('declarativeContent');
  if (!declarativeContent.onPageChanged) {
    let rules = [];
    const base = makeEvent();
    base.addRules = function (newRules, cb) {
      if (Array.isArray(newRules)) rules = rules.concat(newRules);
      return resolveWithCallback(() => rules, typeof cb === 'function' ? [cb] : []);
    };
    base.removeRules = function (ruleIds, cb) {
      if (!ruleIds) rules = [];
      else if (Array.isArray(ruleIds)) rules = rules.filter((r) => !ruleIds.includes(r.id));
      return resolveWithCallback(() => undefined, typeof cb === 'function' ? [cb] : []);
    };
    base.getRules = function (_ruleIds, cb) {
      const callback = typeof _ruleIds === 'function' ? _ruleIds : cb;
      return resolveWithCallback(() => rules.slice(), typeof callback === 'function' ? [callback] : []);
    };
    safeDefine(declarativeContent, 'onPageChanged', base);
  }
  ensureProp(declarativeContent, 'PageStateMatcher', () => function PageStateMatcher(opts) { Object.assign(this, opts); });
  ensureProp(declarativeContent, 'ShowAction', () => function ShowAction() {});
  ensureProp(declarativeContent, 'ShowPageAction', () => function ShowPageAction() {});

  // chrome.identity
  const identity = ensureNamespace('identity');
  ensureEvent(identity, 'onSignInChanged');
  if (typeof identity.getRedirectURL === 'undefined') {
    safeDefine(identity, 'getRedirectURL', (p) => `https://${runtime.id || 'extension'}.chromiumapp.org/${String(p || '').replace(/^\/+/, '')}`);
  }
  ensureAsyncMethod(identity, 'launchWebAuthFlow', () => '');
  ensureAsyncMethod(identity, 'getProfileUserInfo', () => ({ email: '', id: '' }));
  ensureAsyncMethod(identity, 'getAuthToken', () => undefined);
  ensureAsyncMethod(identity, 'removeCachedAuthToken', () => undefined);

  // chrome.management
  const management = ensureNamespace('management');
  ['onInstalled', 'onUninstalled', 'onEnabled', 'onDisabled'].forEach((ev) => ensureEvent(management, ev));
  ensureAsyncMethod(management, 'getSelf', () => ({ id: runtime.id || '', enabled: true, installType: 'normal' }));
  ensureAsyncMethod(management, 'getAll', () => []);
  ensureAsyncMethod(management, 'get', () => null);

  // chrome.sessions
  const sessions = ensureNamespace('sessions');
  ensureEvent(sessions, 'onChanged');
  ensureAsyncMethod(sessions, 'getRecentlyClosed', () => []);
  ensureAsyncMethod(sessions, 'getDevices', () => []);
  ensureAsyncMethod(sessions, 'restore', () => null);

  // chrome.browsingData
  const browsingData = ensureNamespace('browsingData');
  ensureAsyncMethod(browsingData, 'remove', () => undefined);
  ensureAsyncMethod(browsingData, 'settings', () => ({ options: {}, dataToRemove: {}, dataRemovalPermitted: {} }));

  // chrome.history
  const historyNs = ensureNamespace('history');
  ensureEvent(historyNs, 'onVisited');
  ensureEvent(historyNs, 'onVisitRemoved');
  ensureAsyncMethod(historyNs, 'search', () => []);
  ensureAsyncMethod(historyNs, 'getVisits', () => []);
  ensureAsyncMethod(historyNs, 'addUrl', () => undefined);
  ensureAsyncMethod(historyNs, 'deleteUrl', () => undefined);
  ensureAsyncMethod(historyNs, 'deleteRange', () => undefined);
  ensureAsyncMethod(historyNs, 'deleteAll', () => undefined);

  // chrome.bookmarks
  const bookmarks = ensureNamespace('bookmarks');
  ['onCreated', 'onRemoved', 'onChanged', 'onMoved'].forEach((ev) => ensureEvent(bookmarks, ev));
  ensureAsyncMethod(bookmarks, 'get', () => []);
  ensureAsyncMethod(bookmarks, 'getTree', () => []);
  ensureAsyncMethod(bookmarks, 'getChildren', () => []);
  ensureAsyncMethod(bookmarks, 'search', () => []);
  ensureAsyncMethod(bookmarks, 'create', () => ({ id: '1', title: '' }));
  ensureAsyncMethod(bookmarks, 'update', () => ({ id: '1', title: '' }));
  ensureAsyncMethod(bookmarks, 'move', () => ({ id: '1', title: '' }));
  ensureAsyncMethod(bookmarks, 'remove', () => undefined);

  // chrome.downloads
  const downloads = ensureNamespace('downloads');
  ['onCreated', 'onChanged', 'onErased'].forEach((ev) => ensureEvent(downloads, ev));
  ensureAsyncMethod(downloads, 'download', () => 1);
  ensureAsyncMethod(downloads, 'search', () => []);
  ensureAsyncMethod(downloads, 'pause', () => undefined);
  ensureAsyncMethod(downloads, 'resume', () => undefined);
  ensureAsyncMethod(downloads, 'cancel', () => undefined);
  ensureAsyncMethod(downloads, 'erase', () => []);
  ensureAsyncMethod(downloads, 'open', () => undefined);
  ensureAsyncMethod(downloads, 'show', () => undefined);

  // chrome.omnibox
  const omnibox = ensureNamespace('omnibox');
  ['onInputStarted', 'onInputChanged', 'onInputEntered', 'onInputCancelled'].forEach((ev) => ensureEvent(omnibox, ev));
  if (typeof omnibox.setDefaultSuggestion === 'undefined') {
    safeDefine(omnibox, 'setDefaultSuggestion', () => undefined);
  }

  // chrome.webRequest & chrome.webRequestAuthProvider
  const webRequest = ensureNamespace('webRequest');
  [
    'onBeforeRequest',
    'onBeforeSendHeaders',
    'onSendHeaders',
    'onHeadersReceived',
    'onAuthRequired',
    'onResponseStarted',
    'onBeforeRedirect',
    'onCompleted',
    'onErrorOccurred'
  ].forEach((ev) => ensureEvent(webRequest, ev));
  ensureAsyncMethod(webRequest, 'handlerBehaviorChanged', () => undefined);

  const webRequestAuthProvider = ensureNamespace('webRequestAuthProvider');
  ensureEvent(webRequestAuthProvider, 'onAuthRequired');

  // chrome.scripting
  const scripting = ensureNamespace('scripting');
  ensureProp(scripting, 'ExecutionWorld', () => ({ ISOLATED: 'ISOLATED', MAIN: 'MAIN' }));
  if (typeof scripting.registerContentScripts === 'function') {
    const origRegisterContentScripts = scripting.registerContentScripts.bind(scripting);
    const wrappedRegister = function (scripts, cb) {
      const invokeOrig = () => new Promise((resolve, reject) => {
        try {
          const maybePromise = origRegisterContentScripts(scripts);
          if (maybePromise && typeof maybePromise.then === 'function') {
            maybePromise.then(resolve, reject);
          } else {
            resolve(maybePromise);
          }
        } catch (err) {
          reject(err);
        }
      });
      return resolveWithCallback(async () => {
        const hasFido2 = Array.isArray(scripts) && scripts.some((s) => s && typeof s.id === 'string' && s.id.includes('fido2'));
        try {
          const res = await invokeOrig();
          if (hasFido2) {
            callBridge('debug.log', ['fido2', `registerContentScripts ok ids=${scripts.map((s) => s?.id).join(',')}`]).catch(() => {});
          }
          return res;
        } catch (err) {
          if (/Duplicate script ID/i.test(err?.message || String(err)) && typeof scripting.updateContentScripts === 'function') {
            const upd = await scripting.updateContentScripts(scripts);
            if (hasFido2) {
              callBridge('debug.log', ['fido2', `updateContentScripts ok ids=${scripts.map((s) => s?.id).join(',')}`]).catch(() => {});
            }
            return upd;
          }
          if (hasFido2) {
            callBridge('debug.log', ['fido2', `registerContentScripts err=${err?.message || String(err)}`]).catch(() => {});
          }
          throw err;
        }
      }, typeof cb === 'function' ? [cb] : []);
    };
    hookStatus.regScripts = safeDefine(scripting, 'registerContentScripts', wrappedRegister);
  }
  ensureAsyncMethod(scripting, 'executeScript', async (injection) => {
    const payload = injection && typeof injection === 'object' ? { ...injection } : {};
    if (typeof payload.func === 'function') {
      payload.func = payload.func.toString();
    }
    return callBridge('scripting.executeScript', [payload]).catch(() => []);
  });
  ensureAsyncMethod(scripting, 'insertCSS', async (injection) => callBridge('scripting.insertCSS', [injection || {}]).catch(() => undefined));
  ensureAsyncMethod(scripting, 'removeCSS', async (injection) => callBridge('scripting.removeCSS', [injection || {}]).catch(() => undefined));
  ensureAsyncMethod(scripting, 'registerContentScripts', async (scripts) => callBridge('scripting.registerContentScripts', [scripts || []]).catch(() => undefined));
  ensureAsyncMethod(scripting, 'unregisterContentScripts', async (filter) => callBridge('scripting.unregisterContentScripts', [filter || {}]).catch(() => undefined));
  ensureAsyncMethod(scripting, 'updateContentScripts', async (scripts) => callBridge('scripting.updateContentScripts', [scripts || []]).catch(() => undefined));
  ensureAsyncMethod(scripting, 'getRegisteredContentScripts', async (filter) => callBridge('scripting.getRegisteredContentScripts', [filter || {}]).catch(() => []));

  if (globalThis.__qbrowseExtBridge && typeof globalThis.__qbrowseExtBridge.onEvent === 'function') {
    try {
      globalThis.__qbrowseExtBridge.onEvent((payload) => {
        if (!payload || typeof payload !== 'object') return;
        const eventName = payload.eventName;
        const args = Array.isArray(payload.args) ? payload.args : [];
        if (!eventName) return;
        if (eventName === 'windows.onRemoved') {
          dispatchWindowRemoved(args[0]);
          return;
        }
        if (eventName === 'windows.onCreated') {
          windowsNs.onCreated?.dispatch?.(...args);
          return;
        }
        if (eventName === 'windows.onFocusChanged') {
          windowsNs.onFocusChanged?.dispatch?.(...args);
          return;
        }
        if (eventName === 'action.onClicked') {
          chrome.action?.onClicked?.dispatch?.(...args);
          chrome.browserAction?.onClicked?.dispatch?.(...args);
          return;
        }
        if (eventName === 'contextMenus.onClicked') {
          contextMenus.onClicked?.dispatch?.(...args);
          return;
        }
        const dotIdx = eventName.indexOf('.');
        if (dotIdx > 0) {
          const nsName = eventName.slice(0, dotIdx);
          const evName = eventName.slice(dotIdx + 1);
          const targetNs = nsName === 'tabs' ? tabs : (nsName === 'webNavigation' ? webNavigation : chrome[nsName]);
          if (targetNs && targetNs[evName] && typeof targetNs[evName].dispatch === 'function') {
            targetNs[evName].dispatch(...args);
          }
        }
      });
    } catch (_) {}
  }

  // Ensure globalThis.browser always exposes shimmed namespaces (even if Chromium's native chrome.* has non-configurable undefined getters for stripped permissions)
  try {
    const existingBrowser = globalThis.browser;
    if (existingBrowser && existingBrowser !== chrome) {
      for (const nsName of Object.keys(shimmedNamespaces)) {
        try {
          if (typeof existingBrowser[nsName] === 'undefined' || OVERRIDE_BROWSER_NS.has(nsName)) {
            safeDefine(existingBrowser, nsName, shimmedNamespaces[nsName]);
          }
        } catch (_) {}
      }
    } else if (!existingBrowser || existingBrowser === chrome) {
      const browserProxy = new Proxy(chrome, {
        get(target, prop, receiver) {
          if (typeof prop === 'string' && Object.prototype.hasOwnProperty.call(shimmedNamespaces, prop)) {
            const shimmed = shimmedNamespaces[prop];
            if (OVERRIDE_BROWSER_NS.has(prop)) return shimmed;
            try {
              const nativeVal = Reflect.get(target, prop, receiver);
              return typeof nativeVal === 'undefined' ? shimmed : nativeVal;
            } catch (_) {
              return shimmed;
            }
          }
          try {
            return Reflect.get(target, prop, receiver);
          } catch (_) {
            return undefined;
          }
        }
      });
      safeDefine(globalThis, 'browser', browserProxy);
    }
  } catch (_) {}

  if (typeof window === 'undefined') {
    const activeApi = globalThis.browser || chrome;
    callBridge('debug.log', [
      'shim',
      `sw-loaded bridge=${globalThis.__qbrowseExtBridge ? 'ipc' : 'fetch'} onMsg=${hookStatus.onMsg} onConn=${hookStatus.onConn} sendMsg=${hookStatus.sendMsg} tabsSend=${hookStatus.tabsSend} regScripts=${hookStatus.regScripts} perms=${Boolean(activeApi?.permissions?.onRemoved)} dnr=${Boolean(activeApi?.declarativeNetRequest?.getEnabledRulesets)}`
    ]).catch(() => {});
  }
})();
