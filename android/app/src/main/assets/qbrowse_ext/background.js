let torProxyPort = 0;
let torRequired = false;
let runtimePort = null;
let pendingBlockedCount = 0;
let flushTimer = null;

let shieldConfig = {
  enabled: true,
  blockYoutubeAds: true,
  blockTelemetry: false,
  blockMalware: true,
  blockAnnoyances: true,
  stripTrackingParams: true,
  sendDnt: true,
  sendGpc: true,
  pausedDomains: [],
  customBlockedDomains: [],
};

const CORE_AD_HOSTS = new Set([
  "doubleclick.net", "googlesyndication.com", "googleadservices.com",
  "pagead2.googlesyndication.com", "amazon-adsystem.com", "adnxs.com",
  "taboola.com", "outbrain.com", "criteo.com", "pubmatic.com",
  "rubiconproject.com", "openx.net", "casalemedia.com", "moatads.com",
  "adsrvr.org", "scorecardresearch.com", "quantserve.com", "ads.twitter.com",
  "analytics.tiktok.com", "ads.linkedin.com", "bat.bing.com", "popads.net",
  "propellerads.com", "adcolony.com", "applovin.com", "unityads.unity3d.com",
  "smartadserver.com", "yieldmo.com", "teads.tv", "sharethrough.com",
  "mgid.com", "revcontent.com", "zedo.com", "advertising.com",
  "adroll.com", "media.net", "bidswitch.net", "rlcdn.com", "demdex.net",
  "krxd.net", "bluekai.com", "exelator.com", "tapad.com", "adsafeprotected.com",
  "doubleverify.com", "2mdn.net", "adform.net", "serving-sys.com", "mathtag.com",
  "triplelift.com", "indexww.com", "gumgum.com", "innovid.com", "flashtalking.com",
  "sizmek.com", "kargo.com", "nativo.com", "zemanta.com", "adsterra.com",
  "exoclick.com", "juicyads.com", "trafficjunky.net", "hilltopads.net",
  "clickadu.com", "monetag.com", "admaven.com",
]);

const TELEMETRY_HOSTS = new Set([
  "google-analytics.com", "googletagmanager.com", "hotjar.com", "clarity.ms",
  "mixpanel.com", "segment.io", "segment.com", "amplitude.com", "sentry.io",
  "bugsnag.com", "newrelic.com", "nr-data.net", "fullstory.com", "logrocket.com",
  "heap.io", "kissmetrics.com", "crazyegg.com", "mouseflow.com",
  "luckyorange.com", "optimizely.com", "branch.io", "appsflyer.com",
  "adjust.com", "datadoghq.com",
]);

const ANNOYANCE_HOSTS = new Set([
  "cookielaw.org", "onetrust.com", "trustarc.com",
  "quantcast.mgr.consensu.org", "cmp.inmobi.com", "cookiebot.com", "usercentrics.eu",
  "didomi.io", "osano.com", "termly.io", "iubenda.com",
  "consentmanager.net", "fundingchoicesmessages.google.com",
]);

const MALWARE_HOSTS = new Set([
  "coinhive.com", "cryptoloot.pro", "coin-hive.com", "authedmine.com",
  "minero.cc", "webminepool.com", "jsecoin.com",
]);

const CAPTCHA_ALLOWLIST_HOSTS = new Set([
  "challenges.cloudflare.com",
  "hcaptcha.com",
  "recaptcha.net",
  "arkoselabs.com",
  "funcaptcha.com",
]);

function isCaptchaRequest(reqHost, reqUrl) {
  if (!reqHost) return false;
  if (hostMatchesSet(reqHost, CAPTCHA_ALLOWLIST_HOSTS)) return true;
  if ((reqHost.endsWith("google.com") || reqHost.endsWith("gstatic.com")) && String(reqUrl || "").includes("/recaptcha")) {
    return true;
  }
  return false;
}

const TRACKING_PARAMS = new Set([
  "utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content",
  "fbclid", "gclid", "dclid", "msclkid", "yclid", "mc_eid",
  "igshid", "si", "ref_src", "_hsenc", "_hsmi",
]);

function extractHost(rawUrl) {
  try {
    return (new URL(rawUrl).hostname || "").toLowerCase().replace(/^www\./, "");
  } catch (_) {
    return "";
  }
}

function hostMatchesSet(host, set) {
  if (!host || !set || set.size === 0) return false;
  if (set.has(host)) return true;
  const parts = host.split(".");
  for (let i = 1; i < parts.length - 1; i++) {
    const sub = parts.slice(i).join(".");
    if (set.has(sub)) return true;
  }
  return false;
}

function hostMatchesList(host, list) {
  if (!host || !Array.isArray(list) || list.length === 0) return false;
  for (const raw of list) {
    const d = String(raw || "").toLowerCase().trim().replace(/^www\./, "");
    if (!d) continue;
    if (host === d || host.endsWith("." + d)) return true;
  }
  return false;
}

function recordBlocked() {
  pendingBlockedCount += 1;
  if (!flushTimer) {
    flushTimer = setTimeout(() => {
      flushTimer = null;
      if (pendingBlockedCount > 0 && runtimePort) {
        const count = pendingBlockedCount;
        pendingBlockedCount = 0;
        try {
          runtimePort.postMessage({ type: "adsBlocked", count });
        } catch (_) {}
      }
    }, 400);
  }
}

function isPagePaused(details) {
  const pageUrl = details.documentUrl || details.originUrl || details.url || "";
  const pageHost = extractHost(pageUrl);
  return hostMatchesList(pageHost, shieldConfig.pausedDomains);
}

try {
  runtimePort = browser.runtime.connectNative("qbrowse_runtime");
  runtimePort.onMessage.addListener((msg) => {
    if (!msg || typeof msg !== "object") return;
    if (msg.type === "setProxy") {
      torProxyPort = Number(msg.port) || 0;
      torRequired = Boolean(msg.required);
    } else if (msg.type === "setShieldConfig") {
      shieldConfig = {
        enabled: msg.enabled !== false,
        blockYoutubeAds: msg.blockYoutubeAds !== false,
        blockTelemetry: Boolean(msg.blockTelemetry),
        blockMalware: msg.blockMalware !== false,
        blockAnnoyances: msg.blockAnnoyances !== false,
        stripTrackingParams: msg.stripTrackingParams !== false,
        sendDnt: msg.sendDnt !== false,
        sendGpc: msg.sendGpc !== false,
        pausedDomains: Array.isArray(msg.pausedDomains) ? msg.pausedDomains : [],
        customBlockedDomains: Array.isArray(msg.customBlockedDomains) ? msg.customBlockedDomains : [],
      };
    }
  });
} catch (_) {}

if (browser.proxy && browser.proxy.onRequest) {
  browser.proxy.onRequest.addListener(
    (details) => {
      if (details && details.incognito) {
        if (torProxyPort > 0) {
          return {
            type: "socks",
            host: "127.0.0.1",
            port: torProxyPort,
            proxyDNS: true,
          };
        }
        if (torRequired) {
          // Fail closed while Tor is bootstrapping so real IP can never leak
          return {
            type: "http",
            host: "127.0.0.1",
            port: 9,
          };
        }
      }
      return { type: "direct" };
    },
    { urls: ["<all_urls>"] }
  );
}

if (browser.webRequest && browser.webRequest.onBeforeRequest) {
  browser.webRequest.onBeforeRequest.addListener(
    (details) => {
      if (!shieldConfig.enabled || !details || !details.url) return {};
      if (!details.url.startsWith("http://") && !details.url.startsWith("https://")) return {};
      if (isPagePaused(details)) return {};

      if (details.type === "main_frame" && shieldConfig.stripTrackingParams) {
        try {
          const parsed = new URL(details.url);
          let changed = false;
          for (const key of Array.from(parsed.searchParams.keys())) {
            if (TRACKING_PARAMS.has(key.toLowerCase())) {
              parsed.searchParams.delete(key);
              changed = true;
            }
          }
          if (changed) {
            return { redirectUrl: parsed.toString() };
          }
        } catch (_) {}
        return {};
      }

      const reqUrl = details.url;
      const reqHost = extractHost(reqUrl);
      if (!reqHost) return {};
      if (isCaptchaRequest(reqHost, reqUrl)) return {};

      if (hostMatchesList(reqHost, shieldConfig.customBlockedDomains)) {
        recordBlocked();
        return { cancel: true };
      }

      if (
        hostMatchesSet(reqHost, CORE_AD_HOSTS) ||
        reqUrl.includes("/fbevents.js") ||
        reqUrl.includes("/pagead/") ||
        reqUrl.includes("/ads/ga-audiences")
      ) {
        recordBlocked();
        return { cancel: true };
      }

      if (shieldConfig.blockTelemetry && hostMatchesSet(reqHost, TELEMETRY_HOSTS)) {
        recordBlocked();
        return { cancel: true };
      }

      if (shieldConfig.blockAnnoyances && hostMatchesSet(reqHost, ANNOYANCE_HOSTS)) {
        recordBlocked();
        return { cancel: true };
      }

      if (shieldConfig.blockMalware && hostMatchesSet(reqHost, MALWARE_HOSTS)) {
        recordBlocked();
        return { cancel: true };
      }

      if (shieldConfig.blockYoutubeAds) {
        if (
          reqUrl.includes("/api/stats/ads") ||
          reqUrl.includes("/ptracking") ||
          reqUrl.includes("/get_midroll_info") ||
          reqUrl.includes("youtubei/v1/log_event") ||
          (reqHost.endsWith("googlevideo.com") &&
            (reqUrl.includes("&ctier=L") || reqUrl.includes("&oad=") || reqUrl.includes("adformat=")))
        ) {
          recordBlocked();
          return { cancel: true };
        }
      }

      return {};
    },
    { urls: ["<all_urls>"] },
    ["blocking"]
  );
}

if (browser.webRequest && browser.webRequest.onBeforeSendHeaders) {
  browser.webRequest.onBeforeSendHeaders.addListener(
    (details) => {
      if (!details || !details.url || !Array.isArray(details.requestHeaders)) {
        return {};
      }
      if (!details.url.startsWith("http://") && !details.url.startsWith("https://")) {
        return {};
      }
      if (!shieldConfig.sendDnt && !shieldConfig.sendGpc) {
        return {};
      }
      const headers = details.requestHeaders.slice();
      let changed = false;
      if (shieldConfig.sendDnt) {
        const hasDnt = headers.some((h) => h.name && h.name.toLowerCase() === "dnt");
        if (!hasDnt) {
          headers.push({ name: "DNT", value: "1" });
          changed = true;
        }
      }
      if (shieldConfig.sendGpc) {
        const hasGpc = headers.some((h) => h.name && h.name.toLowerCase() === "sec-gpc");
        if (!hasGpc) {
          headers.push({ name: "Sec-GPC", value: "1" });
          changed = true;
        }
      }
      return changed ? { requestHeaders: headers } : {};
    },
    { urls: ["<all_urls>"] },
    ["blocking", "requestHeaders"]
  );
}
