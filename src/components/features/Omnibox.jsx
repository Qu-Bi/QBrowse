import React, { useRef, useEffect, useState, useMemo, useCallback } from 'react';
import { 
    Terminal, Search, Calculator, Globe, ArrowRight, 
    VolumeX, Volume2, Cpu, Zap, Moon, Sun, PanelLeft, Layers, Puzzle,
    Trash2, XCircle, Sparkles, SplitSquareHorizontal,
    RotateCw, Plus, Settings, History, Download, Maximize, Key, Activity, HardDrive, Users,
    Printer, FileDown, Camera, Crop, X, Video, Code, BookOpen, MessageSquare, Code2, ShoppingBag, MapPin, Package, FileText, Bot, Folder,
    AppWindow, Send, PictureInPicture2, Palette, RefreshCw, Briefcase, EyeOff, RotateCcw, User, Monitor
} from 'lucide-react';
import useUIStore, { getAnimationTimeout } from '../../store/useUIStore';
import useTabStore from '../../store/useTabStore';
import useHistoryStore from '../../store/useHistoryStore';
import useAIStore from '../../store/useAIStore';
import useTorStore from '../../store/useTorStore';
import usePwaStore from '../../store/usePwaStore';
import useSyncStore from '../../store/useSyncStore';
import OmniboxSuggestionsDropdown from '../common/OmniboxSuggestionsDropdown';
import OmniboxLeadingIcon from '../common/OmniboxLeadingIcon';
import { topSites } from '../../utils/topSites';
import { useTranslation } from '../../i18n/index';
import { selectPluralForm } from '../../i18n/helpers.js';
import { 
    getAllBangs, 
    parseBangFromQuery, 
    buildBangSearchUrl, 
    matchBangSuggestions, 
    findBangByTrigger,
    findBangByKeywordOrTrigger
} from '../../utils/searchBangs';
import { 
    getAllSearchEngines, 
    getSearchEngineById, 
    buildSearchEngineUrl, 
    parseKeywordQuery,
    isLikelyWebUrl
} from '../../utils/searchEngines';
import { safeEvalMath } from '../../utils/safeMath';

const availableCommands = [
    { id: 'ls', title: 'List open tabs (Mission Control)', cmd: 'ls', icon: Layers, color: 'text-blue-400' },
    { id: 'clear', title: 'Clear history & browser cache', cmd: 'clear', icon: Trash2, color: 'text-amber-400' },
    { id: 'top', title: 'Open Resource & Task Manager', cmd: 'top', icon: Cpu, color: 'text-cyan-400' },
    { id: 'tasks', title: 'Open Resource & Task Manager', cmd: 'tasks', icon: Activity, color: 'text-emerald-400' },
    { id: 'resources', title: 'Open Resource & Task Manager', cmd: 'resources', icon: HardDrive, color: 'text-blue-400' },
    { id: 'ps', title: 'Process list & activity monitor', cmd: 'ps', icon: Terminal, color: 'text-purple-400' },
    { id: 'kill', title: 'Kill / close active tab', cmd: 'kill', icon: XCircle, color: 'text-red-500' },
    { id: 'new', title: 'Open a new tab in current space', cmd: 'new tab', icon: Plus, color: 'text-emerald-400' },
    { id: 'reload', title: 'Reload / refresh active tab', cmd: 'reload', icon: RotateCw, color: 'text-cyan-400' },
    { id: 'mute', title: 'Mute all tabs globally', cmd: 'mute all', icon: VolumeX, color: 'text-red-400' },
    { id: 'unmute', title: 'Unmute all tabs globally', cmd: 'unmute all', icon: Volume2, color: 'text-green-400' },
    { id: 'sleep', title: 'Sleep background tabs (Free RAM)', cmd: 'sleep tabs', icon: Cpu, color: 'text-blue-400' },
    { id: 'wake', title: 'Wake all background tabs', cmd: 'wake tabs', icon: Zap, color: 'text-yellow-400' },
    { id: 'dark', title: 'Enable Smart Dark Mode', cmd: 'dark mode', icon: Moon, color: 'text-indigo-400' },
    { id: 'light', title: 'Enable Light Mode', cmd: 'light mode', icon: Sun, color: 'text-yellow-500' },
    { id: 'zen', title: 'Toggle Zen Mode (Hide/Show Sidebar)', cmd: 'zen mode', shortcut: 'Ctrl+Alt+F', icon: PanelLeft, color: 'text-emerald-400' },
    { id: 'tab_map', title: 'Open Tab Map (Mission Control)', cmd: 'tab map', shortcut: 'Ctrl+E', icon: Layers, color: 'text-purple-400' },
    { id: 'tool_hub', title: 'Toggle Tool Hub (Notes/AI)', cmd: 'tool hub', shortcut: 'Ctrl+J', icon: Puzzle, color: 'text-fuchsia-400' },
    { id: 'split', title: 'Toggle Split Screen', cmd: 'split screen', shortcut: 'Ctrl+\\', icon: SplitSquareHorizontal, color: 'text-cyan-400' },
    { id: 'settings', title: 'Open Browser Settings', cmd: 'settings', icon: Settings, color: 'text-slate-400' },
    { id: 'apps', title: 'Manage Installed Web Apps (PWAs)', cmd: 'apps', icon: AppWindow, color: 'text-sky-400' },
    { id: 'install_pwa', title: 'Install Current Site as Desktop App (PWA)', cmd: 'install pwa', icon: AppWindow, color: 'text-emerald-400' },
    { id: 'send_tab', title: 'Send Current Tab to Another Device (QSync)', cmd: 'send tab', icon: Send, color: 'text-accent' },
    { id: 'devices', title: 'Manage Synced Devices', cmd: 'devices', icon: Monitor, color: 'text-sky-400' },
    { id: 'sync', title: 'Sync All Data with QSync Cloud Now', cmd: 'sync now', icon: RefreshCw, color: 'text-emerald-400' },
    { id: 'pip', title: 'Pop Out Active Video (Picture-in-Picture)', cmd: 'pip', icon: PictureInPicture2, color: 'text-pink-400' },
    { id: 'read_aloud', title: 'Toggle Read Aloud Assistant', cmd: 'read aloud', shortcut: 'Alt+R', icon: Volume2, color: 'text-amber-400' },
    { id: 'recolor', title: 'Open Site Colors Studio', cmd: 'recolor', shortcut: 'Ctrl+Shift+P', icon: Palette, color: 'text-fuchsia-400' },
    { id: 'perf', title: 'Cycle Performance Mode (Auto / Eco / Balanced / Ultra)', cmd: 'perf mode', icon: Zap, color: 'text-yellow-400' },
    { id: 'reset_zoom', title: 'Reset Page Zoom for Current Site', cmd: 'reset zoom', shortcut: 'Ctrl+0', icon: RotateCcw, color: 'text-cyan-400' },
    { id: 'space_personal', title: 'Switch to Personal Space', cmd: 'space personal', icon: User, color: 'text-sky-400' },
    { id: 'space_work', title: 'Switch to Work Space', cmd: 'space work', icon: Briefcase, color: 'text-amber-400' },
    { id: 'space_ghost', title: 'Switch to Ghost Incognito Space', cmd: 'space ghost', icon: EyeOff, color: 'text-zinc-400' },
    { id: 'space_tor', title: 'Switch to Tor Onion Space', cmd: 'space tor', icon: Globe, color: 'text-purple-400' },
    { id: 'history', title: 'Open Browsing History', cmd: 'history', icon: History, color: 'text-orange-400' },
    { id: 'downloads', title: 'Open Downloads Manager', cmd: 'downloads', icon: Download, color: 'text-lime-400' },
    { id: 'fullscreen', title: 'Toggle Fullscreen Mode', cmd: 'fullscreen', shortcut: 'F11', icon: Maximize, color: 'text-violet-400' },
    { id: 'vault', title: 'Open QVault Passwords & Passkeys', cmd: 'vault', icon: Key, color: 'text-blue-400' },
    { id: 'profiles', title: 'Manage Browser Profiles & Cloud Sync', cmd: 'profiles', icon: Users, color: 'text-amber-400' },
    { id: 'profile', title: 'Manage Browser Profiles & Cloud Sync', cmd: 'profile', icon: Users, color: 'text-amber-400' },
    { id: 'tor', title: 'Toggle Tor Onion Routing Mode', cmd: 'tor', icon: Globe, color: 'text-purple-400' },
    { id: 'newnym', title: 'Request new Tor identity (SIGNAL NEWNYM)', cmd: 'newnym', icon: RotateCw, color: 'text-purple-400' },
    { id: 'circuit', title: 'Open Tor Circuit & Security HUD', cmd: 'circuit', icon: Terminal, color: 'text-purple-400' },
    { id: 'find', title: 'Find in page', cmd: 'find', shortcut: 'Ctrl+F', icon: Search, color: 'text-amber-400' },
    { id: 'print', title: 'Print active page', cmd: 'print', shortcut: 'Ctrl+P', icon: Printer, color: 'text-indigo-400' },
    { id: 'pdf', title: 'Save page as Clean PDF', cmd: 'pdf', icon: FileDown, color: 'text-rose-400' },
    { id: 'screenshot', title: 'Capture Webpage Screenshot', cmd: 'screenshot', shortcut: 'Ctrl+Shift+S', icon: Camera, color: 'text-pink-400' },
    { id: 'snip', title: 'Interactive Snip Area', cmd: 'snip', shortcut: 'Ctrl+Shift+S', icon: Crop, color: 'text-rose-400' },
    { id: 'reader', title: 'Toggle Distraction-Free Reader Mode', cmd: 'reader', shortcut: 'Ctrl+Alt+R', icon: BookOpen, color: 'text-amber-400' },
    { id: 'hide', title: 'Hide Distracting Items on page', cmd: 'hide items', icon: XCircle, color: 'text-amber-400' }
];

const parseUrlInput = (input, activeBang = null, customBangs = []) => {
    const trimmed = (input || '').trim();
    if (!trimmed && !activeBang) return '';

    // If an active bang chip is selected in Omnibox
    if (activeBang) {
        return buildBangSearchUrl(activeBang, trimmed);
    }

    // If a bang is embedded in query (!yt or @gh or query !yt)
    const bangMatch = parseBangFromQuery(trimmed, customBangs);
    if (bangMatch) {
        return buildBangSearchUrl(bangMatch.bang, bangMatch.queryText);
    }
    
    // Internal browser protocols
    if (/^(qbrowse:\/\/|chrome:\/\/|about:)/i.test(trimmed)) {
        return trimmed;
    }

    // Direct local file:// URLs
    if (/^file:\/\//i.test(trimmed)) {
        return trimmed;
    }

    // Windows local drive paths (e.g. C:\Users, D:/Documents)
    if (/^[a-zA-Z]:[\\/]/i.test(trimmed)) {
        const normalized = trimmed.replace(/\\/g, '/');
        return `file:///${normalized}`;
    }

    // Unix absolute paths (/home, /usr, /etc, /tmp) or Home directory (~/)
    if (/^(\/|~\/)/.test(trimmed)) {
        return `file://${trimmed}`;
    }

    // Explicit scheme with a host (e.g. http://site.com or https://site.com)
    if (/^https?:\/\/\S+/i.test(trimmed)) {
        const withoutScheme = trimmed.replace(/^https?:\/\//i, '').trim();
        if (withoutScheme.length > 0 && withoutScheme !== '/') {
            return trimmed;
        }
    }

    const isLocal = /^(https?:\/\/)?localhost(:\d+)?(\/.*)?$/i.test(trimmed) ||
                    /^(https?:\/\/)?\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}(:\d+)?(\/.*)?$/i.test(trimmed);
                    
    const isUrl = isLikelyWebUrl(trimmed);
                  
    if (isUrl) {
        const isOnion = /\.onion(\/.*)?$/i.test(trimmed);
        if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) return trimmed;
        // .onion services default to http
        if (isOnion) return `http://${trimmed}`;
        return isLocal ? `http://${trimmed}` : `https://${trimmed}`;
    }

    const activeSpace = useTabStore.getState().activeSpace;
    const settings = useUIStore.getState().settings || {};
    const customEngines = settings.customSearchEngines || [];
    const searchEngine = settings.searchEngine || 'google';

    const keywordMatch = parseKeywordQuery(trimmed, customEngines);
    if (keywordMatch) {
        return buildSearchEngineUrl(keywordMatch.engine, keywordMatch.queryText, customEngines, activeSpace === 'tor');
    }

    return buildSearchEngineUrl(searchEngine, trimmed, customEngines, activeSpace === 'tor');
};

const getCompletedSuggestionText = (target, currentInput) => {
    if (!target) return '';
    if (target.isSearch) {
        return target.title.replace(/^Search [^:]+:\s*"?/, '').replace(/"?$/, '') || target.title;
    }
    if (target.isLocalFile) {
        const input = (currentInput || '').trim();
        let raw = target.rawPath || target.subtitle || target.url || target.title;

        if (input.startsWith('file://')) {
            let fileUrl = target.url;
            if (!fileUrl) {
                const norm = raw.replace(/\\/g, '/');
                fileUrl = norm.startsWith('/') ? `file://${norm}` : `file:///${norm}`;
            }
            if (target.isDirectory && !fileUrl.endsWith('/')) {
                fileUrl += '/';
            }
            return fileUrl;
        }

        // Native path input (e.g. C:\... or C:/... or /home/...)
        if (raw.startsWith('file://')) {
            try {
                raw = decodeURIComponent(raw.replace(/^file:\/\/\/?/, ''));
            } catch (_) {}
        }

        const hasForwardSlash = input.includes('/') && !input.includes('\\');
        if (hasForwardSlash) {
            raw = raw.replace(/\\/g, '/');
            if (target.isDirectory && !raw.endsWith('/')) {
                raw += '/';
            }
            return raw;
        }

        // Windows backslash style or Unix
        if (raw.includes('\\') || /^[a-zA-Z]:/.test(raw)) {
            raw = raw.replace(/\//g, '\\');
            if (target.isDirectory && !raw.endsWith('\\')) {
                raw += '\\';
            }
            return raw;
        }

        if (target.isDirectory && !raw.endsWith('/')) {
            raw += '/';
        }
        return raw;
    }

    let text = target.url || target.title;
    if (target.isDirectory && !text.endsWith('/') && !text.endsWith('\\')) {
        text += '/';
    }
    return text;
};

export default function Omnibox() {
    const { t, resolvedLanguage } = useTranslation();
    const isOmniboxOpen = useUIStore(state => state.isOmniboxOpen);
    const isOmniboxClosing = useUIStore(state => state.isOmniboxClosing);
    const storeSearchQuery = useUIStore(state => state.searchQuery);
    const closeOmnibox = useUIStore(state => state.closeOmnibox);
    const [searchQuery, setSearchQuery] = useState(() => storeSearchQuery || '');
    const [rustHistorySuggestions, setRustHistorySuggestions] = useState([]);
    const rustSearchReqIdRef = useRef(0);
    const handleOmniboxKeyDownRef = useRef(null);

    useEffect(() => {
        if (isOmniboxOpen) {
            setSearchQuery(storeSearchQuery || '');
        }
    }, [isOmniboxOpen, storeSearchQuery]);
    const showToast = useUIStore(state => state.showToast);
    const setCurrentUrl = useUIStore(state => state.setCurrentUrl);
    
    const setIsForceDark = useUIStore(state => state.setIsForceDark);
    const setIsSidebarHidden = useUIStore(state => state.setIsSidebarHidden);
    const openTabMap = useUIStore(state => state.openTabMap);
    const setIsRightPanelOpen = useUIStore(state => state.setIsRightPanelOpen);

    const activeSpace = useTabStore(state => state.activeSpace);
    const privateTabs = useTabStore(state => state.privateTabs);
    const workTabs = useTabStore(state => state.workTabs);
    const ghostTabs = useTabStore(state => state.ghostTabs);
    const torTabs = useTabStore(state => state.torTabs) || [];
    const historyStoreData = useHistoryStore(state => state.history);
    const setPrivateTabs = useTabStore(state => state.setPrivateTabs);
    const setWorkTabs = useTabStore(state => state.setWorkTabs);
    const setGhostTabs = useTabStore(state => state.setGhostTabs);
    const setTorTabs = useTabStore(state => state.setTorTabs);

    const isIncognito = activeSpace === 'ghost';
    const isTor = activeSpace === 'tor';
    const liveSearch = useUIStore(state => state.settings?.liveSearch);
    const smartCalc = useUIStore(state => state.settings?.smartCalc);
    const searchInNewTab = useUIStore(state => state.settings?.searchInNewTab);
    const searchEngine = useUIStore(state => state.settings?.searchEngine) || 'google';
    const customSearchEngines = useUIStore(state => state.settings?.customSearchEngines) || [];
    const activeEngineObj = getSearchEngineById(searchEngine, customSearchEngines);
    const keywordEngineMatch = parseKeywordQuery(searchQuery, customSearchEngines);
    const currentEngineName = isTor 
        ? 'DuckDuckGo Onion' 
        : (keywordEngineMatch ? keywordEngineMatch.engine.name : (activeEngineObj?.name || 'Google'));
    const activeBang = useUIStore(state => state.activeBang);
    const setActiveBang = useUIStore(state => state.setActiveBang);
    const clearActiveBang = useUIStore(state => state.clearActiveBang);
    const customBangs = useUIStore(state => state.settings?.customBangs) || [];
    const theme = useUIStore(state => state.theme);
    const isBright = theme === 'light' && activeSpace !== 'ghost' && activeSpace !== 'tor' && !isTor;
    const searchInputRef = useRef(null);

    const [liveSuggestions, setLiveSuggestions] = useState([]);
    const [localSuggestions, setLocalSuggestions] = useState([]);
    const [selectedIndex, setSelectedIndex] = useState(0);
    const [selectedOptionText, setSelectedOptionText] = useState(null);
    const originalQueryRef = useRef('');
    const lastMousePosRef = useRef({ x: 0, y: 0 });
    const omniboxContainerRef = useRef(null);
    const [isCardHovered, setIsCardHovered] = useState(false);

    const isBangSuggestionMode = !activeBang && (searchQuery.startsWith('!') || searchQuery.startsWith('@')) && !searchQuery.includes(' ');
    const bangSuggestions = isBangSuggestionMode ? matchBangSuggestions(searchQuery, customBangs) : [];

    const shouldShowDropdown = Boolean(isOmniboxOpen && (searchQuery.trim().length > 0 || isBangSuggestionMode || activeBang));
    const [displayedDropdown, setDisplayedDropdown] = useState(false);
    const [isDropdownClosing, setIsDropdownClosing] = useState(false);
    const dropdownCloseTimerRef = useRef(null);

    useEffect(() => {
        if (shouldShowDropdown) {
            if (dropdownCloseTimerRef.current) {
                clearTimeout(dropdownCloseTimerRef.current);
                dropdownCloseTimerRef.current = null;
            }
            setDisplayedDropdown(true);
            setIsDropdownClosing(false);
        } else if (displayedDropdown) {
            setIsDropdownClosing(true);
            const timeout = getAnimationTimeout(160);
            if (dropdownCloseTimerRef.current) clearTimeout(dropdownCloseTimerRef.current);
            dropdownCloseTimerRef.current = setTimeout(() => {
                setDisplayedDropdown(false);
                setIsDropdownClosing(false);
                dropdownCloseTimerRef.current = null;
            }, timeout);
        }
    }, [shouldShowDropdown, displayedDropdown]);

    useEffect(() => {
        return () => {
            if (dropdownCloseTimerRef.current) clearTimeout(dropdownCloseTimerRef.current);
        };
    }, []);

    const detectedBang = !activeBang ? parseBangFromQuery(searchQuery, customBangs) : null;
    const effectiveBang = activeBang || detectedBang?.bang || null;
    const effectiveQueryText = activeBang ? searchQuery.trim() : (detectedBang ? detectedBang.queryText : searchQuery.trim());

    useEffect(() => {
        if (!isOmniboxOpen) return undefined;
        setSelectedIndex(0);
        setSelectedOptionText(null);

        const trimmedQ = (searchQuery || '').trim();
        const isLocalPath = /^file:\/\//i.test(trimmedQ) || /^[a-zA-Z]:[\\/]/.test(trimmedQ) || /^(\/|~\/)/.test(trimmedQ);

        if (isTor || isIncognito || !trimmedQ || trimmedQ.startsWith('>') || isBangSuggestionMode || liveSearch === false) {
            setLiveSuggestions([]);
            if (!isLocalPath) setLocalSuggestions([]);
            if (liveSearch === false && !isLocalPath) return;
        }

        // Live Local Path Autocomplete
        if (isLocalPath && window.electronAPI?.autocompleteLocalPath) {
            setLiveSuggestions([]);
            window.electronAPI.autocompleteLocalPath(trimmedQ).then(matches => {
                setLocalSuggestions(matches || []);
            }).catch(() => {
                setLocalSuggestions([]);
            });
            return;
        } else {
            setLocalSuggestions([]);
        }
        
        // Clean up any stray script tags from previous suggestions
        const strayScripts = document.querySelectorAll('script[id^="googleSuggestCb_"]');
        strayScripts.forEach(el => el.remove());

        let activeCallback = null;
        let activeScript = null;

        // Debounce Google Suggestions API
        const timer = setTimeout(() => {
            const trimmedQ = searchQuery.trim();
            if (/^(https?:\/\/|file:\/\/|qbrowse:\/\/|[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}(\/.*)?$)/i.test(trimmedQ) || trimmedQ.length > 150) {
                setLiveSuggestions([]);
                return;
            }
            
            const callbackName = 'googleSuggestCb_' + Math.round(100000 * Math.random());
            activeCallback = callbackName;
            window[callbackName] = (data) => {
                try {
                    if (data && data[1]) {
                        setLiveSuggestions(data[1].slice(0, 12));
                    }
                } catch (err) {
                    console.warn('Error processing omnibox search suggestions:', err);
                } finally {
                    try { delete window[callbackName]; } catch (_) {}
                    const scriptEl = document.getElementById(callbackName);
                    if (scriptEl && scriptEl.parentNode) scriptEl.remove();
                }
            };
            
            const script = document.createElement('script');
            script.id = callbackName;
            script.src = `https://suggestqueries.google.com/complete/search?client=firefox&q=${encodeURIComponent(searchQuery)}&jsonp=${callbackName}`;
            script.onerror = () => {
                try { delete window[callbackName]; } catch (_) {}
                if (script.parentNode) script.remove();
            };
            activeScript = script;
            document.body.appendChild(script);
        }, 150);
        return () => {
            clearTimeout(timer);
            if (activeCallback) {
                // Keep a safe no-op stub so late in-flight network responses don't throw Uncaught ReferenceError
                window[activeCallback] = () => {
                    try { delete window[activeCallback]; } catch (_) {}
                };
                setTimeout(() => {
                    try { delete window[activeCallback]; } catch (_) {}
                }, 10000);
            }
            if (activeScript && activeScript.parentNode) {
                activeScript.remove();
            }
        };
    }, [isOmniboxOpen, searchQuery, isBangSuggestionMode, isTor, isIncognito, liveSearch]);

    // Debounced async Rust SQLite history search (non-blocking during typing)
    useEffect(() => {
        const trimmedQ = (searchQuery || '').trim();
        const isLocalPath = /^file:\/\//i.test(trimmedQ) || /^[a-zA-Z]:[\\/]/.test(trimmedQ) || /^(\/|~\/)/.test(trimmedQ);
        if (!isOmniboxOpen || isTor || isIncognito || trimmedQ.length < 2 || trimmedQ.startsWith('>') || isBangSuggestionMode || isLocalPath) {
            rustSearchReqIdRef.current += 1;
            setRustHistorySuggestions([]);
            return undefined;
        }
        if (typeof window === 'undefined' || typeof window.electronAPI?.rustSearchHistoryAsync !== 'function') {
            return undefined;
        }

        const q = trimmedQ.toLowerCase();
        const cleanQ = q.replace(/^https?:\/\//i, '').replace(/^www\./i, '');
        const reqId = ++rustSearchReqIdRef.current;

        const timer = setTimeout(() => {
            window.electronAPI.rustSearchHistoryAsync(q, cleanQ).then((res) => {
                if (rustSearchReqIdRef.current !== reqId) return;
                setRustHistorySuggestions(Array.isArray(res) ? res : []);
            }).catch(() => {
                if (rustSearchReqIdRef.current === reqId) setRustHistorySuggestions([]);
            });
        }, 70);

        return () => clearTimeout(timer);
    }, [isOmniboxOpen, searchQuery, isBangSuggestionMode, isTor, isIncognito]);

    useEffect(() => {
        if (!omniboxContainerRef.current) return;
        const selectedBtn = omniboxContainerRef.current.querySelector('[data-selected="true"]');
        if (selectedBtn) {
            selectedBtn.scrollIntoView({ block: 'nearest' });
        }
    }, [selectedIndex]);

    useEffect(() => {
        if (isOmniboxOpen) {
            setSelectedOptionText(null);
            originalQueryRef.current = useUIStore.getState().searchQuery || '';
            const webviews = document.querySelectorAll('webview');
            webviews.forEach(wv => {
                try { wv.blur(); } catch (err) {}
            });
            window.focus();
            const seedText = useUIStore.getState().omniboxSeedText;
            const placeCaretOrSelect = () => {
                const inp = searchInputRef.current;
                if (!inp) return;
                inp.focus();
                if (seedText !== null && seedText !== undefined) {
                    const len = inp.value.length;
                    inp.setSelectionRange(len, len);
                } else {
                    inp.select();
                }
            };
            if (seedText !== null && seedText !== undefined) {
                useUIStore.getState().consumeOmniboxSeed?.();
            }
            if (searchInputRef.current) {
                placeCaretOrSelect();
                setTimeout(placeCaretOrSelect, 50);
            }
        }
    }, [isOmniboxOpen]);

    const getSmartPredictions = useCallback((query) => {
        if (!query) return [];
        const q = query.toLowerCase();
        const cleanQ = q.replace(/^https?:\/\//i, '').replace(/^www\./i, '');
        const scheme = q.startsWith('http://') ? 'http://' : 'https://';

        const siteMatches = cleanQ 
            ? topSites
                .filter(site => site.startsWith(cleanQ))
                .map(site => ({ url: `${scheme}${site}`, title: `Go to ${scheme}${site}`, score: 100, visits: 10, lastVisit: Date.now() }))
            : [];

        const rawHistory = (isTor || isIncognito) ? [] : (Array.isArray(historyStoreData) ? historyStoreData : []);
        const historySource = rawHistory.length > 200 ? rawHistory.slice(0, 200) : rawHistory;

        const results = [...siteMatches];
        const now = Date.now();

        for (let i = 0; i < historySource.length; i++) {
            const item = historySource[i];
            if (!item || !item.url) continue;
            const itemUrl = item.url.toLowerCase();
            const itemTitle = (item.title || '').toLowerCase();
            if (
                itemUrl.includes(q) || 
                itemTitle.includes(q) || 
                (cleanQ && (itemUrl.includes(cleanQ) || itemTitle.includes(cleanQ)))
            ) {
                const cleanedTitle = (item.title || '')
                    .replace(/^Search [^:]+:\s*"?/i, '')
                    .replace(/"$/, '')
                    .trim() || item.title;
                const hoursSinceVisit = (now - (item.lastVisit || now)) / 3600000;
                const recencyBoost = Math.max(0, 24 - hoursSinceVisit) * 0.1;
                const score = (item.visits || 1) * (1 + recencyBoost);
                results.push({
                    ...item,
                    title: cleanedTitle,
                    score
                });
            }
        }

        results.sort((a, b) => b.score - a.score);
        return results.slice(0, 10);
    }, [isTor, isIncognito, historyStoreData]);

    const mathPrediction = useMemo(() => {
        if ((!isOmniboxOpen && !isOmniboxClosing) || smartCalc === false) return null;
        const q = searchQuery.trim();
        if (/^[-+]?[0-9.()]+(?:[\s+\-*/]+[0-9.()]+)+$/.test(q)) {
            const res = safeEvalMath(q);
            if (typeof res === 'number' && Number.isFinite(res)) {
                return { isMath: true, url: `= ${res}`, title: `Calculator: ${q}`, score: 10000 };
            }
        }
        return null;
    }, [isOmniboxOpen, isOmniboxClosing, searchQuery, smartCalc]);

    const aiPrediction = useMemo(() => {
        if (!isOmniboxOpen && !isOmniboxClosing) return null;
        const q = searchQuery.trim();
        if (q.startsWith('?')) {
            const queryText = q.slice(1).trim();
            return {
                isAI: true,
                query: queryText,
                title: `Ask Qu-AI (llama.cpp Gemma 4): "${queryText || 'Type your question...'}"`,
                score: 200000
            };
        }
        return null;
    }, [isOmniboxOpen, isOmniboxClosing, searchQuery]);

    const filteredPredictions = useMemo(() => {
        if (!isOmniboxOpen && !isOmniboxClosing) return [];
        const normalizeUrl = (u) => (u || '').trim().toLowerCase().replace(/\/$/, '');
        const normalizeTitle = (tStr) => (tStr || '').replace(/^Search [^:]+:\s*"?/i, '').replace(/"$/, '').trim().toLowerCase();

        const basePredictions = getSmartPredictions(searchQuery);
        const apiPredictions = liveSuggestions.map(s => ({
            url: effectiveBang ? buildBangSearchUrl(effectiveBang, s) : parseUrlInput(s, null, customBangs),
            title: s,
            score: 50,
            isSearch: true,
            bang: effectiveBang
        }));
        
        const merged = [];
        const seenMergedUrls = new Set();
        const seenMergedTitles = new Set();
        [...basePredictions, ...rustHistorySuggestions, ...apiPredictions].forEach(p => {
            const normU = normalizeUrl(p.url);
            const normT = normalizeTitle(p.title);
            if ((normU && seenMergedUrls.has(normU)) || (normT && seenMergedTitles.has(normT))) return;
            if (normU) seenMergedUrls.add(normU);
            if (normT) seenMergedTitles.add(normT);
            merged.push(p);
        });

        const parsedInput = parseUrlInput(searchQuery, activeBang, customBangs);
        const allEngines = getAllSearchEngines(customSearchEngines);
        const isSearchEngineUrl = !!effectiveBang || !!keywordEngineMatch ||
                                  allEngines.some(e => {
                                      try {
                                          const host = new URL(e.url.replace(/%s/g, '').replace(/\{q\}/g, '')).host;
                                          return parsedInput.includes(host);
                                      } catch {
                                          return false;
                                      }
                                  }) ||
                                  parsedInput.includes('duckduckgogg42xjoc72x3sjasowoarfbgcmvfimaftt6twagswzczad.onion');
        const isDirectUrl = parsedInput && !isSearchEngineUrl;
        const isLocalInput = parsedInput && parsedInput.startsWith('file://');
        const directUrlPrediction = isDirectUrl ? { 
            url: parsedInput, 
            title: isLocalInput ? `Open ${parsedInput.endsWith('/') || parsedInput.endsWith('\\') ? 'Folder' : 'File'}: ${searchQuery}` : `Go to ${parsedInput}`, 
            score: 100000,
            isLocalFile: isLocalInput,
            isDirectory: parsedInput.endsWith('/') || parsedInput.endsWith('\\')
        } : null;

        const searchPrediction = (!isDirectUrl && (effectiveQueryText.length > 0 || effectiveBang || keywordEngineMatch)) ? [{
            url: effectiveBang 
                ? buildBangSearchUrl(effectiveBang, effectiveQueryText) 
                : (keywordEngineMatch 
                    ? buildSearchEngineUrl(keywordEngineMatch.engine, keywordEngineMatch.queryText, customSearchEngines, isTor) 
                    : parsedInput),
            title: effectiveBang 
                ? (effectiveQueryText ? `Search ${effectiveBang.name}: "${effectiveQueryText}"` : `Go to ${effectiveBang.name}`) 
                : (keywordEngineMatch 
                    ? `Search ${keywordEngineMatch.engine.name}: "${keywordEngineMatch.queryText}"`
                    : `Search ${currentEngineName}: "${searchQuery.trim()}"`),
            score: 150000,
            isSearch: true,
            bang: effectiveBang
        }] : [];

        const localPredictions = localSuggestions.map(match => ({
            url: match.url,
            title: match.name,
            subtitle: match.path,
            rawPath: match.path,
            score: 300000,
            isLocalFile: true,
            isDirectory: match.isDirectory,
            extension: match.extension
        }));

        let rawFinalPredictions = [
            ...localPredictions,
            ...(aiPrediction 
                ? [aiPrediction, ...merged] 
                : mathPrediction 
                    ? [mathPrediction, ...merged] 
                    : [...searchPrediction, ...merged])
        ];

        if (directUrlPrediction && !aiPrediction && !localPredictions.some(p => normalizeUrl(p.url) === normalizeUrl(directUrlPrediction.url))) {
            rawFinalPredictions = [directUrlPrediction, ...rawFinalPredictions];
        }

        const finalPredictions = [];
        const seenFinalUrls = new Set();
        const seenFinalTitles = new Set();
        rawFinalPredictions.forEach(p => {
            if (!p) return;
            const normU = normalizeUrl(p.url);
            const normT = normalizeTitle(p.title);
            if ((normU && seenFinalUrls.has(normU)) || (normT && seenFinalTitles.has(normT))) return;
            if (normU) seenFinalUrls.add(normU);
            if (normT) seenFinalTitles.add(normT);
            finalPredictions.push(p);
        });

        return finalPredictions.slice(0, 18);
    }, [isOmniboxOpen, isOmniboxClosing, searchQuery, activeBang, effectiveBang, effectiveQueryText, customBangs, customSearchEngines, keywordEngineMatch, currentEngineName, isTor, getSmartPredictions, rustHistorySuggestions, liveSuggestions, localSuggestions, aiPrediction, mathPrediction]);

    const isCommandMode = searchQuery.startsWith('>');
    const commandQuery = searchQuery.slice(1).trim().toLowerCase();
    const filteredCommands = useMemo(() => {
        if ((!isOmniboxOpen && !isOmniboxClosing) || !isCommandMode) return [];
        const localizedCommands = availableCommands.map(c => ({
            ...c,
            defaultTitle: c.title,
            title: t(`chrome.cmd_${c.id}`, null, c.title)
        }));
        return localizedCommands.filter(c =>
            c.cmd.includes(commandQuery) ||
            c.title.toLowerCase().includes(commandQuery) ||
            c.defaultTitle.toLowerCase().includes(commandQuery)
        );
    }, [isOmniboxOpen, isOmniboxClosing, isCommandMode, commandQuery, t]);

    const handleExecuteCommand = async (cmdId) => {
        const tabStore = useTabStore.getState();
        const uiStore = useUIStore.getState();
        const activeSpace = tabStore.activeSpace;
        const spaceTabs = activeSpace === 'personal' 
            ? tabStore.privateTabs 
            : (activeSpace === 'work' 
                ? tabStore.workTabs 
                : (activeSpace === 'tor' ? (tabStore.torTabs || []) : tabStore.ghostTabs));

        switch (cmdId) {
            case 'ls':
            case 'tab_map':
                openTabMap();
                showToast(t('chrome.toastCmdTabMap', null, 'Terminal: Tab Map activated'));
                break;

            case 'clear':
                useHistoryStore.getState().clearHistory();
                if (window.electronAPI && window.electronAPI.clearAllData) {
                    window.electronAPI.clearAllData({ cache: true, storage: false, cookies: false }).catch(() => {});
                }
                showToast(t('chrome.toastCmdClear', null, 'Terminal: History & browser cache cleared!'));
                break;

            case 'top':
            case 'tasks':
            case 'resources':
            case 'ps': {
                closeOmnibox();
                uiStore.openModal('tasks');
                showToast(t('chrome.toastCmdTasks', null, 'Terminal: Resource & Task Manager opened'));
                break;
            }

            case 'kill':
            case 'close': {
                const activeTab = spaceTabs.find(t => t.active);
                if (activeTab) {
                    tabStore.handleCloseTab(activeTab.id);
                    showToast(t('chrome.toastCmdKill', null, 'Terminal: Active tab closed'));
                }
                break;
            }

            case 'new':
                tabStore.handleNewTab();
                showToast(t('chrome.toastCmdNew', null, 'Terminal: New tab opened'));
                break;

            case 'reload':
                uiStore.refresh();
                showToast(t('chrome.toastCmdReload', null, 'Terminal: Reloading tab...'));
                break;

            case 'find':
                uiStore.setIsFindOpen(true);
                showToast(t('chrome.toastCmdFind', null, 'Find in page opened'));
                break;

            case 'print':
                closeOmnibox();
                uiStore.printActivePage();
                break;

            case 'pdf':
                closeOmnibox();
                uiStore.saveActivePageAsPDF();
                break;

            case 'screenshot':
                closeOmnibox();
                uiStore.setIsScreenshotBarOpen(true);
                break;

            case 'snip':
                closeOmnibox();
                setTimeout(() => {
                    uiStore.setIsSnippingMode(true);
                }, 50);
                break;

            case 'reader':
                closeOmnibox();
                uiStore.toggleReaderMode();
                break;

            case 'hide':
                closeOmnibox();
                uiStore.toggleElementEraser(true);
                break;

            case 'mute':
            case 'unmute': {
                const isMuting = cmdId === 'mute';
                const muteAll = (list, setList) => setList(list.map(t => ({ ...t, isMuted: isMuting })));
                muteAll(tabStore.privateTabs, tabStore.setPrivateTabs); 
                muteAll(tabStore.workTabs, tabStore.setWorkTabs); 
                muteAll(tabStore.ghostTabs, tabStore.setGhostTabs);
                muteAll(tabStore.torTabs || [], tabStore.setTorTabs);
                if (window.qbrowseWebviews) {
                    Object.values(window.qbrowseWebviews).forEach(wv => {
                        if (wv && typeof wv.setAudioMuted === 'function') {
                            try { wv.setAudioMuted(isMuting); } catch(e) {}
                        }
                    });
                }
                showToast(isMuting ? t('chrome.toastCmdMute', null, 'Terminal: All tabs muted') : t('chrome.toastCmdUnmute', null, 'Terminal: All tabs unmuted'));
                break;
            }

            case 'sleep': {
                let count = 0;
                const suspendList = (tabs, setTabs) => {
                    const updated = tabs.map(t => {
                        if (!t.active && !t.suspended && t.url && t.url !== 'about:blank') {
                            count++;
                            return { ...t, suspended: true };
                        }
                        return t;
                    });
                    setTabs(updated);
                };
                suspendList(tabStore.privateTabs, tabStore.setPrivateTabs);
                suspendList(tabStore.workTabs, tabStore.setWorkTabs);
                suspendList(tabStore.ghostTabs, tabStore.setGhostTabs);
                suspendList(tabStore.torTabs || [], tabStore.setTorTabs);
                showToast(t(
                    selectPluralForm(count, resolvedLanguage, 'chrome.toastCmdSleepOne', 'chrome.toastCmdSleepFew', 'chrome.toastCmdSleepMany'),
                    { count },
                    `Terminal: Suspended ${count} background tab${count === 1 ? '' : 's'} (Freed RAM)`
                ));
                break;
            }

            case 'wake': {
                let count = 0;
                const wakeList = (tabs, setTabs) => {
                    const updated = tabs.map(t => {
                        if (t.suspended) {
                            count++;
                            return { ...t, suspended: false };
                        }
                        return t;
                    });
                    setTabs(updated);
                };
                wakeList(tabStore.privateTabs, tabStore.setPrivateTabs);
                wakeList(tabStore.workTabs, tabStore.setWorkTabs);
                wakeList(tabStore.ghostTabs, tabStore.setGhostTabs);
                wakeList(tabStore.torTabs || [], tabStore.setTorTabs);
                showToast(t(
                    selectPluralForm(count, resolvedLanguage, 'chrome.toastCmdWakeOne', 'chrome.toastCmdWakeFew', 'chrome.toastCmdWakeMany'),
                    { count },
                    `Terminal: Woke ${count} suspended tab${count === 1 ? '' : 's'}`
                ));
                break;
            }

            case 'dark':
                setIsForceDark(true);
                showToast(t('chrome.toastCmdDark', null, 'Terminal: Smart Dark Mode enabled'));
                break;

            case 'light':
                setIsForceDark(false);
                showToast(t('chrome.toastCmdLight', null, 'Terminal: Smart Dark Mode disabled'));
                break;

            case 'zen': {
                const nextHidden = !uiStore.isSidebarHidden;
                uiStore.setIsSidebarHidden(nextHidden);
                showToast(nextHidden ? t('chrome.toastCmdZenOn', null, 'Terminal: Zen Mode activated (Sidebar hidden)') : t('chrome.toastCmdZenOff', null, 'Terminal: Zen Mode deactivated (Sidebar visible)'));
                break;
            }

            case 'tool_hub': {
                const nextOpen = !uiStore.isRightPanelOpen;
                uiStore.setIsRightPanelOpen(nextOpen);
                if (nextOpen) uiStore.setRightPanelTab('ai');
                showToast(nextOpen ? t('chrome.toastCmdToolHubOpen', null, 'Terminal: Tool Hub opened') : t('chrome.toastCmdToolHubClose', null, 'Terminal: Tool Hub closed'));
                break;
            }

            case 'split':
                uiStore.toggleSplitView();
                break;

            case 'settings':
                uiStore.openModal('settings');
                showToast(t('chrome.toastCmdSettings', null, 'Terminal: Settings opened'));
                break;

            case 'history':
                uiStore.openModal('history');
                showToast(t('chrome.toastCmdHistory', null, 'Terminal: History opened'));
                break;

            case 'downloads':
                uiStore.setIsRightPanelOpen(true);
                uiStore.setRightPanelTab('downloads');
                showToast(t('chrome.toastCmdDownloads', null, 'Terminal: Downloads opened'));
                break;

            case 'fullscreen': {
                const nextFull = !uiStore.isFullscreen;
                if (window.electronAPI && window.electronAPI.setFullscreen) {
                    window.electronAPI.setFullscreen(nextFull);
                }
                uiStore.setIsFullscreen(nextFull);
                showToast(nextFull ? t('chrome.toastCmdFullscreenOn', null, 'Terminal: Fullscreen enabled') : t('chrome.toastCmdFullscreenOff', null, 'Terminal: Fullscreen exited'));
                break;
            }

            case 'vault':
                uiStore.togglePopover('vault');
                showToast(t('chrome.toastCmdVault', null, 'Terminal: QVault opened'));
                break;

            case 'profiles':
            case 'profile':
                uiStore.openPopover('userProfile');
                showToast(t('chrome.toastCmdProfiles', null, 'Terminal: Profiles & Cloud Sync opened'));
                break;

            case 'tor': {
                useTorStore.getState().toggleTorEnabled();
                break;
            }

            case 'newnym': {
                useTorStore.getState().newCircuit();
                showToast(t('chrome.toastCmdNewnym', null, 'Terminal: Requesting new Tor identity...'));
                break;
            }

            case 'circuit':
                uiStore.openPopover('tor');
                showToast(t('chrome.toastCmdCircuit', null, 'Terminal: Tor Circuit HUD opened'));
                break;

            case 'apps':
                uiStore.openSettings('apps');
                break;

            case 'install_pwa': {
                const activeTab = spaceTabs.find(t => t.active);
                const pageUrl = activeTab?.url || '';
                if (!/^https?:\/\//i.test(pageUrl)) {
                    showToast('Open a website to install it as a desktop app');
                    break;
                }
                const pwaStore = usePwaStore.getState();
                const existing = pwaStore.findInstalledForUrl?.(pageUrl);
                if (existing) {
                    pwaStore.launchPwa(existing.id);
                } else {
                    let origin = '';
                    let fallbackName = pageUrl;
                    try {
                        const u = new URL(pageUrl);
                        origin = u.origin;
                        fallbackName = activeTab?.title || u.hostname.replace(/^www\./i, '');
                    } catch { /* ignore */ }
                    pwaStore.openInstallModal(activeTab?.pwaManifest || {
                        name: fallbackName,
                        shortName: fallbackName,
                        startUrl: pageUrl,
                        origin,
                        scope: origin ? `${origin}/` : pageUrl,
                        iconUrl: origin ? `https://www.google.com/s2/favicons?domain=${encodeURIComponent(new URL(origin).hostname)}&sz=128` : ''
                    });
                }
                break;
            }

            case 'send_tab':
                useSyncStore.getState().sendTabToDevices();
                break;

            case 'sync':
                useSyncStore.getState().syncNow({ silent: false }).catch(() => {});
                break;

            case 'pip': {
                const activeTab = spaceTabs.find(t => t.active);
                const wv = activeTab ? document.querySelector(`webview#webview-${activeTab.id}`) : null;
                if (wv && typeof wv.executeJavaScript === 'function') {
                    wv.executeJavaScript(`(() => {
                        if (document.pictureInPictureElement) { document.exitPictureInPicture().catch(()=>{}); return 'exit'; }
                        const vids = Array.from(document.querySelectorAll('video')).filter(v => v.readyState >= 2 && !v.disablePictureInPicture);
                        vids.sort((a, b) => (b.getBoundingClientRect().width * b.getBoundingClientRect().height) - (a.getBoundingClientRect().width * a.getBoundingClientRect().height));
                        if (vids[0] && typeof vids[0].requestPictureInPicture === 'function') { vids[0].requestPictureInPicture().catch(()=>{}); return 'ok'; }
                        return 'none';
                    })()`).then((res) => {
                        if (res === 'none') showToast('No video available for Picture-in-Picture');
                    }).catch(() => {});
                } else {
                    showToast('No active video page found');
                }
                break;
            }

            case 'read_aloud':
                uiStore.openReadAloud?.();
                break;

            case 'recolor': {
                const activeTab = spaceTabs.find(t => t.active);
                if (!activeTab?.url || !/^https?:\/\//i.test(activeTab.url)) {
                    showToast('Open a website first to use Site Colors Studio');
                } else {
                    uiStore.toggleSiteRecolor?.(true);
                }
                break;
            }

            case 'devices':
                uiStore.openUserProfileTab?.('tabs');
                break;

            case 'perf':
                uiStore.cyclePerformanceMode?.();
                break;

            case 'reset_zoom':
                uiStore.resetZoom?.();
                break;

            case 'space_personal':
                tabStore.setActiveSpace('personal');
                break;

            case 'space_work':
                tabStore.setActiveSpace('work');
                break;

            case 'space_ghost':
                tabStore.setActiveSpace('ghost');
                break;

            case 'space_tor':
                tabStore.setActiveSpace('tor');
                break;

            default:
                break;
        }
        handleCloseOmnibox(true);
    };

    const handleCloseOmnibox = (navigated = false) => {
        clearActiveBang();
        closeOmnibox();
        if (!navigated) {
            const cleanupTabs = (list) => {
                const activeTab = list.find(t => t.active);
                if (activeTab && activeTab.url === '' && list.length > 1) {
                    useTabStore.getState().handleCloseTab(activeTab.id);
                }
            };

            if (activeSpace === 'personal') cleanupTabs(privateTabs);
            else if (activeSpace === 'work') cleanupTabs(workTabs);
            else if (activeSpace === 'tor') cleanupTabs(torTabs);
            else cleanupTabs(ghostTabs);
        }
    };

    const handleSelectPrediction = (pred) => {
        if (pred.isAI) {
            useUIStore.getState().setIsRightPanelOpen(true);
            useUIStore.getState().setRightPanelTab('ai');
            if (pred.query) {
                useAIStore.getState().sendChatMessage(pred.query, useUIStore.getState().currentUrl);
            }
            handleCloseOmnibox(true);
            return;
        }

        if (pred.isMath) {
            const mathValue = pred.url.replace('= ', '');
            navigator.clipboard.writeText(mathValue);
            showToast(t('chrome.toastCopiedValue', { value: mathValue }, `Copied to clipboard: ${mathValue}`));
            handleCloseOmnibox(false);
        } else if (pred.isLocalFile || (pred.url && pred.url.startsWith('file://'))) {
            useTabStore.getState().openLocalFiles([pred.url]);
            handleCloseOmnibox(true);
        } else {
            const targetUrl = pred.url;

            // Direct internal URL interception to trigger native modals and views
            if (targetUrl) {
                const norm = targetUrl.toLowerCase();
                if (norm.startsWith('qbrowse://settings') || norm.startsWith('chrome://settings')) {
                    const sub = targetUrl.split('settings/')[1] || targetUrl.split('settings#')[1] || 'appearance';
                    useUIStore.getState().openSettings(sub);
                    handleCloseOmnibox(true);
                    return;
                }
                if (norm.startsWith('qbrowse://history') || norm.startsWith('chrome://history')) {
                    useUIStore.getState().openModal('history');
                    handleCloseOmnibox(true);
                    return;
                }
                if (norm.startsWith('qbrowse://cookies')) {
                    useUIStore.getState().openModal('cookies');
                    handleCloseOmnibox(true);
                    return;
                }
                if (norm.startsWith('qbrowse://resources') || norm.startsWith('qbrowse://taskmanager')) {
                    useUIStore.getState().openModal('resources');
                    handleCloseOmnibox(true);
                    return;
                }
                if (norm.startsWith('qbrowse://downloads') || norm.startsWith('chrome://downloads')) {
                    useUIStore.getState().setIsToolHubOpen(true);
                    handleCloseOmnibox(true);
                    return;
                }
            }

            const cleanTitle = pred.isSearch
                ? ((pred.title || '').replace(/^Search [^:]+:\s*"?/i, '').replace(/"$/, '').trim() || effectiveQueryText || searchQuery.trim())
                : pred.title;

            setCurrentUrl(targetUrl);

            const isSplit = useUIStore.getState().isSplitView;
            const focusedPane = useUIStore.getState().focusedPane;
            const splitRightTabId = useUIStore.getState().splitRightTabId;

            const currentTabs = activeSpace === 'personal' ? privateTabs : (activeSpace === 'work' ? workTabs : (activeSpace === 'tor' ? torTabs : ghostTabs));
            let targetTab = null;

            if (isSplit && focusedPane === 'right' && splitRightTabId) {
                targetTab = currentTabs.find(t => t.id === splitRightTabId);
            }
            if (!targetTab) {
                targetTab = currentTabs.find(t => t.active);
            }

            if (targetTab && !searchInNewTab) {
                useTabStore.getState().handleNavigateTab(targetTab.id, targetUrl, cleanTitle);
            } else {
                useTabStore.getState().handleNewTab(targetUrl);
            }

            if (activeSpace === 'tor') {
                const torStatus = useTorStore.getState().status;
                if (torStatus !== 'connected' && torStatus !== 'starting' && torStatus !== 'downloading') {
                    useTorStore.getState().startTor();
                }
            }
            handleCloseOmnibox(true);
        }
    };

    const handleInputChange = (e) => {
        const val = e.target.value;
        setSelectedOptionText(null);
        originalQueryRef.current = val;
        // Check if user completed a bang trigger with a space, e.g. "!yt " or "@github "
        if (!activeBang && (val.startsWith('!') || val.startsWith('@')) && val.includes(' ')) {
            const spaceIdx = val.indexOf(' ');
            const trigger = val.slice(0, spaceIdx).trim();
            const remainder = val.slice(spaceIdx + 1);
            const matchedBang = findBangByTrigger(trigger, customBangs) || findBangByKeywordOrTrigger(trigger, customBangs, customSearchEngines);
            if (matchedBang) {
                setActiveBang(matchedBang);
                setSearchQuery(remainder);
                originalQueryRef.current = remainder;
                return;
            }
        }
        setSearchQuery(val);
    };

    const handleOptionMouseMove = (i, e) => {
        if (Math.abs(e.clientX - lastMousePosRef.current.x) > 3 || Math.abs(e.clientY - lastMousePosRef.current.y) > 3) {
            lastMousePosRef.current = { x: e.clientX, y: e.clientY };
            if (selectedIndex !== i) {
                setSelectedIndex(i);
            }
        }
    };

    const navigateOptions = (direction) => {
        const max = isCommandMode 
            ? filteredCommands.length 
            : (isBangSuggestionMode ? bangSuggestions.length : filteredPredictions.length);

        if (max <= 0) return;

        // Circular wrap-around navigation
        const nextIndex = (selectedIndex + direction + max) % max;
        setSelectedIndex(nextIndex);

        // Determine preview text to show in Omnibox input
        let previewText = null;
        if (isCommandMode) {
            const cmd = filteredCommands[nextIndex];
            if (cmd) {
                previewText = '> ' + cmd.cmd;
            }
        } else if (isBangSuggestionMode) {
            const bang = bangSuggestions[nextIndex];
            if (bang) {
                previewText = bang.bangs?.[0] || `!${bang.prefix}`;
            }
        } else {
            const pred = filteredPredictions[nextIndex];
            if (pred) {
                if (pred.isLocalFile) {
                    previewText = getCompletedSuggestionText(pred, searchQuery);
                } else if (nextIndex === 0 && originalQueryRef.current && pred.isSearch) {
                    previewText = originalQueryRef.current;
                } else if (pred.isSearch) {
                    const cleanText = pred.title.replace(/^Search [^:]+:\s*"?/, '').replace(/"?$/, '');
                    previewText = cleanText || originalQueryRef.current;
                } else if (pred.url && !pred.url.startsWith('https://www.google.com/search') && !pred.url.startsWith('https://duckduckgo.com') && !pred.url.startsWith('https://www.bing.com') && !pred.url.startsWith('https://search.brave.com') && !pred.url.startsWith('https://www.ecosia.org')) {
                    previewText = pred.url;
                } else {
                    previewText = pred.title;
                }
            }
        }

        setSelectedOptionText(previewText);
    };

    const handleOmniboxKeyDown = (e) => {
        if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            setSelectedOptionText(null);
            setSelectedIndex(0);
            clearActiveBang();
            handleCloseOmnibox(false);
            return;
        } else if (e.key === 'Backspace' && searchQuery === '' && activeBang) {
            e.preventDefault();
            const trigger = activeBang.bangs?.[0] || `!${activeBang.prefix}`;
            clearActiveBang();
            setSelectedOptionText(null);
            setSearchQuery(trigger);
            originalQueryRef.current = trigger;
        } else if (e.key === 'Tab' && !e.ctrlKey && !e.metaKey && !e.altKey) {
            e.preventDefault();
            if (!activeBang && !isCommandMode) {
                const trimmedInput = searchQuery.trim();
                const matchedBang = !trimmedInput.includes(' ')
                    ? findBangByKeywordOrTrigger(trimmedInput, customBangs, customSearchEngines)
                    : null;
                if (matchedBang && (!isBangSuggestionMode || selectedOptionText === null)) {
                    setActiveBang(matchedBang);
                    setSelectedOptionText(null);
                    setSearchQuery('');
                    originalQueryRef.current = '';
                    return;
                }
            }
            if (isBangSuggestionMode && bangSuggestions.length > 0) {
                const target = bangSuggestions[selectedIndex] || bangSuggestions[0];
                if (target) {
                    setActiveBang(target);
                    setSelectedOptionText(null);
                    setSearchQuery('');
                    originalQueryRef.current = '';
                }
            } else if (!isCommandMode && filteredPredictions.length > 0) {
                const target = filteredPredictions[selectedIndex] || filteredPredictions[0];
                if (target) {
                    const text = getCompletedSuggestionText(target, searchQuery);
                    originalQueryRef.current = text;
                    setSelectedOptionText(null);
                    setSearchQuery(text);
                }
            }
        } else if (e.key === 'ArrowDown') {
            e.preventDefault();
            navigateOptions(1);
        } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            navigateOptions(-1);
        } else if (e.key === 'ArrowRight' && searchInputRef.current) {
            const input = searchInputRef.current;
            const currentVal = input.value;
            if (input.selectionStart === currentVal.length && !isCommandMode && !isBangSuggestionMode && filteredPredictions.length > 0) {
                const target = filteredPredictions[selectedIndex];
                if (target) {
                    const text = getCompletedSuggestionText(target, currentVal);
                    if (text && text.toLowerCase().startsWith(currentVal.toLowerCase()) && text !== currentVal) {
                        e.preventDefault();
                        originalQueryRef.current = text;
                        setSelectedOptionText(null);
                        setSearchQuery(text);
                    }
                }
            }
        } else if (e.key === 'Enter') {
            e.preventDefault();
            if (isCommandMode && filteredCommands.length > 0) {
                handleExecuteCommand(filteredCommands[selectedIndex]?.id || filteredCommands[0].id);
            } else if (isBangSuggestionMode && bangSuggestions.length > 0 && !searchQuery.includes(' ')) {
                const target = bangSuggestions[selectedIndex] || bangSuggestions[0];
                if (target) {
                    setActiveBang(target);
                    setSelectedOptionText(null);
                    setSearchQuery('');
                }
            } else if (!isCommandMode) {
                if (filteredPredictions.length > 0) {
                    handleSelectPrediction(filteredPredictions[selectedIndex] || filteredPredictions[0]);
                } else if (searchQuery.trim().length > 0 || activeBang) {
                    const val = selectedOptionText !== null ? selectedOptionText : (searchInputRef.current?.value || searchQuery);
                    const url = parseUrlInput(val, activeBang, customBangs);
                    const title = val.trim();
                    handleSelectPrediction({ url, title, isSearch: true });
                }
            }
        }
    };

    handleOmniboxKeyDownRef.current = handleOmniboxKeyDown;

    useEffect(() => {
        if (!isOmniboxOpen) return undefined;
        const handleWindowKeyDown = (e) => {
            if (e.target === searchInputRef.current) return;
            if (e.key === 'Tab' && (e.ctrlKey || e.metaKey || e.altKey)) return;
            if (['ArrowDown', 'ArrowUp', 'Enter', 'Escape', 'Tab'].includes(e.key)) {
                handleOmniboxKeyDownRef.current?.(e);
            }
        };
        window.addEventListener('keydown', handleWindowKeyDown);
        return () => window.removeEventListener('keydown', handleWindowKeyDown);
    }, [isOmniboxOpen]);

    if (!isOmniboxOpen && !isOmniboxClosing) return null;

    return (
        <div id="omnibox-overlay" className={`fixed inset-0 z-[10000] flex items-start justify-center pt-[23vh] ${isBright ? 'bg-black/25 backdrop-blur-md' : 'bg-black/50 backdrop-blur-md'} transition-opacity duration-200 ${isOmniboxClosing ? 'opacity-0' : 'opacity-100'}`} onClick={() => handleCloseOmnibox(false)}>
            <div 
                id="omnibox-palette"
                className="w-full max-w-[720px] mx-4 flex flex-col relative" 
                onClick={e => { e.stopPropagation(); searchInputRef.current?.focus(); }} 
                onKeyDown={handleOmniboxKeyDown}
            >

                <div 
                    id="omnibox-card"
                    onMouseEnter={() => setIsCardHovered(true)}
                    onMouseLeave={() => setIsCardHovered(false)}
                    className={`w-full rounded-[2rem] p-5 flex items-center gap-4 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] relative z-10 overflow-hidden ${
                        isOmniboxClosing ? 'animate-pop-out' : 'animate-pop-in'
                    } ${
                        isBright
                            ? 'bg-white/70 backdrop-blur-3xl border border-black/[0.06] hover:border-accent/50 text-zinc-900 shadow-[0_20px_60px_rgba(0,0,0,0.08)]'
                            : 'bg-[#0c0d14]/90 backdrop-blur-3xl border border-white/10 hover:border-accent/50 text-white shadow-[0_25px_80px_rgba(0,0,0,0.85)]'
                    } ${
                        isCommandMode ? (isBright ? 'border-yellow-500/50' : 'border-yellow-500/30') : ''
                    }`}
                    style={{
                        boxShadow: isCommandMode 
                            ? (isBright 
                                ? '0 20px 60px -10px rgba(234, 179, 8, 0.25), 0 10px 25px -5px rgba(0, 0, 0, 0.08)'
                                : '0 0 35px -5px rgba(234, 179, 8, 0.2), 0 25px 70px -15px rgba(0, 0, 0, 0.8), inset 0 1px 0 0 rgba(255, 255, 255, 0.08)')
                            : isTor 
                                ? (isCardHovered 
                                    ? '0 0 45px rgba(168, 85, 247, 0.4), 0 25px 70px -15px rgba(0, 0, 0, 0.8), inset 0 1px 0 0 rgba(255, 255, 255, 0.12)' 
                                    : '0 0 35px -5px rgba(168, 85, 247, 0.25), 0 25px 70px -15px rgba(0, 0, 0, 0.8), inset 0 1px 0 0 rgba(255, 255, 255, 0.08)')
                                : isBright
                                    ? (activeBang 
                                        ? `0 20px 60px -10px ${activeBang.color}25, 0 8px 24px -4px rgba(0, 0, 0, 0.08)`
                                        : (isCardHovered 
                                            ? '0 0 35px var(--accent-30), 0 10px 30px var(--accent-20), 0 20px 60px rgba(0,0,0,0.1)' 
                                            : '0 0 25px -4px var(--accent-20), 0 20px 60px rgba(0,0,0,0.1), 0 8px 24px rgba(0,0,0,0.04)'))
                                    : (activeBang 
                                        ? `0 0 35px -5px ${activeBang.color}25, 0 25px 70px -15px rgba(0, 0, 0, 0.8), inset 0 1px 0 0 rgba(255, 255, 255, 0.08)`
                                        : (isCardHovered 
                                            ? '0 0 45px var(--accent-40), 0 15px 40px var(--accent-20), 0 25px 80px rgba(0,0,0,0.85), inset 0 1px 0 0 rgba(255, 255, 255, 0.12)' 
                                            : '0 0 35px -5px var(--accent-30), 0 25px 80px rgba(0,0,0,0.85), inset 0 1px 0 0 rgba(255, 255, 255, 0.06)'))
                    }}
                >
                    <div className="w-6 h-6 flex items-center justify-center flex-shrink-0">
                        <OmniboxLeadingIcon
                            inputValue={selectedOptionText !== null ? selectedOptionText : searchQuery}
                            isCommandMode={isCommandMode}
                            activeBang={activeBang}
                            detectedBang={effectiveBang}
                            searchEngineId={searchEngine}
                            searchEngineName={currentEngineName}
                            isTor={isTor}
                            size={20}
                        />
                    </div>

                    {/* Active Bang Badge Chip */}
                    {activeBang && (
                        <div 
                            className="flex items-center gap-1.5 px-3 py-1 rounded-xl text-xs font-bold border shadow-sm select-none flex-shrink-0 animate-pop-in"
                            style={{ 
                                backgroundColor: `${activeBang.color}20`, 
                                borderColor: `${activeBang.color}40`, 
                                color: activeBang.color 
                            }}
                        >
                            <span>{activeBang.name}</span>
                            <button 
                                type="button" 
                                onClick={(e) => {
                                    e.stopPropagation();
                                    clearActiveBang();
                                    searchInputRef.current?.focus();
                                }}
                                className={`p-0.5 rounded-full transition ml-0.5 cursor-pointer ${
                                    isBright ? 'hover:bg-black/10 text-zinc-500 hover:text-zinc-800' : 'hover:bg-white/20 text-white/70 hover:text-white'
                                }`}
                                title={t('chrome.omniboxRemoveEngine', null, 'Remove engine filter (Backspace)')}
                            >
                                <X size={12} />
                            </button>
                        </div>
                    )}

                    <input
                        ref={searchInputRef}
                        id="omnibox-search-input"
                        data-testid="omnibox-input"
                        type="text"
                        value={selectedOptionText !== null ? selectedOptionText : searchQuery}
                        onChange={handleInputChange}
                        onKeyDown={handleOmniboxKeyDown}

                        placeholder={
                            isCommandMode 
                                ? t('chrome.omniboxPlaceholderCommand', null, 'Type a browser command...') 
                                : activeBang 
                                    ? t('chrome.omniboxPlaceholderBang', { engine: activeBang.name }, `Search ${activeBang.name} directly...`) 
                                    : isTor
                                        ? t('chrome.omniboxPlaceholderTor', null, 'Search the web via Tor, enter .onion address...')
                                        : t('chrome.omniboxPlaceholderDefault', null, 'Search the web, or type a command...')
                        }
                        className={`flex-1 min-w-0 bg-transparent border-none text-base md:text-lg font-normal focus:outline-none focus:ring-0 transition-all duration-300 ${
                            isCommandMode 
                                ? (isBright ? 'font-mono text-yellow-600 tracking-wide font-normal' : 'font-mono text-yellow-400 tracking-wide font-normal') 
                                : (isBright ? 'text-zinc-900 placeholder-zinc-500 font-normal' : 'text-white placeholder-white/30 font-normal')
                        }`}
                        spellCheck="false"
                    />

                    <div className="flex items-center gap-1.5 flex-shrink-0 select-none">
                        <div className={`flex items-center gap-1 px-2.5 py-1 rounded-xl border text-xs font-medium transition-colors ${
                            isBright ? 'bg-black/[0.03] border-black/[0.06] text-zinc-700' : 'bg-white/5 border-white/10 text-white/50'
                        }`}>
                            <span className="text-[11px] font-mono leading-none">↵</span>
                            <span className="text-[10px] font-semibold uppercase tracking-wider">Ent</span>
                        </div>
                        <div className={`flex items-center gap-1 px-2.5 py-1 rounded-xl border text-xs font-medium transition-colors ${
                            isBright ? 'bg-black/[0.03] border-black/[0.06] text-zinc-700' : 'bg-white/5 border-white/10 text-white/50'
                        }`}>
                            <span className="text-[10px] font-semibold uppercase tracking-wider">Esc</span>
                        </div>
                    </div>
                </div>

                {(shouldShowDropdown || displayedDropdown) && (
                    <OmniboxSuggestionsDropdown
                        dropdownRef={omniboxContainerRef}
                        isClosing={isDropdownClosing || isOmniboxClosing}
                        className="mt-2"
                        isCommandMode={isCommandMode}
                        commandQuery={commandQuery}
                        filteredCommands={filteredCommands}
                        isBangSuggestionMode={isBangSuggestionMode}
                        bangSuggestions={bangSuggestions}
                        filteredPredictions={filteredPredictions}
                        selectedIndex={selectedIndex}
                        searchQuery={searchQuery}
                        onSelectCommand={handleExecuteCommand}
                        onSelectBang={(bang) => {
                            setActiveBang(bang);
                            setSearchQuery('');
                            setSelectedOptionText(null);
                            searchInputRef.current?.focus();
                        }}
                        onSelectPrediction={handleSelectPrediction}
                        onOptionMouseMove={handleOptionMouseMove}
                        onTabIntoFolder={(pred) => {
                            const text = getCompletedSuggestionText(pred, searchQuery);
                            originalQueryRef.current = text;
                            setSelectedOptionText(null);
                            setSearchQuery(text);
                            searchInputRef.current?.focus();
                        }}
                        isBright={isBright}
                        isTor={isTor}
                        maxHeightClass="max-h-[56vh]"
                    />
                )}
            </div>
        </div>
    );
}
