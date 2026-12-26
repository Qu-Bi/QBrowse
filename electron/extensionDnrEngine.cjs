const fs = require('fs');
const path = require('path');

const RESOURCE_TYPE_MAP = {
  mainFrame: 'main_frame',
  subFrame: 'sub_frame',
  stylesheet: 'stylesheet',
  script: 'script',
  image: 'image',
  font: 'font',
  object: 'object',
  xhr: 'xmlhttprequest',
  ping: 'ping',
  cspReport: 'csp_report',
  media: 'media',
  webSocket: 'websocket',
  other: 'other'
};

const PRIORITY_ACTION_ORDER = {
  allowAllRequests: 5,
  allow: 4,
  block: 3,
  redirect: 2,
  upgradeScheme: 1,
  modifyHeaders: 0
};

function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function compileUrlFilter(filter, caseSensitive = false) {
  if (!filter || typeof filter !== 'string') return null;
  let pattern = filter;
  let prefix = '';
  let suffix = '';

  if (pattern.startsWith('||')) {
    prefix = '^[a-zA-Z0-9+.-]+://([^/]+\\.)?';
    pattern = pattern.slice(2);
  } else if (pattern.startsWith('|')) {
    prefix = '^';
    pattern = pattern.slice(1);
  }

  if (pattern.endsWith('|')) {
    suffix = '$';
    pattern = pattern.slice(0, -1);
  }

  let body = '';
  for (let i = 0; i < pattern.length; i++) {
    const ch = pattern[i];
    if (ch === '*') {
      body += '.*';
    } else if (ch === '^') {
      body += '(?:[^a-zA-Z0-9_.%-]|$)';
    } else {
      body += escapeRegex(ch);
    }
  }

  try {
    return new RegExp(prefix + body + suffix, caseSensitive ? '' : 'i');
  } catch (_) {
    return null;
  }
}

function extractDomainHintFromUrlFilter(filter) {
  if (!filter || typeof filter !== 'string' || !filter.startsWith('||')) return null;
  const rest = filter.slice(2);
  const match = rest.match(/^([a-zA-Z0-9.-]+)/);
  if (!match) return null;
  const host = match[1].replace(/\.+$/, '').toLowerCase();
  if (!host || !host.includes('.')) return null;
  return host;
}

function getHostname(urlStr) {
  if (!urlStr || typeof urlStr !== 'string') return '';
  try {
    return new URL(urlStr).hostname.toLowerCase();
  } catch (_) {
    return '';
  }
}

function getRegistrableDomain(hostname) {
  if (!hostname) return '';
  const parts = hostname.split('.').filter(Boolean);
  if (parts.length <= 2) return hostname;
  return parts.slice(-2).join('.');
}

function domainMatches(hostname, domainList) {
  if (!hostname || !Array.isArray(domainList) || domainList.length === 0) return false;
  for (let i = 0; i < domainList.length; i++) {
    const d = String(domainList[i] || '').toLowerCase().replace(/^\.+/, '');
    if (!d) continue;
    if (hostname === d || hostname.endsWith('.' + d)) return true;
  }
  return false;
}

function compileRule(rawRule, sourceOrder = 0, options = {}) {
  if (!rawRule || typeof rawRule !== 'object' || !rawRule.action) return null;
  const keepRaw = options.keepRaw !== false;
  const cond = rawRule.condition || {};
  const caseSensitive = Boolean(cond.isUrlFilterCaseSensitive);

  let urlRegex = null;
  let exactDomainFilter = null;
  if (typeof cond.regexFilter === 'string' && cond.regexFilter.length > 0) {
    try {
      urlRegex = new RegExp(cond.regexFilter, caseSensitive ? '' : 'i');
    } catch (_) {
      return null;
    }
  } else if (typeof cond.urlFilter === 'string' && cond.urlFilter.length > 0) {
    const pureDomainMatch = cond.urlFilter.match(/^\|\|([a-z0-9.-]+)\^$/i);
    const candidate = pureDomainMatch ? pureDomainMatch[1].toLowerCase() : '';
    if (
      candidate &&
      candidate.includes('.') &&
      !candidate.startsWith('.') &&
      !candidate.endsWith('.') &&
      !candidate.includes('..')
    ) {
      exactDomainFilter = candidate;
    } else {
      urlRegex = compileUrlFilter(cond.urlFilter, caseSensitive);
      if (!urlRegex) return null;
    }
  }

  const requestDomains = Array.isArray(cond.requestDomains)
    ? cond.requestDomains.map((d) => String(d).toLowerCase())
    : null;
  const excludedRequestDomains = Array.isArray(cond.excludedRequestDomains)
    ? cond.excludedRequestDomains.map((d) => String(d).toLowerCase())
    : null;
  const initiatorDomains = Array.isArray(cond.initiatorDomains || cond.domains)
    ? (cond.initiatorDomains || cond.domains).map((d) => String(d).toLowerCase())
    : null;
  const excludedInitiatorDomains = Array.isArray(cond.excludedInitiatorDomains || cond.excludedDomains)
    ? (cond.excludedInitiatorDomains || cond.excludedDomains).map((d) => String(d).toLowerCase())
    : null;

  const resourceTypes = Array.isArray(cond.resourceTypes) && cond.resourceTypes.length > 0
    ? new Set(cond.resourceTypes.map(String))
    : null;
  const excludedResourceTypes = Array.isArray(cond.excludedResourceTypes) && cond.excludedResourceTypes.length > 0
    ? new Set(cond.excludedResourceTypes.map(String))
    : null;

  const requestMethods = Array.isArray(cond.requestMethods) && cond.requestMethods.length > 0
    ? new Set(cond.requestMethods.map((m) => String(m).toLowerCase()))
    : null;
  const excludedRequestMethods = Array.isArray(cond.excludedRequestMethods) && cond.excludedRequestMethods.length > 0
    ? new Set(cond.excludedRequestMethods.map((m) => String(m).toLowerCase()))
    : null;

  const domainHint = (!requestDomains || requestDomains.length === 0)
    ? (exactDomainFilter || extractDomainHintFromUrlFilter(cond.urlFilter))
    : null;

  return {
    id: Number(rawRule.id) || 0,
    priority: Number(rawRule.priority) || 1,
    sourceOrder,
    action: rawRule.action,
    domainType: cond.domainType || null,
    urlRegex,
    exactDomainFilter,
    requestDomains,
    excludedRequestDomains,
    initiatorDomains,
    excludedInitiatorDomains,
    resourceTypes,
    excludedResourceTypes,
    requestMethods,
    excludedRequestMethods,
    domainHint,
    raw: keepRaw ? rawRule : null
  };
}

class ExtensionDnrEngine {
  constructor() {
    this.extensions = new Map(); // extKey -> { profileId, extId, statePath, staticRulesets, dynamicRules, sessionRules, displayActionCountAsBadgeText, matchedCountByTab, compiledIndex }
    this.profileIndex = new Map(); // profileId -> Set<extKey>
    this.sessionToProfile = new WeakMap();
    this.stateRootDir = null;
  }

  setStateRootDir(dir) {
    this.stateRootDir = dir || null;
  }

  bindSessionProfile(sess, profileId) {
    if (sess && profileId) {
      this.sessionToProfile.set(sess, String(profileId));
    }
  }

  getProfileForSession(sess) {
    if (!sess) return 'default';
    return this.sessionToProfile.get(sess) || 'default';
  }

  extKey(profileId, extId) {
    return `${profileId || 'default'}::${extId}`;
  }

  _getStateFilePath(extKey) {
    if (!this.stateRootDir) return null;
    const safe = extKey.replace(/[^a-zA-Z0-9._-]/g, '_');
    return path.join(this.stateRootDir, `${safe}.json`);
  }

  _loadPersistedState(extKey) {
    const filePath = this._getStateFilePath(extKey);
    if (!filePath || !fs.existsSync(filePath)) return null;
    try {
      return JSON.parse(fs.readFileSync(filePath, 'utf8'));
    } catch (_) {
      return null;
    }
  }

  _savePersistedState(extKey, state) {
    const filePath = this._getStateFilePath(extKey);
    if (!filePath || !state) return;
    try {
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      const payload = {
        enabledRulesetIds: Array.from(state.staticRulesets.values())
          .filter((r) => r.enabled)
          .map((r) => r.id),
        dynamicRules: state.dynamicRules.map((r) => r.raw || r),
        displayActionCountAsBadgeText: Boolean(state.displayActionCountAsBadgeText)
      };
      fs.writeFileSync(filePath, JSON.stringify(payload), 'utf8');
    } catch (_) {}
  }

  registerExtension(profileId, extId, installPath, manifest, sess = null) {
    const pid = String(profileId || 'default');
    if (sess) this.bindSessionProfile(sess, pid);
    const key = this.extKey(pid, extId);
    const persisted = this._loadPersistedState(key);
    const persistedEnabled = persisted && Array.isArray(persisted.enabledRulesetIds)
      ? new Set(persisted.enabledRulesetIds)
      : null;

    const staticRulesets = new Map();
    const resources = manifest?.declarative_net_request?.rule_resources;
    if (Array.isArray(resources) && installPath) {
      for (const res of resources) {
        if (!res || !res.id || !res.path) continue;
        const enabled = persistedEnabled ? persistedEnabled.has(res.id) : Boolean(res.enabled);
        const absPath = path.resolve(installPath, String(res.path).replace(/^\/+/, ''));
        staticRulesets.set(String(res.id), {
          id: String(res.id),
          path: absPath,
          enabled,
          rules: null // lazy-loaded when enabled
        });
      }
    }

    const dynamicRules = Array.isArray(persisted?.dynamicRules)
      ? persisted.dynamicRules.map((r, idx) => compileRule(r, idx)).filter(Boolean)
      : [];

    const state = {
      profileId: pid,
      extId,
      installPath,
      staticRulesets,
      dynamicRules,
      sessionRules: [],
      displayActionCountAsBadgeText: Boolean(persisted?.displayActionCountAsBadgeText),
      matchedCountByTab: new Map(),
      domainBuckets: new Map(),
      fallbackRules: []
    };

    this.extensions.set(key, state);
    if (!this.profileIndex.has(pid)) this.profileIndex.set(pid, new Set());
    this.profileIndex.get(pid).add(key);
    this._rebuildIndex(state);
    return state;
  }

  unregisterExtension(profileId, extId) {
    const pid = String(profileId || 'default');
    const key = this.extKey(pid, extId);
    this.extensions.delete(key);
    const set = this.profileIndex.get(pid);
    if (set) {
      set.delete(key);
      if (set.size === 0) this.profileIndex.delete(pid);
    }
  }

  _ensureRulesetLoaded(rs) {
    if (!rs || rs.rules !== null) return;
    try {
      if (!fs.existsSync(rs.path)) {
        rs.rules = [];
        return;
      }
      const parsed = JSON.parse(fs.readFileSync(rs.path, 'utf8'));
      rs.rules = Array.isArray(parsed)
        ? parsed.map((r, idx) => compileRule(r, idx, { keepRaw: false })).filter(Boolean)
        : [];
    } catch (_) {
      rs.rules = [];
    }
  }

  _rebuildIndex(state) {
    const domainBuckets = new Map();
    const fallbackRules = [];

    const addRuleToIndex = (rule) => {
      if (!rule) return;
      if (Array.isArray(rule.requestDomains) && rule.requestDomains.length > 0) {
        for (const d of rule.requestDomains) {
          if (!domainBuckets.has(d)) domainBuckets.set(d, []);
          domainBuckets.get(d).push(rule);
        }
        return;
      }
      if (rule.exactDomainFilter) {
        if (!domainBuckets.has(rule.exactDomainFilter)) domainBuckets.set(rule.exactDomainFilter, []);
        domainBuckets.get(rule.exactDomainFilter).push(rule);
        return;
      }
      if (rule.domainHint) {
        if (!domainBuckets.has(rule.domainHint)) domainBuckets.set(rule.domainHint, []);
        domainBuckets.get(rule.domainHint).push(rule);
        return;
      }
      fallbackRules.push(rule);
    };

    for (const rs of state.staticRulesets.values()) {
      if (!rs.enabled) continue;
      this._ensureRulesetLoaded(rs);
      for (const rule of rs.rules) addRuleToIndex(rule);
    }
    for (const rule of state.dynamicRules) addRuleToIndex(rule);
    for (const rule of state.sessionRules) addRuleToIndex(rule);

    state.domainBuckets = domainBuckets;
    state.fallbackRules = fallbackRules;
  }

  updateEnabledRulesets(profileId, extId, options = {}) {
    const state = this.extensions.get(this.extKey(profileId, extId));
    if (!state) return;
    if (Array.isArray(options.disableRulesetIds)) {
      for (const id of options.disableRulesetIds) {
        const rs = state.staticRulesets.get(String(id));
        if (rs) rs.enabled = false;
      }
    }
    if (Array.isArray(options.enableRulesetIds)) {
      for (const id of options.enableRulesetIds) {
        const rs = state.staticRulesets.get(String(id));
        if (rs) rs.enabled = true;
      }
    }
    this._rebuildIndex(state);
    this._savePersistedState(this.extKey(profileId, extId), state);
  }

  getEnabledRulesets(profileId, extId) {
    const state = this.extensions.get(this.extKey(profileId, extId));
    if (!state) return [];
    return Array.from(state.staticRulesets.values())
      .filter((r) => r.enabled)
      .map((r) => r.id);
  }

  updateDynamicRules(profileId, extId, options = {}) {
    const key = this.extKey(profileId, extId);
    const state = this.extensions.get(key);
    if (!state) return;
    const removeSet = new Set(Array.isArray(options.removeRuleIds) ? options.removeRuleIds.map(Number) : []);
    let next = state.dynamicRules.filter((r) => !removeSet.has(r.id));
    if (Array.isArray(options.addRules)) {
      const addIds = new Set(options.addRules.map((r) => Number(r.id)));
      next = next.filter((r) => !addIds.has(r.id));
      for (let i = 0; i < options.addRules.length; i++) {
        const compiled = compileRule(options.addRules[i], i);
        if (compiled) next.push(compiled);
      }
    }
    state.dynamicRules = next;
    this._rebuildIndex(state);
    this._savePersistedState(key, state);
  }

  getDynamicRules(profileId, extId) {
    const state = this.extensions.get(this.extKey(profileId, extId));
    if (!state) return [];
    return state.dynamicRules.map((r) => r.raw);
  }

  updateSessionRules(profileId, extId, options = {}) {
    const state = this.extensions.get(this.extKey(profileId, extId));
    if (!state) return;
    const removeSet = new Set(Array.isArray(options.removeRuleIds) ? options.removeRuleIds.map(Number) : []);
    let next = state.sessionRules.filter((r) => !removeSet.has(r.id));
    if (Array.isArray(options.addRules)) {
      const addIds = new Set(options.addRules.map((r) => Number(r.id)));
      next = next.filter((r) => !addIds.has(r.id));
      for (let i = 0; i < options.addRules.length; i++) {
        const compiled = compileRule(options.addRules[i], i);
        if (compiled) next.push(compiled);
      }
    }
    state.sessionRules = next;
    this._rebuildIndex(state);
  }

  getSessionRules(profileId, extId) {
    const state = this.extensions.get(this.extKey(profileId, extId));
    if (!state) return [];
    return state.sessionRules.map((r) => r.raw);
  }

  setExtensionActionOptions(profileId, extId, options = {}) {
    const key = this.extKey(profileId, extId);
    const state = this.extensions.get(key);
    if (!state) return;
    if (typeof options.displayActionCountAsBadgeText === 'boolean') {
      state.displayActionCountAsBadgeText = options.displayActionCountAsBadgeText;
      this._savePersistedState(key, state);
    }
  }

  getMatchedRules(profileId, extId, filter = {}) {
    const state = this.extensions.get(this.extKey(profileId, extId));
    if (!state) return { rulesMatchedInfo: [] };
    const tabId = filter?.tabId;
    const count = tabId != null ? (state.matchedCountByTab.get(tabId) || 0) : 0;
    return {
      rulesMatchedInfo: count > 0 ? new Array(count).fill({ rule: { ruleId: 1, rulesetId: 'dnr' } }) : []
    };
  }

  getAvailableStaticRuleCount(profileId, extId) {
    const state = this.extensions.get(this.extKey(profileId, extId));
    if (!state) return 30000;
    let used = 0;
    for (const rs of state.staticRulesets.values()) {
      if (rs.enabled) {
        this._ensureRulesetLoaded(rs);
        used += rs.rules.length;
      }
    }
    return Math.max(0, 330000 - used);
  }

  _ruleMatchesRequest(rule, ctx) {
    if (rule.resourceTypes && !rule.resourceTypes.has(ctx.resourceType)) return false;
    if (rule.excludedResourceTypes && rule.excludedResourceTypes.has(ctx.resourceType)) return false;
    if (rule.requestMethods && !rule.requestMethods.has(ctx.method)) return false;
    if (rule.excludedRequestMethods && rule.excludedRequestMethods.has(ctx.method)) return false;
    if (rule.domainType) {
      if (rule.domainType === 'thirdParty' && !ctx.isThirdParty) return false;
      if (rule.domainType === 'firstParty' && ctx.isThirdParty) return false;
    }
    if (rule.requestDomains && !domainMatches(ctx.reqHost, rule.requestDomains)) return false;
    if (rule.excludedRequestDomains && domainMatches(ctx.reqHost, rule.excludedRequestDomains)) return false;
    if (rule.initiatorDomains && !domainMatches(ctx.initHost, rule.initiatorDomains)) return false;
    if (rule.excludedInitiatorDomains && domainMatches(ctx.initHost, rule.excludedInitiatorDomains)) return false;
    if (rule.exactDomainFilter && !(ctx.reqHost && (ctx.reqHost === rule.exactDomainFilter || ctx.reqHost.endsWith('.' + rule.exactDomainFilter)))) return false;
    if (rule.urlRegex && !rule.urlRegex.test(ctx.url)) return false;
    return true;
  }

  _collectMatchingRulesForExtension(state, ctx) {
    const candidates = [];
    if (ctx.reqHost && state.domainBuckets.size > 0) {
      const parts = ctx.reqHost.split('.');
      for (let i = 0; i < parts.length; i++) {
        const sub = parts.slice(i).join('.');
        const bucket = state.domainBuckets.get(sub);
        if (bucket) {
          for (let j = 0; j < bucket.length; j++) {
            candidates.push(bucket[j]);
          }
        }
      }
    }
    for (let i = 0; i < state.fallbackRules.length; i++) {
      candidates.push(state.fallbackRules[i]);
    }

    const matched = [];
    for (let i = 0; i < candidates.length; i++) {
      const rule = candidates[i];
      if (this._ruleMatchesRequest(rule, ctx)) matched.push(rule);
    }
    matched.sort((a, b) => {
      if (b.priority !== a.priority) return b.priority - a.priority;
      const ao = PRIORITY_ACTION_ORDER[a.action?.type] ?? 0;
      const bo = PRIORITY_ACTION_ORDER[b.action?.type] ?? 0;
      return bo - ao;
    });
    return matched;
  }

  _buildRequestContext(details) {
    const url = String(details.url || '');
    const reqHost = getHostname(url);
    const initiatorUrl = details.initiator || details.referrer || '';
    const initHost = getHostname(initiatorUrl) || reqHost;
    const isThirdParty = Boolean(
      reqHost && initHost && getRegistrableDomain(reqHost) !== getRegistrableDomain(initHost)
    );
    const resourceType = RESOURCE_TYPE_MAP[details.resourceType] || 'other';
    const method = String(details.method || 'get').toLowerCase();
    return { url, reqHost, initHost, isThirdParty, resourceType, method };
  }

  evaluateBeforeRequestForSession(sess, details) {
    const profileId = this.getProfileForSession(sess);
    return this.evaluateBeforeRequest(profileId, details);
  }

  evaluateBeforeRequest(profileId, details) {
    const keys = this.profileIndex.get(String(profileId || 'default'));
    if (!keys || keys.size === 0) return null;
    if (!details?.url || details.url.startsWith('chrome-extension://') || details.url.startsWith('devtools://')) {
      return null;
    }

    const ctx = this._buildRequestContext(details);
    for (const key of keys) {
      const state = this.extensions.get(key);
      if (!state) continue;
      const matched = this._collectMatchingRulesForExtension(state, ctx);
      if (matched.length === 0) continue;

      const top = matched[0];
      const actionType = top.action?.type;
      if (actionType === 'allow' || actionType === 'allowAllRequests') {
        return { allow: true };
      }
      if (actionType === 'block') {
        if (details.webContentsId != null) {
          state.matchedCountByTab.set(
            details.webContentsId,
            (state.matchedCountByTab.get(details.webContentsId) || 0) + 1
          );
        }
        return { cancel: true };
      }
      if (actionType === 'upgradeScheme' && ctx.url.startsWith('http://')) {
        return { redirectURL: ctx.url.replace(/^http:\/\//i, 'https://') };
      }
      if (actionType === 'redirect' && top.action.redirect?.url) {
        return { redirectURL: top.action.redirect.url };
      }
    }
    return null;
  }

  applyRequestHeadersForSession(sess, details) {
    const profileId = this.getProfileForSession(sess);
    const keys = this.profileIndex.get(String(profileId || 'default'));
    if (!keys || keys.size === 0 || !details?.requestHeaders) return;
    const ctx = this._buildRequestContext(details);

    for (const key of keys) {
      const state = this.extensions.get(key);
      if (!state) continue;
      const matched = this._collectMatchingRulesForExtension(state, ctx);
      for (const rule of matched) {
        if (rule.action?.type === 'allow' || rule.action?.type === 'allowAllRequests') break;
        if (rule.action?.type !== 'modifyHeaders' || !Array.isArray(rule.action.requestHeaders)) continue;
        for (const h of rule.action.requestHeaders) {
          if (!h?.header) continue;
          const target = String(h.header).toLowerCase();
          const existingKey = Object.keys(details.requestHeaders).find((k) => k.toLowerCase() === target);
          if (h.operation === 'remove' && existingKey) {
            delete details.requestHeaders[existingKey];
          } else if (h.operation === 'set') {
            details.requestHeaders[existingKey || h.header] = String(h.value || '');
          } else if (h.operation === 'append') {
            const cur = existingKey ? details.requestHeaders[existingKey] : '';
            details.requestHeaders[existingKey || h.header] = cur ? `${cur}, ${h.value || ''}` : String(h.value || '');
          }
        }
      }
    }
  }

  applyResponseHeadersForSession(sess, details, responseHeaders) {
    const profileId = this.getProfileForSession(sess);
    const keys = this.profileIndex.get(String(profileId || 'default'));
    if (!keys || keys.size === 0 || !responseHeaders) return;
    const ctx = this._buildRequestContext(details);

    for (const key of keys) {
      const state = this.extensions.get(key);
      if (!state) continue;
      const matched = this._collectMatchingRulesForExtension(state, ctx);
      for (const rule of matched) {
        if (rule.action?.type === 'allow' || rule.action?.type === 'allowAllRequests') break;
        if (rule.action?.type !== 'modifyHeaders' || !Array.isArray(rule.action.responseHeaders)) continue;
        for (const h of rule.action.responseHeaders) {
          if (!h?.header) continue;
          const target = String(h.header).toLowerCase();
          const existingKey = Object.keys(responseHeaders).find((k) => k.toLowerCase() === target);
          if (h.operation === 'remove' && existingKey) {
            delete responseHeaders[existingKey];
          } else if (h.operation === 'set') {
            responseHeaders[existingKey || h.header] = [String(h.value || '')];
          } else if (h.operation === 'append') {
            const arr = existingKey && Array.isArray(responseHeaders[existingKey])
              ? responseHeaders[existingKey]
              : [];
            responseHeaders[existingKey || h.header] = [...arr, String(h.value || '')];
          }
        }
      }
    }
  }
}

module.exports = new ExtensionDnrEngine();
