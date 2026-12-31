(function () {
  let port = null;
  try {
    port = browser.runtime.connectNative("qbrowse_tab");
  } catch (_) {
    return;
  }

  let eraserOn = false;
  let prevHighlightEl = null;
  let findMatches = [];
  let findActiveIdx = -1;
  let lastFindQuery = "";
  let darkRecheckTimer = null;
  let darkDomListenerAttached = false;
  let lastDarkMsg = null;
  let smartDarkAppliedByUs = false;
  let smartDarkEngineApplied = "";
  let lastAppliedDarkConfigSig = "";
  let nativeDarkCacheKey = "";
  let nativeDarkCacheValue = null;

  const DEFAULT_DARK_EXCLUSIONS = [
    "youtube.com",
    "github.com",
    "figma.com",
    "mail.google.com",
    "discord.com",
    "twitch.tv",
    "spotify.com",
    "netflix.com",
    "x.com",
    "twitter.com",
    "reddit.com",
    "chatgpt.com",
    "claude.ai",
    "notion.so",
    "linear.app",
    "vercel.com",
    "dribbble.com",
    "unsplash.com",
    "challenges.cloudflare.com",
    "hcaptcha.com",
    "recaptcha.net",
    "arkoselabs.com",
    "funcaptcha.com",
  ];

  function isCaptchaVerificationHost(hostname) {
    const clean = (hostname || "").toLowerCase().replace(/^www\./, "");
    if (!clean) return false;
    return [
      "challenges.cloudflare.com",
      "hcaptcha.com",
      "recaptcha.net",
      "arkoselabs.com",
      "funcaptcha.com",
    ].some((d) => clean === d || clean.endsWith("." + d));
  }

  let darkReaderWaitTimer = null;
  function clearDarkReaderWait() {
    if (darkReaderWaitTimer) {
      clearInterval(darkReaderWaitTimer);
      darkReaderWaitTimer = null;
    }
  }
  function configureDarkReaderFetch() {
    try {
      if (typeof DarkReader !== "undefined" && typeof DarkReader.setFetchMethod === "function") {
        DarkReader.setFetchMethod((url) => fetch(url));
      }
    } catch (_) {}
  }
  function waitForDarkReader(cb) {
    clearDarkReaderWait();
    if (typeof DarkReader !== "undefined" && typeof DarkReader.enable === "function") {
      configureDarkReaderFetch();
      cb(true);
      return;
    }
    let ticks = 0;
    darkReaderWaitTimer = setInterval(() => {
      ticks += 1;
      if (typeof DarkReader !== "undefined" && typeof DarkReader.enable === "function") {
        clearDarkReaderWait();
        configureDarkReaderFetch();
        cb(true);
      } else if (ticks >= 30) {
        clearDarkReaderWait();
        cb(false);
      }
    }, 80);
  }

  const waToken = Math.random().toString(36).slice(2) + Date.now().toString(36);
  if (
    (location.protocol === "https:" || location.protocol === "http:") &&
    !isCaptchaVerificationHost(location.hostname)
  ) {
    try {
      window.addEventListener("qb_wa_req_" + waToken, (ev) => {
        const detail = ev && ev.detail;
        if (!detail || !detail.type) return;
        try {
          port.postMessage(detail);
        } catch (_) {
          if (detail.reqId) {
            const fb = { type: "qvaultPasskeyReply", reqId: detail.reqId, fallbackToSystem: true };
            const cloned = typeof cloneInto === "function" ? cloneInto(fb, window) : fb;
            window.dispatchEvent(new CustomEvent("qb_wa_res_" + waToken, { detail: cloned }));
          }
        }
      });
      const s = document.createElement("script");
      s.src = browser.runtime.getURL("webauthn_page.js");
      s.dataset.qbToken = waToken;
      s.async = false;
      (document.head || document.documentElement).appendChild(s);
    } catch (_) {}
  }

  function ensureStyleTag(id, css) {
    const parent = document.head || document.documentElement;
    if (!parent) return;
    let el = document.getElementById(id);
    if (!css) {
      if (el) el.remove();
      return;
    }
    if (!el) {
      el = document.createElement("style");
      el.id = id;
      parent.appendChild(el);
    }
    if (el.textContent !== css) {
      el.textContent = css;
    }
  }

  function parseRgb(str) {
    if (!str || str === "transparent") return null;
    const m = str.match(/rgba?\(\s*(\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\s*\)/i);
    if (!m) return null;
    const a = m[4] !== undefined ? parseFloat(m[4]) : 1;
    if (a < 0.08) return null;
    return [parseInt(m[1], 10), parseInt(m[2], 10), parseInt(m[3], 10), a];
  }

  function relLuminance(r, g, b) {
    return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  }

  function isDefaultExcludedHost(hostname) {
    const clean = (hostname || "").toLowerCase().replace(/^www\./, "");
    if (!clean) return false;
    return DEFAULT_DARK_EXCLUSIONS.some((d) => clean === d || clean.endsWith("." + d));
  }

  function evaluateNativeDarkSignals() {
    try {
      const rootEl = document.documentElement;
      const bgCandidates = [
        document.body,
        document.documentElement,
        document.querySelector("main"),
        document.getElementById("app"),
        document.getElementById("root"),
        document.querySelector('[role="main"]'),
      ];
      for (const el of bgCandidates) {
        if (!el) continue;
        const rgba = parseRgb(getComputedStyle(el).backgroundColor);
        if (rgba && rgba[3] >= 0.35) {
          const lum = relLuminance(rgba[0], rgba[1], rgba[2]);
          if (lum < 0.28) {
            return true;
          }
          if (lum > 0.58) {
            return false;
          }
          break;
        }
      }

      const meta = document.querySelector('meta[name="color-scheme"]');
      const metaVal = (meta && meta.getAttribute("content") || "").toLowerCase().trim();
      const rootCs = rootEl ? getComputedStyle(rootEl) : null;
      const cssScheme = (rootCs && rootCs.colorScheme || "").toLowerCase().trim();
      if (metaVal === "dark" || metaVal === "only dark" || cssScheme === "dark" || cssScheme === "only dark") {
        return true;
      }

      const darkAttrs = ["data-theme", "data-color-mode", "data-bs-theme", "data-mode"];
      for (const el of [rootEl, document.body]) {
        if (!el) continue;
        for (const attr of darkAttrs) {
          const val = (el.getAttribute(attr) || "").toLowerCase();
          if (val === "dark" || val.includes("dark")) return true;
        }
        const cls = (typeof el.className === "string" ? el.className : "").toLowerCase();
        if (/(?:^|\s)(?:dark|theme-dark|dark-theme|dark-mode)(?:\s|$)/.test(cls)) {
          return true;
        }
      }

      if (document.body) {
        const fg = parseRgb(getComputedStyle(document.body).color);
        if (fg && relLuminance(fg[0], fg[1], fg[2]) > 0.72) {
          return true;
        }
      }
    } catch (_) {}
    return false;
  }

  function disableSmartDark() {
    clearDarkReaderWait();
    if (darkRecheckTimer) {
      clearTimeout(darkRecheckTimer);
      darkRecheckTimer = null;
    }
    smartDarkAppliedByUs = false;
    smartDarkEngineApplied = "";
    lastAppliedDarkConfigSig = "";
    try {
      if (typeof DarkReader !== "undefined" && typeof DarkReader.disable === "function") {
        DarkReader.disable();
      }
    } catch (_) {}
    ensureStyleTag("qbrowse-smart-dark", "");
    ensureStyleTag("qbrowse-smart-dark-media", "");
  }

  function applySmartDarkInternal(msg) {
    lastDarkMsg = msg;
    const siteMode = msg.siteMode || "AUTO";
    if (!msg.smartDark || siteMode === "OFF") {
      disableSmartDark();
      return;
    }

    const pageKey = location.origin + location.pathname;
    if (pageKey !== nativeDarkCacheKey) {
      nativeDarkCacheKey = pageKey;
      nativeDarkCacheValue = null;
    }

    if (siteMode === "AUTO") {
      if (isDefaultExcludedHost(location.hostname)) {
        disableSmartDark();
        return;
      }
      if (document.readyState === "loading" && !document.body) {
        if (!darkDomListenerAttached) {
          darkDomListenerAttached = true;
          document.addEventListener(
            "DOMContentLoaded",
            () => {
              darkDomListenerAttached = false;
              if (lastDarkMsg) applySmartDarkInternal(lastDarkMsg);
              if (darkRecheckTimer) clearTimeout(darkRecheckTimer);
              darkRecheckTimer = setTimeout(() => {
                darkRecheckTimer = null;
                if (lastDarkMsg && !smartDarkAppliedByUs) applySmartDarkInternal(lastDarkMsg);
              }, 350);
            },
            { once: true }
          );
        }
        return;
      }
      if (!smartDarkAppliedByUs) {
        const isNativeDark = evaluateNativeDarkSignals();
        if (document.readyState === "complete") {
          nativeDarkCacheValue = isNativeDark;
        } else if (isNativeDark) {
          nativeDarkCacheValue = null;
          if (!darkDomListenerAttached) {
            darkDomListenerAttached = true;
            window.addEventListener(
              "load",
              () => {
                darkDomListenerAttached = false;
                nativeDarkCacheValue = null;
                if (lastDarkMsg) applySmartDarkInternal(lastDarkMsg);
              },
              { once: true }
            );
          }
          disableSmartDark();
          return;
        }
        if (isNativeDark) {
          disableSmartDark();
          return;
        }
      } else if (nativeDarkCacheValue === true) {
        disableSmartDark();
        return;
      }
    }

    const bg = msg.oledTrueBlack ? "#000000" : "#0E1117";
    const br = typeof msg.brightness === "number" ? msg.brightness : 1.0;
    const ct = typeof msg.contrast === "number" ? msg.contrast : 1.0;
    const useFilter = siteMode === "FILTER" || (siteMode === "AUTO" && msg.engine === "NATIVE");
    const configSig = `${siteMode}|${msg.engine}|${bg}|${br.toFixed(2)}|${ct.toFixed(2)}|${Boolean(msg.excludeMedia)}`;

    const applyNativeFilterFallback = () => {
      ensureStyleTag("qbrowse-smart-dark-media", "");
      const mediaReset = msg.excludeMedia
        ? `img, video, canvas, iframe { filter: invert(1) hue-rotate(180deg) !important; }`
        : "";
      const css = `
        :root { color-scheme: dark !important; }
        html {
          background-color: ${bg} !important;
          filter: invert(0.92) hue-rotate(180deg) brightness(${br.toFixed(2)}) contrast(${ct.toFixed(2)}) !important;
        }
        ${mediaReset}
      `;
      ensureStyleTag("qbrowse-smart-dark", css);
    };

    if (useFilter) {
      if (smartDarkAppliedByUs && smartDarkEngineApplied === "FILTER" && lastAppliedDarkConfigSig === configSig) {
        return;
      }
      clearDarkReaderWait();
      try {
        if (typeof DarkReader !== "undefined" && typeof DarkReader.disable === "function") {
          DarkReader.disable();
        }
      } catch (_) {}
      applyNativeFilterFallback();
      smartDarkAppliedByUs = true;
      smartDarkEngineApplied = "FILTER";
      lastAppliedDarkConfigSig = configSig;
    } else {
      if (smartDarkAppliedByUs && smartDarkEngineApplied === "DYNAMIC" && lastAppliedDarkConfigSig === configSig) {
        return;
      }
      const enableDynamic = () => {
        let ok = false;
        try {
          if (typeof DarkReader !== "undefined" && typeof DarkReader.enable === "function") {
            DarkReader.enable({
              brightness: Math.round(br * 100),
              contrast: Math.round(ct * 100),
              sepia: 0,
              mode: 1,
              darkSchemeBackgroundColor: bg,
              darkSchemeTextColor: "#E5E7EB",
              scrollbarColor: "auto",
            });
            ok = typeof DarkReader.isEnabled === "function" ? DarkReader.isEnabled() : true;
          }
        } catch (_) {}
        if (!ok) {
          applyNativeFilterFallback();
          smartDarkAppliedByUs = true;
          smartDarkEngineApplied = "FILTER_FALLBACK";
          lastAppliedDarkConfigSig = configSig;
          return;
        }
        if (!msg.excludeMedia) {
          ensureStyleTag("qbrowse-smart-dark-media", "img, video { filter: brightness(0.86) !important; }");
        } else {
          ensureStyleTag("qbrowse-smart-dark-media", "");
        }
        smartDarkAppliedByUs = true;
        smartDarkEngineApplied = "DYNAMIC";
        lastAppliedDarkConfigSig = configSig;
        requestAnimationFrame(() => {
          if (smartDarkEngineApplied !== "DYNAMIC") return;
          if (document.querySelector("style.darkreader")) {
            ensureStyleTag("qbrowse-smart-dark", "");
          } else {
            applyNativeFilterFallback();
            smartDarkEngineApplied = "FILTER_FALLBACK";
          }
        });
      };
      if (typeof DarkReader !== "undefined" && typeof DarkReader.enable === "function") {
        clearDarkReaderWait();
        configureDarkReaderFetch();
        enableDynamic();
      } else {
        if (!smartDarkAppliedByUs) {
          applyNativeFilterFallback();
          smartDarkAppliedByUs = true;
          smartDarkEngineApplied = "FILTER_FALLBACK";
        }
        waitForDarkReader((loaded) => {
          if (!loaded || lastDarkMsg !== msg) return;
          enableDynamic();
        });
      }
    }
  }

  let ytAdTimer = null;

  function setupYoutubeAdSkipper(enabled) {
    if (!enabled || !/(^|\.)youtube\.com$/i.test(location.hostname)) {
      if (ytAdTimer) {
        clearInterval(ytAdTimer);
        ytAdTimer = null;
      }
      return;
    }
    if (ytAdTimer) return;
    ytAdTimer = setInterval(() => {
      try {
        if (document.hidden) return;
        const player = document.querySelector(".html5-video-player");
        if (!player || !player.classList.contains("ad-showing")) return;
        const skipBtn = document.querySelector(".ytp-ad-skip-button, .ytp-skip-ad-button, .ytp-ad-skip-button-modern");
        if (skipBtn) {
          skipBtn.click();
        } else {
          const video = player.querySelector("video");
          if (video && isFinite(video.duration) && video.duration > 0) {
            video.muted = true;
            video.currentTime = Math.max(0, video.duration - 0.15);
          }
        }
      } catch (_) {}
    }, 750);
  }

  let scrollUnlockTimers = [];
  function clearScrollUnlockTimers() {
    while (scrollUnlockTimers.length) {
      clearTimeout(scrollUnlockTimers.pop());
    }
  }

  function unlockConsentScrollLock() {
    try {
      const cmpMarker = document.querySelector(
        ".fc-consent-root, .fc-ab-root, .fc-dialog-overlay, .qc-cmp2-container, #onetrust-banner-sdk, #didomi-host, .sp_veil, [id^=\"sp_message_container_\"], .ai-adb-overlay, #ai-adb-overlay, html.qc-cmp2-ui-showing, body.fc-ab-root"
      );
      if (!cmpMarker || document.querySelector("dialog[open]") || document.fullscreenElement) {
        ensureStyleTag("qbrowse-scroll-unlock", "");
        return;
      }
      const rootEl = document.documentElement;
      const bodyEl = document.body;
      const isLocked = [rootEl, bodyEl].some((el) => {
        if (!el) return false;
        const cs = getComputedStyle(el);
        return cs.overflow === "hidden" || cs.overflowY === "hidden" || cs.position === "fixed" || cs.touchAction === "none";
      });
      if (isLocked) {
        ensureStyleTag(
          "qbrowse-scroll-unlock",
          "html, body { overflow: auto !important; overflow-y: auto !important; position: static !important; touch-action: auto !important; pointer-events: auto !important; height: auto !important; }"
        );
      } else {
        ensureStyleTag("qbrowse-scroll-unlock", "");
      }
    } catch (_) {}
  }

  function applyStyles(msg) {
    applySmartDarkInternal(msg);

    const cosmeticSelectors = [];
    if (msg.cosmeticHiding) {
      cosmeticSelectors.push(".adsbygoogle, ins.adsbygoogle, [id^=\"google_ads_iframe\"], .ad-banner, .ad-slot, .sponsored-ad");
    }
    if (msg.blockAnnoyances) {
      cosmeticSelectors.push(
        "#onetrust-banner-sdk",
        ".onetrust-pc-dark-filter",
        ".fc-consent-root",
        ".fc-dialog-overlay",
        ".fc-ab-root",
        ".qc-cmp2-container",
        ".qc-cmp-cleanslate",
        ".didomi-popup-backdrop",
        "#didomi-host",
        ".sp_veil",
        "[id^=\"sp_message_container_\"]",
        ".ai-adb-overlay",
        "#ai-adb-overlay",
        "[id*=\"cookie-banner\"]",
        "[class*=\"cookie-consent\"]"
      );
      clearScrollUnlockTimers();
      unlockConsentScrollLock();
      if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", unlockConsentScrollLock, { once: true });
      }
      scrollUnlockTimers.push(setTimeout(unlockConsentScrollLock, 650));
      scrollUnlockTimers.push(setTimeout(unlockConsentScrollLock, 1800));
    } else {
      clearScrollUnlockTimers();
      ensureStyleTag("qbrowse-scroll-unlock", "");
    }
    if (msg.blockYoutubeAds && /(^|\.)youtube\.com$/i.test(location.hostname)) {
      cosmeticSelectors.push(
        "ytd-ad-slot-renderer",
        "ytm-promoted-sparkles-web-renderer",
        "ytm-promoted-video-renderer",
        ".ytp-ad-overlay-container",
        ".ytp-ad-module",
        "#player-ads"
      );
    }
    setupYoutubeAdSkipper(Boolean(msg.blockYoutubeAds));
    if (cosmeticSelectors.length > 0) {
      ensureStyleTag("qbrowse-cosmetic", `${cosmeticSelectors.join(", ")} { display: none !important; visibility: hidden !important; height: 0 !important; }`);
    } else {
      ensureStyleTag("qbrowse-cosmetic", "");
    }

    if (msg.highlightHex) {
      const clean = /^#[0-9a-fA-F]{6}$/.test(msg.highlightHex) ? msg.highlightHex : "#D4BC94";
      const r = parseInt(clean.slice(1, 3), 16);
      const g = parseInt(clean.slice(3, 5), 16);
      const b = parseInt(clean.slice(5, 7), 16);
      const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      const selCss = lum > 0.86
        ? `::selection { background-color: rgba(59, 130, 246, 0.34) !important; color: inherit !important; }`
        : lum > 0.58
          ? `::selection { background-color: ${clean}CC !important; color: #0B0D14 !important; }`
          : `::selection { background-color: ${clean}C8 !important; color: #FFFFFF !important; }`;
      ensureStyleTag("qbrowse-text-highlight", selCss);
    }

    const erased = Array.isArray(msg.erasedSelectors) ? msg.erasedSelectors.filter(Boolean) : [];
    if (erased.length > 0) {
      ensureStyleTag("qbrowse-erased", `${erased.join(", ")} { display: none !important; visibility: hidden !important; }`);
    } else {
      ensureStyleTag("qbrowse-erased", "");
    }

    if (typeof msg.zoomPercent === "number" && document.documentElement) {
      document.documentElement.style.zoom = `${Math.max(50, Math.min(200, msg.zoomPercent))}%`;
    }

    if (Array.isArray(msg.qvaultPasskeyRps)) {
      try {
        const clonedRps = typeof cloneInto === "function" ? cloneInto(msg.qvaultPasskeyRps, window) : msg.qvaultPasskeyRps;
        window.dispatchEvent(new CustomEvent("qb_wa_rps_" + waToken, { detail: clonedRps }));
      } catch (_) {}
    }

    const canPadFloatPill = Boolean(msg.floatBottomPill) &&
      document.documentElement &&
      document.documentElement.scrollHeight > (window.innerHeight || 0) + 24;
    ensureStyleTag(
      "qbrowse-float-pill-pad",
      canPadFloatPill ? `body { padding-bottom: max(env(safe-area-inset-bottom, 0px), 84px); }` : ""
    );

    sampleAndReportBottomColor();
    scheduleScrollMetricsReport();
  }

  let lastBottomColorHex = "";
  function rgbToHex(r, g, b) {
    const h = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
    return "#" + h(r) + h(g) + h(b);
  }
  function parseHexColor(raw) {
    const s = String(raw || "").trim();
    if (/^#[0-9a-fA-F]{6}$/.test(s)) return s.toLowerCase();
    if (/^#[0-9a-fA-F]{3}$/.test(s)) {
      return ("#" + s[1] + s[1] + s[2] + s[2] + s[3] + s[3]).toLowerCase();
    }
    return "";
  }
  function samplePageBottomColor() {
    try {
      const vh = window.innerHeight || 0;
      const vw = window.innerWidth || 0;
      if (vh > 0 && vw > 0 && document.body) {
        const fixedEls = document.querySelectorAll("nav, footer, header, [role='navigation'], [role='tablist'], div");
        const limit = Math.min(fixedEls.length, 160);
        for (let i = 0; i < limit; i++) {
          const el = fixedEls[i];
          const cs = getComputedStyle(el);
          if (cs.position !== "fixed" && cs.position !== "sticky") continue;
          const rect = el.getBoundingClientRect();
          if (rect.bottom >= vh - 8 && rect.height >= 24 && rect.height <= 140 && rect.width >= vw * 0.6) {
            const rgba = parseRgb(cs.backgroundColor);
            if (rgba && rgba[3] >= 0.75) return rgbToHex(rgba[0], rgba[1], rgba[2]);
          }
        }
      }
      for (const el of [document.body, document.documentElement]) {
        if (!el) continue;
        const rgba = parseRgb(getComputedStyle(el).backgroundColor);
        if (rgba && rgba[3] >= 0.5) return rgbToHex(rgba[0], rgba[1], rgba[2]);
      }
      const metaTheme = document.querySelector('meta[name="theme-color"]');
      const metaHex = metaTheme ? parseHexColor(metaTheme.getAttribute("content")) : "";
      if (metaHex) return metaHex;
    } catch (_) {}
    return "";
  }
  function sampleAndReportBottomColor() {
    const hex = samplePageBottomColor();
    if (hex && hex !== lastBottomColorHex) {
      lastBottomColorHex = hex;
      try { port.postMessage({ type: "pageBottomColor", color: hex }); } catch (_) {}
    }
  }

  let scrollMetricsRaf = 0;
  let lastScrollSig = "";
  function reportScrollMetrics() {
    scrollMetricsRaf = 0;
    try {
      const docEl = document.documentElement;
      const body = document.body;
      const viewportHeight = Math.max(1, Math.round(window.innerHeight || 1));
      const scrollHeight = Math.max(
        docEl ? docEl.scrollHeight : 0,
        body ? body.scrollHeight : 0,
        viewportHeight
      );
      const scrollY = Math.max(0, Math.round(window.scrollY || (docEl && docEl.scrollTop) || 0));
      const sig = `${scrollY}|${scrollHeight}|${viewportHeight}`;
      if (sig === lastScrollSig) return;
      lastScrollSig = sig;
      port.postMessage({ type: "scrollMetrics", scrollY, scrollHeight, viewportHeight });
    } catch (_) {}
  }
  function scheduleScrollMetricsReport() {
    if (scrollMetricsRaf) return;
    scrollMetricsRaf = requestAnimationFrame(reportScrollMetrics);
  }
  window.addEventListener("scroll", scheduleScrollMetricsReport, { passive: true });
  window.addEventListener("resize", () => {
    scheduleScrollMetricsReport();
    sampleAndReportBottomColor();
  }, { passive: true });
  window.addEventListener("load", () => {
    scheduleScrollMetricsReport();
    sampleAndReportBottomColor();
  }, { once: true });

  function cssPath(el) {
    if (!el || el.nodeType !== 1) return "";
    if (el.id) return "#" + CSS.escape(el.id);
    const parts = [];
    let cur = el;
    while (cur && cur.nodeType === 1 && parts.length < 5) {
      let part = cur.nodeName.toLowerCase();
      if (cur.classList && cur.classList.length > 0) {
        const cls = Array.from(cur.classList)
          .filter((c) => !c.startsWith("qb-eraser-"))
          .slice(0, 2);
        if (cls.length) part += "." + cls.map((c) => CSS.escape(c)).join(".");
      }
      const parent = cur.parentElement;
      if (parent) {
        const sibs = Array.from(parent.children).filter((c) => c.nodeName === cur.nodeName);
        if (sibs.length > 1) {
          part += `:nth-of-type(${sibs.indexOf(cur) + 1})`;
        }
      }
      parts.unshift(part);
      cur = parent;
    }
    return parts.join(" > ");
  }

  function spawnPoof(x, y) {
    const ring = document.createElement("div");
    ring.style.cssText = `position:fixed;left:${x}px;top:${y}px;width:44px;height:44px;border-radius:999px;border:2px solid rgba(212,188,148,0.9);background:radial-gradient(circle,rgba(212,188,148,0.32),transparent 70%);pointer-events:none;z-index:2147483647;animation:qbPoofRing 320ms cubic-bezier(0.22,1,0.36,1) forwards;`;
    document.documentElement.appendChild(ring);
    setTimeout(() => ring.remove(), 340);
  }

  function onEraserHighlight(e) {
    if (!eraserOn) return;
    const t = e.target;
    if (!t || t === document.body || t === document.documentElement) return;
    if (prevHighlightEl && prevHighlightEl !== t) prevHighlightEl.classList.remove("qb-eraser-hl");
    prevHighlightEl = t;
    t.classList.add("qb-eraser-hl");
  }

  function onEraserClick(e) {
    if (!eraserOn) return;
    e.preventDefault();
    e.stopPropagation();
    const target = e.target;
    if (!target || target === document.body || target === document.documentElement) return;
    if (prevHighlightEl) {
      prevHighlightEl.classList.remove("qb-eraser-hl");
      prevHighlightEl = null;
    }
    const selector = cssPath(target);
    spawnPoof(e.clientX || window.innerWidth / 2, e.clientY || window.innerHeight / 2);
    target.classList.add("qb-eraser-poof");
    setTimeout(() => {
      target.style.setProperty("display", "none", "important");
      target.classList.remove("qb-eraser-poof");
    }, 235);
    if (selector) {
      port.postMessage({ type: "elementErased", host: location.hostname, selector });
    }
  }

  function setEraser(enabled) {
    eraserOn = Boolean(enabled);
    if (eraserOn) {
      ensureStyleTag(
        "qb-eraser-style",
        `
        .qb-eraser-hl { outline: 2px solid #D4BC94 !important; outline-offset: 2px !important; background-color: rgba(212,188,148,0.16) !important; cursor: crosshair !important; transition: outline 120ms ease, background-color 120ms ease !important; }
        .qb-eraser-poof { opacity: 0 !important; transform: scale(0.92) !important; filter: blur(6px) !important; transition: opacity 220ms cubic-bezier(0.22,1,0.36,1), transform 220ms cubic-bezier(0.22,1,0.36,1), filter 220ms ease !important; }
        @keyframes qbPoofRing { 0% { transform: translate(-50%,-50%) scale(0.4); opacity: 0.9; } 100% { transform: translate(-50%,-50%) scale(1.65); opacity: 0; } }
      `
      );
      document.addEventListener("pointerdown", onEraserHighlight, true);
      document.addEventListener("click", onEraserClick, true);
    } else {
      document.removeEventListener("pointerdown", onEraserHighlight, true);
      document.removeEventListener("click", onEraserClick, true);
      document.querySelectorAll(".qb-eraser-hl").forEach((el) => el.classList.remove("qb-eraser-hl"));
    }
  }

  function clearFind() {
    document.querySelectorAll("mark.qb-find-hl").forEach((m) => {
      const parent = m.parentNode;
      if (parent) {
        parent.replaceChild(document.createTextNode(m.textContent || ""), m);
        parent.normalize();
      }
    });
    findMatches = [];
    findActiveIdx = -1;
    lastFindQuery = "";
    ensureStyleTag("qb-find-style", "");
  }

  function highlightActiveMatch() {
    findMatches.forEach((m, idx) => {
      if (idx === findActiveIdx) {
        m.classList.add("qb-find-active");
        m.scrollIntoView({ behavior: "smooth", block: "center" });
      } else {
        m.classList.remove("qb-find-active");
      }
    });
    port.postMessage({
      type: "findResult",
      activeOrdinal: findActiveIdx >= 0 ? findActiveIdx : 0,
      count: findMatches.length
    });
  }

  function runFind(query, forward, stepOnly) {
    const q = String(query || "").trim();
    if (!q) {
      clearFind();
      port.postMessage({ type: "findResult", activeOrdinal: 0, count: 0 });
      return;
    }
    if (stepOnly && q === lastFindQuery && findMatches.length > 0) {
      findActiveIdx = (findActiveIdx + (forward ? 1 : -1) + findMatches.length) % findMatches.length;
      highlightActiveMatch();
      return;
    }
    clearFind();
    lastFindQuery = q;
    ensureStyleTag(
      "qb-find-style",
      `
      mark.qb-find-hl { background: rgba(212,188,148,0.42) !important; color: #fff !important; border-radius: 3px; padding: 0 1px; }
      mark.qb-find-hl.qb-find-active { background: #D4BC94 !important; color: #0B0D14 !important; box-shadow: 0 0 0 2px rgba(212,188,148,0.5); }
    `
    );
    const lowerQ = q.toLowerCase();
    const walker = document.createTreeWalker(document.body || document.documentElement, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        const p = node.parentElement;
        if (!p || p.tagName === "SCRIPT" || p.tagName === "STYLE" || p.tagName === "NOSCRIPT") return NodeFilter.FILTER_REJECT;
        if (node.nodeValue && node.nodeValue.toLowerCase().includes(lowerQ)) return NodeFilter.FILTER_ACCEPT;
        return NodeFilter.FILTER_SKIP;
      }
    });
    const nodes = [];
    let n;
    while ((n = walker.nextNode()) && nodes.length < 400) {
      nodes.push(n);
    }
    for (const textNode of nodes) {
      const val = textNode.nodeValue || "";
      const lowerVal = val.toLowerCase();
      let idx = 0;
      let matchIdx = lowerVal.indexOf(lowerQ, idx);
      if (matchIdx === -1) continue;
      const frag = document.createDocumentFragment();
      while (matchIdx !== -1 && findMatches.length < 500) {
        if (matchIdx > idx) frag.appendChild(document.createTextNode(val.slice(idx, matchIdx)));
        const mark = document.createElement("mark");
        mark.className = "qb-find-hl";
        mark.textContent = val.slice(matchIdx, matchIdx + q.length);
        frag.appendChild(mark);
        findMatches.push(mark);
        idx = matchIdx + q.length;
        matchIdx = lowerVal.indexOf(lowerQ, idx);
      }
      if (idx < val.length) frag.appendChild(document.createTextNode(val.slice(idx)));
      if (textNode.parentNode) textNode.parentNode.replaceChild(frag, textNode);
    }
    findActiveIdx = findMatches.length > 0 ? 0 : -1;
    highlightActiveMatch();
  }

  function setNativeInputValue(el, val) {
    if (!el) return;
    el.focus();
    const desc = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value");
    if (desc && typeof desc.set === "function") {
      desc.set.call(el, val || "");
    } else {
      el.value = val || "";
    }
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }

  function autofill(username, password) {
    const passEl = document.querySelector('input[type="password"]');
    const userEl = document.querySelector('input[type="email"], input[name*="user" i], input[name*="email" i], input[autocomplete="username"], input[type="text"]');
    setNativeInputValue(userEl, username);
    setNativeInputValue(passEl, password);
  }

  function isLoginInputElement(el) {
    if (!el || el.tagName !== "INPUT") return false;
    const t = (el.type || "text").toLowerCase();
    if (t === "password") return true;
    const form = el.form || el.closest("form");
    if (form && form.querySelector('input[type="password"]')) {
      return t === "text" || t === "email" || t === "tel";
    }
    const ac = (el.getAttribute("autocomplete") || "").toLowerCase();
    return ac === "username" || ac === "email" || ac === "current-password";
  }

  let lastLoginFocusState = false;
  let pageHasPasswordInput = false;
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => {
      if (document.querySelector('input[type="password"]')) pageHasPasswordInput = true;
    }, { once: true });
  } else if (document.querySelector('input[type="password"]')) {
    pageHasPasswordInput = true;
  }

  document.addEventListener("focusin", (e) => {
    if (isLoginInputElement(e.target)) {
      pageHasPasswordInput = true;
      lastLoginFocusState = true;
      try {
        port.postMessage({ type: "loginFormFocus", host: location.hostname, url: location.href, focused: true });
      } catch (_) {}
    }
  }, true);

  document.addEventListener("focusout", () => {
    if (!lastLoginFocusState) return;
    setTimeout(() => {
      const active = document.activeElement;
      if (!isLoginInputElement(active)) {
        lastLoginFocusState = false;
        try {
          port.postMessage({ type: "loginFormFocus", host: location.hostname, url: location.href, focused: false });
        } catch (_) {}
      }
    }, 180);
  }, true);

  let lastSubmittedSig = "";
  function captureLoginCredentialsFromRoot(root) {
    if (!root) return;
    const passEl = root.querySelector('input[type="password"]');
    if (!passEl || !passEl.value || passEl.value.length < 3) return;
    const userEl = root.querySelector('input[type="email"], input[autocomplete="username"], input[name*="user" i], input[name*="email" i], input[name*="login" i], input[type="text"]');
    const username = userEl ? String(userEl.value || "").trim() : "";
    const password = String(passEl.value || "");
    const sig = location.hostname + "|" + username + "|" + password;
    if (sig === lastSubmittedSig) return;
    lastSubmittedSig = sig;
    try {
      port.postMessage({
        type: "loginSubmitted",
        host: location.hostname,
        url: location.href,
        title: document.title || location.hostname,
        username,
        password,
      });
    } catch (_) {}
  }

  document.addEventListener("submit", (e) => {
    captureLoginCredentialsFromRoot(e.target || document);
  }, true);

  document.addEventListener("click", (e) => {
    if (!pageHasPasswordInput) return;
    const btn = e.target && e.target.closest ? e.target.closest('button[type="submit"], input[type="submit"], button:not([type])') : null;
    if (!btn) return;
    captureLoginCredentialsFromRoot(btn.form || btn.closest("form") || document);
  }, true);

  function scrollshotInit(reqId) {
    const docEl = document.documentElement;
    const body = document.body;
    const scrollHeight = Math.max(
      docEl ? docEl.scrollHeight : 0,
      body ? body.scrollHeight : 0,
      window.innerHeight || 1
    );
    port.postMessage({
      type: "scrollshotInitResult",
      reqId,
      originalY: window.scrollY || 0,
      scrollHeight,
      viewportHeight: window.innerHeight || 1
    });
  }

  function scrollshotStep(reqId, y, hideFixed) {
    if (hideFixed) {
      const all = document.querySelectorAll("*");
      const limit = Math.min(all.length, 600);
      for (let i = 0; i < limit; i++) {
        const el = all[i];
        if (el.hasAttribute("data-qb-ss-hid")) continue;
        const pos = getComputedStyle(el).position;
        if (pos === "fixed" || pos === "sticky") {
          el.setAttribute("data-qb-ss-hid", el.style.visibility || "__none__");
          el.style.setProperty("visibility", "hidden", "important");
        }
      }
    }
    window.scrollTo({ top: y, left: 0, behavior: "instant" });
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        port.postMessage({
          type: "scrollshotStepReady",
          reqId,
          actualY: window.scrollY || 0
        });
      });
    });
  }

  function scrollshotRestore(originalY) {
    document.querySelectorAll("[data-qb-ss-hid]").forEach((el) => {
      const prev = el.getAttribute("data-qb-ss-hid");
      if (prev && prev !== "__none__") {
        el.style.visibility = prev;
      } else {
        el.style.removeProperty("visibility");
      }
      el.removeAttribute("data-qb-ss-hid");
    });
    window.scrollTo({ top: Number(originalY) || 0, left: 0, behavior: "instant" });
  }

  port.onMessage.addListener((msg) => {
    if (!msg || typeof msg !== "object") return;
    switch (msg.type) {
      case "applyStyles":
        applyStyles(msg);
        break;
      case "setEraser":
        setEraser(msg.enabled);
        break;
      case "extractHtml":
        port.postMessage({
          type: "htmlExtracted",
          target: msg.target || "reader",
          url: location.href,
          html: document.documentElement ? document.documentElement.outerHTML : ""
        });
        break;
      case "autofill":
        autofill(msg.username, msg.password);
        break;
      case "find":
        runFind(msg.query, msg.forward !== false, Boolean(msg.stepOnly));
        break;
      case "clearFind":
        clearFind();
        break;
      case "scrollshotInit":
        scrollshotInit(msg.reqId);
        break;
      case "scrollshotStep":
        scrollshotStep(msg.reqId, msg.y, Boolean(msg.hideFixed));
        break;
      case "scrollshotRestore":
        scrollshotRestore(msg.originalY);
        break;
      case "getSiteData": {
        const cookies = (document.cookie || "")
          .split(";")
          .map((s) => s.trim())
          .filter(Boolean)
          .slice(0, 40)
          .map((pair) => {
            const eq = pair.indexOf("=");
            return {
              name: eq >= 0 ? pair.slice(0, eq).trim() : pair,
              value: eq >= 0 ? pair.slice(eq + 1).trim() : "",
            };
          });
        let lsCount = 0;
        let ssCount = 0;
        try { lsCount = window.localStorage ? window.localStorage.length : 0; } catch (_) {}
        try { ssCount = window.sessionStorage ? window.sessionStorage.length : 0; } catch (_) {}
        port.postMessage({
          type: "siteDataResult",
          host: location.hostname,
          cookies,
          localStorageCount: lsCount,
          sessionStorageCount: ssCount,
        });
        break;
      }
      case "clearSiteStorage":
        try { if (window.localStorage) window.localStorage.clear(); } catch (_) {}
        try { if (window.sessionStorage) window.sessionStorage.clear(); } catch (_) {}
        try {
          (document.cookie || "").split(";").forEach((c) => {
            const name = c.split("=")[0].trim();
            if (name) {
              document.cookie = name + "=;expires=Thu, 01 Jan 1970 00:00:00 GMT;path=/";
            }
          });
        } catch (_) {}
        break;
      case "qvaultPasskeyReply": {
        const cloned = typeof cloneInto === "function" ? cloneInto(msg, window) : msg;
        window.dispatchEvent(new CustomEvent("qb_wa_res_" + waToken, { detail: cloned }));
        break;
      }
      case "detectPwa":
        detectWebAppManifest();
        break;
      case "scrollToFraction": {
        const docEl = document.documentElement;
        const body = document.body;
        const vh = Math.max(1, window.innerHeight || 1);
        const sh = Math.max(docEl ? docEl.scrollHeight : 0, body ? body.scrollHeight : 0, vh);
        const maxScroll = Math.max(0, sh - vh);
        const frac = Math.max(0, Math.min(1, Number(msg.fraction) || 0));
        window.scrollTo({ top: Math.round(frac * maxScroll), left: 0, behavior: "instant" });
        reportScrollMetrics();
        break;
      }
    }
  });

  function resolveUrlSafe(raw, base) {
    try {
      return raw ? new URL(raw, base).href : "";
    } catch (_) {
      return "";
    }
  }

  function pickBestManifestIcon(manifestIcons, manifestUrl) {
    const candidates = [];
    if (Array.isArray(manifestIcons)) {
      for (const ic of manifestIcons) {
        if (!ic || !ic.src) continue;
        const src = resolveUrlSafe(ic.src, manifestUrl || location.href);
        if (!src) continue;
        const type = String(ic.type || "").toLowerCase();
        const isSvg = type.includes("svg") || /\.svg(\?|$)/i.test(src);
        let maxSize = 0;
        const sizes = String(ic.sizes || "").toLowerCase();
        if (sizes === "any") {
          maxSize = 512;
        } else {
          for (const part of sizes.split(/\s+/)) {
            const w = parseInt(part.split("x")[0], 10);
            if (!isNaN(w) && w > maxSize) maxSize = w;
          }
        }
        const purpose = String(ic.purpose || "any").toLowerCase();
        const score = (isSvg ? -100 : 100) + (purpose.includes("maskable") ? 15 : 0) + Math.min(maxSize, 1024);
        candidates.push({ src, score });
      }
    }
    candidates.sort((a, b) => b.score - a.score);
    if (candidates.length > 0) return candidates[0].src;

    const apple = document.querySelector('link[rel="apple-touch-icon"], link[rel="apple-touch-icon-precomposed"]');
    if (apple && apple.getAttribute("href")) {
      return resolveUrlSafe(apple.getAttribute("href"), location.href);
    }
    const fav = document.querySelector('link[rel~="icon"][href]');
    if (fav && fav.getAttribute("href")) {
      return resolveUrlSafe(fav.getAttribute("href"), location.href);
    }
    return "";
  }

  let lastDetectedPwaHref = "";
  async function detectWebAppManifest() {
    if (location.protocol !== "https:" && location.protocol !== "http:") return;
    const href = location.href;
    if (href === lastDetectedPwaHref && document.readyState !== "complete") return;
    lastDetectedPwaHref = href;

    const metaTheme = document.querySelector('meta[name="theme-color"]');
    const fallbackTheme = (metaTheme && metaTheme.getAttribute("content") || "").trim();
    const linkEl = document.querySelector('link[rel="manifest"][href]');
    let manifestUrl = linkEl ? resolveUrlSafe(linkEl.getAttribute("href"), href) : "";
    let manifestJson = null;

    if (manifestUrl) {
      try {
        const res = await fetch(manifestUrl, { credentials: "include" });
        if (res.ok) {
          manifestJson = await res.json();
        }
      } catch (_) {
        try {
          const res2 = await fetch(manifestUrl, { credentials: "omit" });
          if (res2.ok) {
            manifestJson = await res2.json();
          }
        } catch (_) {}
      }
    }

    const base = manifestUrl || href;
    const rawName = manifestJson && typeof manifestJson.name === "string" ? manifestJson.name.trim() : "";
    const rawShort = manifestJson && typeof manifestJson.short_name === "string" ? manifestJson.short_name.trim() : "";
    const name = rawName || rawShort || document.title || location.hostname;
    const shortName = rawShort || rawName || document.title || location.hostname;
    const startUrl = manifestJson && manifestJson.start_url ? resolveUrlSafe(manifestJson.start_url, base) : href;
    const scope = manifestJson && manifestJson.scope ? resolveUrlSafe(manifestJson.scope, base) : resolveUrlSafe(".", startUrl);
    const display = manifestJson && typeof manifestJson.display === "string"
      ? manifestJson.display.toLowerCase().trim()
      : "browser";
    const themeColor = (manifestJson && typeof manifestJson.theme_color === "string" && manifestJson.theme_color.trim())
      ? manifestJson.theme_color.trim()
      : fallbackTheme;
    const backgroundColor = (manifestJson && typeof manifestJson.background_color === "string")
      ? manifestJson.background_color.trim()
      : "";
    const iconUrl = pickBestManifestIcon(manifestJson ? manifestJson.icons : null, base);
    const hasIcon = Boolean(iconUrl);
    const isInstallablePwa = Boolean(
      manifestJson &&
      (rawName || rawShort) &&
      (display === "standalone" || display === "fullscreen" || display === "minimal-ui" || hasIcon)
    );

    try {
      port.postMessage({
        type: "pwaManifest",
        url: href,
        isInstallablePwa,
        manifestUrl,
        name,
        shortName,
        startUrl: startUrl || href,
        scope: scope || startUrl || href,
        display: display || "standalone",
        themeColor,
        backgroundColor,
        iconUrl,
      });
    } catch (_) {}
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => {
      setTimeout(detectWebAppManifest, 250);
    }, { once: true });
  } else {
    setTimeout(detectWebAppManifest, 250);
  }

  port.postMessage({ type: "ready", url: location.href });
})();
