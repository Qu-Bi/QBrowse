import React, { useState, useEffect } from 'react';
import { Globe, Search, Terminal, Sparkles, Calculator } from 'lucide-react';

/**
 * Crisp inline brand SVGs for popular search engines.
 * Keeps omnibox/search menus snappy and zero-network for default engines.
 */
export function SearchEngineBrandIcon({ engineId = '', engineName = '', size = 16, className = '' }) {
    const key = String(engineId || engineName || '').toLowerCase();

    if (key.includes('google')) {
        return (
            <svg width={size} height={size} viewBox="0 0 24 24" className={`shrink-0 ${className}`} aria-hidden="true">
                <path fill="#4285F4" d="M23.52 12.27c0-.85-.08-1.68-.22-2.48H12v4.69h6.46a5.52 5.52 0 0 1-2.4 3.62v3.01h3.88c2.27-2.09 3.58-5.17 3.58-8.84z" />
                <path fill="#34A853" d="M12 24c3.24 0 5.95-1.07 7.94-2.9l-3.88-3.01c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.95H1.27v3.1A12 12 0 0 0 12 24z" />
                <path fill="#FBBC05" d="M5.28 14.29a7.2 7.2 0 0 1 0-4.58v-3.1H1.27a12 12 0 0 0 0 10.78l4.01-3.1z" />
                <path fill="#EA4335" d="M12 4.76c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.27 6.61l4.01 3.1c.95-2.84 3.6-4.95 6.72-4.95z" />
            </svg>
        );
    }

    if (key.includes('duckduckgo') || key === 'ddg') {
        return (
            <svg width={size} height={size} viewBox="0 0 24 24" className={`shrink-0 ${className}`} aria-hidden="true">
                <circle cx="12" cy="12" r="11" fill="#DE5833" />
                <path fill="#FFF" d="M12.3 5.2c-2.6 0-4.3 1.7-4.3 4.2 0 2.3.5 5.4.6 7.9.1 1.4 2.1 1.7 3.7 1.7 1.8 0 3.2-.5 3.3-1.8.1-1.9-.2-4.1-.5-5.6 1.1-.1 2.7-.2 3-.8.3-.6-.6-1.3-2.5-1.3h-.8c-.3-2.5-1-4.3-2.5-4.3zm-1.1 3.4a.75.75 0 1 1 0 1.5.75.75 0 0 1 0-1.5z" />
                <path fill="#FFD23F" d="M14.7 10.7c1.6 0 3.3.3 3.4.9.1.7-1.6 1.1-3.1 1.1-1.3 0-2.1-.5-2-1.1.1-.5.8-.9 1.7-.9z" />
            </svg>
        );
    }

    if (key.includes('brave')) {
        return (
            <svg width={size} height={size} viewBox="0 0 24 24" className={`shrink-0 ${className}`} aria-hidden="true">
                <path fill="#FB542B" d="M12 1.5 4.2 4.6 2.8 11l3 7.3L12 22.5l6.2-4.2 3-7.3-1.4-6.4L12 1.5z" />
                <path fill="#FFF" d="M12 5.2 7.4 7.4l1.1 3.8 1.9 1.2-1.2 3.1 2.8 2.4 2.8-2.4-1.2-3.1 1.9-1.2 1.1-3.8L12 5.2z" />
            </svg>
        );
    }

    if (key.includes('bing')) {
        return (
            <svg width={size} height={size} viewBox="0 0 24 24" className={`shrink-0 ${className}`} aria-hidden="true">
                <path fill="#008373" d="M5 3v15.4l4.8 2.6L19 15.6v-4.2l-6.6-2.3 1.4 3.6 2.1.7-6.1 3.4V4.5L5 3z" />
            </svg>
        );
    }

    if (key.includes('ecosia')) {
        return (
            <svg width={size} height={size} viewBox="0 0 24 24" className={`shrink-0 ${className}`} aria-hidden="true">
                <circle cx="12" cy="12" r="10.5" fill="#36AC57" />
                <path fill="#FFF" d="M12 5.5c-3 2.8-4.5 5.4-4.5 7.8a4.5 4.5 0 0 0 9 0c0-2.4-1.5-5-4.5-7.8zm.6 11.4v-5.1l2.1-1.6-.6-.7-1.5 1.1V9h-1.2v3.3l-1.4-1-.6.8 2 1.4v3.4h1.2z" />
            </svg>
        );
    }

    if (key.includes('perplexity')) {
        return (
            <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="#22B8CF" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={`shrink-0 ${className}`} aria-hidden="true">
                <path d="M12 2v20M5 7l7 5 7-5M5 17l7-5 7 5M5 7v10M19 7v10" />
            </svg>
        );
    }

    if (key.includes('startpage')) {
        return (
            <svg width={size} height={size} viewBox="0 0 24 24" className={`shrink-0 ${className}`} aria-hidden="true">
                <circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="#6573FF" strokeWidth="2.8" />
                <path stroke="#6573FF" strokeWidth="2.8" strokeLinecap="round" d="M15.5 15.5 21 21" />
                <circle cx="10.5" cy="10.5" r="2.2" fill="#FF6B6B" />
            </svg>
        );
    }

    return <Search size={size} className={className} />;
}

export function extractDomainFromUrl(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') return '';
    const trimmed = rawUrl.trim();
    if (!trimmed || trimmed.startsWith('qbrowse://') || trimmed.startsWith('file://') || trimmed.startsWith('about:') || trimmed.startsWith('= ')) {
        return '';
    }
    try {
        const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
        const u = new URL(withProto);
        if (!u.hostname || !u.hostname.includes('.') || /\s/.test(u.hostname)) return '';
        return u.hostname.replace(/^www\./i, '').toLowerCase();
    } catch {
        return '';
    }
}

export function looksLikeDirectDomain(input) {
    if (!input || typeof input !== 'string') return '';
    const trimmed = input.trim();
    if (!trimmed || /\s/.test(trimmed)) return '';
    if (/^[>?@!]/.test(trimmed)) return '';
    if (/^https?:\/\//i.test(trimmed)) {
        return extractDomainFromUrl(trimmed);
    }
    // Simple domain pattern like youtube.com, github.com/owner/repo
    if (/^[a-z0-9-]+(\.[a-z0-9-]+)+(\/.*)?$/i.test(trimmed)) {
        return extractDomainFromUrl(trimmed);
    }
    return '';
}

/**
 * Renders a crisp website favicon with graceful fallback to Globe.
 * Skips external Google S2 fetches when in Tor mode for privacy.
 */
export function WebsiteFavicon({
    url = '',
    domain = '',
    src = '',
    size = 16,
    isTor = false,
    className = '',
    fallback = null,
}) {
    const resolvedDomain = domain || extractDomainFromUrl(url);
    const candidateSrc = src || (!isTor && resolvedDomain ? `https://www.google.com/s2/favicons?domain=${encodeURIComponent(resolvedDomain)}&sz=64` : '');
    const [failed, setFailed] = useState(false);

    useEffect(() => {
        setFailed(false);
    }, [candidateSrc]);

    if (!candidateSrc || failed) {
        return fallback || <Globe size={size} className={className} />;
    }

    return (
        <img
            src={candidateSrc}
            alt=""
            width={size}
            height={size}
            draggable={false}
            loading="lazy"
            onError={() => setFailed(true)}
            className={`rounded-sm object-contain shrink-0 ${className}`}
            style={{ width: size, height: size }}
        />
    );
}

/**
 * Smart leading icon for Omnibox inputs:
 * - Command mode (`>`) -> Terminal
 * - AI mode (`?`) -> Sparkles
 * - Math expression -> Calculator
 * - Direct URL/domain -> WebsiteFavicon
 * - Active bang / keyword engine -> engine brand SVG or site favicon
 * - Normal search / empty -> active search engine brand logo (e.g. Google G)
 */
export default function OmniboxLeadingIcon({
    inputValue = '',
    isCommandMode = false,
    activeBang = null,
    detectedBang = null,
    searchEngineId = 'google',
    searchEngineName = 'Google',
    isTor = false,
    size = 18,
    className = '',
}) {
    const trimmed = String(inputValue || '').trim();

    if (isCommandMode || trimmed.startsWith('>')) {
        return <Terminal size={size} className={`text-yellow-500 ${className}`} />;
    }

    if (trimmed.startsWith('?')) {
        return <Sparkles size={size} className={`text-accent ${className}`} />;
    }

    if (trimmed && /^[-+]?[0-9.()]+(?:[\s+\-*/]+[0-9.()]+)+$/.test(trimmed)) {
        return <Calculator size={size} className={`text-accent ${className}`} />;
    }

    const effectiveBang = activeBang || detectedBang;
    if (effectiveBang) {
        const bangDomain = extractDomainFromUrl(effectiveBang.url);
        const idHint = `${effectiveBang.id || ''} ${effectiveBang.name || ''}`.toLowerCase();
        if (['google', 'duckduckgo', 'brave', 'bing', 'ecosia', 'perplexity', 'startpage'].some(k => idHint.includes(k))) {
            return <SearchEngineBrandIcon engineId={effectiveBang.id} engineName={effectiveBang.name} size={size} className={className} />;
        }
        if (bangDomain && !isTor) {
            return <WebsiteFavicon domain={bangDomain} size={size} isTor={isTor} className={className} />;
        }
        if (effectiveBang.icon) {
            const Icon = effectiveBang.icon;
            return <Icon size={size} style={{ color: effectiveBang.color }} className={className} />;
        }
    }

    const directDomain = looksLikeDirectDomain(trimmed);
    if (directDomain) {
        return (
            <WebsiteFavicon
                domain={directDomain}
                size={size}
                isTor={isTor}
                className={className}
                fallback={<Globe size={size} className={className} />}
            />
        );
    }

    return (
        <SearchEngineBrandIcon
            engineId={isTor ? 'duckduckgo' : searchEngineId}
            engineName={isTor ? 'DuckDuckGo' : searchEngineName}
            size={size}
            className={className}
        />
    );
}
