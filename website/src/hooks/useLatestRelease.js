import { useEffect, useState } from 'react';

const REPO = 'Qu-Bi/QBrowse';
const FALLBACK_VERSION = 'v1.6.7';
const RELEASES_PAGE = `https://github.com/${REPO}/releases/latest`;
const CACHE_KEY = 'qbrowse_latest_release_cache_v1';
const CACHE_TTL_MS = 15 * 60 * 1000;

export function detectOS() {
  if (typeof navigator === 'undefined') return 'windows';
  const ua = `${navigator.userAgent || ''} ${navigator.platform || ''}`.toLowerCase();
  if (/android/.test(ua)) return 'android';
  if (/mac|iphone|ipad|ipod|darwin/.test(ua)) return 'macos';
  if (/linux|x11|cros/.test(ua)) return 'linux';
  return 'windows';
}

function resolveAssets(release) {
  const assets = Array.isArray(release?.assets) ? release.assets : [];
  const findAsset = (re) => assets.find((a) => re.test(String(a?.name || '')))?.browser_download_url || null;

  return {
    windows: findAsset(/\.exe$/i) || RELEASES_PAGE,
    macos: findAsset(/\.dmg$/i) || RELEASES_PAGE,
    linux: findAsset(/\.AppImage$/i) || findAsset(/\.deb$/i) || RELEASES_PAGE,
    android: findAsset(/\.apk$/i) || `https://github.com/${REPO}/releases`
  };
}

export function useLatestRelease() {
  const [detectedOS] = useState(() => detectOS());
  const [state, setState] = useState({
    version: FALLBACK_VERSION,
    releaseUrl: RELEASES_PAGE,
    urls: {
      windows: RELEASES_PAGE,
      macos: RELEASES_PAGE,
      linux: RELEASES_PAGE,
      android: `https://github.com/${REPO}/releases`
    },
    loading: true
  });

  useEffect(() => {
    let active = true;

    try {
      const cachedRaw = sessionStorage.getItem(CACHE_KEY);
      if (cachedRaw) {
        const cached = JSON.parse(cachedRaw);
        if (cached && Date.now() - cached.ts < CACHE_TTL_MS && cached.data?.version) {
          setState({ ...cached.data, loading: false });
          return;
        }
      }
    } catch (_) {}

    fetch(`https://api.github.com/repos/${REPO}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json' }
    })
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((json) => {
        if (!active || !json?.tag_name) return;
        const data = {
          version: json.tag_name,
          releaseUrl: json.html_url || RELEASES_PAGE,
          urls: resolveAssets(json)
        };
        try {
          sessionStorage.setItem(CACHE_KEY, JSON.stringify({ ts: Date.now(), data }));
        } catch (_) {}
        setState({ ...data, loading: false });
      })
      .catch(() => {
        if (!active) return;
        setState((prev) => ({ ...prev, loading: false }));
      });

    return () => {
      active = false;
    };
  }, []);

  const primaryUrl = state.urls[detectedOS] || state.releaseUrl;

  return {
    ...state,
    detectedOS,
    primaryUrl,
    repoUrl: `https://github.com/${REPO}`,
    issuesUrl: `https://github.com/${REPO}/issues`
  };
}
